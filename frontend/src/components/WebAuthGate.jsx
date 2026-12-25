import { useEffect, useState } from 'react'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  BookOpen,
  Brain,
  Camera,
  CheckCircle2,
  GraduationCap,
  Lock,
  Radio,
  ShieldCheck,
  Sparkles,
  Timer,
  Users,
  Video,
} from 'lucide-react'
import ActionButtons from './ActionButtons'
import TeacherDashboard from './TeacherDashboard'
import {
  getCurrentAccount,
  loginAccount,
  logoutAccount,
  registerAccount,
} from '../services/api'
import './WebAuthGate.css'

const TOKEN_KEY = 'focuslearn-auth-token'

const SLIDES = [
  { id: 'overview', label: '1. Overview' },
  { id: 'modes', label: '2. Modes' },
  { id: 'whats-new', label: "3. What's New" },
  { id: 'developed-by', label: '4. Developed By' },
  { id: 'auth', label: '5. Login / Register' },
]

const WHATS_NEW_ITEMS = [
  {
    icon: Timer,
    title: '15-Second Smart Liveness Rule',
    description:
      'Automatically marks a student Absent if no face or head movement is detected for 15 continuous seconds, and instantly restores Present / Active upon movement.',
    accent: 'amber',
  },
  {
    icon: ShieldCheck,
    title: '100% AI-Driven Read-Only Signals',
    description:
      'Strict automatic detection for both Live Class Camera Signals (Face in frame, Head movement, Eye-open estimate) and Personal Study Session Signals (Concentrated, Engaged, Confused, Bored) with zero manual tampering.',
    accent: 'cyan',
  },
  {
    icon: Radio,
    title: 'Real-Time Live Classroom Sync',
    description:
      'Live webcam signals, PDF reading progress, video watch-time, and 15-second attendance status sync seamlessly between Student and Teacher views.',
    accent: 'emerald',
  },
  {
    icon: Sparkles,
    title: 'Dual-Engine AI Study Assistant',
    description:
      'Instant lecture summaries, targeted practice MCQs, and interactive Q&A powered by Gemini 2.5 Flash with automatic local Ollama (gemma4:e2b) fallback.',
    accent: 'violet',
  },
  {
    icon: BarChart3,
    title: 'Synchronized Student & Teacher Analytics',
    description:
      'Unified Student Reports (with CSV/JSON export) and Teacher Difficult-Topic charts automatically aligned with live class and study sessions.',
    accent: 'blue',
  },
  {
    icon: Lock,
    title: 'Faculty Passcode Security & Multi-Theme UI',
    description:
      'Protected faculty signup (FOCUSLEARN_FACULTY_PASSCODE), peer-to-peer unrecorded WebRTC rooms, and customizable Dark/Light themes.',
    accent: 'rose',
  },
]

const TEAM_MEMBERS = [
  {
    name: 'Hassan Abdullah',
    role: 'WebRTC Live Classroom Engine, Peer-to-Peer Video/Audio Rooms & Real-Time Socket Sync',
    initials: 'HA',
    accent: 'cyan',
  },
  {
    name: 'Abdul Manan',
    role: 'Backend API Development (Flask & SQLite), Authentication & Faculty Passcode Security',
    initials: 'AM',
    accent: 'violet',
  },
  {
    name: 'Hanzalah Ahmad Abbasi',
    role: 'AI Study Companion Integration (Gemini 2.5 Flash & Ollama Summaries, MCQs & Q&A)',
    initials: 'HB',
    accent: 'emerald',
  },
  {
    name: 'Umar Farooq',
    role: 'Frontend UI/UX Design, Synchronized Student & Teacher Analytics Dashboards & Report Exports',
    initials: 'UF',
    accent: 'blue',
  },
]

const TECH_STACK = [
  'React',
  'Vite',
  'Flask',
  'SQLite',
  'WebRTC',
  'MediaPipe',
  'DeepFace',
  'Gemini AI',
  'Ollama',
  'Recharts',
]

