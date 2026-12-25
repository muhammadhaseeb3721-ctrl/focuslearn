import { useState, useEffect, useRef, useCallback } from 'react'
import {
  Box,
  Container,
  Typography,
  Button,
  Paper,
  CircularProgress,
  Alert,
} from '@mui/material'
import {
  Activity,
  BookOpen,
  Camera,
  CircleDot,
  Eye,
  EyeOff,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  Upload,
  Video,
} from 'lucide-react'
import ThemeCustomizer from './ThemeCustomizer'
// Lazy load API to prevent blocking on import
import './EngagementMonitor.css'

const ENGAGEMENT_STATES = [
  { key: 'concentrated', label: 'Concentrated', color: '#34d399', dotClass: 'score-dot-concentrated', barClass: 'score-concentrated' },
  { key: 'engaged', label: 'Engaged', color: '#a78bfa', dotClass: 'score-dot-engaged', barClass: 'score-engaged' },
  { key: 'confused', label: 'Confused', color: '#fbbf24', dotClass: 'score-dot-confused', barClass: 'score-confused' },
  { key: 'bored', label: 'Bored', color: '#22d3ee', dotClass: 'score-dot-bored', barClass: 'score-bored' },
]

const STATE_COLOR_MAP = ENGAGEMENT_STATES.reduce((map, item) => {
  map[item.key] = item.color
  return map
}, {})

const STATE_LABEL_MAP = ENGAGEMENT_STATES.reduce((map, item) => {
  map[item.key] = item.label
  return map
}, {})

const clampScore = (value) => {
  const num = Number(value)
  if (!Number.isFinite(num)) return 0
  return Math.max(0, Math.min(100, Math.round(num)))
}

const normalizeScores = (raw = {}) => ({
  concentrated: clampScore(raw.concentrated),
  engaged: clampScore(raw.engaged),
  confused: clampScore(raw.confused),
  bored: clampScore(raw.bored),
})

const getHighestState = (scores) => {
  const entries = ENGAGEMENT_STATES.map(({ key }) => [key, clampScore(scores?.[key])])
  entries.sort((first, second) => second[1] - first[1])
  return entries[0]?.[0] || 'concentrated'
}

const formatEmotionLabel = (emotion) => {
  const cleaned = String(emotion || '').trim()
  if (!cleaned) return 'Waiting…'
  return cleaned.charAt(0).toUpperCase() + cleaned.slice(1).toLowerCase()
}

const computeDominantEmotion = (history, fallback = 'Neutral') => {
  if (!Array.isArray(history) || !history.length) return formatEmotionLabel(fallback)
  const counts = {}
  history.forEach((sample) => {
    const key = String(sample?.emotion || '').trim().toLowerCase()
    if (!key) return
    counts[key] = (counts[key] || 0) + 1
  })
  const entries = Object.entries(counts)
  if (!entries.length) return formatEmotionLabel(fallback)
  entries.sort((first, second) => second[1] - first[1])
  return formatEmotionLabel(entries[0][0])
}

const computeAverageScores = (history, fallbackScores) => {
  if (!Array.isArray(history) || !history.length) return normalizeScores(fallbackScores)
  const totals = { concentrated: 0, engaged: 0, confused: 0, bored: 0 }
  history.forEach((sample) => {
    totals.concentrated += clampScore(sample?.scores?.concentrated)
    totals.engaged += clampScore(sample?.scores?.engaged)
    totals.confused += clampScore(sample?.scores?.confused)
    totals.bored += clampScore(sample?.scores?.bored)
  })
  return {
    concentrated: clampScore(totals.concentrated / history.length),
    engaged: clampScore(totals.engaged / history.length),
    confused: clampScore(totals.confused / history.length),
    bored: clampScore(totals.bored / history.length),
  }
}

const buildSyncedReport = ({ history, fallbackScores, fallbackEmotion, durationSeconds, lectureTitle, sessionId }) => {
  const avgScores = computeAverageScores(history, fallbackScores)
  const primaryState = getHighestState(avgScores)
  const dominantEmotion = computeDominantEmotion(history, fallbackEmotion)
  const safeDuration = Math.max(0, Math.round(Number(durationSeconds) || 0))
  const totalTime = safeDuration >= 60 ? `${Math.max(1, Math.round(safeDuration / 60))} min` : `${safeDuration} sec`
  const levelLabel = (value) => (value >= 60 ? 'High' : value >= 30 ? 'Medium' : 'Low')
  const recommendationMap = {
    concentrated: 'Strong concentration detected. Keep this study pace and review key takeaways.',
    engaged: 'High engagement detected. Examples and interactive concepts landed well.',
    confused: 'Elevated confusion signals detected. Revisit these timestamps and review the core formulas.',
    bored: 'Boredom signals increased. Try pausing to self-test or work through an example.',
  }

  const sections = []
  if (history.length > 0) {
    const chunkCount = Math.min(4, history.length)
    const chunkSize = Math.max(1, Math.ceil(history.length / chunkCount))
    for (let i = 0; i < history.length; i += chunkSize) {
      const chunk = history.slice(i, i + chunkSize)
      if (!chunk.length) continue
      const chunkScores = computeAverageScores(chunk, avgScores)
      const secPrimary = getHighestState(chunkScores)
      const secEmotion = computeDominantEmotion(chunk, dominantEmotion)
      const startSec = Number(chunk[0]?.elapsedSeconds) || 0
      const endSec = Number(chunk[chunk.length - 1]?.elapsedSeconds) || startSec
      const secDuration = Math.max(1, Math.round(endSec - startSec))
      const topic = chunk[0]?.topic || lectureTitle
      sections.push({
        title: `${topic} — Segment ${sections.length + 1}`,
        duration: secDuration < 60 ? `${secDuration} sec` : `${(secDuration / 60).toFixed(1)} min`,
        startTime: formatLectureTime(startSec),
        endTime: formatLectureTime(endSec),
        primaryState: secPrimary,
        dominantEmotion: secEmotion,
        metrics: {
          ...chunkScores,
          focus: chunkScores.concentrated,
          engagement: chunkScores.engaged,
          confusion: chunkScores.confused,
        },
        analysis: {
          primaryState: STATE_LABEL_MAP[secPrimary],
          dominantEmotion: secEmotion,
          focusLevel: levelLabel(chunkScores.concentrated),
          confusionLevel: levelLabel(chunkScores.confused),
          recommendation: recommendationMap[secPrimary],
        },
        highlights: [
          `Primary state: ${STATE_LABEL_MAP[secPrimary]} (${chunkScores[secPrimary]}%)`,
          `Dominant emotion: ${secEmotion}`,
          `Concentrated ${chunkScores.concentrated}% · Engaged ${chunkScores.engaged}% · Confused ${chunkScores.confused}% · Bored ${chunkScores.bored}%`,
        ],
      })
    }
  } else {
    sections.push({
      title: lectureTitle || 'Current Lecture Session',
      duration: totalTime,
      startTime: '00:00',
      endTime: formatLectureTime(safeDuration),
      primaryState,
      dominantEmotion,
      metrics: {
        ...avgScores,
        focus: avgScores.concentrated,
        engagement: avgScores.engaged,
        confusion: avgScores.confused,
      },
      analysis: {
        primaryState: STATE_LABEL_MAP[primaryState],
        dominantEmotion,
        focusLevel: levelLabel(avgScores.concentrated),
        confusionLevel: levelLabel(avgScores.confused),
        recommendation: recommendationMap[primaryState],
      },
      highlights: [
        `Primary state: ${STATE_LABEL_MAP[primaryState]} (${avgScores[primaryState]}%)`,
        `Dominant emotion: ${dominantEmotion}`,
      ],
    })
  }

  return {
    sessionId,
    title: 'Your Learning Report',
    lectureTitle: lectureTitle || 'Live Lecture',
    date: new Date().toISOString().slice(0, 10),
    source: 'ai-session',
    primaryState,
    dominantEmotion,
    engagementScores: avgScores,
    dataPoints: history.length,
    overallStats: {
      concentrated: avgScores.concentrated,
      engaged: avgScores.engaged,
      confused: avgScores.confused,
      bored: avgScores.bored,
      averageFocus: avgScores.concentrated,
      averageEngagement: avgScores.engaged,
      averageConfusion: avgScores.confused,
      averageBored: avgScores.bored,
      primaryState: STATE_LABEL_MAP[primaryState],
      dominantEmotion,
      totalTime,
    },
    sections,
    insights: [
      {
        type: primaryState === 'concentrated' || primaryState === 'engaged' ? 'strength' : 'improvement',
        title: `Primary State: ${STATE_LABEL_MAP[primaryState]}`,
        description: `AI-detected dominant emotion was ${dominantEmotion}. Synchronized averages — Concentrated: ${avgScores.concentrated}%, Engaged: ${avgScores.engaged}%, Confused: ${avgScores.confused}%, Bored: ${avgScores.bored}%.`,
      },
      {
        type: avgScores.confused >= 30 ? 'improvement' : 'recommendation',
        title: 'AI Engagement Summary',
        description: recommendationMap[primaryState],
      },
    ],
    timeDistribution: {
      concentrated: avgScores.concentrated,
      engaged: avgScores.engaged,
      confused: avgScores.confused,
      bored: avgScores.bored,
    },
  }
}

