import { useState, useEffect, useRef, useCallback } from 'react'
import { motion } from 'framer-motion'
import {
  Activity,
  ArrowRight,
  AudioLines,
  BarChart3,
  Bell,
  BookOpen,
  Brain,
  CalendarDays,
  CheckCircle2,
  CircleHelp,
  Clock3,
  Download,
  FileText,
  LayoutDashboard,
  Library,
  ListChecks,
  Play,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react'
import {
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  useDisclosure,
} from '@nextui-org/react'
import {
  Box,
  Container,
  Typography,
  IconButton,
  CircularProgress,
} from '@mui/material'
import { ArrowBack } from '@mui/icons-material'
import { ThemeProvider, createTheme } from '@mui/material/styles'
import CssBaseline from '@mui/material/CssBaseline'
import { studyPlanData } from '../data/studyPlanData'
import { userReportData } from '../data/userReportData'
import { checkBackendHealth } from '../services/api'
import QuestionAssistant from './QuestionAssistant'
import MCQSection from './MCQSection'
import SentimentGraphA from './SentimentGraphA'
import SentimentGraphB from './SentimentGraphB'
import SharedTimeAxis from './SharedTimeAxis'
import EngagementMonitor, { LATEST_ENGAGEMENT_REPORT_KEY } from './EngagementMonitor'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import ClassroomWorkspace from './ClassroomWorkspace'
import ThemeCustomizer, {
  applyThemeVariables,
  getInitialThemeId,
  THEME_PALETTES,
} from './ThemeCustomizer'
import './ActionButtons.css'

function CountUp({ value, suffix = '' }) {
  const [displayValue, setDisplayValue] = useState(0)

  useEffect(() => {
    const duration = 1150
    const startTime = performance.now()
    let frameId
    const update = (now) => {
      const progress = Math.min((now - startTime) / duration, 1)
      const easedProgress = 1 - Math.pow(1 - progress, 3)
      setDisplayValue(Math.round(value * easedProgress))
      if (progress < 1) frameId = requestAnimationFrame(update)
    }

    frameId = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frameId)
  }, [value])

  return <motion.span>{displayValue}<span>{suffix}</span></motion.span>
}

function Sparkline() {
  return (
    <svg className="studio-sparkline" viewBox="0 0 96 32" aria-hidden="true">
      <motion.path
        d="M2 25 C12 22 13 12 23 16 S34 25 43 16 S58 5 66 13 S78 20 94 4"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 1.3, ease: 'easeOut', delay: 0.3 }}
      />
    </svg>
  )
}

