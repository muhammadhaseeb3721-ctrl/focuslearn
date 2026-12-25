import { useCallback, useEffect, useRef, useState } from 'react'
import { Bell, CheckCheck, FileText, Pencil, Save, Trash2, X } from 'lucide-react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  deleteTeacherReport,
  getTeacherAnalytics,
  updateTeacherReport,
} from '../services/api'
import ThemeCustomizer, {
  applyThemeVariables,
  getInitialThemeId,
  THEME_PALETTES,
} from './ThemeCustomizer'
import ClassroomWorkspace from './ClassroomWorkspace'
import './TeacherDashboard.css'

const reportToForm = (report) => ({
  focusPct: String(report.focusPct),
  confusedMoments: String(report.confusedMoments),
  quizScore: String(report.quizScore),
  weakTopics: report.weakTopics.join('\n'),
  flaggedTimestamps: JSON.stringify(report.flaggedTimestamps, null, 2),
  notes: report.notes || '',
  transcript: report.transcript || '',
})

function TeacherDashboard({ user, onLogout }) {
  const [analytics, setAnalytics] = useState(null)
  const [selectedReport, setSelectedReport] = useState(null)
  const [reportForm, setReportForm] = useState(null)
  const [reportEditing, setReportEditing] = useState(false)
  const [reportBusy, setReportBusy] = useState(false)
  const [reportError, setReportError] = useState('')
  const [error, setError] = useState('')
  const [themeId, setThemeId] = useState(getInitialThemeId)
  const [notificationOpen, setNotificationOpen] = useState(false)
  const [notifications, setNotifications] = useState([])
  const [isRefreshing, setIsRefreshing] = useState(false)
  const notificationRef = useRef(null)
  const previousReportIds = useRef(null)
  const refreshInFlight = useRef(false)

  const activeTheme = THEME_PALETTES.find((theme) => theme.id === themeId) || THEME_PALETTES[0]
  const unreadCount = notifications.filter((notification) => notification.unread).length

  useEffect(() => {
    applyThemeVariables(themeId)
  }, [themeId])

  const refresh = useCallback(async (background = false) => {
    if (refreshInFlight.current) return
    refreshInFlight.current = true
    if (!background) setIsRefreshing(true)

    try {
      const nextAnalytics = await getTeacherAnalytics()
      const nextReportIds = nextAnalytics.reports.map((report) => report.id)
      const previousIds = previousReportIds.current

      if (previousIds) {
        const previousIdSet = new Set(previousIds)
        const newReports = nextAnalytics.reports.filter((report) => !previousIdSet.has(report.id))
        if (newReports.length) {
          setNotifications((current) => [{
            id: `reports-${Date.now()}`,
            title: `${newReports.length} new lecture report${newReports.length === 1 ? '' : 's'}`,
            message: 'New student results are ready to review.',
            time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            unread: true,
            reportIds: newReports.map((report) => report.id),
          }, ...current].slice(0, 10))
        }
      }

      previousReportIds.current = nextReportIds
      setAnalytics(nextAnalytics)
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      refreshInFlight.current = false
      if (!background) setIsRefreshing(false)
    }
  }, [])

  useEffect(() => {
    refresh()
    const intervalId = window.setInterval(() => refresh(true), 30000)
    return () => window.clearInterval(intervalId)
  }, [refresh])

  useEffect(() => {
    if (!notificationOpen) return undefined

    const closeNotifications = (event) => {
      if (notificationRef.current && !notificationRef.current.contains(event.target)) {
        setNotificationOpen(false)
      }
    }
    const closeOnEscape = (event) => {
      if (event.key === 'Escape') setNotificationOpen(false)
    }

    document.addEventListener('pointerdown', closeNotifications)
    document.addEventListener('keydown', closeOnEscape)
    return () => {
      document.removeEventListener('pointerdown', closeNotifications)
      document.removeEventListener('keydown', closeOnEscape)
    }
  }, [notificationOpen])

  const handleThemeChange = (nextThemeId) => {
    const nextTheme = THEME_PALETTES.find((theme) => theme.id === nextThemeId)
    if (!nextTheme) return
    window.localStorage.setItem('focuslearn-theme-palette', nextTheme.id)
    window.localStorage.setItem('focuslearn-theme', nextTheme.mode === 'light' ? 'light' : 'dark')
    setThemeId(nextTheme.id)
  }

  const openNotification = (notification) => {
    setNotifications((current) => current.map((item) => (
      item.id === notification.id ? { ...item, unread: false } : item
    )))
    const report = analytics?.reports.find((item) => notification.reportIds.includes(item.id))
    if (report) openReport(report)
    setNotificationOpen(false)
  }

  const openReport = (report) => {
    setSelectedReport(report)
    setReportForm(reportToForm(report))
    setReportEditing(false)
    setReportError('')
  }

  const saveReportEdits = async (event) => {
    event.preventDefault()
    if (!selectedReport || !reportForm) return
    let flaggedTimestamps
    try {
      flaggedTimestamps = JSON.parse(reportForm.flaggedTimestamps)
    } catch {
      setReportError('Flagged timestamps must be valid JSON.')
      return
    }
    if (!Array.isArray(flaggedTimestamps)) {
      setReportError('Flagged timestamps must be a JSON array.')
      return
    }
    setReportBusy(true)
    setReportError('')
    try {
      await updateTeacherReport(selectedReport.id, {
        focus_pct: Number(reportForm.focusPct),
        confused_moments: Number(reportForm.confusedMoments),
        quiz_score: Number(reportForm.quizScore),
        weak_topics: reportForm.weakTopics.split(/\r?\n/).map((topic) => topic.trim()).filter(Boolean),
        flagged_timestamps: flaggedTimestamps,
        notes: reportForm.notes,
        transcript: reportForm.transcript,
      })
      const nextAnalytics = await getTeacherAnalytics()
      setAnalytics(nextAnalytics)
      const updatedReport = nextAnalytics.reports.find((report) => report.id === selectedReport.id)
      if (updatedReport) {
        setSelectedReport(updatedReport)
        setReportForm(reportToForm(updatedReport))
        setReportEditing(false)
      } else {
        setSelectedReport(null)
      }
    } catch (requestError) {
      setReportError(requestError.message)
    } finally {
      setReportBusy(false)
    }
  }

  const removeReport = async (report) => {
    if (!window.confirm(`Delete ${report.studentName}'s report from ${new Date(report.createdAt).toLocaleString()}? This cannot be undone.`)) return
    setReportBusy(true)
    setReportError('')
    try {
      await deleteTeacherReport(report.id)
      if (selectedReport?.id === report.id) setSelectedReport(null)
      await refresh()
    } catch (requestError) {
      setReportError(requestError.message)
    } finally {
      setReportBusy(false)
    }
  }

  const reports = analytics?.reports || []
  const students = analytics?.students || []
  const avgFocus = reports.length
    ? Math.round(reports.reduce((total, report) => total + report.focusPct, 0) / reports.length)
    : 0
  const avgQuiz = reports.length
    ? Math.round(reports.reduce((total, report) => total + report.quizScore, 0) / reports.length)
    : 0
  const chartTextColor = activeTheme.mode === 'light' ? '#73788d' : '#9db0c8'
  const chartGridColor = activeTheme.mode === 'light' ? '#e9eaf1' : 'rgba(148, 163, 184, 0.18)'

  return (
    <main className="teacher-app">
      <header className="teacher-topbar">
        <a className="teacher-brand" href="/" aria-label="FocusLearn teacher dashboard">
          <span>F</span><strong>FocusLearn <small>FACULTY</small></strong>
        </a>
        <div className="teacher-account">
          <span>{user.fullName}</span>
          <ThemeCustomizer themeId={themeId} onThemeChange={handleThemeChange} compact />
          <div className="teacher-notifications" ref={notificationRef}>
            <button
              type="button"
              className="teacher-icon-button"
              aria-label={`Notifications${unreadCount ? `, ${unreadCount} unread` : ''}`}
              aria-expanded={notificationOpen}
              onClick={() => setNotificationOpen((open) => !open)}
            >
              <Bell size={17} />
              {unreadCount > 0 && <i />}
            </button>
            {notificationOpen && (
              <div className="teacher-notification-panel" role="dialog" aria-label="Faculty notifications">
                <div className="teacher-notification-header">
                  <div><strong>Notifications</strong><span>{unreadCount} unread</span></div>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={() => setNotifications((current) => current.map((item) => ({ ...item, unread: false })))}
                    >
                      <CheckCheck size={14} /> Mark all read
                    </button>
                  )}
                </div>
                <div className="teacher-notification-list">
                  {notifications.length ? notifications.map((notification) => (
                    <button
                      type="button"
                      key={notification.id}
                      className={`teacher-notification-item${notification.unread ? ' is-unread' : ''}`}
                      onClick={() => openNotification(notification)}
                    >
                      <span className="teacher-notification-icon"><FileText size={16} /></span>
                      <span className="teacher-notification-copy">
                        <strong>{notification.title}</strong>
                        <small>{notification.message}</small>
                        <time>{notification.time}</time>
                      </span>
                      {notification.unread && <i />}
                    </button>
                  )) : (
                    <p className="teacher-notification-empty">No new reports detected. The dashboard checks for updates every 30 seconds.</p>
                  )}
                </div>
              </div>
            )}
          </div>
          <button type="button" onClick={onLogout}>Sign out</button>
        </div>
      </header>

      <div className="teacher-content">
        <div className="teacher-heading">
          <div>
            <p className="teacher-kicker">INSTRUCTOR ANALYTICS</p>
            <h1>Class overview</h1>
            <p>Review submitted lecture reports and identify topics students found difficult.</p>
          </div>
          <button type="button" className="teacher-refresh" onClick={() => refresh()} disabled={isRefreshing}>
            {isRefreshing ? 'Refreshing…' : 'Refresh data'}
          </button>
        </div>

        <ClassroomWorkspace role="teacher" user={user} />

        {error && <div className="teacher-error" role="alert">{error}</div>}
        {reportError && <div className="teacher-error" role="alert">{reportError}</div>}
        {!analytics && !error && <div className="teacher-empty">Loading class reports…</div>}
        {analytics && (
          <>
            <section className="teacher-stat-grid" aria-label="Class statistics">
              <article><span>Students attended</span><strong>{students.length}</strong></article>
              <article><span>Lecture reports</span><strong>{reports.length}</strong></article>
              <article><span>Average focus</span><strong>{avgFocus}%</strong></article>
              <article><span>Average quiz score</span><strong>{avgQuiz}%</strong></article>
            </section>

            <section className="teacher-panel">
              <div className="teacher-panel-heading">
                <div>
                  <h2>Topics students marked difficult</h2>
                  <p>Summary of topics mentioned in {reports.length} submitted report{reports.length === 1 ? '' : 's'}.</p>
                </div>
              </div>
              {analytics.topics.length ? (
                <>
                  <div className="teacher-topic-guide">
                    <strong>How to read this</strong>
                    <p>
                      The bar shows how many submitted reports mentioned a topic as difficult.
                      100% means every report mentioned it; 50% means half. One student may
                      submit more than one report, so this is not a count of unique students,
                      a grade, or a live attention measurement.
                    </p>
                  </div>
                  <div className="teacher-chart">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={analytics.topics} margin={{ top: 10, right: 12, left: 0, bottom: 45 }}>
                        <CartesianGrid stroke={chartGridColor} vertical={false} />
                        <XAxis dataKey="topic" angle={-20} textAnchor="end" interval={0} tick={{ fill: chartTextColor, fontSize: 12 }} />
                        <YAxis domain={[0, 100]} unit="%" tick={{ fill: chartTextColor, fontSize: 12 }} />
                        <Tooltip formatter={(value, _name, item) => [
                          `${item.payload.studentsAffected} of ${reports.length} reports (${value}%)`,
                          'Mentioned as difficult',
                        ]} />
                        <Bar dataKey="confusionPct" name="Reports mentioning topic" fill={activeTheme.variables['--accent-primary']} radius={[7, 7, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="teacher-topic-insights">
                    {analytics.topics.map((topic) => {
                      const count = topic.studentsAffected
                      const percent = Math.round(topic.confusionPct)
                      const suggestion = percent >= 75
                        ? 'Consider reviewing this topic in a future lesson.'
                        : percent >= 40
                          ? 'Another example may help; check future reports.'
                          : 'Keep an eye on future reports for this topic.'
                      return (
                        <article key={topic.topic}>
                          <div className="teacher-topic-insight-heading">
                            <strong>{topic.topic}</strong>
                            <span>{percent}%</span>
                          </div>
                          <p><b>{count} of {reports.length}</b> report{count === 1 ? '' : 's'} mentioned this topic.</p>
                          <small>{suggestion}</small>
                        </article>
                      )
                    })}
                  </div>
                </>
              ) : <div className="teacher-empty">Topic analytics appear after students submit their first lecture report.</div>}
            </section>

            <section className="teacher-panel">
              <div className="teacher-panel-heading">
                <div><h2>Student results</h2><p>Select a lecture report to view its timestamps, topics, and notes.</p></div>
              </div>
              {reports.length ? (
                <div className="teacher-table-wrap">
                  <table className="teacher-table">
                    <thead><tr><th>Student</th><th>Roll number</th><th>Focus</th><th>Confused moments</th><th>Quiz</th><th>Date</th><th>Manage</th></tr></thead>
                    <tbody>
                      {reports.map((report) => (
                        <tr key={report.id}>
                          <td><button type="button" className="teacher-row-link" onClick={() => openReport(report)}>{report.studentName}</button></td>
                          <td>{report.rollNumber || '—'}</td>
                          <td>{Math.round(report.focusPct)}%</td>
                          <td>{report.confusedMoments}</td>
                          <td>{Math.round(report.quizScore)}%</td>
                          <td>{new Date(report.createdAt).toLocaleDateString()}</td>
                          <td className="teacher-row-actions">
                            <button type="button" onClick={() => openReport(report)} aria-label={`Edit ${report.studentName}'s report`}>
                              <Pencil size={14} /> Edit
                            </button>
                            <button type="button" onClick={() => removeReport(report)} disabled={reportBusy} aria-label={`Delete ${report.studentName}'s report`}>
                              <Trash2 size={14} /> Delete
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <div className="teacher-empty">No students have submitted a lecture report yet.</div>}
            </section>
          </>
        )}
      </div>

      {selectedReport && (
        <div className="teacher-modal-backdrop" role="presentation" onClick={() => setSelectedReport(null)}>
          <section className="teacher-report-modal" role="dialog" aria-modal="true" aria-labelledby="student-report-title" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="teacher-modal-close" onClick={() => setSelectedReport(null)} aria-label="Close report">×</button>
            <p className="teacher-kicker">INDIVIDUAL LECTURE REPORT</p>
            <h2 id="student-report-title">{selectedReport.studentName} · {selectedReport.rollNumber}</h2>
            <p className="teacher-report-date">{new Date(selectedReport.createdAt).toLocaleString()}</p>
            <div className="teacher-report-actions">
              {!reportEditing && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setReportForm(reportToForm(selectedReport))
                      setReportEditing(true)
                      setReportError('')
                    }}
                  >
                    <Pencil size={14} /> Edit report
                  </button>
                  <button type="button" className="is-danger" disabled={reportBusy} onClick={() => removeReport(selectedReport)}>
                    <Trash2 size={14} /> Delete report
                  </button>
                </>
              )}
            </div>
            {reportEditing && reportForm ? (
              <form className="teacher-report-edit-form" onSubmit={saveReportEdits}>
                <p>Student identity and submission date stay linked to the original account.</p>
                <div className="teacher-edit-number-grid">
                  <label>Focus (%)
                    <input type="number" min="0" max="100" step="0.1" required value={reportForm.focusPct} onChange={(event) => setReportForm((current) => ({ ...current, focusPct: event.target.value }))} />
                  </label>
                  <label>Confused moments
                    <input type="number" min="0" step="1" required value={reportForm.confusedMoments} onChange={(event) => setReportForm((current) => ({ ...current, confusedMoments: event.target.value }))} />
                  </label>
                  <label>Quiz score (%)
                    <input type="number" min="0" max="100" step="0.1" required value={reportForm.quizScore} onChange={(event) => setReportForm((current) => ({ ...current, quizScore: event.target.value }))} />
                  </label>
                </div>
                <label>Weak topics (one per line)
                  <textarea rows="4" value={reportForm.weakTopics} onChange={(event) => setReportForm((current) => ({ ...current, weakTopics: event.target.value }))} />
                </label>
                <label>Flagged timestamps (JSON array)
                  <textarea className="teacher-json-editor" rows="8" value={reportForm.flaggedTimestamps} onChange={(event) => setReportForm((current) => ({ ...current, flaggedTimestamps: event.target.value }))} />
                </label>
                <label>Personalised notes
                  <textarea rows="6" maxLength={50000} value={reportForm.notes} onChange={(event) => setReportForm((current) => ({ ...current, notes: event.target.value }))} />
                </label>
                <label>Transcript
                  <textarea className="teacher-transcript-editor" rows="8" maxLength={100000} value={reportForm.transcript} onChange={(event) => setReportForm((current) => ({ ...current, transcript: event.target.value }))} />
                </label>
                {reportError && <p className="teacher-error" role="alert">{reportError}</p>}
                <div className="teacher-report-actions">
                  <button type="submit" disabled={reportBusy}><Save size={14} /> {reportBusy ? 'Saving…' : 'Save changes'}</button>
                  <button type="button" onClick={() => { setReportEditing(false); setReportForm(reportToForm(selectedReport)); setReportError('') }}>
                    <X size={14} /> Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                <div className="teacher-report-stats">
                  <span>Focus <strong>{Math.round(selectedReport.focusPct)}%</strong></span>
                  <span>Confused moments <strong>{selectedReport.confusedMoments}</strong></span>
                  <span>Quiz score <strong>{Math.round(selectedReport.quizScore)}%</strong></span>
                </div>
                <h3>Weak topics</h3>
                <p>{selectedReport.weakTopics.length ? selectedReport.weakTopics.join(', ') : 'No weak topics recorded.'}</p>
                <h3>Flagged timestamps</h3>
                {selectedReport.flaggedTimestamps.length ? (
                  <ul className="teacher-timestamp-list">
                    {selectedReport.flaggedTimestamps.map((item, index) => (
                      <li key={`${item.timestamp || item.elapsedSeconds}-${index}`}>
                        <strong>{item.timestamp || `00:${String(item.elapsedSeconds || 0).padStart(2, '0')}`}</strong>
                        <span>{item.state || 'Confused'} · {item.topic || 'Lecture topic'}</span>
                      </li>
                    ))}
                  </ul>
                ) : <p>No flagged moments recorded.</p>}
                <h3>Personalised notes</h3>
                <pre className="teacher-notes">{selectedReport.notes || 'No notes were saved for this report.'}</pre>
                <h3>Transcript</h3>
                <pre className="teacher-notes">{selectedReport.transcript || 'No transcript was saved for this report.'}</pre>
              </>
            )}
          </section>
        </div>
      )}
    </main>
  )
}

export default TeacherDashboard