export const LATEST_ENGAGEMENT_REPORT_KEY = 'focuslearn-latest-engagement-report'

const DEMO_CHAPTERS = [
  { id: 'foundations', label: 'Intro to ML', startLine: 0, concept: 'Learn patterns from examples', formula: 'data → model → prediction' },
  { id: 'supervised', label: 'Supervised Learning', startLine: 2, concept: 'Pair inputs with known answers', formula: 'features (x) → target (y)' },
  { id: 'linear', label: 'Linear Regression', startLine: 3, concept: 'Combine weighted features', formula: 'ŷ = wx + b' },
  { id: 'training', label: 'Model Training', startLine: 4, concept: 'Reduce prediction error', formula: 'w ← w − α∇L' },
]

const DEMO_TRANSCRIPT = [
  { chapterId: 'foundations', timestamp: '00:00', duration: 7, text: 'Machine learning teaches a computer to recognize patterns from examples instead of following a fixed list of rules.' },
  { chapterId: 'foundations', timestamp: '00:07', duration: 8, text: 'We begin with data, choose a model, and compare its predictions with answers we already know.' },
  { chapterId: 'supervised', timestamp: '00:15', duration: 7, text: 'In supervised learning, each example pairs input features with a target label or value.' },
  { chapterId: 'linear', timestamp: '00:22', duration: 9, text: 'A linear model predicts an output by multiplying each feature by a weight, then adding a bias.' },
  { chapterId: 'training', timestamp: '00:31', duration: 8, text: 'Training adjusts those weights to make prediction error smaller across the training examples.' },
  { chapterId: 'training', timestamp: '00:39', duration: 9, text: 'The key idea is generalization: a useful model performs well on new examples, not only the ones it has seen.' },
]

const DEMO_LECTURE_DURATION = DEMO_TRANSCRIPT.reduce((total, line) => total + line.duration, 0)
const formatLectureTime = (seconds) => {
  const safeSeconds = Math.max(0, Math.floor(seconds))
  return `${Math.floor(safeSeconds / 60).toString().padStart(2, '0')}:${(safeSeconds % 60).toString().padStart(2, '0')}`
}