function smoothLine(points, key) {
  if (!points.length) return ''
  if (points.length === 1) return `M ${points[0].x} ${points[0][key]}`
  return points.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point[key]}`
    const previous = points[index - 1]
    const before = points[index - 2] || previous
    const next = points[index + 1] || point
    const control1X = previous.x + (point.x - before.x) / 6
    const control1Y = previous[key] + (point[key] - before[key]) / 6
    const control2X = point.x - (next.x - previous.x) / 6
    const control2Y = point[key] - (next[key] - previous[key]) / 6
    return `${path} C ${control1X} ${control1Y}, ${control2X} ${control2Y}, ${point.x} ${point[key]}`
  }, '')
}

function NeuralCore({ active, tilt, onMouseMove, onMouseLeave }) {
  return (
    <motion.div
      className="neural-stage"
      onMouseMove={onMouseMove}
      onMouseLeave={onMouseLeave}
      animate={{ rotateX: tilt.y, rotateY: tilt.x }}
      transition={{ type: 'spring', stiffness: 90, damping: 18 }}
      aria-hidden="true"
    >
      <div className="neural-bloom" />
      <motion.div className="neural-orbit neural-orbit-one" style={{ rotateX: 66, rotateY: 18 }} animate={{ rotate: 360 }} transition={{ duration: active ? 9 : 26, repeat: Infinity, ease: 'linear' }}>
        <i className="neural-node node-cyan" /><i className="neural-node node-blue" />
      </motion.div>
      <motion.div className="neural-orbit neural-orbit-two" style={{ rotateX: 62, rotateY: -24 }} animate={{ rotate: -360 }} transition={{ duration: active ? 12 : 34, repeat: Infinity, ease: 'linear' }}>
        <i className="neural-node node-blue" /><i className="neural-node node-cyan" />
      </motion.div>
      <motion.div className="neural-orbit neural-orbit-three" style={{ rotateX: 62, rotateY: 38 }} animate={{ rotate: 360 }} transition={{ duration: active ? 15 : 42, repeat: Infinity, ease: 'linear' }}>
        <i className="neural-node node-cyan" /><i className="neural-node node-blue" />
      </motion.div>
      <svg className="neural-links" viewBox="0 0 280 250">
        <path d="M140 125 35 86M140 125 238 72M140 125 52 183M140 125 226 184M140 125 140 18M140 125 141 232" />
      </svg>
      <motion.div className="neural-core" animate={{ scale: active ? [1, 1.12, 1] : [1, 1.05, 1] }} transition={{ duration: active ? 1.6 : 3.8, repeat: Infinity, ease: 'easeInOut' }}>
        <div className="neural-core-inner"><Brain size={33} strokeWidth={1.4} /></div>
      </motion.div>
    </motion.div>
  )
}

// Apple-inspired MUI Theme with custom colors
const appleTheme = createTheme({
  palette: {
    primary: {
      main: '#A7CDB8', // Light green/mint
      light: '#C4E4D3',
      dark: '#8AB8A0',
    },
    secondary: {
      main: '#E8DF98', // Light yellow/cream
      light: '#F2EBB8',
      dark: '#D4C878',
    },
    background: {
      default: '#ECECEC', // Light gray
      paper: 'rgba(255, 255, 255, 0.95)',
    },
    text: {
      primary: '#2E2E2E', // Dark gray
      secondary: '#ABABAB', // Medium gray
    },
    grey: {
      300: '#ECECEC',
      500: '#ABABAB',
      900: '#2E2E2E',
    },
  },
  typography: {
    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, 'SF Pro Display', 'SF Pro Text', sans-serif",
    h4: {
      fontWeight: 700,
      letterSpacing: '-0.02em',
    },
    h5: {
      fontWeight: 600,
      letterSpacing: '-0.01em',
    },
    h6: {
      fontWeight: 600,
      letterSpacing: '-0.01em',
    },
    body1: {
      fontSize: '1rem',
      lineHeight: 1.5,
    },
  },
  shape: {
    borderRadius: 12, // Apple's preferred border radius
  },
  components: {
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          borderRadius: 12,
          padding: '12px 24px',
          fontSize: '1rem',
          fontWeight: 600,
          boxShadow: '0 2px 8px rgba(0, 0, 0, 0.1)',
          '&:hover': {
            boxShadow: '0 4px 12px rgba(0, 0, 0, 0.15)',
          },
        },
      },
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 16,
          boxShadow: '0 2px 16px rgba(0, 0, 0, 0.08)',
          backdropFilter: 'blur(20px)',
        },
      },
    },
  },
})

const ActionButtons = ({ data, user, onLogout }) => {
  const [activeView, setActiveView] = useState(null)
  const { isOpen, onOpen, onClose } = useDisclosure()
  
  // States for real data from API
  const [lectureSummary, setLectureSummary] = useState(null)
  const [mcqData, setMcqData] = useState(null)
  const [userReport, setUserReport] = useState(null)
  const [latestEngagementReport, setLatestEngagementReport] = useState(() => {
    try {
      const saved = window.localStorage.getItem(LATEST_ENGAGEMENT_REPORT_KEY)
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })
  const [liveClassActivity, setLiveClassActivity] = useState(() => {
    try {
      const saved = window.localStorage.getItem('focuslearn-live-class-activity')
      return saved ? JSON.parse(saved) : null
    } catch {
      return null
    }
  })
  const [studyPlan, setStudyPlan] = useState(null)
  const [mcqResults, setMcqResults] = useState(null)
  const [activeNav, setActiveNav] = useState('Overview')
  const [themeId, setThemeId] = useState(getInitialThemeId)
  const activeTheme = THEME_PALETTES.find((theme) => theme.id === themeId) || THEME_PALETTES[0]
  const lightMode = activeTheme.mode === 'light'
  const [backendConnected, setBackendConnected] = useState(null)
  const [coreTilt, setCoreTilt] = useState({ x: 0, y: 0 })
  const [hoveredChartPoint, setHoveredChartPoint] = useState(null)
  const [notificationOpen, setNotificationOpen] = useState(false)
  const [notifications, setNotifications] = useState([
    { id: 1, title: 'Lecture summary ready', message: 'Your latest lecture summary is ready to review.', time: 'Just now', unread: true, icon: 'summary' },
    { id: 2, title: 'Low engagement detected', message: 'Your engagement dropped during the last session.', time: '5 min ago', unread: true, icon: 'engagement' },
    { id: 3, title: 'New MCQ questions available', message: 'Practice questions have been generated for this lecture.', time: '12 min ago', unread: true, icon: 'mcq' },
    { id: 4, title: 'Session saved successfully', message: 'Your lecture recording and analysis were saved.', time: '20 min ago', unread: true, icon: 'report' },
    { id: 5, title: 'Backend server online', message: 'The FocusLearn backend is connected.', time: 'Today', unread: false, icon: 'plan' },
    { id: 6, title: 'Study reminder', message: 'Spend 15 minutes reviewing today’s study plan.', time: 'Today', unread: false, icon: 'plan' },
    { id: 7, title: 'Audio transcription complete', message: 'The recorded lecture audio has been transcribed.', time: 'Yesterday', unread: false, icon: 'summary' },
  ])
  const notificationRef = useRef(null)
  
  // Loading states
  const [loadingStates, setLoadingStates] = useState({
    summary: false,
    mcq: false,
    report: false,
    plan: false
  })
  const [requestErrors, setRequestErrors] = useState({})

  useEffect(() => {
    applyThemeVariables(themeId)
  }, [themeId])

  useEffect(() => {
    if (!notificationOpen) return undefined

    const closeNotifications = (event) => {
      if (notificationRef.current && !notificationRef.current.contains(event.target)) {
        setNotificationOpen(false)
      }
    }

    document.addEventListener('pointerdown', closeNotifications)
    return () => document.removeEventListener('pointerdown', closeNotifications)
  }, [notificationOpen])

  const unreadCount = notifications.filter((notification) => notification.unread).length

  const openNotification = (notification) => {
    setNotifications((current) =>
      current.map((item) => item.id === notification.id ? { ...item, unread: false } : item)
    )
    if (notification.icon === 'engagement') handleButtonClick('engagement')
    if (notification.icon === 'mcq') handleButtonClick('mcq')
    if (notification.icon === 'summary') handleButtonClick('summary')
    if (notification.icon === 'report') handleButtonClick('report')
    if (notification.icon === 'plan') handleButtonClick('plan')
    setNotificationOpen(false)
  }

  useEffect(() => {
    let mounted = true
    const refreshBackendStatus = () => {
      checkBackendHealth().then((connected) => {
        if (mounted) setBackendConnected(connected)
      })
    }

    refreshBackendStatus()
    const intervalId = window.setInterval(refreshBackendStatus, 15000)
    return () => {
      mounted = false
      window.clearInterval(intervalId)
    }
  }, [])

  const handleButtonClick = async (view) => {
    console.log('Button clicked:', view)
    setActiveView(view)
    console.log('Opening modal, isOpen will be:', true)
    onOpen()
    console.log('Modal state after onOpen')
    
    // Fetch real data when buttons are clicked
    const sessionId = localStorage.getItem('currentSessionId')
    
    if (view === 'report') {
      try {
        const savedLive = window.localStorage.getItem('focuslearn-live-class-activity')
        if (savedLive) setLiveClassActivity(JSON.parse(savedLive))
      } catch {
        // Ignore storage read errors
      }
    }

    if (view === 'summary' && !lectureSummary && sessionId) {
      setLoadingStates(prev => ({ ...prev, summary: true }))
      setRequestErrors((current) => ({ ...current, summary: '' }))
      try {
        const apiModule = await import('../services/api')
        const api = apiModule.default || apiModule
        const summary = await api.generateLectureSummary(sessionId)
        setLectureSummary(summary)
        if (user?.role === 'student') {
          try {
            await api.updateStudentReport(sessionId, {
              notes: typeof summary === 'string' ? summary : JSON.stringify(summary, null, 2),
            })
          } catch (reportError) {
            console.error('Could not update the saved lecture report with notes:', reportError)
          }
        }
      } catch (error) {
        setRequestErrors((current) => ({ ...current, summary: error.message || 'Could not generate lecture notes.' }))
        console.error('Error fetching lecture summary:', error)
      } finally {
        setLoadingStates(prev => ({ ...prev, summary: false }))
      }
    } else if (view === 'mcq' && !mcqData && sessionId) {
      setLoadingStates(prev => ({ ...prev, mcq: true }))
      try {
        const apiModule = await import('../services/api')
        const api = apiModule.default || apiModule
        const mcq = await api.generateMCQs(sessionId)
        setMcqData(mcq)
      } catch (error) {
        console.error('Error fetching MCQs:', error)
      } finally {
        setLoadingStates(prev => ({ ...prev, mcq: false }))
      }
    } else if (view === 'report' && !userReport && sessionId) {
      setLoadingStates(prev => ({ ...prev, report: true }))
      try {
        const apiModule = await import('../services/api')
        const api = apiModule.default || apiModule
        const report = await api.generateUserReport(sessionId, mcqResults)
        setUserReport(report)
      } catch (error) {
        console.error('Error fetching user report:', error)
      } finally {
        setLoadingStates(prev => ({ ...prev, report: false }))
      }
    } else if (view === 'plan' && !studyPlan && sessionId) {
      setLoadingStates(prev => ({ ...prev, plan: true }))
      try {
        const apiModule = await import('../services/api')
        const api = apiModule.default || apiModule
        const plan = await api.generateStudyPlan(sessionId, mcqResults)
        setStudyPlan(plan)
      } catch (error) {
        console.error('Error fetching study plan:', error)
      } finally {
        setLoadingStates(prev => ({ ...prev, plan: false }))
      }
    }
  }
  
  const handleMCQResults = async (results) => {
    setMcqResults(results)
    // Clear cached report and plan to trigger regeneration with new results
    setUserReport(null)
    setStudyPlan(null)
    const sessionId = localStorage.getItem('currentSessionId')
    if (user?.role === 'student' && sessionId && results.length) {
      const quizScore = Math.round(
        results.filter((result) => result.isCorrect).length / results.length * 100
      )
      const weakTopics = [...new Set(results.filter((result) => !result.isCorrect).map((result) => result.topic).filter(Boolean))]
      try {
        const apiModule = await import('../services/api')
        const api = apiModule.default || apiModule
        await api.updateStudentReport(sessionId, { quiz_score: quizScore, weak_topics: weakTopics })
      } catch (reportError) {
        console.error('Could not update the saved lecture report with quiz results:', reportError)
      }
    }
  }

  const handleClose = () => {
    try {
      const savedReport = window.localStorage.getItem(LATEST_ENGAGEMENT_REPORT_KEY)
      if (savedReport) setLatestEngagementReport(JSON.parse(savedReport))
      const savedLive = window.localStorage.getItem('focuslearn-live-class-activity')
      if (savedLive) setLiveClassActivity(JSON.parse(savedLive))
    } catch {
      // Ignore storage read errors
    }
    setActiveView(null)
    onClose()
  }

  const handleThemeChange = (nextThemeId) => {
    const nextTheme = THEME_PALETTES.find((theme) => theme.id === nextThemeId)
    if (!nextTheme) return

    window.localStorage.setItem('focuslearn-theme-palette', nextTheme.id)
    window.localStorage.setItem('focuslearn-theme', nextTheme.mode === 'light' ? 'light' : 'dark')
    setThemeId(nextTheme.id)
  }

  const handleEngagementReportUpdate = useCallback((report) => {
    if (!report) return
    setLatestEngagementReport(report)
    setUserReport(report)
  }, [])

  const normalizeStudentReport = (rawReport) => {
    const sourceReport = rawReport || userReportData
    const clamp = (value) => {
      const n = Number(value)
      return Number.isFinite(n) ? Math.max(0, Math.min(100, Math.round(n))) : 0
    }
    const rawOverall = sourceReport.overallStats || {}
    const rawScores = sourceReport.engagementScores || {}
    const scores = {
      concentrated: clamp(rawScores.concentrated ?? rawOverall.concentrated ?? rawOverall.averageFocus),
      engaged: clamp(rawScores.engaged ?? rawOverall.engaged ?? rawOverall.averageEngagement),
      confused: clamp(rawScores.confused ?? rawOverall.confused ?? rawOverall.averageConfusion),
      bored: clamp(rawScores.bored ?? rawOverall.bored ?? rawOverall.averageBored),
    }
    const stateLabels = {
      concentrated: 'Concentrated',
      engaged: 'Engaged',
      confused: 'Confused',
      bored: 'Bored',
    }
    const rankedStates = Object.entries(scores).sort((a, b) => b[1] - a[1])
    const derivedPrimaryKey = rankedStates[0]?.[0] || 'concentrated'
    const rawPrimaryKey = String(sourceReport.primaryState || rawOverall.primaryState || '').trim().toLowerCase()
    const primaryKey = stateLabels[rawPrimaryKey] ? rawPrimaryKey : derivedPrimaryKey
    const dominantEmotionRaw = String(sourceReport.dominantEmotion || rawOverall.dominantEmotion || 'Neutral').trim()
    const dominantEmotionLabel = dominantEmotionRaw
      ? dominantEmotionRaw.charAt(0).toUpperCase() + dominantEmotionRaw.slice(1).toLowerCase()
      : 'Neutral'

    const sections = (sourceReport.sections || []).map((section) => {
      const m = section.metrics || {}
      const secScores = {
        concentrated: clamp(m.concentrated ?? m.focus),
        engaged: clamp(m.engaged ?? m.engagement),
        confused: clamp(m.confused ?? m.confusion),
        bored: clamp(m.bored),
      }
      const secTopKey = Object.entries(secScores).sort((a, b) => b[1] - a[1])[0]?.[0] || 'concentrated'
      const rawSecPrimary = String(section.primaryState || section.analysis?.primaryState || '').trim().toLowerCase()
      const secPrimaryKey = stateLabels[rawSecPrimary] ? rawSecPrimary : secTopKey
      const secEmotionRaw = String(section.dominantEmotion || section.analysis?.dominantEmotion || dominantEmotionLabel).trim()
      const secEmotion = secEmotionRaw
        ? secEmotionRaw.charAt(0).toUpperCase() + secEmotionRaw.slice(1).toLowerCase()
        : dominantEmotionLabel
      return {
        ...section,
        primaryStateKey: secPrimaryKey,
        primaryStateLabel: stateLabels[secPrimaryKey],
        dominantEmotionLabel: secEmotion,
        metrics: secScores,
      }
    })

    return {
      ...sourceReport,
      title: sourceReport.title || 'Your Learning Report',
      lectureTitle: sourceReport.lectureTitle || 'Live Lecture',
      date: sourceReport.date || new Date().toISOString().slice(0, 10),
      source: sourceReport.source || 'sample-preview',
      primaryStateKey: primaryKey,
      primaryStateLabel: stateLabels[primaryKey],
      dominantEmotionLabel,
      engagementScores: scores,
      overallStats: {
        ...rawOverall,
        ...scores,
        totalTime: rawOverall.totalTime || '0 sec',
      },
      sections,
      insights: sourceReport.insights || [],
    }
  }

  const activeStudentReport = normalizeStudentReport(userReport || latestEngagementReport || userReportData)
  const reportStateDefs = [
    { key: 'concentrated', label: 'Concentrated', color: '#34d399', className: 'concentrated' },
    { key: 'engaged', label: 'Engaged', color: '#a78bfa', className: 'engaged' },
    { key: 'confused', label: 'Confused', color: '#fbbf24', className: 'confused' },
    { key: 'bored', label: 'Bored', color: '#22d3ee', className: 'bored' },
  ]
  const reportChartData = reportStateDefs.map((item) => ({
    state: item.label,
    value: activeStudentReport.engagementScores[item.key],
    color: item.color,
  }))

  const downloadReportCsv = () => {
    const csvEscape = (value) => `"${String(value ?? '').replace(/"/g, '""')}"`
    const rows = [
      ['Type', 'Title', 'Start', 'End', 'Duration', 'Primary State', 'Dominant Emotion', 'Concentrated (%)', 'Engaged (%)', 'Confused (%)', 'Bored (%)'],
      [
        'Overall',
        activeStudentReport.lectureTitle,
        '',
        '',
        activeStudentReport.overallStats.totalTime,
        activeStudentReport.primaryStateLabel,
        activeStudentReport.dominantEmotionLabel,
        activeStudentReport.engagementScores.concentrated,
        activeStudentReport.engagementScores.engaged,
        activeStudentReport.engagementScores.confused,
        activeStudentReport.engagementScores.bored,
      ],
      ...activeStudentReport.sections.map((section) => [
        'Section',
        section.title,
        section.startTime || '',
        section.endTime || '',
        section.duration || '',
        section.primaryStateLabel,
        section.dominantEmotionLabel,
        section.metrics.concentrated,
        section.metrics.engaged,
        section.metrics.confused,
        section.metrics.bored,
      ]),
    ]
    if (liveClassActivity) {
      rows.push([
        'Live Class Attendance',
        liveClassActivity.classroomTitle || 'Live Class',
        '',
        '',
        `${liveClassActivity.activeSeconds || 0}s active / ${liveClassActivity.absenceSeconds || 0}s absent`,
        liveClassActivity.attendanceStatus || 'PRESENT',
        '',
        '',
        '',
        '',
        '',
      ])
      rows.push([
        'Live Class Camera Activity',
        `Face in frame: ${liveClassActivity.faceInFramePct ?? 0}% | Head movement: ${liveClassActivity.headMovementPct ?? 0}% | Eye-open: ${liveClassActivity.eyeOpenPct ?? 0}%`,
        '',
        '',
        `Static timer: ${liveClassActivity.staticSeconds ?? 0}s`,
        liveClassActivity.liveStatus || 'unverified',
        '',
        '',
        '',
        '',
        '',
      ])
    }
    const csv = rows.map((row) => row.map(csvEscape).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'focuslearn-student-report.csv'
    link.click()
    URL.revokeObjectURL(url)
  }

  const downloadReportJson = () => {
    const payload = liveClassActivity
      ? { ...activeStudentReport, liveClassActivity }
      : activeStudentReport
    const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'focuslearn-student-report.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  const downloadStudyNotes = () => {
    if (!lectureSummary) return
    const lines = [lectureSummary.title || 'Lecture Study Notes', lectureSummary.lectureTitle || '', '']
    for (const section of lectureSummary.sections || []) {
      lines.push(section.title || 'Key concepts')
      for (const point of section.keyPoints || []) lines.push(`- ${point}`)
      for (const concept of section.concepts || []) lines.push(`- ${concept.term}: ${concept.definition}`)
      for (const example of section.examples || []) lines.push(`Example: ${example}`)
      lines.push('')
    }
    if (lectureSummary.overallTakeaways?.length) {
      lines.push('Key takeaways')
      lectureSummary.overallTakeaways.forEach((takeaway) => lines.push(`- ${takeaway}`))
      lines.push('')
    }
    if (lectureSummary.nextSteps?.length) {
      lines.push('Next steps')
      lectureSummary.nextSteps.forEach((step) => lines.push(`- ${step}`))
    }
    const url = URL.createObjectURL(new Blob([lines.join('\n')], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'focuslearn-study-notes.txt'
    link.click()
    URL.revokeObjectURL(url)
  }

  const buttonConfigs = [
    { key: 'engagement', icon: '📹', label: 'Engagement Monitor', ariaLabel: 'Start engagement monitoring' },
    { key: 'feel', icon: '😊', label: 'How Do You Feel?', ariaLabel: 'View sentiment graphs' },
    { key: 'mcq', icon: '❓', label: 'MCQ Quiz', ariaLabel: 'Take multiple choice quiz' },
    { key: 'report', icon: '📊', label: 'User Report', ariaLabel: 'View user report' },
    { key: 'summary', icon: '📝', label: 'Lecture Summary', ariaLabel: 'View lecture summary' },
    { key: 'question', icon: '💬', label: 'Ask Questions', ariaLabel: 'Open question assistant' },
    { key: 'plan', icon: '📚', label: 'Study Plan', ariaLabel: 'View study plan' },
  ]
  const isSyncedReport = activeStudentReport.source !== 'sample-preview'
  const snapshotEngagement = activeStudentReport.engagementScores.engaged
  const snapshotConfusion = activeStudentReport.engagementScores.confused
  const snapshotFocus = activeStudentReport.engagementScores.concentrated
  const snapshotFocusOffset = Number((132 - (132 * Math.max(0, Math.min(100, snapshotFocus))) / 100).toFixed(1))
  const snapshotLectureTitle = activeStudentReport.lectureTitle || 'Machine Learning Fundamentals'
  const snapshotDuration = activeStudentReport.overallStats?.totalTime || '0 sec'
  const parsedSnapshotDate = new Date(activeStudentReport.date)
  const snapshotDateLabel = Number.isNaN(parsedSnapshotDate.getTime())
    ? String(activeStudentReport.date || '')
    : parsedSnapshotDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
  const reportSectionTopics = [...new Set(
    (activeStudentReport.sections || [])
      .map((section) => String(section.title || '').replace(/\s*—\s*Segment\s*\d+$/i, '').trim())
      .filter(Boolean)
  )]
  const timeline = data?.sentimentTimeline || []
  const sampleTopics = [...new Set(timeline.map((item) => item.lectureContent).filter(Boolean))]
  const topics = isSyncedReport && reportSectionTopics.length ? reportSectionTopics : sampleTopics
  const snapshotTopicsCount = isSyncedReport
    ? Math.max(reportSectionTopics.length, activeStudentReport.sections?.length || 0)
    : topics.length
  const syncedSections = isSyncedReport ? (activeStudentReport.sections || []) : []
  const chartPoints = syncedSections.length
    ? (syncedSections.length === 1
      ? [
        {
          x: 28,
          engagedY: 275 - (syncedSections[0].metrics.engaged / 100) * 245,
          confusedY: 275 - (syncedSections[0].metrics.confused / 100) * 245,
          engaged: syncedSections[0].metrics.engaged,
          confused: syncedSections[0].metrics.confused,
          timestamp: syncedSections[0].startTime || '00:00',
          topic: syncedSections[0].title,
        },
        {
          x: 972,
          engagedY: 275 - (syncedSections[0].metrics.engaged / 100) * 245,
          confusedY: 275 - (syncedSections[0].metrics.confused / 100) * 245,
          engaged: syncedSections[0].metrics.engaged,
          confused: syncedSections[0].metrics.confused,
          timestamp: syncedSections[0].endTime || '00:00',
          topic: syncedSections[0].title,
        },
      ]
      : syncedSections.map((section, index) => ({
        x: 28 + (index / (syncedSections.length - 1)) * 944,
        engagedY: 275 - (section.metrics.engaged / 100) * 245,
        confusedY: 275 - (section.metrics.confused / 100) * 245,
        engaged: section.metrics.engaged,
        confused: section.metrics.confused,
        timestamp: section.startTime || `Seg ${index + 1}`,
        topic: section.title,
      })))
    : timeline.map((item, index) => {
      const valueFor = (key) => Math.max(0, Math.min(1, Number(item[key]) || 0))
      return {
        x: timeline.length > 1 ? 28 + (index / (timeline.length - 1)) * 944 : 500,
        engagedY: 275 - valueFor('engaged') * 245,
        confusedY: 275 - valueFor('confused') * 245,
        engaged: Math.round(valueFor('engaged') * 100),
        confused: Math.round(valueFor('confused') * 100),
        timestamp: item.timestamp,
        topic: item.lectureContent,
      }
    })
  const chartXLabels = syncedSections.length
    ? syncedSections.slice(0, 5).map((section, idx) => section.startTime || `S${idx + 1}`)
    : ['10:00', '10:20', '10:40', '11:00', '11:20']
  const engagementLine = smoothLine(chartPoints, 'engagedY')
  const confusionLine = smoothLine(chartPoints, 'confusedY')
  const engagementArea = chartPoints.length
    ? `${engagementLine} L ${chartPoints[chartPoints.length - 1].x} 280 L ${chartPoints[0].x} 280 Z`
    : ''
  const confusionArea = chartPoints.length
    ? `${confusionLine} L ${chartPoints[chartPoints.length - 1].x} 280 L ${chartPoints[0].x} 280 Z`
    : ''
  const greeting = new Date().getHours() < 12
    ? 'Good morning'
    : new Date().getHours() < 18 ? 'Good afternoon' : 'Good evening'
  const displayDate = new Date().toLocaleDateString(undefined, {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  })

  const navItems = [
    { label: 'Overview', icon: LayoutDashboard },
    { label: 'Engagement', icon: Activity, view: 'engagement' },
    { label: 'Lecture library', icon: Library, view: 'summary' },
    { label: 'Quizzes', icon: ListChecks, view: 'mcq' },
    { label: 'Insights', icon: BarChart3, view: 'feel' },
  ]
  const backendLabel = backendConnected === null
    ? 'Checking backend'
    : backendConnected ? 'Backend Connected' : 'Backend Offline'
  const handleCoreMouseMove = (event) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    setCoreTilt({
      x: ((event.clientX - bounds.left) / bounds.width - 0.5) * 12,
      y: (0.5 - (event.clientY - bounds.top) / bounds.height) * 12,
    })
  }
  const hoveredPoint = hoveredChartPoint === null ? null : chartPoints[hoveredChartPoint]
  const chartTime = hoveredPoint?.timestamp
    ? new Date(hoveredPoint.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : ''

  return (
    <ThemeProvider theme={appleTheme}>
      <CssBaseline />
      <Box className={`studio-shell ${lightMode ? 'light-theme' : ''}`}>
        <header className="studio-topbar">
          <a className="studio-brand" href="/" aria-label="FocusLearn overview">
            <span className="studio-brand-mark"><AudioLines size={19} /></span>
            <span className="studio-brand-copy"><strong>FocusLearn</strong><small>LEARNING STUDIO</small></span>
          </a>
          <nav className="studio-nav" aria-label="Main navigation">
            {navItems.map(({ label, icon: Icon, view }) => (
              <motion.button
                className={`studio-nav-item ${activeNav === label ? 'is-active' : ''}`}
                key={label}
                onClick={() => {
                  setActiveNav(label)
                  if (view) handleButtonClick(view)
                }}
                whileTap={{ scale: 0.96 }}
              >
                <Icon size={15} strokeWidth={1.8} />
                <span>{label}</span>
                {activeNav === label && <motion.i className="studio-nav-indicator" layoutId="activeTabIndicator" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              </motion.button>
            ))}
          </nav>
          <div className="studio-top-actions">
            <span className={`studio-backend-status ${backendConnected ? 'is-connected' : backendConnected === false ? 'is-offline' : ''}`}>
              <i />{backendLabel}
            </span>
            <ThemeCustomizer themeId={themeId} onThemeChange={handleThemeChange} />
            <div className="studio-notifications" ref={notificationRef}>
              <button
                className="studio-icon-button"
                aria-label="Notifications"
                aria-expanded={notificationOpen}
                onClick={() => setNotificationOpen((open) => !open)}
              >
                <Bell size={17} />
                {unreadCount > 0 && <i />}
              </button>

              {notificationOpen && (
                <motion.div
                  className="studio-notification-panel"
                  initial={{ opacity: 0, y: -8, scale: 0.98 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.16 }}
                >
                  <div className="studio-notification-header">
                    <div>
                      <strong>Notifications</strong>
                      <span>{unreadCount} unread</span>
                    </div>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setNotifications((current) =>
                          current.map((notification) => ({ ...notification, unread: false }))
                        )}
                      >
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div className="studio-notification-list">
                    {notifications.map((notification) => (
                      <button
                        type="button"
                        className={`studio-notification-item ${notification.unread ? 'is-unread' : ''}`}
                        key={notification.id}
                        onClick={() => openNotification(notification)}
                      >
                        <span className="studio-notification-icon">
                          {notification.icon === 'engagement' && <Activity size={16} />}
                          {notification.icon === 'mcq' && <CircleHelp size={16} />}
                          {notification.icon === 'summary' && <FileText size={16} />}
                          {notification.icon === 'report' && <CheckCircle2 size={16} />}
                          {notification.icon === 'plan' && <Clock3 size={16} />}
                        </span>
                        <span className="studio-notification-copy">
                          <strong>{notification.title}</strong>
                          <small>{notification.message}</small>
                          <time>{notification.time}</time>
                        </span>
                        {notification.unread && <i />}
                      </button>
                    ))}
                  </div>
                </motion.div>
              )}
            </div>
            <span className="studio-account-name">{user?.fullName}</span>
            <button type="button" className="studio-signout-button" onClick={onLogout}>Sign out</button>
            <div className="studio-avatar studio-avatar-small" aria-label={`${user?.fullName || 'Student'} profile`}>
              {user?.fullName?.charAt(0)?.toUpperCase() || 'S'}
            </div>
          </div>
        </header>

        <main className="studio-main">
          <div className="studio-content">
            <section className="studio-welcome">
              <div>
                <div className="studio-date"><CalendarDays size={15} /> {displayDate}</div>
                <h1>{greeting}, {user?.fullName?.split(' ')[0] || 'learner'} <span>✦</span></h1>
                <p>Pick up where you left off, or start a fresh lecture session.</p>
              </div>
              <button className="studio-text-button" onClick={() => handleButtonClick('plan')}>
                View study plan <ArrowRight size={16} />
              </button>
            </section>

            <ClassroomWorkspace role="student" user={user} />

            <section className="studio-hero">
              <div className="studio-hero-copy">
                <div className="studio-hero-eyebrow"><Sparkles size={14} /> YOUR PERSONAL LEARNING SPACE</div>
                <h2>Make every lecture<br />a little more <em>clear.</em></h2>
                <p>Personal Learning Space — AI lecture assistant &amp; real-time monitoring</p>
                <div className="studio-hero-actions">
                  <button className="studio-primary-button" onClick={() => handleButtonClick('engagement')}>
                    <Play size={16} fill="currentColor" /> Start a session
                  </button>
                  <span className={`studio-hero-status ${backendConnected ? 'is-connected' : backendConnected === false ? 'is-offline' : ''}`}>
                    <i className={backendConnected ? 'status-ping' : ''} />{backendLabel}
                  </span>
                </div>
              </div>
              <NeuralCore
                active={isOpen && activeView === 'engagement'}
                tilt={coreTilt}
                onMouseMove={handleCoreMouseMove}
                onMouseLeave={() => setCoreTilt({ x: 0, y: 0 })}
              />
              <span className="studio-demo-pill">
                <span style={isSyncedReport ? { background: '#34d399', boxShadow: '0 0 8px #34d399' } : undefined} />
                {isSyncedReport ? 'SYNCED REPORT' : 'SAMPLE PREVIEW'}
              </span>
            </section>

            <div className="studio-section-heading">
              <div>
                <h2>Your learning snapshot</h2>
                <p>
                  {isSyncedReport
                    ? `Synced from your latest Student Report · ${activeStudentReport.primaryStateLabel} (${activeStudentReport.dominantEmotionLabel})`
                    : 'A preview from the included sample lecture'}
                </p>
              </div>
              <span className="studio-sample-label" style={isSyncedReport ? { color: '#34d399', borderColor: 'rgba(52, 211, 153, 0.3)', background: 'rgba(52, 211, 153, 0.1)' } : undefined}>
                <span style={isSyncedReport ? { background: '#34d399' } : undefined} />
                {isSyncedReport ? 'Synced with Student Report' : 'Demo data'}
              </span>
            </div>

            <section className="studio-metrics" aria-label="Student report lecture metrics">
              <motion.article className="studio-metric-card" variants={{ hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0 } }} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.25 }} transition={{ duration: 0.45 }} whileHover={{ y: -6 }}>
                <div className="studio-metric-top"><span className="studio-metric-icon metric-purple"><Activity size={17} /></span><span className="studio-metric-caption">{isSyncedReport ? 'REPORT AVERAGE' : 'SAMPLE AVERAGE'}</span></div>
                <div className="studio-metric-value"><CountUp value={snapshotEngagement} suffix="%" /></div>
                <div className="studio-metric-label">Engagement</div>
                <div className="studio-meter" role="progressbar" aria-label="Engagement" aria-valuenow={snapshotEngagement} aria-valuemin={0} aria-valuemax={100}>
                  <motion.span className="meter-purple" initial={{ width: 0 }} animate={{ width: `${snapshotEngagement}%` }} transition={{ duration: 0.9, ease: 'easeOut' }} />
                </div>
                <Sparkline />
              </motion.article>
              <motion.article className="studio-metric-card" variants={{ hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0 } }} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.25 }} transition={{ duration: 0.45, delay: 0.08 }} whileHover={{ y: -6 }}>
                <div className="studio-metric-top"><span className="studio-metric-icon metric-amber"><Brain size={17} /></span><span className="studio-metric-caption">{isSyncedReport ? 'REPORT AVERAGE' : 'SAMPLE AVERAGE'}</span></div>
                <div className="studio-metric-value"><CountUp value={snapshotConfusion} suffix="%" /></div>
                <div className="studio-metric-label">Confusion signals</div>
                <div className="studio-meter" role="progressbar" aria-label="Confusion signals" aria-valuenow={snapshotConfusion} aria-valuemin={0} aria-valuemax={100}>
                  <motion.span className="meter-amber" initial={{ width: 0 }} animate={{ width: `${snapshotConfusion}%` }} transition={{ duration: 0.9, ease: 'easeOut' }} />
                </div>
                <div className="studio-metric-foot"><span className="metric-dot amber-dot" /> {snapshotConfusion >= 30 ? 'Signals to revisit' : 'Low confusion level'}</div>
              </motion.article>
              <motion.article className="studio-metric-card focus-metric-card" variants={{ hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0 } }} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.25 }} transition={{ duration: 0.45, delay: 0.16 }} whileHover={{ y: -6 }}>
                <div className="studio-metric-top"><span className="studio-metric-icon metric-green"><Target size={17} /></span><span className="studio-metric-caption">{isSyncedReport ? 'CONCENTRATED' : 'SAMPLE ESTIMATE'}</span></div>
                <div className="focus-metric-body">
                  <div><div className="studio-metric-value"><CountUp value={snapshotFocus} suffix="%" /></div><div className="studio-metric-label">Focus score</div></div>
                  <div className="focus-ring" aria-label={`${snapshotFocus} percent focus score`}>
                    <svg viewBox="0 0 52 52"><circle className="focus-ring-track" cx="26" cy="26" r="21" /><motion.circle className="focus-ring-value" cx="26" cy="26" r="21" strokeDasharray="132" initial={{ strokeDashoffset: 132 }} animate={{ strokeDashoffset: snapshotFocusOffset }} transition={{ duration: 1.0, ease: 'easeOut' }} /></svg>
                    <span>{snapshotFocus}</span>
                  </div>
                </div>
                <div className="studio-meter" role="progressbar" aria-label="Focus score" aria-valuenow={snapshotFocus} aria-valuemin={0} aria-valuemax={100}>
                  <motion.span className="meter-green" initial={{ width: 0 }} animate={{ width: `${snapshotFocus}%` }} transition={{ duration: 0.9, ease: 'easeOut' }} />
                </div>
              </motion.article>
              <motion.article className="studio-metric-card topics-metric-card" variants={{ hidden: { opacity: 0, y: 18 }, show: { opacity: 1, y: 0 } }} initial="hidden" whileInView="show" viewport={{ once: true, amount: 0.25 }} transition={{ duration: 0.45, delay: 0.24 }} whileHover={{ y: -6 }}>
                <div className="studio-metric-top"><span className="studio-metric-icon metric-cyan"><BookOpen size={17} /></span><span className="studio-metric-caption">{isSyncedReport ? 'LATEST LECTURE' : 'SAMPLE LECTURE'}</span></div>
                <div className="studio-metric-value"><CountUp value={snapshotTopicsCount} /><small> {snapshotTopicsCount === 1 ? 'topic' : 'topics'}</small></div>
                <div className="studio-metric-label">{snapshotLectureTitle}</div>
                <div className="studio-topic-pills">
                  {topics.slice(0, 4).map((topic) => (
                    <button key={topic} onClick={() => handleButtonClick('report')}>{topic}</button>
                  ))}
                </div>
              </motion.article>
            </section>

            <section className="studio-insights-grid">
              <article className="studio-panel studio-chart-panel">
                <div className="studio-panel-heading">
                  <div><span className="studio-overline">ENGAGEMENT OVER TIME</span><h3>{isSyncedReport ? 'How your latest session felt' : 'How the sample session felt'}</h3></div>
                  <button className="studio-chart-filter" onClick={() => handleButtonClick('report')}>View details <ArrowRight size={14} /></button>
                </div>
                <div className="studio-chart-legend"><span><i className="legend-engaged" /> Engaged</span><span><i className="legend-confused" /> Confused</span></div>
                <div className="studio-chart-wrap" onMouseLeave={() => setHoveredChartPoint(null)}>
                  <div className="studio-chart-ylabels"><span>100%</span><span>75%</span><span>50%</span><span>25%</span><span>0%</span></div>
                  <svg className="studio-chart" viewBox="0 0 1000 300" preserveAspectRatio="none" role="img" aria-label="Sample engagement and confusion trend chart">
                    <defs>
                      <linearGradient id="engagementAreaGradient" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.2" />
                        <stop offset="100%" stopColor="#8b5cf6" stopOpacity="0" />
                      </linearGradient>
                      <linearGradient id="confusionAreaGradient" x1="0" x2="0" y1="0" y2="1">
                        <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.2" />
                        <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                    {[30, 91.25, 152.5, 213.75, 275].map((y) => <line key={y} x1="0" x2="1000" y1={y} y2={y} className="studio-chart-gridline" />)}
                    {chartPoints.length > 1 && <motion.path d={engagementArea} className="studio-chart-area" vectorEffect="non-scaling-stroke" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }} />}
                    {chartPoints.length > 1 && <motion.path d={confusionArea} className="studio-chart-area confusion-area" vectorEffect="non-scaling-stroke" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.12 }} />}
                    {chartPoints.length > 1 && <motion.path d={engagementLine} className="studio-chart-line engaged-line" vectorEffect="non-scaling-stroke" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.6, ease: 'easeOut' }} />}
                    {chartPoints.length > 1 && <motion.path d={confusionLine} className="studio-chart-line confused-line" vectorEffect="non-scaling-stroke" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: 1.8, delay: 0.2, ease: 'easeOut' }} />}
                    {chartPoints.map((point, index) => (
                      <g key={`${point.timestamp}-${index}`} onMouseEnter={() => setHoveredChartPoint(index)} className="studio-chart-hit">
                        <circle cx={point.x} cy={point.engagedY} r="12" className="studio-chart-hit-area" />
                        <circle cx={point.x} cy={point.confusedY} r="12" className="studio-chart-hit-area" />
                        {hoveredChartPoint === index && <circle cx={point.x} cy={point.engagedY} r="4" className="studio-chart-marker engaged-marker" />}
                        {hoveredChartPoint === index && <circle cx={point.x} cy={point.confusedY} r="4" className="studio-chart-marker confused-marker" />}
                      </g>
                    ))}
                  </svg>
                  {hoveredPoint && (
                    <motion.div
                      className="studio-chart-tooltip"
                      style={{
                        left: `${Math.min(82, Math.max(4, (hoveredPoint.x / 1000) * 100))}%`,
                        top: `${Math.max(1, (Math.min(hoveredPoint.engagedY, hoveredPoint.confusedY) / 300) * 100 - 8)}%`,
                      }}
                      initial={{ opacity: 0, scale: 0.92, y: 5 }}
                      animate={{ opacity: 1, scale: 1, y: 0 }}
                    >
                      <strong>{chartTime}</strong>
                      <span><i className="legend-engaged" /> Engaged <b>{hoveredPoint.engaged}%</b></span>
                      <span><i className="legend-confused" /> Confused <b>{hoveredPoint.confused}%</b></span>
                    </motion.div>
                  )}
                  <div className="studio-chart-xlabels">
                    {chartXLabels.map((time, idx) => <span key={`${time}-${idx}`}>{time}</span>)}
                  </div>
                </div>
                <div className="studio-chart-foot"><TrendingUp size={15} /><span>{isSyncedReport ? 'Synced Student Report timeline · Hover the chart to inspect values.' : 'Sample timeline preview · Hover the chart to inspect values.'}</span></div>
              </article>

              <article className="studio-panel studio-lecture-panel">
                <div className="studio-panel-heading">
                  <div><span className="studio-overline">RECENT LECTURE</span><h3>{snapshotLectureTitle}</h3></div>
                  <span className="studio-lecture-icon"><BookOpen size={20} /></span>
                </div>
                <div className="studio-lecture-meta"><span><CalendarDays size={14} /> {snapshotDateLabel}</span><span><Clock3 size={14} /> {snapshotDuration}</span></div>
                <div className="studio-topic-list">
                  {topics.slice(0, 3).map((topic, index) => (
                    <div className="studio-topic-row" key={topic}><span className="studio-topic-number">0{index + 1}</span><span>{topic}</span><CheckCircle2 size={15} /></div>
                  ))}
                </div>
                <button className="studio-lecture-link" onClick={() => handleButtonClick(isSyncedReport ? 'report' : 'summary')}>{isSyncedReport ? 'Open full report' : 'Open sample summary'} <ArrowRight size={15} /></button>
              </article>
            </section>

            <section className="studio-quick-section">
              <div className="studio-section-heading studio-quick-heading">
                <div><h2>Pick up your next step</h2><p>Tools for after your lecture</p></div>
              </div>
              <div className="studio-quick-grid">
                <button className="studio-quick-card" onClick={() => handleButtonClick('summary')}><span className="quick-icon quick-violet"><FileText size={19} /></span><span><b>Lecture summary</b><small>Review the main ideas</small></span><ArrowRight size={16} /></button>
                <button className="studio-quick-card" onClick={() => handleButtonClick('mcq')}><span className="quick-icon quick-amber"><ListChecks size={19} /></span><span><b>Practice quiz</b><small>Check what you remember</small></span><ArrowRight size={16} /></button>
                <button className="studio-quick-card" onClick={() => handleButtonClick('question')}><span className="quick-icon quick-blue"><CircleHelp size={19} /></span><span><b>Ask a question</b><small>Explore a lecture topic</small></span><ArrowRight size={16} /></button>
                <button className="studio-quick-card" onClick={() => handleButtonClick('report')}><span className="quick-icon quick-green"><BarChart3 size={19} /></span><span><b>Learning report</b><small>See your progress</small></span><ArrowRight size={16} /></button>
              </div>
            </section>

            <footer className="studio-footer">Made for thoughtful learning <span>·</span> FocusLearn Learning Studio</footer>
          </div>
        </main>

        <Modal
          isOpen={isOpen}
          onClose={handleClose}
          size="full"
          placement="center"
          scrollBehavior="inside"
          hideCloseButton={true}
          isDismissable={true}
          classNames={{
            base: `apple-modal-base ${lightMode ? 'light-modal' : ''} ${activeView === 'engagement' ? 'engagement-session-modal' : ''} ${['summary', 'mcq', 'question', 'report', 'plan'].includes(activeView) ? 'learning-tool-modal' : ''}`,
            backdrop: "apple-modal-backdrop",
            header: `apple-modal-header ${lightMode ? 'light-modal-header' : ''}`,
            body: `apple-modal-body ${lightMode ? 'light-modal-content' : ''}`,
          }}
          motionProps={{
            variants: {
              enter: {
                y: 0,
                opacity: 1,
                transition: {
                  duration: 0.35,
                  ease: [0.4, 0, 0.2, 1], // Apple's easing curve
                },
              },
              exit: {
                y: -20,
                opacity: 0,
                transition: {
                  duration: 0.25,
                  ease: [0.4, 0, 1, 1],
                },
              },
            }
          }}
        >
          <ModalContent>
            <ModalHeader className="apple-modal-header-content">
              <Box sx={{ 
                display: 'flex', 
                alignItems: 'center', 
                gap: 2, 
                width: '100%',
                marginTop: 0,
                paddingTop: 0,
                paddingBottom: 0,
              }}>
                <IconButton
                  onClick={handleClose}
                  aria-label="go back"
                  className="modal-back-button"
                  sx={{
                    minWidth: 44,
                    minHeight: 44,
                    borderRadius: '12px',
                    background: 'rgba(171, 171, 171, 0.1)',
                    color: '#2E2E2E',
                    marginTop: 0,
                    marginBottom: 0,
                    '&:hover': {
                      background: 'rgba(167, 205, 184, 0.2)',
                      transform: 'scale(0.95)',
                    },
                    '&:active': {
                      transform: 'scale(0.9)',
                    },
                    transition: 'all 0.2s cubic-bezier(0.4, 0, 0.2, 1)',
                  }}
                >
                  <ArrowBack />
                </IconButton>
                <Typography
                  variant="h6"
                  sx={{
                    flexGrow: 1,
                    fontWeight: 600,
                    color: '#2E2E2E',
                    fontFamily: "'Inter', -apple-system, BlinkMacSystemFont, sans-serif",
                  }}
                >
                  {buttonConfigs.find(c => c.key === activeView)?.label || ''}
                </Typography>
              </Box>
            </ModalHeader>
            <ModalBody className="apple-modal-content">
            {activeView === 'feel' && data && (
              <Container maxWidth="lg" sx={{ py: 2 }}>
                <Box className="content-section">
                  <Box className="graphs-container">
                    <SentimentGraphA data={data.sentimentTimeline} />
                    <SharedTimeAxis data={data.sentimentTimeline} />
                    <SentimentGraphB data={data.sentimentTimeline} />
                  </Box>
                </Box>
              </Container>
            )}
            
            {activeView === 'mcq' && (
              <Container maxWidth="md" sx={{ py: 2 }}>
                <Box className="content-section">
                  {loadingStates.mcq ? (
                    <Box sx={{ textAlign: 'center', py: 4 }}>
                      <CircularProgress />
                      <Typography variant="body1" sx={{ mt: 2 }}>
                        Generating questions from your lecture...
                      </Typography>
                    </Box>
                  ) : (
                    <MCQSection propMcqData={mcqData} onResultsChange={handleMCQResults} />
                  )}
                </Box>
              </Container>
            )}
            
            {activeView === 'report' && (
            <Container maxWidth="lg" sx={{ py: 2 }}>
              <Box className="content-section user-report">
              <div className="report-header">
                <div>
                  <h3>{activeStudentReport.title}</h3>
                  <div className="report-meta">
                    <span className="lecture-title">{activeStudentReport.lectureTitle}</span>
                    <span className="report-date">{new Date(activeStudentReport.date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</span>
                    <span className={`report-source-badge ${activeStudentReport.source === 'sample-preview' ? 'is-sample' : 'is-synced'}`}>
                      {activeStudentReport.source === 'sample-preview' ? 'Sample preview' : 'Synced with Engagement Monitor'}
                    </span>
                  </div>
                </div>
                <div className="report-export-actions">
                  <button type="button" className="report-export-btn" onClick={downloadReportCsv}>
                    <Download size={14} /> Export CSV
                  </button>
                  <button type="button" className="report-export-btn" onClick={downloadReportJson}>
                    <Download size={14} /> Export JSON
                  </button>
                </div>
              </div>

              {loadingStates.report && (
                <div className="report-loading-banner">
                  <CircularProgress size={16} /> Syncing latest AI engagement report…
                </div>
              )}

              {liveClassActivity && (
                <div className="report-live-class-card" aria-label="Live class camera activity and attendance">
                  <div className="report-live-class-heading">
                    <div>
                      <small>LIVE CLASS ATTENDANCE & CAMERA SIGNALS</small>
                      <h4>{liveClassActivity.classroomTitle || 'Live Class Session'}</h4>
                    </div>
                    <span className={`report-attendance-pill ${liveClassActivity.attendanceStatus === 'ABSENT' ? 'is-absent' : 'is-present'}`}>
                      {liveClassActivity.attendanceStatus === 'ABSENT' ? 'ABSENT (15s Rule)' : 'PRESENT / ACTIVE'}
                    </span>
                  </div>
                  <div className="report-live-class-grid">
                    <div className="report-live-metric">
                      <span>Face in frame</span>
                      <strong>{Math.round(Number(liveClassActivity.faceInFramePct || 0))}%</strong>
                      <div className="report-live-track"><span style={{ width: `${Math.max(0, Math.min(100, Number(liveClassActivity.faceInFramePct || 0)))}%` }} /></div>
                    </div>
                    <div className="report-live-metric">
                      <span>Head movement signal</span>
                      <strong>{Math.round(Number(liveClassActivity.headMovementPct || 0))}%</strong>
                      <div className="report-live-track"><span style={{ width: `${Math.max(0, Math.min(100, Number(liveClassActivity.headMovementPct || 0)))}%` }} /></div>
                    </div>
                    <div className="report-live-metric">
                      <span>Eye-open estimate</span>
                      <strong>{Math.round(Number(liveClassActivity.eyeOpenPct || 0))}%</strong>
                      <div className="report-live-track"><span style={{ width: `${Math.max(0, Math.min(100, Number(liveClassActivity.eyeOpenPct || 0)))}%` }} /></div>
                    </div>
                  </div>
                  <p className="report-live-class-meta">
                    Active: {Math.floor((liveClassActivity.activeSeconds || 0) / 60)}m {(liveClassActivity.activeSeconds || 0) % 60}s
                    {' · '}
                    Absent: {Math.floor((liveClassActivity.absenceSeconds || 0) / 60)}m {(liveClassActivity.absenceSeconds || 0) % 60}s
                    {' · '}
                    Updated: {liveClassActivity.updatedAt ? new Date(liveClassActivity.updatedAt).toLocaleTimeString() : '—'}
                  </p>
                </div>
              )}

              <div className="report-signal-pair">
                <div
                  className="report-signal-tile"
                  style={{
                    '--report-state-color': reportStateDefs.find((item) => item.key === activeStudentReport.primaryStateKey)?.color || '#34d399',
                  }}
                >
                  <small>PRIMARY STATE</small>
                  <strong>{activeStudentReport.primaryStateLabel}</strong>
                  <span>Highest average learning signal</span>
                </div>
                <div className="report-signal-tile is-emotion">
                  <small>DOMINANT EMOTION</small>
                  <strong>{activeStudentReport.dominantEmotionLabel}</strong>
                  <span>Latest session AI emotion</span>
                </div>
              </div>

              <div className="overall-stats">
                <h4>📊 Engagement Score Summary</h4>
                <div className="stats-grid report-four-grid">
                  {reportStateDefs.map((item) => {
                    const value = activeStudentReport.engagementScores[item.key]
                    return (
                      <div className="stat-card" key={item.key}>
                        <div className="stat-label">
                          <i className={`report-state-dot is-${item.className}`} />
                          {item.label}
                        </div>
                        <div className="stat-value">{value}%</div>
                        <div className="stat-bar">
                          <div
                            className={`stat-bar-fill ${item.className}`}
                            style={{ width: `${value}%` }}
                          ></div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>

              <div className="report-chart-panel">
                <h4>📈 Engagement State Distribution</h4>
                <div className="report-chart-wrap">
                  <ResponsiveContainer width="100%" height={220}>
                    <BarChart data={reportChartData} margin={{ top: 10, right: 16, left: 0, bottom: 4 }}>
                      <CartesianGrid stroke={lightMode ? '#e5e7eb' : 'rgba(148, 163, 184, 0.16)'} vertical={false} />
                      <XAxis dataKey="state" tick={{ fill: lightMode ? '#475569' : '#b7cbe0', fontSize: 12 }} />
                      <YAxis domain={[0, 100]} unit="%" tick={{ fill: lightMode ? '#475569' : '#b7cbe0', fontSize: 12 }} />
                      <Tooltip
                        formatter={(value) => [`${value}%`, 'Average score']}
                        contentStyle={{
                          background: lightMode ? '#ffffff' : '#0b172b',
                          border: `1px solid ${lightMode ? '#cbd5e1' : 'rgba(103, 232, 249, 0.25)'}`,
                          borderRadius: '10px',
                          color: lightMode ? '#0f172a' : '#e7f2ff',
                        }}
                      />
                      <Bar dataKey="value" radius={[8, 8, 0, 0]}>
                        {reportChartData.map((entry) => (
                          <Cell key={entry.state} fill={entry.color} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>

              <div className="sections-analysis">
                <h4>🗂️ Session Breakdown Table</h4>
                <div className="report-table-wrap">
                  <table className="report-engagement-table">
                    <thead>
                      <tr>
                        <th>Section</th>
                        <th>Time</th>
                        <th>Primary State</th>
                        <th>Dominant Emotion</th>
                        <th>Concentrated</th>
                        <th>Engaged</th>
                        <th>Confused</th>
                        <th>Bored</th>
                      </tr>
                    </thead>
                    <tbody>
                      {activeStudentReport.sections.map((section, index) => (
                        <tr key={`row-${index}`}>
                          <td>{section.title}</td>
                          <td>{section.startTime} - {section.endTime}</td>
                          <td><span className={`report-state-pill is-${section.primaryStateKey}`}>{section.primaryStateLabel}</span></td>
                          <td>{section.dominantEmotionLabel}</td>
                          <td>{section.metrics.concentrated}%</td>
                          <td>{section.metrics.engaged}%</td>
                          <td>{section.metrics.confused}%</td>
                          <td>{section.metrics.bored}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <h4>📈 Section-by-Section Analysis</h4>
                {activeStudentReport.sections.map((section, index) => (
                  <div key={index} className="section-report-card">
                    <div className="section-report-header">
                      <div className="section-title-time">
                        <h5>{section.title}</h5>
                        <span className="section-time-range">{section.startTime} - {section.endTime} ({section.duration})</span>
                      </div>
                    </div>

                    <div className="section-metrics">
                      <div className="metric-row">
                        {reportStateDefs.map((item) => {
                          const value = section.metrics[item.key]
                          return (
                            <div className="metric-item" key={item.key}>
                              <span className="metric-label">{item.label}</span>
                              <div className="metric-bar-container">
                                <div
                                  className={`metric-bar ${item.className}-bar`}
                                  style={{ width: `${value}%` }}
                                >
                                  <span className="metric-value">{value}%</span>
                                </div>
                              </div>
                            </div>
                          )
                        })}
                      </div>
                    </div>

                    <div className="section-analysis">
                      <div className="analysis-badges">
                        <span className={`report-state-pill is-${section.primaryStateKey}`}>
                          Primary State: {section.primaryStateLabel}
                        </span>
                        <span className="report-state-pill is-emotion">
                          Dominant Emotion: {section.dominantEmotionLabel}
                        </span>
                      </div>
                      <div className="recommendation-box">
                        <strong>💡 Recommendation:</strong>
                        <p>{section.analysis?.recommendation}</p>
                      </div>
                      {(section.highlights || []).length > 0 && (
                        <div className="highlights">
                          <strong>Key Highlights:</strong>
                          <ul>
                            {section.highlights.map((highlight, i) => (
                              <li key={i}>{highlight}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="insights-section">
                <h4>💭 Insights & Recommendations</h4>
                {activeStudentReport.insights.map((insight, index) => (
                  <div key={index} className={`insight-card insight-${insight.type}`}>
                    <div className="insight-header">
                      <strong>{insight.title}</strong>
                    </div>
                    <p>{insight.description}</p>
                  </div>
                ))}
              </div>
              </Box>
            </Container>
          )}
          
          {activeView === 'summary' && !lectureSummary && (
            <Container maxWidth="lg" sx={{ py: 4 }}>
              <Box className="content-section lecture-summary">
                <h3>{loadingStates.summary ? 'Generating lecture notes…' : 'No lecture notes yet'}</h3>
                <p>{loadingStates.summary
                  ? 'The lecture transcript is being summarized.'
                  : requestErrors.summary || 'Start and end a lecture session first, then open Lecture Summary to generate notes.'}</p>
              </Box>
            </Container>
          )}

          {activeView === 'summary' && lectureSummary && (
            <Container maxWidth="lg" sx={{ py: 2 }}>
              <Box className="content-section lecture-summary">
              <div className="summary-header">
                <h3>{lectureSummary.title || 'Lecture Summary'}</h3>
                {lectureSummary.generationNotice && <p className="study-source-note">{lectureSummary.generationNotice}</p>}
                <div className="lecture-meta">
                  <span className="lecture-title">{lectureSummary.lectureTitle || 'Generated from your lecture'}</span>
                  <div className="meta-details">
                    <span className="lecture-date">{lectureSummary.date ? new Date(lectureSummary.date).toLocaleDateString() : ''}</span>
                    <span className="lecture-duration">⏱️ {lectureSummary.duration || ''}</span>
                    <span className="lecture-instructor">👤 {lectureSummary.instructor || ''}</span>
                  </div>
                </div>
                <button type="button" className="study-notes-download" onClick={downloadStudyNotes}>Download Notes (.txt)</button>
              </div>

              <div className="summary-content">
                {(lectureSummary.sections || []).map((section, index) => (
                  <div key={index} className="summary-section">
                    <div className="section-header">
                      <h4>{section.title}</h4>
                      <span className="section-duration">{section.duration || ''}</span>
                    </div>

                    <div className="section-content">
                      {(section.keyPoints || []).length > 0 && <div className="key-points">
                        <h5>Key Points:</h5>
                        <ul>
                          {(section.keyPoints || []).map((point, i) => (
                            <li key={i}>{point}</li>
                          ))}
                        </ul>
                      </div>}

                      {section.concepts?.length > 0 && (
                        <div className="concepts">
                          <h5>Key Concepts:</h5>
                          {section.concepts.map((concept, i) => (
                            <div key={i} className="concept-item">
                              <strong>{concept.term}:</strong>
                              <span>{concept.definition}</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {section.examples?.length > 0 && (
                        <div className="examples">
                          <h5>Examples:</h5>
                          <ul>
                            {section.examples.map((example, i) => (
                              <li key={i}>{example}</li>
                            ))}
                          </ul>
                        </div>
                      )}

                      {section.questions?.length > 0 && (
                        <div className="qa-section">
                          <h5>Questions & Answers:</h5>
                          {section.questions.map((qa, i) => (
                            <div key={i} className="qa-item">
                              <div className="question">
                                <strong>Q:</strong> {qa.question}
                              </div>
                              <div className="answer">
                                <strong>A:</strong> {qa.answer}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                ))}

                <div className="takeaways-section">
                  <h4>💡 Overall Takeaways</h4>
                  <ul className="takeaways-list">
                    {(lectureSummary.overallTakeaways || []).map((takeaway, index) => (
                      <li key={index}>{takeaway}</li>
                    ))}
                  </ul>
                </div>

                <div className="next-steps-section">
                  <h4>📋 Next Steps</h4>
                  <ul className="next-steps-list">
                    {(lectureSummary.nextSteps || []).map((step, index) => (
                      <li key={index}>{step}</li>
                    ))}
                  </ul>
                </div>
              </div>
              </Box>
            </Container>
          )}
          
          {activeView === 'plan' && (
            <Container maxWidth="lg" sx={{ py: 2 }}>
              <Box className="content-section study-plan">
              <div className="study-plan-header">
                <h3>{studyPlanData.title}</h3>
                <div className="lecture-info">
                  <span className="lecture-title">{studyPlanData.lectureTitle}</span>
                  <span className="lecture-date">{new Date(studyPlanData.date).toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</span>
                </div>
              </div>

              <div className="study-plan-content">
                <div className="recommendations-section">
                  <h4>📚 Recommended Topics to Revise</h4>
                  {studyPlanData.recommendations.map((rec, index) => (
                    <div key={index} className="recommendation-card">
                      <div className="recommendation-header">
                        <h5>{rec.topic}</h5>
                        <div className="recommendation-meta">
                          <span className={`priority-badge priority-${rec.priority.toLowerCase()}`}>
                            {rec.priority} Priority
                          </span>
                          <span className="time-estimate">⏱️ {rec.timeEstimate}</span>
                        </div>
                      </div>
                      
                      <div className="recommendation-content">
                        <div className="activities">
                          <strong>Activities:</strong>
                          <ul>
                            {rec.activities.map((activity, i) => (
                              <li key={i}>{activity}</li>
                            ))}
                          </ul>
                        </div>
                        
                        <div className="resources">
                          <strong>Resources:</strong>
                          <ul>
                            {rec.resources.map((resource, i) => (
                              <li key={i}>{resource}</li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="goals-section">
                  <h4>🎯 Weekly Goals</h4>
                  <ul className="goals-list">
                    {studyPlanData.weeklyGoals.map((goal, index) => (
                      <li key={index}>{goal}</li>
                    ))}
                  </ul>
                </div>

                <div className="schedule-section">
                  <h4>📅 Study Schedule</h4>
                  {studyPlanData.studySchedule.map((schedule, index) => (
                    <div key={index} className="schedule-item">
                      <strong>{schedule.day}:</strong>
                      <ul>
                        {schedule.tasks.map((task, i) => (
                          <li key={i}>{task}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
              </Box>
            </Container>
          )}
          
            {activeView === 'question' && (
              <Container maxWidth="md" sx={{ py: 2 }}>
                <Box className="content-section">
                  <QuestionAssistant />
                </Box>
              </Container>
            )}
            
            {activeView === 'engagement' && (
              <EngagementMonitor
                themeId={themeId}
                onThemeChange={handleThemeChange}
                user={user}
                onSessionReportUpdate={handleEngagementReportUpdate}
              />
            )}
            </ModalBody>
          </ModalContent>
        </Modal>
      </Box>
    </ThemeProvider>
  )
}

export default ActionButtons