function WebAuthGate({ data }) {
  const [user, setUser] = useState(null)
  const [ready, setReady] = useState(false)
  const [mode, setMode] = useState('login')
  const [role, setRole] = useState('student')
  const [activeSlide, setActiveSlide] = useState(0)
  const [form, setForm] = useState({
    full_name: '',
    email: '',
    roll_number: '',
    password: '',
    faculty_code: '',
  })
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    let active = true
    const loadAccount = (expectedToken) => {
      getCurrentAccount()
        .then(({ user: account }) => {
          if (active && window.localStorage.getItem(TOKEN_KEY) === expectedToken) {
            setUser(account)
            setError('')
          }
        })
        .catch((requestError) => {
          if (!active || window.localStorage.getItem(TOKEN_KEY) !== expectedToken) return
          if (requestError.message.includes('Session expired') || requestError.message.includes('Authentication required')) {
            window.localStorage.removeItem(TOKEN_KEY)
            setUser(null)
            setError('')
            setMode('login')
            setReady(true)
          } else {
            setUser(null)
            setError(requestError.message)
          }
        })
        .finally(() => {
          if (active && window.localStorage.getItem(TOKEN_KEY) === expectedToken) setReady(true)
        })
    }

    const handleStorage = (event) => {
      if (event.key !== TOKEN_KEY) return
      if (!event.newValue) {
        setUser(null)
        setError('')
        setMode('login')
        setReady(true)
        return
      }

      setUser(null)
      setError('')
      setReady(false)
      loadAccount(event.newValue)
    }

    window.addEventListener('storage', handleStorage)
    const token = window.localStorage.getItem(TOKEN_KEY)
    if (token) loadAccount(token)
    else setReady(true)

    return () => {
      active = false
      window.removeEventListener('storage', handleStorage)
    }
  }, [])

  useEffect(() => {
    if (user || !ready) return undefined
    const handleKeyDown = (event) => {
      const tag = event.target?.tagName?.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return
      if (event.key === 'ArrowRight') {
        setActiveSlide((prev) => Math.min(SLIDES.length - 1, prev + 1))
      } else if (event.key === 'ArrowLeft') {
        setActiveSlide((prev) => Math.max(0, prev - 1))
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [user, ready])

  const updateForm = (event) => {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }))
  }

  const acceptSession = (session) => {
    window.localStorage.setItem(TOKEN_KEY, session.token)
    setUser(session.user)
    setError('')
  }

  const submit = async (event) => {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const session = mode === 'login'
        ? await loginAccount(form.email, form.password)
        : await registerAccount({ ...form, role })
      acceptSession(session)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setSubmitting(false)
    }
  }

  const signOut = async () => {
    try {
      await logoutAccount()
    } catch (requestError) {
      if (!requestError.message.includes('Session expired')) setError(requestError.message)
    } finally {
      window.localStorage.removeItem(TOKEN_KEY)
      setUser(null)
      setMode('login')
      setActiveSlide(4)
    }
  }

  const goToAuth = (targetMode) => {
    setMode(targetMode)
    setError('')
    setActiveSlide(4)
  }

  const nextSlide = () => setActiveSlide((prev) => Math.min(SLIDES.length - 1, prev + 1))
  const prevSlide = () => setActiveSlide((prev) => Math.max(0, prev - 1))

  if (!ready) {
    return (
      <main className="web-auth-screen">
        <div className="web-auth-card web-auth-checking">Checking your FocusLearn account…</div>
      </main>
    )
  }

  if (error && !user && window.localStorage.getItem(TOKEN_KEY)) {
    return (
      <main className="web-auth-screen">
        <section className="web-auth-card">
          <div className="web-auth-brand"><span>F</span><strong>FocusLearn</strong></div>
          <h1>Can’t reach your account</h1>
          <p>{error}</p>
          <button className="web-auth-submit" type="button" onClick={() => window.location.reload()}>Retry</button>
          <button className="web-auth-link" type="button" onClick={() => {
            window.localStorage.removeItem(TOKEN_KEY)
            setError('')
          }}>Sign in with another account</button>
        </section>
      </main>
    )
  }

  if (user?.role === 'teacher') return <TeacherDashboard user={user} onLogout={signOut} />
  if (user?.role === 'student') return <ActionButtons data={data} user={user} onLogout={signOut} />

  return (
    <div className="fl-onboarding-shell">
      <div className="fl-ambient-glow fl-glow-one" aria-hidden="true" />
      <div className="fl-ambient-glow fl-glow-two" aria-hidden="true" />

      {/* Fixed Top Navigation Bar */}
      <header className="fl-top-navbar">
        <div className="fl-nav-left">
          <button
            type="button"
            className={`fl-nav-auth-btn is-login ${activeSlide === 4 && mode === 'login' ? 'is-active' : ''}`}
            onClick={() => goToAuth('login')}
          >
            Login
          </button>
          <button
            type="button"
            className={`fl-nav-auth-btn is-register ${activeSlide === 4 && mode === 'register' ? 'is-active' : ''}`}
            onClick={() => goToAuth('register')}
          >
            Register
          </button>
        </div>

        <nav className="fl-step-tabs" aria-label="Onboarding steps">
          {SLIDES.map((slide, index) => (
            <button
              key={slide.id}
              type="button"
              className={`fl-step-tab ${activeSlide === index ? 'is-active' : ''} ${index < activeSlide ? 'is-visited' : ''}`}
              onClick={() => setActiveSlide(index)}
            >
              {slide.label}
            </button>
          ))}
        </nav>

        <button type="button" className="fl-brand-block" onClick={() => setActiveSlide(0)}>
          <span className="fl-brand-mark">F</span>
          <span className="fl-brand-copy">
            <strong>FocusLearn</strong>
            <small>AI-Powered Learning & Live Classroom Companion</small>
          </span>
        </button>
      </header>

      {/* Horizontal Left-Sliding Viewport */}
      <main className="fl-deck-viewport">
        <div
          className="fl-deck-track"
          style={{ transform: `translate3d(-${activeSlide * 20}%, 0, 0)` }}
        >
          {/* Slide 1 — Website Overview & Hero */}
          <section className="fl-slide" aria-hidden={activeSlide !== 0}>
            <div className="fl-slide-inner fl-hero-layout">
              <div className="fl-hero-copy">
                <div className="fl-eyebrow-pill">
                  <Sparkles size={13} />
                  <span>AI-POWERED LEARNING & LIVE CLASSROOM PLATFORM</span>
                </div>
                <h1 className="fl-hero-title">
                  FocusLearn <span>— AI-Powered Learning & Live Classroom Companion</span>
                </h1>
                <p className="fl-hero-description">
                  FocusLearn solves modern online learning challenges by uniting <strong>6-person WebRTC Live Classrooms</strong>,{' '}
                  <strong>MediaPipe Camera-Liveness Attendance</strong>, <strong>DeepFace Personal Study Engagement Tracking</strong>,{' '}
                  <strong>AI Study Tools (Gemini &amp; Ollama)</strong>, and <strong>Synchronized Student &amp; Teacher Reports</strong>{' '}
                  in one privacy-first workspace.
                </p>

                <div className="fl-hero-pillars">
                  <span><Video size={14} /> 6-Person WebRTC Rooms</span>
                  <span><Camera size={14} /> 15s Liveness Rule</span>
                  <span><Brain size={14} /> DeepFace + MediaPipe</span>
                  <span><BookOpen size={14} /> Gemini &amp; Ollama AI</span>
                </div>

                <div className="fl-slide-actions">
                  <button type="button" className="fl-btn-primary" onClick={nextSlide}>
                    Next <ArrowRight size={16} />
                  </button>
                  <button type="button" className="fl-btn-ghost" onClick={() => goToAuth('login')}>
                    Skip to Login
                  </button>
                </div>
              </div>

              <div className="fl-hero-preview" aria-label="FocusLearn workspace preview">
                <div className="fl-preview-topbar">
                  <div className="fl-preview-dots"><i /><i /><i /></div>
                  <span>FocusLearn · Live Intelligence Preview</span>
                  <b>LIVE</b>
                </div>

                <div className="fl-preview-metrics-grid">
                  <div className="fl-preview-stat is-green">
                    <small>PRIMARY STATE</small>
                    <strong>Concentrated</strong>
                    <span>DeepFace live signal</span>
                  </div>
                  <div className="fl-preview-stat is-cyan">
                    <small>CAMERA LIVENESS</small>
                    <strong>Face Detected</strong>
                    <span>MediaPipe · 15s rule</span>
                  </div>
                </div>

                <div className="fl-preview-bars">
                  <div className="fl-preview-bar-head">
                    <span>Session Engagement Signals</span>
                    <b>AUTOMATIC</b>
                  </div>
                  {[
                    { label: 'Concentrated', value: 78, color: '#34d399' },
                    { label: 'Engaged', value: 64, color: '#a78bfa' },
                    { label: 'Confused', value: 18, color: '#fbbf24' },
                    { label: 'Bored', value: 9, color: '#22d3ee' },
                  ].map((item) => (
                    <div className="fl-preview-bar-row" key={item.label}>
                      <div><span>{item.label}</span><b>{item.value}%</b></div>
                      <div className="fl-preview-track">
                        <span style={{ width: `${item.value}%`, background: item.color }} />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="fl-preview-footer">
                  <ShieldCheck size={14} />
                  <span>Peer-to-peer unrecorded video · Local browser landmarks · Synced reports</span>
                </div>
              </div>
            </div>
          </section>

          {/* Slide 2 — Two Intelligent Modes */}
          <section className="fl-slide" aria-hidden={activeSlide !== 1}>
            <div className="fl-slide-inner fl-centered-slide">
              <div className="fl-section-head">
                <div className="fl-eyebrow-pill"><Activity size={13} /> TWO INTELLIGENT MODES</div>
                <h2>Built for both Live Classrooms &amp; Personal Study</h2>
                <p>Switch seamlessly between collaborative teacher-led WebRTC classes and AI-assisted solo study sessions.</p>
              </div>

              <div className="fl-modes-grid">
                <article className="fl-mode-card is-classroom">
                  <div className="fl-mode-header">
                    <span className="fl-mode-icon"><Camera size={20} /></span>
                    <div>
                      <small>MODE 01 · CAMERA SIGNALS</small>
                      <h3>Live Classroom Mode</h3>
                    </div>
                    <span className="fl-mode-badge is-cyan">WebRTC + MediaPipe</span>
                  </div>
                  <p className="fl-mode-summary">
                    Real-time collaborative sessions for up to 6 participants with local browser face-landmark liveness monitoring and automatic attendance syncing.
                  </p>
                  <ul className="fl-mode-list">
                    <li><CheckCircle2 size={15} /> Peer-to-peer WebRTC video &amp; audio (never recorded)</li>
                    <li><CheckCircle2 size={15} /> Live PDF reader, video push &amp; question tasks</li>
                    <li><CheckCircle2 size={15} /> Read-only Camera Signals: Face in frame, Head movement &amp; Eye-open estimate</li>
                    <li><CheckCircle2 size={15} /> 15-second static/no-face rule linked to Teacher live monitoring table</li>
                  </ul>
                </article>

                <article className="fl-mode-card is-study">
                  <div className="fl-mode-header">
                    <span className="fl-mode-icon"><Brain size={20} /></span>
                    <div>
                      <small>MODE 02 · SESSION SIGNALS</small>
                      <h3>Personal Study Mode</h3>
                    </div>
                    <span className="fl-mode-badge is-violet">DeepFace + Gemini</span>
                  </div>
                  <p className="fl-mode-summary">
                    Smart-board lecture playback and local media learning powered by live facial emotion detection, AI summaries, and targeted practice.
                  </p>
                  <ul className="fl-mode-list">
                    <li><CheckCircle2 size={15} /> Smart-board lecture playback with synced voice transcript</li>
                    <li><CheckCircle2 size={15} /> Real-time AI emotion &amp; engagement bars (Concentrated, Engaged, Confused, Bored)</li>
                    <li><CheckCircle2 size={15} /> AI summaries, practice MCQs &amp; Gemini/Ollama Q&amp;A tutor</li>
                    <li><CheckCircle2 size={15} /> Synchronized Student Reports with CSV &amp; JSON export</li>
                  </ul>
                </article>
              </div>

              <div className="fl-slide-actions fl-actions-center">
                <button type="button" className="fl-btn-secondary" onClick={prevSlide}>
                  <ArrowLeft size={16} /> Back
                </button>
                <button type="button" className="fl-btn-primary" onClick={nextSlide}>
                  Next <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </section>

          {/* Slide 3 — What's New in FocusLearn */}
          <section className="fl-slide" aria-hidden={activeSlide !== 2}>
            <div className="fl-slide-inner fl-centered-slide">
              <div className="fl-section-head">
                <div className="fl-eyebrow-pill is-highlight">
                  <Sparkles size={13} /> NEW RELEASE • VERSION 2.0 HIGHLIGHTS
                </div>
                <h2>What&apos;s New in FocusLearn</h2>
                <p>Latest intelligence, security, and real-time synchronization upgrades built into this release.</p>
              </div>

              <div className="fl-whatsnew-grid">
                {WHATS_NEW_ITEMS.map((item) => {
                  const Icon = item.icon
                  return (
                    <article className={`fl-feature-card accent-${item.accent}`} key={item.title}>
                      <span className="fl-feature-icon"><Icon size={18} /></span>
                      <div>
                        <h3>{item.title}</h3>
                        <p>{item.description}</p>
                      </div>
                    </article>
                  )
                })}
              </div>

              <div className="fl-slide-actions fl-actions-center">
                <button type="button" className="fl-btn-secondary" onClick={prevSlide}>
                  <ArrowLeft size={16} /> Back
                </button>
                <button type="button" className="fl-btn-primary" onClick={nextSlide}>
                  Next <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </section>

          {/* Slide 4 — Developed By */}
          <section className="fl-slide" aria-hidden={activeSlide !== 3}>
            <div className="fl-slide-inner fl-centered-slide">
              <div className="fl-section-head fl-compact-head">
                <div className="fl-eyebrow-pill"><GraduationCap size={13} /> DEVELOPED BY</div>
                <h2>Project Credits, Team Roles &amp; Tech Stack</h2>
              </div>

              <div className="fl-credits-card">
                <div className="fl-credits-top">
                  <div className="fl-meta-item">
                    <small>UNIVERSITY</small>
                    <strong>NUTECH University, Islamabad</strong>
                  </div>
                  <div className="fl-meta-item">
                    <small>PROJECT SUPERVISOR</small>
                    <strong>Sir Naveed Yousaf</strong>
                  </div>
                </div>

                <div className="fl-lead-card">
                  <span className="fl-avatar is-lead">MH</span>
                  <div>
                    <div className="fl-lead-title">
                      <strong>Muhammad Haseeb</strong>
                      <span className="fl-role-tag">Lead Developer</span>
                      <span className="fl-roll-tag">Roll No: F25605109</span>
                    </div>
                    <p>System Architecture, Full-Stack Integration, AI Engagement &amp; Liveness Pipeline (DeepFace &amp; MediaPipe)</p>
                  </div>
                </div>

                <div className="fl-team-heading">
                  <Users size={14} />
                  <span>Team Members &amp; Assigned Contributions</span>
                </div>

                <div className="fl-team-grid">
                  {TEAM_MEMBERS.map((member) => (
                    <div className={`fl-team-card accent-${member.accent}`} key={member.name}>
                      <span className="fl-avatar">{member.initials}</span>
                      <div>
                        <strong>{member.name}</strong>
                        <p>{member.role}</p>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="fl-stack-strip">
                  <div className="fl-privacy-chip">
                    <ShieldCheck size={14} />
                    <span>Privacy-First · Local Landmarks · Unrecorded WebRTC</span>
                  </div>
                  <div className="fl-tech-badges">
                    {TECH_STACK.map((tech) => (
                      <span key={tech}>{tech}</span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="fl-slide-actions fl-actions-center">
                <button type="button" className="fl-btn-secondary" onClick={prevSlide}>
                  <ArrowLeft size={16} /> Back
                </button>
                <button type="button" className="fl-btn-primary" onClick={nextSlide}>
                  Next: Get Started <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </section>

          {/* Slide 5 — Login & Register Dashboard */}
          <section className="fl-slide fl-auth-slide" aria-hidden={activeSlide !== 4}>
            <div className="fl-slide-inner fl-auth-inner">
              <section className="web-auth-card">
                <div className="fl-auth-card-top">
                  <div className="web-auth-brand"><span>F</span><strong>FocusLearn</strong></div>
                  <button
                    type="button"
                    className="fl-back-overview-btn"
                    onClick={() => setActiveSlide(0)}
                  >
                    <ArrowLeft size={14} /> Back to Overview
                  </button>
                </div>
                <p className="web-auth-kicker">AI-POWERED LEARNING COMPANION</p>
                <h1>{mode === 'login' ? 'Welcome back' : 'Create your account'}</h1>
                <p className="web-auth-description">
                  Sign in to your learning workspace or register as a student or faculty member.
                </p>
                <div className="web-auth-tabs" role="tablist" aria-label="Account action">
                  <button
                    type="button"
                    className={mode === 'login' ? 'active' : ''}
                    onClick={() => { setMode('login'); setError('') }}
                  >
                    Sign in
                  </button>
                  <button
                    type="button"
                    className={mode === 'register' ? 'active' : ''}
                    onClick={() => { setMode('register'); setError('') }}
                  >
                    Register
                  </button>
                </div>
                <form onSubmit={submit}>
                  {mode === 'register' && (
                    <div className="fl-form-row">
                      <label>
                        Account type
                        <select value={role} onChange={(event) => setRole(event.target.value)}>
                          <option value="student">Student</option>
                          <option value="teacher">Teacher / Faculty</option>
                        </select>
                      </label>
                      <label>
                        Full name
                        <input name="full_name" value={form.full_name} onChange={updateForm} autoComplete="name" required maxLength={120} />
                      </label>
                    </div>
                  )}
                  <label>
                    {role === 'teacher' && mode === 'register' ? 'Faculty email' : 'University email'}
                    <input name="email" type="email" value={form.email} onChange={updateForm} autoComplete="email" required />
                  </label>
                  {mode === 'register' && role === 'student' && (
                    <label>
                      Roll number
                      <input name="roll_number" value={form.roll_number} onChange={updateForm} placeholder="e.g. F25605109" required maxLength={32} />
                    </label>
                  )}
                  {mode === 'register' && role === 'teacher' && (
                    <label>
                      Faculty passcode
                      <input name="faculty_code" type="password" value={form.faculty_code} onChange={updateForm} required autoComplete="off" />
                    </label>
                  )}
                  <label>
                    Password
                    <input name="password" type="password" value={form.password} onChange={updateForm} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} required minLength={8} />
                  </label>
                  {error && <div className="web-auth-error" role="alert">{error}</div>}
                  <button className="web-auth-submit" type="submit" disabled={submitting}>
                    {submitting ? 'Please wait…' : mode === 'login' ? 'Sign in to FocusLearn' : 'Create account'}
                  </button>
                </form>
                <p className="web-auth-footnote">
                  Camera and microphone access are requested only when you start a lecture session.
                </p>
              </section>
            </div>
          </section>
        </div>
      </main>

      {/* Bottom Step Dots */}
      <footer className="fl-bottom-dots" aria-label="Slide navigation dots">
        {SLIDES.map((slide, index) => (
          <button
            key={slide.id}
            type="button"
            className={`fl-dot ${activeSlide === index ? 'is-active' : ''}`}
            onClick={() => setActiveSlide(index)}
            aria-label={`Go to ${slide.label}`}
            aria-current={activeSlide === index ? 'step' : undefined}
          />
        ))}
      </footer>
    </div>
  )
}

export default WebAuthGate