const EngagementMonitor = ({ themeId, onThemeChange, user, onSessionReportUpdate }) => {
  // Use React.lazy pattern to ensure component doesn't block
  const [isRecording, setIsRecording] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState(null)
  const [recordingTime, setRecordingTime] = useState(0)
  const [engagementData, setEngagementData] = useState(null)
  const [engagementScores, setEngagementScores] = useState({
    concentrated: 0,
    engaged: 0,
    confused: 0,
    bored: 0,
  })
  const [primaryState, setPrimaryState] = useState('')
  const [dominantEmotion, setDominantEmotion] = useState('')
  const [isCameraVisible, setIsCameraVisible] = useState(true)
  const [localLecture, setLocalLecture] = useState(null)
  const [isLecturePlaying, setIsLecturePlaying] = useState(false)
  const [lectureSeconds, setLectureSeconds] = useState(0)
  const [activeChapterId, setActiveChapterId] = useState(DEMO_CHAPTERS[0].id)
  const [activeTranscriptLine, setActiveTranscriptLine] = useState(0)
  const [lectureError, setLectureError] = useState('')
  
  // Ensure we're in browser environment
  const [mounted, setMounted] = useState(false)
  const activeChapter = DEMO_CHAPTERS.find((chapter) => chapter.id === activeChapterId) || DEMO_CHAPTERS[0]
  
  useEffect(() => {
    // Mark as mounted after first render
    setMounted(true)
  }, [])

  const videoRef = useRef(null)
  const analysisVideoRef = useRef(null)
  const analysisCanvasRef = useRef(null)
  const streamRef = useRef(null)
  const audioStreamRef = useRef(null)
  const mediaRecorderRef = useRef(null)
  const audioChunksRef = useRef([])
  const sessionIdRef = useRef(null)
  const timeIntervalRef = useRef(null)
  const frameIntervalRef = useRef(null)
  const frameInFlightRef = useRef(false)
  const recordingStartMsRef = useRef(0)
  const engagementHistoryRef = useRef([])
  const flaggedMomentsRef = useRef([])
  const lastFlaggedAtRef = useRef(0)
  const latestScoresRef = useRef({ concentrated: 0, engaged: 0, confused: 0, bored: 0 })
  const latestEmotionRef = useRef('')
  const localLectureRef = useRef(null)
  const localMediaUrlRef = useRef(null)
  const localLectureInputRef = useRef(null)
  const transcriptLineRefs = useRef({})
  const speechRunIdRef = useRef(0)
  const isSeekingLectureRef = useRef(false)
  const activeChapterRef = useRef(activeChapter)
  const onSessionReportUpdateRef = useRef(onSessionReportUpdate)
  const frameErrorLoggedRef = useRef(false)

  activeChapterRef.current = activeChapter
  localLectureRef.current = localLecture
  onSessionReportUpdateRef.current = onSessionReportUpdate

  const publishSyncedReport = useCallback((report) => {
    try {
      window.localStorage.setItem(LATEST_ENGAGEMENT_REPORT_KEY, JSON.stringify(report))
    } catch {
      // Ignore storage quota errors
    }
    if (typeof onSessionReportUpdateRef.current === 'function') {
      onSessionReportUpdateRef.current(report)
    }
  }, [])

  const persistSessionReport = useCallback(async (api, sessionData, sessionId, fallbackReport) => {
    const serverAvg = sessionData?.avgScores || sessionData?.engagementData?.summary_statistics?.avg_scores
    const hasServerScores = serverAvg && ENGAGEMENT_STATES.some(({ key }) => Number(serverAvg[key]) > 0)
    const synchronizedScores = hasServerScores
      ? normalizeScores(serverAvg)
      : fallbackReport.engagementScores
    const synchronizedPrimaryState = hasServerScores
      ? getHighestState(synchronizedScores)
      : fallbackReport.primaryState
    const synchronizedEmotion = sessionData?.dominantEmotion
      || sessionData?.engagementData?.summary_statistics?.dominant_emotion
      || fallbackReport.dominantEmotion

    const syncedReport = {
      ...fallbackReport,
      sessionId,
      engagementScores: synchronizedScores,
      primaryState: synchronizedPrimaryState,
      dominantEmotion: formatEmotionLabel(synchronizedEmotion),
      overallStats: {
        ...fallbackReport.overallStats,
        concentrated: synchronizedScores.concentrated,
        engaged: synchronizedScores.engaged,
        confused: synchronizedScores.confused,
        bored: synchronizedScores.bored,
        averageFocus: synchronizedScores.concentrated,
        averageEngagement: synchronizedScores.engaged,
        averageConfusion: synchronizedScores.confused,
        averageBored: synchronizedScores.bored,
        primaryState: STATE_LABEL_MAP[synchronizedPrimaryState],
        dominantEmotion: formatEmotionLabel(synchronizedEmotion),
      },
      timeDistribution: {
        concentrated: synchronizedScores.concentrated,
        engaged: synchronizedScores.engaged,
        confused: synchronizedScores.confused,
        bored: synchronizedScores.bored,
      },
    }
    publishSyncedReport(syncedReport)

    if (user?.role !== 'student' || !sessionId) return
    const transcript = Array.isArray(sessionData?.transcript) && sessionData.transcript.length
      ? sessionData.transcript.map((line) => line.text || line.transcript || '').filter(Boolean).join('\n')
      : localLectureRef.current
        ? 'No transcript was available for the selected local media.'
        : DEMO_TRANSCRIPT.map((line) => `[${line.timestamp}] ${line.text}`).join('\n')
    try {
      await api.saveStudentReport({
        session_id: sessionId,
        focus_pct: synchronizedScores.concentrated,
        confused_moments: flaggedMomentsRef.current.length,
        quiz_score: 0,
        concentrated_pct: synchronizedScores.concentrated,
        engaged_pct: synchronizedScores.engaged,
        confused_pct: synchronizedScores.confused,
        bored_pct: synchronizedScores.bored,
        primary_state: synchronizedPrimaryState,
        dominant_emotion: synchronizedEmotion,
        engagement_summary: syncedReport,
        weak_topics: [],
        flagged_timestamps: flaggedMomentsRef.current,
        notes: `AI engagement summary — Primary State: ${STATE_LABEL_MAP[synchronizedPrimaryState]}, Dominant Emotion: ${formatEmotionLabel(synchronizedEmotion)}, Concentrated: ${synchronizedScores.concentrated}%, Engaged: ${synchronizedScores.engaged}%, Confused: ${synchronizedScores.confused}%, Bored: ${synchronizedScores.bored}%.`,
        transcript,
      })
    } catch (saveError) {
      if (!String(saveError?.message || '').toLowerCase().includes('already been saved')) {
        throw saveError
      }
    }
  }, [publishSyncedReport, user])

  useEffect(() => {
    const video = videoRef.current
    const stream = streamRef.current
    if (!isRecording || !isCameraVisible || !video || !stream) return undefined

    video.srcObject = stream
    const playRequest = video.play()
    if (playRequest && typeof playRequest.catch === 'function') {
      playRequest.catch(() => {
        if (isRecording && isCameraVisible) {
          setError('Camera is active, but the preview could not start. Try showing the camera again.')
        }
      })
    }

    return () => {
      video.pause()
      if (video.srcObject === stream) video.srcObject = null
    }
  }, [isRecording, isCameraVisible])

  useEffect(() => {
    const analysisVideo = analysisVideoRef.current
    const stream = streamRef.current
    if (!isRecording || !analysisVideo || !stream) return undefined

    analysisVideo.srcObject = stream
    const playPromise = analysisVideo.play()
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {})
    }

    const analyzeCurrentFrame = async () => {
      if (frameInFlightRef.current) return
      const activeSessionId = sessionIdRef.current || window.localStorage.getItem('currentSessionId')
      if (!activeSessionId || !analysisVideo.videoWidth || !analysisVideo.videoHeight) return

      const canvas = analysisCanvasRef.current || document.createElement('canvas')
      analysisCanvasRef.current = canvas
      const targetWidth = 320
      const scale = Math.min(1, targetWidth / analysisVideo.videoWidth)
      canvas.width = Math.max(160, Math.round(analysisVideo.videoWidth * scale))
      canvas.height = Math.max(120, Math.round(analysisVideo.videoHeight * scale))

      const ctx = canvas.getContext('2d')
      if (!ctx) return
      ctx.drawImage(analysisVideo, 0, 0, canvas.width, canvas.height)

      const frameBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.72))
      if (!frameBlob) return

      frameInFlightRef.current = true
      try {
        const apiModule = await import('../services/api')
        const api = apiModule.default || apiModule
        const result = await api.analyzeFrame(frameBlob, activeSessionId)
        if (!result?.success || !result?.scores) return

        const nextScores = normalizeScores(result.scores)
        const nextPrimary = STATE_LABEL_MAP[result.primaryState || result.state]
          ? (result.primaryState || result.state)
          : getHighestState(nextScores)
        const nextEmotion = formatEmotionLabel(result.dominantEmotion || result.emotion || 'neutral')
        const elapsedSeconds = Math.max(0, Math.round((Date.now() - recordingStartMsRef.current) / 1000))
        const currentTopic = activeChapterRef.current?.label || 'Lecture'

        latestScoresRef.current = nextScores
        latestEmotionRef.current = nextEmotion
        setEngagementScores(nextScores)
        setPrimaryState(nextPrimary)
        setDominantEmotion(nextEmotion)

        engagementHistoryRef.current.push({
          elapsedSeconds,
          timestamp: new Date().toISOString(),
          scores: nextScores,
          primaryState: nextPrimary,
          emotion: nextEmotion,
          topic: currentTopic,
        })

        if ((nextPrimary === 'confused' || nextScores.confused >= 60) && elapsedSeconds - lastFlaggedAtRef.current >= 10) {
          lastFlaggedAtRef.current = elapsedSeconds
          flaggedMomentsRef.current.push({
            timestamp: formatLectureTime(elapsedSeconds),
            elapsedSeconds,
            state: 'Confused',
            topic: currentTopic,
            score: nextScores.confused,
          })
        }

        publishSyncedReport(buildSyncedReport({
          history: engagementHistoryRef.current,
          fallbackScores: nextScores,
          fallbackEmotion: nextEmotion,
          durationSeconds: elapsedSeconds,
          lectureTitle: localLectureRef.current?.name || 'Machine Learning Fundamentals — Lecture 01',
          sessionId: activeSessionId,
        }))
      } catch (frameError) {
        if (!frameErrorLoggedRef.current) {
          frameErrorLoggedRef.current = true
          console.warn('Live AI frame analysis warning:', frameError?.message || frameError)
        }
        // Keep the latest AI reading if a single frame request fails or times out
      } finally {
        frameInFlightRef.current = false
      }
    }

    frameIntervalRef.current = window.setInterval(analyzeCurrentFrame, 1500)
    const initialKick = window.setTimeout(analyzeCurrentFrame, 600)

    return () => {
      window.clearTimeout(initialKick)
      if (frameIntervalRef.current) {
        window.clearInterval(frameIntervalRef.current)
        frameIntervalRef.current = null
      }
      frameInFlightRef.current = false
      analysisVideo.pause()
      if (analysisVideo.srcObject === stream) analysisVideo.srcObject = null
    }
  }, [isRecording, publishSyncedReport])

  useEffect(() => {
    const line = transcriptLineRefs.current[activeTranscriptLine]
    if (line && typeof line.scrollIntoView === 'function') {
      line.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [activeTranscriptLine])

  const stopRecording = useCallback(async () => {
    try {
      // Stop timers
      if (timeIntervalRef.current) {
        clearInterval(timeIntervalRef.current)
        timeIntervalRef.current = null
      }
      if (frameIntervalRef.current) {
        clearInterval(frameIntervalRef.current)
        frameIntervalRef.current = null
      }
      frameInFlightRef.current = false

      // Stop camera stream
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
        streamRef.current = null
      }

      if (videoRef.current) {
        videoRef.current.srcObject = null
      }
      if (analysisVideoRef.current) {
        analysisVideoRef.current.srcObject = null
      }

      // Stop audio recording and create blob
      const createAudioBlob = () => {
        return new Promise((resolve) => {
          if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
            // Set up handler before stopping
            const handleStop = () => {
              if (audioChunksRef.current.length > 0) {
                const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm;codecs=opus' })
                audioChunksRef.current = []
                resolve(audioBlob)
              } else {
                resolve(null)
              }
            }
            
            mediaRecorderRef.current.onstop = handleStop
            mediaRecorderRef.current.stop()
            
            // Fallback: if onstop doesn't fire, wait a bit and resolve
            setTimeout(() => {
              if (audioChunksRef.current.length > 0) {
                const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm;codecs=opus' })
                audioChunksRef.current = []
                resolve(audioBlob)
              }
            }, 1000)
          } else {
            resolve(null)
          }
        })
      }
      
      // Stop audio stream
      if (audioStreamRef.current) {
        audioStreamRef.current.getTracks().forEach((track) => track.stop())
        audioStreamRef.current = null
      }

      setIsRecording(false)

      const durationSeconds = recordingStartMsRef.current
        ? Math.max(0, Math.round((Date.now() - recordingStartMsRef.current) / 1000))
        : recordingTime
      const fallbackReport = buildSyncedReport({
        history: engagementHistoryRef.current,
        fallbackScores: latestScoresRef.current,
        fallbackEmotion: latestEmotionRef.current || 'Neutral',
        durationSeconds,
        lectureTitle: localLectureRef.current?.name || 'Machine Learning Fundamentals — Lecture 01',
        sessionId: sessionIdRef.current || localStorage.getItem('currentSessionId'),
      })
      publishSyncedReport(fallbackReport)

      // Create audio blob and send to backend
      setIsLoading(true)
      createAudioBlob().then((audioBlob) => {
        // Call backend API to stop recording and send audio
        import('../services/api').then((apiModule) => {
          const api = apiModule.default || apiModule
          // Try multiple sources for session ID
          let sessionId = sessionIdRef.current
          if (!sessionId) {
            sessionId = localStorage.getItem('currentSessionId')
          }
          
          if (sessionId) {
            api.stopEngagementSession(
              sessionId,
              audioBlob,
              localLectureRef.current ? null : DEMO_TRANSCRIPT,
              flaggedMomentsRef.current,
            )
              .then((data) => {
                setEngagementData(data)
                return persistSessionReport(api, data, sessionId, fallbackReport)
              })
              .then(() => {
                setIsLoading(false)
              })
              .catch((apiError) => {
                setIsLoading(false)
                // Check if it's a session not found error
                if (apiError.message && apiError.message.includes('Session not found')) {
                  setError('Session expired. The audio was recorded but may not be processed. Please try starting a new recording.')
                } else {
                  setError(`Failed to process or save this session: ${apiError.message || apiError}`)
                }
              })
          } else {
            setIsLoading(false)
            
            // Try to start a session now and then stop it
            api.startEngagementSession('Live Lecture')
              .then((response) => {
                if (!response) return
                
                const newSessionId = response.sessionId || response.session_id
                if (newSessionId) {
                  return api.stopEngagementSession(
                    newSessionId,
                    audioBlob,
                    localLectureRef.current ? null : DEMO_TRANSCRIPT,
                    flaggedMomentsRef.current,
                  ).then((data) => ({ data, newSessionId }))
                } else {
                  throw new Error('No session ID in response')
                }
              })
              .then(async (result) => {
                if (!result) return
                setEngagementData(result.data)
                await persistSessionReport(api, result.data, result.newSessionId, fallbackReport)
                setIsLoading(false)
              })
              .catch((recoveryError) => {
                setIsLoading(false)
                setError(`Failed to process or save this session: ${recoveryError.message || recoveryError}`)
              })
          }
        }).catch((err) => {
          setIsLoading(false)
          setError(`Could not load the session service: ${err.message || err}`)
        })
      }).catch(() => {
        setIsLoading(false)
        setError('Failed to create audio file')
      })
    } catch (err) {
      setError('Error stopping recording. Please try again.')
    }
  }, [persistSessionReport, publishSyncedReport, recordingTime])

  useEffect(() => {
    return () => {
      // Cleanup on unmount - only clean up resources, don't call async functions
      if (timeIntervalRef.current) {
        clearInterval(timeIntervalRef.current)
      }
      if (frameIntervalRef.current) {
        clearInterval(frameIntervalRef.current)
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop())
      }
      if (audioStreamRef.current) {
        audioStreamRef.current.getTracks().forEach((track) => track.stop())
      }
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop()
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null
      }
      if (analysisVideoRef.current) {
        analysisVideoRef.current.srcObject = null
      }
      speechRunIdRef.current += 1
      if (typeof window !== 'undefined' && window.speechSynthesis) {
        window.speechSynthesis.cancel()
      }
      if (localMediaUrlRef.current) {
        URL.revokeObjectURL(localMediaUrlRef.current)
        localMediaUrlRef.current = null
      }
    }
  }, [])

  const startRecording = async () => {
    try {
      setIsLoading(true)
      setError(null)
      sessionIdRef.current = null
      frameErrorLoggedRef.current = false
      localStorage.removeItem('currentSessionId')
      engagementHistoryRef.current = []
      flaggedMomentsRef.current = []
      lastFlaggedAtRef.current = -10
      const resetScores = { concentrated: 0, engaged: 0, confused: 0, bored: 0 }
      latestScoresRef.current = resetScores
      latestEmotionRef.current = ''
      setEngagementScores(resetScores)
      setPrimaryState('')
      setDominantEmotion('')

      // Check if mediaDevices is available
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Camera API not available on this device')
      }

      // Request camera and audio access with iOS-compatible constraints
      const constraints = {
        video: {
          width: { ideal: 640, max: 1280 },
          height: { ideal: 480, max: 720 },
          facingMode: { ideal: 'user' },
        },
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          sampleRate: 44100,
        },
      }

      const stream = await navigator.mediaDevices.getUserMedia(constraints)
      
      // Separate audio and video tracks
      const videoTracks = stream.getVideoTracks()
      const audioTracks = stream.getAudioTracks()
      
      // Create video-only stream for display
      const videoStream = new MediaStream(videoTracks)
      audioStreamRef.current = new MediaStream(audioTracks)

      streamRef.current = videoStream

      // Start audio recording
      if (audioStreamRef.current && audioStreamRef.current.getAudioTracks().length > 0) {
        try {
          // Check if MediaRecorder is supported
          if (!window.MediaRecorder) {
            throw new Error('MediaRecorder API not supported')
          }
          
          // Try to find a supported mime type
          let mimeType = 'audio/webm;codecs=opus'
          if (!MediaRecorder.isTypeSupported(mimeType)) {
            mimeType = 'audio/webm'
            if (!MediaRecorder.isTypeSupported(mimeType)) {
              mimeType = '' // Use default
            }
          }
          
          const mediaRecorder = new MediaRecorder(audioStreamRef.current, mimeType ? { mimeType } : undefined)
          
          audioChunksRef.current = []
          
          mediaRecorder.ondataavailable = (event) => {
            if (event.data && event.data.size > 0) {
              audioChunksRef.current.push(event.data)
            }
          }
          
          mediaRecorder.onerror = () => {
            // Silently handle errors
          }
          
          mediaRecorder.start(1000) // Collect data every second
          mediaRecorderRef.current = mediaRecorder
        } catch (audioError) {
          setError(`Audio recording failed: ${audioError.message}`)
        }
      }

      setIsRecording(true)
      setIsLoading(false)
      setRecordingTime(0)
      recordingStartMsRef.current = Date.now()

      // Start timer
      timeIntervalRef.current = setInterval(() => {
        setRecordingTime((prev) => prev + 1)
      }, 1000)

      // Call backend API to start recording session
      import('../services/api').then((apiModule) => {
        const api = apiModule.default || apiModule
        // Try to start session directly - health check might fail due to timing
        // We'll catch errors and handle them gracefully
        api.startEngagementSession('Live Lecture')
          .then((response) => {
            const newSessionId = response.sessionId || response.session_id
            if (newSessionId) {
              sessionIdRef.current = newSessionId
              localStorage.setItem('currentSessionId', newSessionId)
              // Clear any previous errors
              setError(null)
            }
            // Silently handle missing session ID - recording will continue
          })
          .catch((apiError) => {
            // Silently handle backend connection errors - don't show to user
            // Recording will continue without backend connection
          })
      }).catch((err) => {
        // Silently handle API module load errors
      })
    } catch (err) {
      let errorMessage = 'Failed to start camera. Please try again.'
      
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        errorMessage = 'Camera access denied. Please allow camera access in Settings > FocusLearn > Camera.'
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        errorMessage = 'No camera found. Please connect a camera and try again.'
      } else if (err.name === 'NotReadableError' || err.name === 'TrackStartError') {
        errorMessage = 'Camera is already in use by another app. Please close other apps using the camera.'
      } else if (err.message && err.message.includes('not available')) {
        errorMessage = 'Camera API not available on this device.'
      } else {
        errorMessage = `Failed to start camera: ${err.message || err.name || 'Unknown error'}`
      }
      
      setError(errorMessage)
      setIsLoading(false)
      setIsRecording(false)
    }
  }

  const playLectureFromLine = (startIndex) => {
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) {
      setLectureError('Spoken lecture playback is not supported in this browser.')
      return
    }

    const speech = window.speechSynthesis
    const runId = speechRunIdRef.current + 1
    speechRunIdRef.current = runId
    speech.cancel()
    setLectureError('')
    setIsLecturePlaying(true)

    const speakLine = (lineIndex) => {
      if (runId !== speechRunIdRef.current) return
      if (lineIndex >= DEMO_TRANSCRIPT.length) {
        setLectureSeconds(DEMO_LECTURE_DURATION)
        setIsLecturePlaying(false)
        return
      }

      const line = DEMO_TRANSCRIPT[lineIndex]
      const lineStart = DEMO_TRANSCRIPT.slice(0, lineIndex).reduce((total, item) => total + item.duration, 0)
      const utterance = new window.SpeechSynthesisUtterance(line.text)
      const voices = speech.getVoices()
      utterance.voice = voices.find((voice) => voice.lang.toLowerCase().startsWith('en-us'))
        || voices.find((voice) => voice.lang.toLowerCase().startsWith('en'))
        || null
      utterance.lang = utterance.voice?.lang || 'en-US'
      utterance.rate = 0.95
      utterance.pitch = 1
      utterance.volume = 1
      utterance.onstart = () => {
        if (runId !== speechRunIdRef.current) return
        setActiveTranscriptLine(lineIndex)
        setActiveChapterId(line.chapterId)
        setLectureSeconds(lineStart)
      }
      utterance.onboundary = (event) => {
        if (runId !== speechRunIdRef.current || isSeekingLectureRef.current) return
        const progress = Math.min(1, (event.charIndex || 0) / line.text.length)
        setLectureSeconds(lineStart + progress * line.duration)
      }
      utterance.onend = () => {
        if (runId !== speechRunIdRef.current) return
        setLectureSeconds(lineStart + line.duration)
        speakLine(lineIndex + 1)
      }
      utterance.onerror = (event) => {
        if (runId !== speechRunIdRef.current || event.error === 'canceled' || event.error === 'interrupted') return
        setIsLecturePlaying(false)
        setLectureError('The spoken lecture could not be played. Try again or check your browser audio settings.')
      }
      speech.speak(utterance)
    }

    speakLine(Math.max(0, Math.min(startIndex, DEMO_TRANSCRIPT.length - 1)))
  }

  const toggleLecturePlayback = () => {
    if (localLecture) return
    const speech = window.speechSynthesis
    if (!speech) {
      playLectureFromLine(activeTranscriptLine)
      return
    }
    if (isLecturePlaying) {
      speech.pause()
      setIsLecturePlaying(false)
    } else if (speech.paused) {
      speech.resume()
      setIsLecturePlaying(true)
    } else {
      playLectureFromLine(lectureSeconds >= DEMO_LECTURE_DURATION ? 0 : activeTranscriptLine)
    }
  }

  const seekLectureTo = (seconds) => {
    let elapsed = 0
    let targetLine = DEMO_TRANSCRIPT.length - 1
    for (let index = 0; index < DEMO_TRANSCRIPT.length; index += 1) {
      if (seconds < elapsed + DEMO_TRANSCRIPT[index].duration || index === DEMO_TRANSCRIPT.length - 1) {
        targetLine = index
        break
      }
      elapsed += DEMO_TRANSCRIPT[index].duration
    }

    const shouldResume = isLecturePlaying
    setActiveTranscriptLine(targetLine)
    setActiveChapterId(DEMO_TRANSCRIPT[targetLine].chapterId)
    setLectureSeconds(elapsed)
    if (shouldResume) {
      playLectureFromLine(targetLine)
    } else {
      speechRunIdRef.current += 1
      window.speechSynthesis?.cancel()
      setIsLecturePlaying(false)
    }
  }

  const handleLocalLecture = (event) => {
    const file = event.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('video/') && !file.type.startsWith('audio/')) {
      setLectureError('Choose a video or audio lecture file.')
      event.target.value = ''
      return
    }

    const url = URL.createObjectURL(file)
    if (localMediaUrlRef.current) URL.revokeObjectURL(localMediaUrlRef.current)
    localMediaUrlRef.current = url
    setLocalLecture({ name: file.name, type: file.type, url })
    setLectureError('')
    speechRunIdRef.current += 1
    window.speechSynthesis?.cancel()
    setIsLecturePlaying(false)
    event.target.value = ''
  }

  const resetDemoLecture = () => {
    if (localMediaUrlRef.current) URL.revokeObjectURL(localMediaUrlRef.current)
    localMediaUrlRef.current = null
    speechRunIdRef.current += 1
    window.speechSynthesis?.cancel()
    setIsLecturePlaying(false)
    setLocalLecture(null)
    setActiveChapterId(DEMO_CHAPTERS[0].id)
    setActiveTranscriptLine(0)
    setLectureSeconds(0)
    setLectureError('')
  }

  const selectLectureChapter = (chapter) => {
    seekLectureTo(DEMO_TRANSCRIPT.slice(0, chapter.startLine).reduce((total, line) => total + line.duration, 0))
  }


  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60)
    const secs = seconds % 60
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`
  }

  // Early return if not mounted or not in browser (safety check)
  if (!mounted || typeof window === 'undefined') {
    return (
      <Box className="engagement-monitor-container">
        <Container maxWidth={false} className="engagement-monitor-inner">
          <div className="engagement-loading">
            <CircularProgress size={22} />
            <span>Preparing your session...</span>
          </div>
        </Container>
      </Box>
    )
  }

  return (
    <Box className={`engagement-monitor-container ${isRecording ? 'monitor-is-live' : ''}`}>
      <Container maxWidth={false} className="engagement-monitor-inner">
        <header className="engagement-heading">
          <div>
            <div className="engagement-eyebrow"><Activity size={14} /> FOCUSLEARN · SESSION MONITOR</div>
            <Typography variant="h4" className="engagement-title">Monitor your session engagement.</Typography>
            <p>AI engagement signals and facial emotions update automatically during your session.</p>
          </div>
          <div className="engagement-header-actions">
            <ThemeCustomizer themeId={themeId} onThemeChange={onThemeChange} compact />
            <div className={`engagement-status ${isRecording ? 'status-live' : 'status-ready'}`}>
              <span className="engagement-status-dot" />
              <span>{isRecording ? 'Monitoring live' : 'Ready to start'}</span>
              {isRecording && <time>{formatTime(recordingTime)}</time>}
            </div>
          </div>
        </header>

        {error && (
          <Alert severity="error" className="engagement-error" onClose={() => setError(null)}>
            {error}
          </Alert>
        )}

        <div className="engagement-toolbar">
          <div className="engagement-session-meta">
            <span className="session-meta-icon"><Camera size={19} /></span>
            <span>
              <strong>Personal session</strong>
              <small>{isRecording ? 'Live signals update as you go' : 'Start when you are ready to learn'}</small>
            </span>
          </div>
          <Button
            variant="contained"
            size="large"
            startIcon={isRecording ? <CircleDot size={17} /> : <Video size={17} />}
            onClick={isRecording ? stopRecording : startRecording}
            disabled={isLoading}
            className={isRecording ? 'stop-recording-button' : 'start-recording-button'}
          >
            {isLoading ? (
              <><CircularProgress size={17} className="engagement-spinner" /> Please wait...</>
            ) : isRecording ? 'End session' : 'Start monitoring'}
          </Button>
        </div>

        <div className="engagement-layout">
          <section className="lecture-column" aria-label="Lecture smart board and transcript">
            <Paper elevation={0} className="lecture-player-card">
              <div className="lecture-player-heading">
                <div className="lecture-player-title">
                  <span className="monitor-card-icon"><BookOpen size={17} /></span>
                  <span className="monitor-card-title">
                    <small>INTERACTIVE LECTURE</small>
                    <strong>{localLecture?.name || 'Machine Learning Fundamentals — Lecture 01'}</strong>
                  </span>
                </div>
                <div className="lecture-file-actions">
                  <label className="lecture-file-button">
                    <Upload size={14} />
                    <span>Load Local Lecture</span>
                    <input
                      ref={localLectureInputRef}
                      type="file"
                      accept="video/*,audio/*"
                      aria-label="Load local audio or video lecture"
                      onChange={handleLocalLecture}
                    />
                  </label>
                  {localLecture && (
                    <button className="lecture-demo-button" type="button" onClick={resetDemoLecture}>
                      Use demo
                    </button>
                  )}
                </div>
              </div>

              <div className={`smart-board ${isLecturePlaying ? 'board-speaking' : ''}`}>
                <div className="smart-board-topbar">
                  <span><i /> DIGITAL SMART-BOARD</span>
                  <span className={isLecturePlaying ? 'voice-status is-speaking' : 'voice-status'}>
                    <span /> {isLecturePlaying ? 'VOICE ON' : localLecture ? 'LOCAL MEDIA' : 'READY'}
                  </span>
                </div>

                {localLecture ? (
                  <div className="local-lecture-stage">
                    {localLecture.type.startsWith('video/') ? (
                      <video
                        className="local-lecture-video"
                        src={localLecture.url}
                        controls
                        playsInline
                        preload="metadata"
                        aria-label={`Local lecture video: ${localLecture.name}`}
                      />
                    ) : (
                      <div className="local-audio-player">
                        <span className="local-audio-icon"><BookOpen size={25} /></span>
                        <strong>{localLecture.name}</strong>
                        <p>Local audio lecture</p>
                        <audio src={localLecture.url} controls preload="metadata" aria-label={`Local lecture audio: ${localLecture.name}`} />
                      </div>
                    )}
                  </div>
                ) : (
                  <div key={activeChapter.id} className="board-lesson" aria-live="polite">
                    <span className="board-chapter-label">
                      CHAPTER {DEMO_CHAPTERS.findIndex((chapter) => chapter.id === activeChapter.id) + 1}
                      <i /> {activeChapter.label}
                    </span>
                    <h2>{activeChapter.concept}</h2>
                    <p className="board-explainer">
                      {activeChapter.id === 'foundations' && 'A model finds useful structure in examples, then applies what it learned to new data.'}
                      {activeChapter.id === 'supervised' && 'Each training example shows the model what went in and the answer it should learn to predict.'}
                      {activeChapter.id === 'linear' && 'A weight describes each feature’s influence; the bias shifts the final prediction.'}
                      {activeChapter.id === 'training' && 'Learning updates model weights to reduce error while preserving the ability to generalize.'}
                    </p>
                    <div className="board-formula-card">
                      <small>KEY FORMULA</small>
                      <strong>{activeChapter.formula}</strong>
                    </div>
                    <div className="board-concept-cards">
                      <div className="board-concept-card">
                        <small>CORE IDEA</small>
                        <strong>{activeChapter.concept}</strong>
                      </div>
                      <div className="board-concept-card">
                        <small>REMEMBER</small>
                        <strong>{activeChapter.id === 'training' ? 'Test on unseen examples' : 'Patterns come from data'}</strong>
                      </div>
                    </div>
                  </div>
                )}

                {localLecture ? (
                  <div className="local-playback-hint">Use the local media player controls to watch or listen.</div>
                ) : (
                  <div className="lecture-controls">
                    <button
                      className="lecture-play-button"
                      type="button"
                      onClick={toggleLecturePlayback}
                      aria-label={isLecturePlaying ? 'Pause lecture voice' : 'Play lecture voice'}
                    >
                      {isLecturePlaying ? <Pause size={17} /> : <Play size={17} />}
                    </button>
                    <div className="lecture-scrubber">
                      <div className="lecture-time-labels">
                        <span>{formatLectureTime(lectureSeconds)}</span>
                        <span>{formatLectureTime(DEMO_LECTURE_DURATION)}</span>
                      </div>
                      <input
                        type="range"
                        min="0"
                        max={DEMO_LECTURE_DURATION}
                        step="0.1"
                        value={Math.min(lectureSeconds, DEMO_LECTURE_DURATION)}
                        aria-label="Lecture playback position"
                        onPointerDown={() => { isSeekingLectureRef.current = true }}
                        onPointerUp={(event) => {
                          isSeekingLectureRef.current = false
                          seekLectureTo(Number(event.currentTarget.value))
                        }}
                        onPointerCancel={() => { isSeekingLectureRef.current = false }}
                        onKeyUp={(event) => seekLectureTo(Number(event.currentTarget.value))}
                        onChange={(event) => setLectureSeconds(Number(event.target.value))}
                      />
                    </div>
                  </div>
                )}

                <div className="lecture-chapters" aria-label="Lecture topic chapters">
                  {DEMO_CHAPTERS.map((chapter) => (
                    <button
                      key={chapter.id}
                      type="button"
                      className={chapter.id === activeChapterId ? 'chapter-pill is-active' : 'chapter-pill'}
                      disabled={Boolean(localLecture)}
                      onClick={() => selectLectureChapter(chapter)}
                    >
                      {chapter.label}
                    </button>
                  ))}
                </div>
              </div>

              {lectureError && <div className="lecture-error" role="alert">{lectureError}</div>}
            </Paper>

            <Paper elevation={0} className="transcript-card">
              <div className="transcript-heading">
                <div>
                  <small>CAPTIONS & NOTES</small>
                  <strong>Live Lecture Transcript</strong>
                </div>
                <span className={localLecture ? 'transcript-status transcript-unavailable' : 'transcript-status'}>
                  {localLecture ? 'TRANSCRIPT NOT AVAILABLE' : 'SYNCED TO VOICE'}
                </span>
              </div>
              {localLecture ? (
                <div className="transcript-empty">
                  Transcript generation is not available for local media. The built-in lecture transcript is synchronized to its spoken voice.
                </div>
              ) : (
                <div className="transcript-lines" aria-live="polite">
                  {DEMO_TRANSCRIPT.map((line, index) => (
                    <div
                      key={`${line.chapterId}-${line.timestamp}`}
                      ref={(element) => { transcriptLineRefs.current[index] = element }}
                      className={index === activeTranscriptLine ? 'transcript-line is-current' : 'transcript-line'}
                    >
                      <time>{line.timestamp}</time>
                      <p>{line.text}</p>
                    </div>
                  ))}
                </div>
              )}
            </Paper>
          </section>

          <aside className="monitor-sidebar" aria-label="Camera and engagement signals">
            <Paper elevation={0} className="camera-feed-container">
              <div className="monitor-card-heading">
                <span className="monitor-card-icon"><Camera size={17} /></span>
                <span className="monitor-card-title">
                  <small>SESSION CAMERA</small>
                  <strong>Camera preview</strong>
                </span>
                <span className={`camera-ready-label ${isRecording ? 'camera-live' : ''}`}>
                  {isRecording ? 'LIVE' : 'STANDBY'}
                </span>
              </div>

              <div className={`camera-stage ${isCameraVisible ? '' : 'camera-hidden'}`}>
                <video
                  ref={videoRef}
                  className="camera-video"
                  autoPlay
                  playsInline
                  muted
                  aria-label="Live session camera preview"
                  style={{
                    display: isRecording && isCameraVisible ? 'block' : 'none',
                    transform: 'scaleX(-1)',
                  }}
                />
                {(!isRecording || !isCameraVisible) && (
                  <div className="camera-placeholder">
                    <span className="camera-empty-orb"><Video size={24} /></span>
                    <strong>{isRecording ? 'Camera hidden' : 'Your preview appears here'}</strong>
                    <p>{isRecording ? 'Monitoring and microphone recording continue.' : 'Start monitoring to enable camera and microphone access.'}</p>
                  </div>
                )}
                {isRecording && (
                  <div className="recording-indicator">
                    <span className="recording-pulse" />
                    <span>REC <b>{formatTime(recordingTime)}</b></span>
                  </div>
                )}
              </div>
              <div className="camera-card-actions">
                <div className="camera-footer">
                  <ShieldCheck size={15} />
                  <span>Your browser releases camera and microphone access when the session ends.</span>
                </div>
                <button
                  className="camera-toggle-button"
                  type="button"
                  disabled={!isRecording}
                  onClick={() => setIsCameraVisible((visible) => !visible)}
                  aria-label={isCameraVisible ? 'Hide camera preview' : 'Show camera preview'}
                >
                  {isCameraVisible ? <EyeOff size={14} /> : <Eye size={14} />}
                  {isCameraVisible ? 'Hide Cam' : 'Show Cam'}
                </button>
              </div>
            </Paper>

            {isRecording ? (
              <Paper elevation={0} className="engagement-display" aria-label="Session engagement signals">
                <video
                  ref={analysisVideoRef}
                  autoPlay
                  muted
                  playsInline
                  aria-hidden="true"
                  style={{
                    position: 'fixed',
                    width: '1px',
                    height: '1px',
                    opacity: 0,
                    pointerEvents: 'none',
                    left: '-9999px',
                    top: '-9999px',
                  }}
                />
                <div className="monitor-panel-heading">
                  <span className="monitor-card-icon"><Activity size={17} /></span>
                  <span className="monitor-card-title">
                    <small>SESSION SIGNALS</small>
                    <strong>Current engagement</strong>
                  </span>
                  <span className="telemetry-source">
                    <span />
                    Simulated Preview
                  </span>
                </div>

                <div className="monitor-state-grid">
                  <div
                    className="monitor-state-tile"
                    style={{ '--state-color': STATE_COLOR_MAP[primaryState] || '#67e8f9' }}
                  >
                    <small>PRIMARY STATE</small>
                    <strong>{primaryState ? STATE_LABEL_MAP[primaryState] : 'Detecting…'}</strong>
                    <span>Current learning signal</span>
                  </div>
                  <div className="monitor-state-tile emotion-state-tile">
                    <small>DOMINANT EMOTION</small>
                    <strong>{dominantEmotion || 'Detecting…'}</strong>
                    <span>Latest session signal</span>
                  </div>
                </div>

                <div className="score-list-heading">
                  <strong>Engagement scores</strong>
                  <span>LIVE</span>
                </div>

                <div className="score-bars" aria-live="polite">
                  {ENGAGEMENT_STATES.map(({ key, label, color, dotClass, barClass }) => {
                    const value = clampScore(engagementScores[key])
                    return (
                      <div className="score-row" key={key}>
                        <div className="score-row-label">
                          <span>
                            <i className={dotClass} style={{ background: color }} />
                            {label}
                          </span>
                          <b>{value}%</b>
                        </div>
                        <div
                          className="score-bar-background"
                          role="progressbar"
                          aria-label={label}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={value}
                        >
                          <div
                            className={`score-bar-fill ${barClass}`}
                            style={{ width: `${value}%`, '--score-color': color }}
                          />
                        </div>
                      </div>
                    )
                  })}
                </div>

                <div className="engagement-live-note">
                  <Sparkles size={15} />
                  <span>Small check-ins can help you notice when a topic needs another look.</span>
                </div>
              </Paper>
            ) : (
              <Paper elevation={0} className="monitor-readiness-panel">
                <span className="readiness-orb"><Sparkles size={23} /></span>
                <h2 className="monitor-ready-title">
                  <span>YOUR SESSION IS READY</span>
                  <br />— Make room for focus.
                </h2>
                <p>Start monitoring when you are ready. Your live session signals and camera preview will appear here.</p>
                <div className="readiness-features">
                  <span><Camera size={15} /> Camera preview</span>
                  <span><Activity size={15} /> Live engagement scores</span>
                </div>
                <div className="readiness-note">
                  <ShieldCheck size={15} />
                  <span>Camera and microphone permissions are requested only after you start monitoring.</span>
                </div>
              </Paper>
            )}
          </aside>
        </div>
      </Container>
    </Box>
  )
}

export default EngagementMonitor

