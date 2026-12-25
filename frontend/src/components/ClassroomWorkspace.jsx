import { useCallback, useEffect, useRef, useState } from 'react'
import {
  Activity,
  Archive,
  BookOpen,
  Copy,
  FileText,
  LogOut,
  Mic,
  MicOff,
  Pencil,
  Radio,
  RotateCcw,
  Save,
  Send,
  Trash2,
  Upload,
  Video,
  VideoOff,
  X,
} from 'lucide-react'
import {
  createClassroomTask,
  createClassroom,
  deleteClassroomVideo,
  getClassroomAttendance,
  getClassroomCheckins,
  getClassroom,
  getClassroomLiveVideo,
  getClassroomParticipants,
  getClassroomResourceLink,
  getClassroomStatus,
  getClassroomSignals,
  getClassroomTasks,
  getClassrooms,
  joinClassroom,
  leaveClassroomLive,
  publishClassroomLiveVideo,
  reportClassroomVideoProgress,
  sendClassroomTelemetry,
  sendClassroomSignal,
  syncClassroomReport,
  setClassroomDemoMode,
  setClassroomArchived,
  setClassroomLive,
  submitClassroomTask,
  submitClassroomCheckin,
  updateClassroomReading,
  updateClassroomTitle,
  updateClassroomPresence,
  uploadClassroomResource,
} from '../services/api'
import FaceLivenessMonitor from './FaceLivenessMonitor'
import ClassroomPdfReader from './ClassroomPdfReader'
import './ClassroomWorkspace.css'

const formatDuration = (seconds = 0) => {
  const total = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`
}

const LIVE_CLASS_ACTIVITY_KEY = 'focuslearn-live-class-activity'

const clampPct = (value) => {
  const num = Number(value)
  if (!Number.isFinite(num)) return 0
  return Math.max(0, Math.min(100, Math.round(num)))
}

function CameraSignalsCard({ metrics }) {
  const cameraOn = Boolean(metrics?.camera_on ?? metrics?.cameraOn)
  const facePresent = Boolean(metrics?.face_present ?? metrics?.facePresent)
  const hasExplicitFacePct = Number.isFinite(Number(metrics?.face_in_frame_pct))
  const faceInFramePct = hasExplicitFacePct
    ? clampPct(metrics.face_in_frame_pct)
    : cameraOn && facePresent ? 100 : 0
  const movementScore = Number(metrics?.movement_score ?? metrics?.movementScore ?? 0)
  const headMovementPct = Number.isFinite(Number(metrics?.head_movement_pct))
    ? clampPct(metrics.head_movement_pct)
    : facePresent ? clampPct(movementScore * 100) : 0
  const eyesClosedSeconds = Number(metrics?.eyes_closed_seconds ?? metrics?.eyesClosedSeconds ?? 0)
  const eyeOpenPct = Number.isFinite(Number(metrics?.eye_open_pct))
    ? clampPct(metrics.eye_open_pct)
    : facePresent ? clampPct(100 - Math.min(5, eyesClosedSeconds) * 20) : 0

  const faceDetail = !cameraOn
    ? 'Camera is off'
    : facePresent ? 'Face detected' : 'No face detected'

  const rows = [
    { label: 'Face in frame', value: faceInFramePct, detail: faceDetail },
    { label: 'Head movement signal', value: headMovementPct, detail: 'Landmark movement estimate' },
    { label: 'Eye-open estimate', value: eyeOpenPct, detail: 'Eye-closure estimate' },
  ]

  return (
    <section className="classroom-camera-signals-card" aria-label="Camera signals current activity">
      <div className="camera-signals-header">
        <span className="camera-signals-icon"><Activity size={17} /></span>
        <span className="camera-signals-title">
          <small>CAMERA SIGNALS</small>
          <strong>Current activity</strong>
        </span>
        <span className="camera-signals-badge">
          <span />
          Automatic
        </span>
      </div>

      <div className="camera-signals-summary-grid">
        <div className={`camera-signals-tile ${facePresent ? 'is-detected' : 'is-missing'}`}>
          <small>LIVE CAMERA STATUS</small>
          <strong>{facePresent ? 'Face Detected' : 'No Face Detected'}</strong>
          <span>Presence and liveness estimate</span>
        </div>
        <div className={`camera-signals-tile is-frame ${facePresent ? 'is-detected' : 'is-missing'}`}>
          <small>FACE IN FRAME</small>
          <strong>{facePresent ? 'Detected' : 'Not Detected'}</strong>
          <span>No emotion or identity classification</span>
        </div>
      </div>

      <div className="camera-signals-bars-box">
        <div className="camera-signals-bars-heading">
          <strong>Automatic camera activity</strong>
          <small>Automatic • camera signals</small>
        </div>
        <div className="camera-signals-bars-list">
          {rows.map((row) => (
            <div className="camera-signals-bar-row" key={row.label}>
              <div className="camera-signals-bar-label">
                <span>{row.label}</span>
                <b>{row.value}%</b>
              </div>
              <div
                className="camera-signals-bar-track"
                role="progressbar"
                aria-label={row.label}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={row.value}
              >
                <span style={{ width: `${row.value}%` }} />
              </div>
              <small>{row.detail}</small>
            </div>
          ))}
        </div>
        <p className="camera-signals-note">
          Local face landmarks estimate presence and movement only; they do not detect emotions or attention.
        </p>
      </div>
    </section>
  )
}

function buildTeacherCameraMetrics(students = []) {
  if (!students.length) {
    return {
      camera_on: false,
      face_present: false,
      face_in_frame_pct: 0,
      head_movement_pct: 0,
      eye_open_pct: 0,
    }
  }
  const activeTelemetryStudents = students.filter((student) => Boolean(student.updatedAt || student.cameraOn))
  if (!activeTelemetryStudents.length) {
    return {
      camera_on: false,
      face_present: false,
      face_in_frame_pct: 0,
      head_movement_pct: 0,
      eye_open_pct: 0,
    }
  }
  const count = activeTelemetryStudents.length
  const faceStudents = activeTelemetryStudents.filter((student) => Boolean(student.facePresent))
  const faceCount = faceStudents.length
  const avgMovementPct = faceCount
    ? faceStudents.reduce((sum, student) => sum + clampPct(Number(student.movementScore || 0) * 100), 0) / faceCount
    : 0
  const avgEyeOpenPct = faceCount
    ? faceStudents.reduce(
      (sum, student) => sum + clampPct(100 - Math.min(5, Number(student.eyesClosedSeconds || 0)) * 20),
      0,
    ) / faceCount
    : 0

  return {
    camera_on: activeTelemetryStudents.some((student) => Boolean(student.cameraOn)),
    face_present: faceCount > 0,
    face_in_frame_pct: Math.round((faceCount / count) * 100),
    head_movement_pct: Math.round(avgMovementPct),
    eye_open_pct: Math.round(avgEyeOpenPct),
  }
}

const CHECKIN_STATES = [
  ['focused', 'Focused'],
  ['engaged', 'Engaged'],
  ['confused', 'Confused'],
  ['bored', 'Bored'],
  ['happy', 'Happy'],
  ['worried', 'Worried / fearful'],
  ['angry', 'Angry'],
]

function VideoTile({ name, stream, muted = false, local = false }) {
  const videoRef = useRef(null)
  const [needsPlayback, setNeedsPlayback] = useState(false)

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.srcObject = stream || null
    video.muted = muted
    if (!stream || local) {
      setNeedsPlayback(false)
      return
    }

    video.play()
      .then(() => setNeedsPlayback(false))
      .catch(() => setNeedsPlayback(true))
  }, [local, muted, stream])

  const hasVideo = Boolean(stream?.getVideoTracks().some((track) => track.readyState === 'live'))

  const enablePlayback = async () => {
    const video = videoRef.current
    if (!video || !stream) return
    video.muted = false
    try {
      await video.play()
      setNeedsPlayback(false)
    } catch {
      setNeedsPlayback(true)
    }
  }

  return (
    <div className="classroom-video-tile">
      <video
        ref={videoRef}
        autoPlay
        playsInline
        controls={!local}
        muted={muted}
        onPlaying={() => setNeedsPlayback(false)}
        onVolumeChange={(event) => {
          if (!local && !event.currentTarget.muted) setNeedsPlayback(false)
        }}
      />
      {!hasVideo && <div className="classroom-video-placeholder">{name?.charAt(0)?.toUpperCase() || '?'}</div>}
      {!local && needsPlayback && (
        <button type="button" className="classroom-enable-audio" onClick={enablePlayback}>
          Enable sound from {name}
        </button>
      )}
      <span>{name}{local ? ' (You)' : ''}</span>
    </div>
  )
}

function ClassroomLiveVideo({ video, onProgress, onError }) {
  const videoRef = useRef(null)
  const callbacksRef = useRef({ onProgress, onError })

  useEffect(() => {
    callbacksRef.current = { onProgress, onError }
  }, [onError, onProgress])

  useEffect(() => {
    const element = videoRef.current
    if (!element || !onProgress) return undefined
    let activeSeconds = 0
    let previousPosition = element.currentTime
    let lastTick = performance.now()
    let lastReportedPosition = 0

    const flushProgress = () => {
      const seconds = Math.floor(activeSeconds)
      if (seconds < 1) return
      activeSeconds -= seconds
      Promise.resolve(callbacksRef.current.onProgress({
        active_seconds: seconds,
        position_seconds: lastReportedPosition,
        duration_seconds: Number.isFinite(element.duration) ? element.duration : 0,
      })).catch((error) => callbacksRef.current.onError(error))
    }

    const timerId = window.setInterval(() => {
      const now = performance.now()
      const elapsedSeconds = Math.min(2, Math.max(0, (now - lastTick) / 1000))
      const position = element.currentTime
      const positionDelta = position - previousPosition
      if (
        !element.paused
        && !element.ended
        && document.visibilityState === 'visible'
        && document.hasFocus()
        && positionDelta > 0.05
        && positionDelta < 3
      ) {
        activeSeconds += Math.min(elapsedSeconds, positionDelta)
        lastReportedPosition = Math.max(lastReportedPosition, position)
      }
      previousPosition = position
      lastTick = now
      if (activeSeconds >= 10) flushProgress()
    }, 1000)

    return () => {
      window.clearInterval(timerId)
      flushProgress()
    }
  }, [onProgress, video.resourceId, video.url])

  return (
    <div className="classroom-pushed-video">
      <strong>{video.title}</strong>
      <video ref={videoRef} controls playsInline src={video.url} />
      <small>Watch time counts only while the video is playing and this tab is visible and focused. Skips are not counted as watch time.</small>
    </div>
  )
}

function LiveClassRoom({ classroom, role, user, onExit }) {
  const [localStream, setLocalStream] = useState(null)
  const [participants, setParticipants] = useState([])
  const [remoteStreams, setRemoteStreams] = useState({})
  const [roomError, setRoomError] = useState('')
  const [roomNotice, setRoomNotice] = useState('')
  const [roomReady, setRoomReady] = useState(false)
  const [startRequested, setStartRequested] = useState(false)
  const [micEnabled, setMicEnabled] = useState(true)
  const [cameraEnabled, setCameraEnabled] = useState(true)
  const [telemetry, setTelemetry] = useState(null)
  const [telemetryClock, setTelemetryClock] = useState(Date.now())
  const [attendance, setAttendance] = useState(null)
  const [tasks, setTasks] = useState([])
  const [taskType, setTaskType] = useState('pdf')
  const [taskResourceId, setTaskResourceId] = useState('')
  const [taskPrompt, setTaskPrompt] = useState('')
  const [taskAnswer, setTaskAnswer] = useState({})
  const [activePdf, setActivePdf] = useState(null)
  const [demoMode, setDemoMode] = useState(Boolean(classroom.demoMode))
  const [taskBusy, setTaskBusy] = useState(false)
  const [activeLiveVideo, setActiveLiveVideo] = useState(null)
  const [selectedLiveVideoId, setSelectedLiveVideoId] = useState('')
  const [reportedFeeling, setReportedFeeling] = useState('')
  const [checkinScores, setCheckinScores] = useState({})
  const [checkinBusy, setCheckinBusy] = useState(false)
  const connections = useRef(new Map())
  const pendingCandidates = useRef(new Map())
  const remoteStreamsRef = useRef(new Map())
  const streamRef = useRef(null)
  const signalCursor = useRef(0)
  const participantPollActive = useRef(false)
  const signalPollActive = useRef(false)
  const exitNotified = useRef(false)
  const telemetryRef = useRef(null)
  const lastTelemetryPostRef = useRef(0)
  const lastReportSyncRef = useRef(0)
  const lastStatusSentRef = useRef('')
  const activeLiveVideoRef = useRef(null)

  const persistLocalLiveActivity = useCallback((source) => {
    const facePct = clampPct(
      source.face_in_frame_pct ?? (source.camera_on && source.face_present ? 100 : 0),
    )
    const headPct = clampPct(
      source.head_movement_pct ?? (source.face_present ? Number(source.movement_score || 0) * 100 : 0),
    )
    const eyePct = clampPct(
      source.eye_open_pct ?? (source.face_present ? 100 - Math.min(5, Number(source.eyes_closed_seconds || 0)) * 20 : 0),
    )
    const payload = {
      classroomId: classroom.id,
      classroomTitle: classroom.title,
      attendanceStatus: source.attendanceStatus || source.attendance_status || 'PRESENT',
      liveStatus: source.liveStatus || source.live_status || 'unverified',
      faceInFramePct: facePct,
      headMovementPct: headPct,
      eyeOpenPct: eyePct,
      activeSeconds: Math.max(0, Math.round(Number(source.activeSeconds ?? source.active_seconds ?? 0))),
      absenceSeconds: Math.max(0, Math.round(Number(source.absenceSeconds ?? source.absence_seconds ?? 0))),
      staticSeconds: Number(Number(source.staticSeconds ?? source.static_seconds ?? 0).toFixed(1)),
      updatedAt: new Date().toISOString(),
    }
    try {
      window.localStorage.setItem(LIVE_CLASS_ACTIVITY_KEY, JSON.stringify(payload))
    } catch {
      // Ignore storage quota issues
    }
    return payload
  }, [classroom.id, classroom.title])

  const receiveTelemetry = useCallback((nextTelemetry) => {
    const now = Date.now()
    const updated = {
      ...(telemetryRef.current || {}),
      ...nextTelemetry,
      attendanceStatus: nextTelemetry.attendance_status || telemetryRef.current?.attendanceStatus || 'PRESENT',
      receivedAt: now,
    }
    telemetryRef.current = updated
    setTelemetry(updated)
    setTelemetryClock(now)

    if (role !== 'student') return
    const activitySnapshot = persistLocalLiveActivity(updated)
    if (!roomReady) return

    const statusKey = `${updated.live_status}|${updated.attendanceStatus}`
    const statusChanged = statusKey !== lastStatusSentRef.current
    const shouldPostTelemetry = statusChanged || now - lastTelemetryPostRef.current >= 2500

    if (shouldPostTelemetry) {
      lastTelemetryPostRef.current = now
      lastStatusSentRef.current = statusKey
      sendClassroomTelemetry(classroom.id, nextTelemetry)
        .then((result) => {
          const confirmed = {
            ...updated,
            ...result,
            attendanceStatus: result.attendanceStatus || updated.attendanceStatus,
            receivedAt: Date.now(),
          }
          telemetryRef.current = confirmed
          setTelemetry(confirmed)
          setTelemetryClock(Date.now())
          persistLocalLiveActivity(confirmed)
        })
        .catch((error) => setRoomError(error.message))
    }

    if (statusChanged || now - lastReportSyncRef.current >= 10000) {
      lastReportSyncRef.current = now
      syncClassroomReport(classroom.id, {
        face_in_frame_pct: activitySnapshot.faceInFramePct,
        head_movement_pct: activitySnapshot.headMovementPct,
        eye_open_pct: activitySnapshot.eyeOpenPct,
        attendance_status: activitySnapshot.attendanceStatus,
        live_status: activitySnapshot.liveStatus,
        active_seconds: activitySnapshot.activeSeconds,
        absence_seconds: activitySnapshot.absenceSeconds,
        static_seconds: activitySnapshot.staticSeconds,
      }).catch(() => {})
    }
  }, [classroom.id, persistLocalLiveActivity, role, roomReady])

  const refreshTasks = useCallback(async () => {
    try {
      const result = await getClassroomTasks(classroom.id)
      setTasks(result.tasks)
    } catch (error) {
      setRoomError(error.message)
    }
  }, [classroom.id])

  const refreshAttendance = useCallback(async () => {
    if (role !== 'teacher') return
    try {
      const result = await getClassroomAttendance(classroom.id)
      setAttendance(result)
      setDemoMode(result.demoMode)
    } catch (error) {
      setRoomError(error.message)
    }
  }, [classroom.id, role])

  const refreshCheckins = useCallback(async () => {
    if (role !== 'student') return
    try {
      const result = await getClassroomCheckins(classroom.id)
      setCheckinScores(result.scores || {})
      setReportedFeeling(result.latestState || '')
    } catch (error) {
      setRoomError(error.message)
    }
  }, [classroom.id, role])

  const refreshLiveVideo = useCallback(async () => {
    try {
      const result = await getClassroomLiveVideo(classroom.id)
      const nextVideo = result.liveVideo
      if (!nextVideo) {
        activeLiveVideoRef.current = null
        setActiveLiveVideo(null)
        return
      }
      const isNewVideo = activeLiveVideoRef.current?.resourceId !== nextVideo.resourceId
      if (isNewVideo && role === 'teacher') {
        setSelectedLiveVideoId(nextVideo.resourceId)
      }
      if (
        activeLiveVideoRef.current?.resourceId === nextVideo.resourceId
        && activeLiveVideoRef.current.url
      ) return

      activeLiveVideoRef.current = { ...nextVideo, url: '' }
      setActiveLiveVideo(activeLiveVideoRef.current)
      const link = await getClassroomResourceLink(classroom.id, nextVideo.resourceId)
      if (activeLiveVideoRef.current?.resourceId !== nextVideo.resourceId) return
      const resolvedVideo = { ...nextVideo, url: link.url }
      activeLiveVideoRef.current = resolvedVideo
      setActiveLiveVideo(resolvedVideo)
    } catch (error) {
      setRoomError(error.message)
    }
  }, [classroom.id, role])

  useEffect(() => {
    let cancelled = false
    let heartbeatTimer
    let participantTimer
    let signalTimer
    let stream

    const reportError = (error) => {
      if (!cancelled) setRoomError(error.message || String(error))
    }

    const createPeer = async (remoteId, shouldOffer) => {
      const currentPeer = connections.current.get(remoteId)
      if (currentPeer) return currentPeer

      const peer = new RTCPeerConnection({
        iceServers: [{ urls: 'stun:stun.l.google.com:19302' }],
      })
      connections.current.set(remoteId, peer)
      const localTracks = streamRef.current.getTracks()
      const localKinds = new Set(localTracks.map((track) => track.kind))
      for (const track of localTracks) {
        peer.addTrack(track, streamRef.current)
      }
      for (const kind of ['audio', 'video']) {
        if (!localKinds.has(kind)) peer.addTransceiver(kind, { direction: 'recvonly' })
      }
      peer.onicecandidate = (event) => {
        if (!event.candidate) return
        sendClassroomSignal(classroom.id, remoteId, 'ice', event.candidate.toJSON())
          .catch(reportError)
      }
      peer.ontrack = (event) => {
        let remoteStream = remoteStreamsRef.current.get(remoteId)
        if (!remoteStream) {
          remoteStream = new MediaStream()
          remoteStreamsRef.current.set(remoteId, remoteStream)
        }
        if (!remoteStream.getTracks().some((track) => track.id === event.track.id)) {
          remoteStream.addTrack(event.track)
        }
        if (!cancelled) {
          setRemoteStreams((current) => ({ ...current, [remoteId]: remoteStream }))
        }
      }
      peer.onconnectionstatechange = () => {
        if (peer.connectionState === 'failed') {
          reportError('Could not connect to a classmate. Check the network and try rejoining.')
        }
      }

      if (shouldOffer) {
        const offer = await peer.createOffer()
        await peer.setLocalDescription(offer)
        await sendClassroomSignal(classroom.id, remoteId, 'offer', peer.localDescription.toJSON())
      }
      return peer
    }

    const pollParticipants = async () => {
      if (participantPollActive.current || cancelled) return
      participantPollActive.current = true
      try {
        const result = await getClassroomParticipants(classroom.id)
        if (cancelled) return
        setParticipants(result.participants)
        const activeIds = new Set(result.participants.map((participant) => participant.id))

        for (const participant of result.participants) {
          if (participant.id === user.id) continue
          if (!connections.current.has(participant.id)) {
            await createPeer(participant.id, user.id.localeCompare(participant.id) < 0)
          }
        }

        for (const [participantId, peer] of connections.current) {
          if (!activeIds.has(participantId)) {
            peer.close()
            connections.current.delete(participantId)
            pendingCandidates.current.delete(participantId)
            remoteStreamsRef.current.delete(participantId)
            setRemoteStreams((current) => {
              const next = { ...current }
              delete next[participantId]
              return next
            })
          }
        }
      } catch (error) {
        reportError(error)
      } finally {
        participantPollActive.current = false
      }
    }

    const pollSignals = async () => {
      if (signalPollActive.current || cancelled) return
      signalPollActive.current = true
      try {
        const result = await getClassroomSignals(classroom.id, signalCursor.current)
        for (const signal of result.signals) {
          signalCursor.current = Math.max(signalCursor.current, signal.id)
          let peer = connections.current.get(signal.senderId)
          if (!peer) peer = await createPeer(signal.senderId, false)

          if (signal.type === 'offer') {
            await peer.setRemoteDescription(new RTCSessionDescription(signal.payload))
            const queued = pendingCandidates.current.get(signal.senderId) || []
            for (const candidate of queued) await peer.addIceCandidate(candidate)
            pendingCandidates.current.delete(signal.senderId)
            const answer = await peer.createAnswer()
            await peer.setLocalDescription(answer)
            await sendClassroomSignal(classroom.id, signal.senderId, 'answer', peer.localDescription.toJSON())
          } else if (signal.type === 'answer') {
            await peer.setRemoteDescription(new RTCSessionDescription(signal.payload))
            const queued = pendingCandidates.current.get(signal.senderId) || []
            for (const candidate of queued) await peer.addIceCandidate(candidate)
            pendingCandidates.current.delete(signal.senderId)
          } else if (signal.type === 'ice') {
            const candidate = new RTCIceCandidate(signal.payload)
            if (peer.remoteDescription) {
              await peer.addIceCandidate(candidate)
            } else {
              const queued = pendingCandidates.current.get(signal.senderId) || []
              queued.push(candidate)
              pendingCandidates.current.set(signal.senderId, queued)
            }
          }
        }
      } catch (error) {
        reportError(error)
      } finally {
        signalPollActive.current = false
      }
    }

    const startRoom = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Camera and microphone need HTTPS or localhost in this browser.')
        }
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: true })
        } catch (cameraAndMicError) {
          try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false })
            setCameraEnabled(false)
            setRoomNotice('Camera is busy or unavailable. You joined with microphone only.')
          } catch (audioError) {
            try {
              stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: true })
              setMicEnabled(false)
              setRoomNotice('Microphone is busy or unavailable. You joined with camera only.')
            } catch (cameraError) {
              throw new Error(
                `Camera and microphone could not start: ${cameraAndMicError.message}. `
                + `Audio-only: ${audioError.message}. Camera-only: ${cameraError.message}.`
              )
            }
          }
        }
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        setLocalStream(stream)

        if (role === 'teacher') {
          await setClassroomLive(classroom.id, true)
          if (cancelled) {
            await setClassroomLive(classroom.id, false)
            stream.getTracks().forEach((track) => track.stop())
            return
          }
        } else {
          const currentClass = await getClassroom(classroom.id)
          if (!currentClass.classroom.isLive) {
            throw new Error('The teacher has ended this live class.')
          }
          if (cancelled) {
            stream.getTracks().forEach((track) => track.stop())
            return
          }
        }

        await updateClassroomPresence(classroom.id)
        if (cancelled) return
        setRoomReady(true)
        await pollParticipants()
        await pollSignals()
        heartbeatTimer = window.setInterval(() => {
          updateClassroomPresence(classroom.id).catch(reportError)
        }, 10000)
        participantTimer = window.setInterval(pollParticipants, 2500)
        signalTimer = window.setInterval(pollSignals, 1000)
      } catch (error) {
        if (stream) {
          stream.getTracks().forEach((track) => track.stop())
          stream = null
          streamRef.current = null
          setLocalStream(null)
        }
        reportError(error)
      }
    }

    if (startRequested) startRoom()
    return () => {
      cancelled = true
      window.clearInterval(heartbeatTimer)
      window.clearInterval(participantTimer)
      window.clearInterval(signalTimer)
      for (const peer of connections.current.values()) peer.close()
      connections.current.clear()
      remoteStreamsRef.current.clear()
      stream?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [classroom.id, role, startRequested, user.id])

  useEffect(() => {
    if (role === 'student' && roomReady && !classroom.isLive && !exitNotified.current) {
      exitNotified.current = true
      onExit('The teacher ended this live class.')
    }
  }, [classroom.isLive, onExit, role, roomReady])

  useEffect(() => {
    if (role !== 'student' || !roomReady) return undefined
    let cancelled = false
    const checkLiveStatus = async () => {
      try {
        const status = await getClassroomStatus(classroom.id)
        if (!cancelled && (!status.isLive || status.isArchived) && !exitNotified.current) {
          exitNotified.current = true
          onExit(status.isArchived
            ? 'The teacher archived this class.'
            : 'The teacher ended this live class.')
        }
      } catch (error) {
        if (!cancelled) setRoomError(error.message)
      }
    }
    checkLiveStatus()
    const statusTimer = window.setInterval(checkLiveStatus, 5000)
    return () => {
      cancelled = true
      window.clearInterval(statusTimer)
    }
  }, [classroom.id, onExit, role, roomReady])

  useEffect(() => {
    if (!roomReady) return undefined
    const timerId = window.setInterval(() => setTelemetryClock(Date.now()), 1000)
    const taskTimer = window.setInterval(refreshTasks, 5000)
    const liveVideoTimer = window.setInterval(refreshLiveVideo, 5000)
    refreshTasks()
    refreshLiveVideo()
    if (role === 'student') {
      refreshCheckins()
      const checkinTimer = window.setInterval(refreshCheckins, 5000)
      return () => {
        window.clearInterval(timerId)
        window.clearInterval(taskTimer)
        window.clearInterval(liveVideoTimer)
        window.clearInterval(checkinTimer)
      }
    }
    if (role === 'teacher') {
      refreshAttendance()
      const attendanceTimer = window.setInterval(refreshAttendance, 5000)
      return () => {
        window.clearInterval(timerId)
        window.clearInterval(taskTimer)
        window.clearInterval(liveVideoTimer)
        window.clearInterval(attendanceTimer)
      }
    }
    return () => {
      window.clearInterval(timerId)
      window.clearInterval(taskTimer)
      window.clearInterval(liveVideoTimer)
    }
  }, [refreshAttendance, refreshCheckins, refreshLiveVideo, refreshTasks, role, roomReady])

  const toggleMic = () => {
    const nextEnabled = !micEnabled
    localStream?.getAudioTracks().forEach((track) => { track.enabled = nextEnabled })
    setMicEnabled(nextEnabled)
  }

  const toggleCamera = () => {
    const nextEnabled = !cameraEnabled
    localStream?.getVideoTracks().forEach((track) => { track.enabled = nextEnabled })
    setCameraEnabled(nextEnabled)
    if (role === 'student' && roomReady) {
      const nextTelemetry = {
        camera_on: nextEnabled,
        face_present: nextEnabled && Boolean(telemetryRef.current?.face_present),
        live_status: nextEnabled ? 'unverified' : 'camera_off',
        eyes_closed_seconds: telemetryRef.current?.eyes_closed_seconds || 0,
        blink_count: telemetryRef.current?.blink_count || 0,
        movement_score: telemetryRef.current?.movement_score || 0,
        status_detail: nextEnabled ? '' : 'Camera is off.',
      }
      receiveTelemetry(nextTelemetry)
    }
  }

  const toggleDemoMode = async () => {
    try {
      const result = await setClassroomDemoMode(classroom.id, !demoMode)
      setDemoMode(result.classroom.demoMode)
      await refreshAttendance()
    } catch (error) {
      setRoomError(error.message)
    }
  }

  const publishTask = async (event) => {
    event.preventDefault()
    setTaskBusy(true)
    try {
      await createClassroomTask(classroom.id, {
        type: taskType,
        resource_id: taskType === 'pdf' ? taskResourceId : undefined,
        prompt: taskPrompt,
      })
      setTaskPrompt('')
      setTaskResourceId('')
      await refreshTasks()
    } catch (error) {
      setRoomError(error.message)
    } finally {
      setTaskBusy(false)
    }
  }

  const publishLiveVideo = async (event) => {
    event.preventDefault()
    setTaskBusy(true)
    try {
      await publishClassroomLiveVideo(classroom.id, selectedLiveVideoId)
      await refreshLiveVideo()
      setRoomNotice(selectedLiveVideoId ? 'Video shared with the live class.' : 'The shared video was stopped.')
    } catch (error) {
      setRoomError(error.message)
    } finally {
      setTaskBusy(false)
    }
  }

  const reportVideoProgress = useCallback((progress) => (
    reportClassroomVideoProgress(classroom.id, activeLiveVideoRef.current?.resourceId, progress)
      .catch((error) => {
        setRoomError(error.message)
        throw error
      })
  ), [classroom.id])

  const sendFeelingCheckin = async (state) => {
    setCheckinBusy(true)
    try {
      const result = await submitClassroomCheckin(classroom.id, state)
      setReportedFeeling(result.state)
      await refreshCheckins()
      setRoomNotice('Your optional check-in was shared with your teacher.')
    } catch (error) {
      setRoomError(error.message)
    } finally {
      setCheckinBusy(false)
    }
  }

  const openTaskPdf = async (task) => {
    try {
      const result = await getClassroomResourceLink(classroom.id, task.resourceId)
      setActivePdf({ id: task.id, title: task.resourceTitle, url: result.url })
    } catch (error) {
      setRoomError(error.message)
    }
  }

  const reportReadingProgress = useCallback((taskId, progress) => (
    updateClassroomReading(classroom.id, taskId, progress)
      .then(refreshTasks)
      .catch((error) => setRoomError(error.message))
  ), [classroom.id, refreshTasks])

  const submitAnswer = async (task) => {
    const answer = (taskAnswer[task.id] || '').trim()
    if (!answer) return
    setTaskBusy(true)
    try {
      await submitClassroomTask(classroom.id, task.id, answer)
      setTaskAnswer((current) => ({ ...current, [task.id]: '' }))
      await refreshTasks()
    } catch (error) {
      setRoomError(error.message)
    } finally {
      setTaskBusy(false)
    }
  }

  const classCheckinCount = attendance?.students.filter((student) => student.reportedFeeling).length || 0
  const latestClassCheckins = CHECKIN_STATES.map(([state, label]) => {
    const count = attendance?.students.filter((student) => student.reportedFeeling === state).length || 0
    return { state, label, count, percentage: classCheckinCount ? count / classCheckinCount * 100 : 0 }
  })

  const teacherCameraMetrics = buildTeacherCameraMetrics(attendance?.students || [])

  const exitRoom = async () => {
    try {
      if (role === 'student' && telemetryRef.current) {
        const snapshot = persistLocalLiveActivity(telemetryRef.current)
        await syncClassroomReport(classroom.id, {
          face_in_frame_pct: snapshot.faceInFramePct,
          head_movement_pct: snapshot.headMovementPct,
          eye_open_pct: snapshot.eyeOpenPct,
          attendance_status: snapshot.attendanceStatus,
          live_status: snapshot.liveStatus,
          active_seconds: snapshot.activeSeconds,
          absence_seconds: snapshot.absenceSeconds,
          static_seconds: snapshot.staticSeconds,
        }).catch(() => {})
      }
      if (role === 'teacher') await setClassroomLive(classroom.id, false)
      await leaveClassroomLive(classroom.id)
      onExit()
    } catch (error) {
      setRoomError(error.message)
    }
  }

  return (
    <div className="classroom-live-room">
      <div className="classroom-live-heading">
        <div>
          <span className="classroom-live-badge"><i /> {roomReady ? 'LIVE' : 'CONNECTING'}</span>
          <h3>{classroom.title}</h3>
          <p>{participants.length} of 6 participants connected</p>
        </div>
        <div className="classroom-live-heading-actions">
          {role === 'teacher' && (
            <label className="classroom-demo-toggle">
              <input type="checkbox" checked={demoMode} onChange={toggleDemoMode} />
              Demo threshold: {demoMode ? '30 seconds' : '10 minutes'}
            </label>
          )}
          <button type="button" className="classroom-secondary-button" onClick={exitRoom}>
            <LogOut size={15} /> {role === 'teacher' ? 'End live class' : 'Leave live class'}
          </button>
        </div>
      </div>
      {roomError && <p className="classroom-error" role="alert">{roomError}</p>}
      {roomNotice && <p className="classroom-notice" role="status">{roomNotice}</p>}
      {!startRequested ? (
        <div className="classroom-prejoin">
          <p>{role === 'student'
            ? 'Camera and microphone start only after you continue. Face estimates run in this browser. Live video is shared with class peers; video is not recorded and face landmarks are not sent to the server. Estimates may be wrong and require teacher review.'
            : 'Camera and microphone will be requested only after you continue. You can mute or turn off your camera once connected.'}</p>
          <button type="button" className="classroom-primary-button" onClick={() => setStartRequested(true)}>
            <Video size={15} /> {role === 'teacher' ? 'Enable camera and start class' : 'Enable camera and join'}
          </button>
        </div>
      ) : (
        <>
          <div className="classroom-video-grid">
            <VideoTile name={user.fullName} stream={localStream} muted local />
            {participants.filter((participant) => participant.id !== user.id).map((participant) => (
              <VideoTile
                key={participant.id}
                name={participant.fullName}
                stream={remoteStreams[participant.id]}
              />
            ))}
          </div>
          {role === 'student' && (
            <>
              <FaceLivenessMonitor
                stream={localStream}
                enabled={cameraEnabled}
                onMetrics={receiveTelemetry}
                reportIntervalMs={1000}
              />
              <p className="classroom-privacy-note">
                Face landmarks are processed in this browser and never sent to the server.
                Your live video is shared with class peers through WebRTC, but is not recorded.
                These estimates can be wrong and are not identity verification.
              </p>
              {telemetry && (
                <div className={`classroom-own-status status-${telemetry.live_status}`}>
                  <strong>{telemetry.attendanceStatus === 'ABSENT'
                    ? 'ABSENT (No face / movement for 15s)'
                    : telemetry.live_status === 'active'
                      ? 'PRESENT / ACTIVE (movement detected)'
                      : telemetry.live_status === 'sleeping'
                        ? 'Possible drowsiness'
                        : telemetry.live_status === 'spoof'
                          ? 'Needs teacher review'
                          : telemetry.live_status === 'camera_off'
                            ? 'Camera off'
                            : telemetry.live_status === 'away'
                              ? 'No face in frame'
                              : 'Liveness check unavailable'}</strong>
                  {telemetry.live_status !== 'active' && telemetry.live_status !== 'unverified' && (
                    <span>
                      Absence timer: {formatDuration(
                        telemetry.static_seconds || (telemetry.absenceSeconds || 0)
                        + (telemetry.live_status !== 'active' && telemetry.receivedAt
                          ? (telemetryClock - telemetry.receivedAt) / 1000
                          : 0)
                      )}
                    </span>
                  )}
                  {telemetry.attendanceStatus === 'ABSENT' && (
                    <span>Resume face/head movement to reset the 15-second timer and return to PRESENT.</span>
                  )}
                </div>
              )}
              <CameraSignalsCard metrics={telemetry} />
            </>
          )}
          <div className="classroom-media-controls">
            <button type="button" className="classroom-secondary-button" onClick={toggleMic} disabled={!localStream?.getAudioTracks().length}>
              {micEnabled ? <Mic size={15} /> : <MicOff size={15} />}
              {micEnabled ? 'Mute microphone' : 'Enable microphone'}
            </button>
            <button type="button" className="classroom-secondary-button" onClick={toggleCamera} disabled={!localStream?.getVideoTracks().length}>
              {cameraEnabled ? <Video size={15} /> : <VideoOff size={15} />}
              {cameraEnabled ? 'Turn camera off' : 'Turn camera on'}
            </button>
          </div>
          {role === 'teacher' && attendance && (
            <section className="classroom-attendance-panel">
              <CameraSignalsCard metrics={teacherCameraMetrics} />
              <div className="classroom-attendance-table-wrap">
                <table className="classroom-attendance-table">
                  <thead><tr>
                    <th>Student</th><th>Live status</th><th>Active / absent</th>
                    <th>PDF read</th><th>Tasks</th><th>Video watched</th>
                    <th>Student check-in</th><th>Participation</th>
                  </tr></thead>
                  <tbody>
                    {attendance.students.map((student) => {
                      const elapsed = student.updatedAt && attendance.isLive
                        ? Math.max(0, Math.min(30, (telemetryClock - new Date(student.updatedAt).getTime()) / 1000))
                        : 0
                      const active = student.activeSeconds + (student.liveStatus === 'active' ? elapsed : 0)
                      const absent = student.absenceSeconds
                        + (student.liveStatus !== 'active' && student.liveStatus !== 'unverified' ? elapsed : 0)
                      return (
                        <tr key={student.studentId}>
                          <td>{student.studentName}<small>{student.rollNumber || 'No roll number'}</small></td>
                          <td>
                            <span className={`classroom-status-pill status-${student.liveStatus}`}>
                              {student.liveStatus === 'active' ? 'Active (Moving)'
                                : student.liveStatus === 'sleeping' ? 'Sleeping'
                                  : student.liveStatus === 'spoof' ? 'Spoof / Review'
                                    : student.liveStatus === 'camera_off' ? 'Camera off'
                                      : student.liveStatus === 'away' ? 'Away'
                                        : 'Not verified'}
                            </span>
                            {student.attendanceStatus === 'ABSENT' && <small className="classroom-review-warning">ABSENT · Review</small>}
                            {student.statusDetail && <small>{student.statusDetail}</small>}
                          </td>
                          <td>{formatDuration(active)} / {formatDuration(absent)}</td>
                          <td>{student.pdfReadCount}/{student.pdfTaskCount} · {formatDuration(student.pdfReadSeconds)}</td>
                          <td>{student.taskSubmittedCount}/{student.taskCount} submitted</td>
                          <td>{student.videoWatched ? 'Watched' : activeLiveVideo ? 'In progress / not yet' : '—'}
                            {activeLiveVideo && <small>{formatDuration(student.videoWatchSeconds)} active</small>}
                          </td>
                          <td>{student.reportedFeeling
                            ? ({
                              focused: 'Focused',
                              engaged: 'Engaged',
                              confused: 'Confused',
                              bored: 'Bored',
                              happy: 'Happy',
                              worried: 'Worried / fearful',
                              angry: 'Angry',
                            }[student.reportedFeeling] || student.reportedFeeling)
                            : 'Not shared'}
                            {student.reportedFeelingAt && (
                              <small>{new Date(student.reportedFeelingAt).toLocaleTimeString()}</small>
                            )}
                          </td>
                          <td>{student.participationScore}%</td>
                        </tr>
                      )
                    })}
                    {!attendance.students.length && (
                      <tr><td colSpan="8">No joined students yet.</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          )}
          <section className="classroom-live-tasks">
            <div className="classroom-panel-heading">
              <div><h4><BookOpen size={15} /> In-class reading & tasks</h4>
                <p>Shared video, PDF activity, and task completion update the live participation estimate. Check-ins are student-selected.</p>
              </div>
            </div>
            {role === 'teacher' && (
              <form className="classroom-live-video-form" onSubmit={publishLiveVideo}>
                <label htmlFor="classroom-live-video">Share a recording with students</label>
                <select
                  id="classroom-live-video"
                  value={selectedLiveVideoId}
                  onChange={(event) => setSelectedLiveVideoId(event.target.value)}
                >
                  <option value="">Stop sharing a video</option>
                  {classroom.resources.filter((resource) => resource.type === 'video').map((resource) => (
                    <option key={resource.id} value={resource.id}>{resource.title}</option>
                  ))}
                </select>
                <button type="submit" className="classroom-secondary-button" disabled={!roomReady || taskBusy}>
                  <Video size={14} /> {taskBusy
                    ? 'Updating…'
                    : selectedLiveVideoId ? 'Push video to class' : 'Stop shared video'}
                </button>
              </form>
            )}
            {activeLiveVideo && (
              <div className="classroom-pushed-video-wrap">
                {activeLiveVideo.url
                  ? <ClassroomLiveVideo
                    key={activeLiveVideo.resourceId}
                    video={activeLiveVideo}
                    onProgress={role === 'student' ? reportVideoProgress : undefined}
                    onError={(error) => setRoomError(error.message)}
                  />
                  : <p className="classroom-empty">Loading the shared recording…</p>}
              </div>
            )}
            {role === 'teacher' && (
              <form className="classroom-task-form" onSubmit={publishTask}>
                <select value={taskType} onChange={(event) => setTaskType(event.target.value)} aria-label="Task type">
                  <option value="pdf">Push a PDF</option>
                  <option value="question">Ask a live question</option>
                </select>
                {taskType === 'pdf' ? (
                  <select value={taskResourceId} onChange={(event) => setTaskResourceId(event.target.value)} required aria-label="PDF to share">
                    <option value="">Select an uploaded PDF</option>
                    {classroom.resources.filter((resource) => resource.type === 'pdf').map((resource) => (
                      <option key={resource.id} value={resource.id}>{resource.title}</option>
                    ))}
                  </select>
                ) : (
                  <input value={taskPrompt} onChange={(event) => setTaskPrompt(event.target.value)} maxLength={2000} required placeholder="Write a question for students" />
                )}
                <button type="submit" className="classroom-primary-button" disabled={taskBusy}>
                  <Send size={14} /> {taskBusy ? 'Sending…' : 'Push to students'}
                </button>
              </form>
            )}
            <div className="classroom-live-task-list">
              {tasks.length ? tasks.map((task) => (
                <article className="classroom-live-task" key={task.id}>
                  <div>
                    <strong>{task.type === 'pdf' ? task.resourceTitle : task.prompt}</strong>
                    {task.type === 'pdf' ? (
                      <small>{role === 'student'
                        ? task.reading?.isRead ? `Read · ${formatDuration(task.reading.activeSeconds)}` : 'Open and scroll the document to record reading'
                        : `Read by ${task.readCount || 0} student${task.readCount === 1 ? '' : 's'}`}</small>
                    ) : (
                      <small>{role === 'student'
                        ? task.submission ? 'Answer submitted' : 'Awaiting your answer'
                        : `${task.submittedCount || 0}/${task.studentCount || 0} submitted`}</small>
                    )}
                  </div>
                  {task.type === 'pdf' && role === 'student' && (
                    <button type="button" className="classroom-secondary-button" onClick={() => openTaskPdf(task)}>
                      {task.reading?.isRead ? 'Read again' : 'Open PDF'}
                    </button>
                  )}
                  {task.type === 'question' && role === 'student' && !task.submission && (
                    <div className="classroom-answer-form">
                      <textarea
                        value={taskAnswer[task.id] || ''}
                        onChange={(event) => setTaskAnswer((current) => ({ ...current, [task.id]: event.target.value }))}
                        maxLength={5000}
                        placeholder="Type your answer"
                      />
                      <button type="button" className="classroom-primary-button" disabled={taskBusy} onClick={() => submitAnswer(task)}>Submit</button>
                    </div>
                  )}
                </article>
              )) : <p className="classroom-empty">Your teacher has not pushed a PDF or question yet.</p>}
            </div>
            {activePdf && (
              <div className="classroom-task-pdf-wrap">
                <div className="classroom-preview-heading">
                  <strong>{activePdf.title}</strong>
                  <button type="button" className="classroom-secondary-button" onClick={() => setActivePdf(null)}>Close PDF</button>
                </div>
                <ClassroomPdfReader
                  title={activePdf.title}
                  url={activePdf.url}
                  onProgress={(progress) => reportReadingProgress(activePdf.id, progress)}
                />
              </div>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function ClassroomWorkspace({ role, user }) {
  const [classrooms, setClassrooms] = useState([])
  const [selectedClassId, setSelectedClassId] = useState('')
  const [classTitle, setClassTitle] = useState('')
  const [classTitleDraft, setClassTitleDraft] = useState('')
  const [editingClassTitle, setEditingClassTitle] = useState(false)
  const [classCode, setClassCode] = useState('')
  const [resourceType, setResourceType] = useState('video')
  const [resourceTitle, setResourceTitle] = useState('')
  const [resourceFile, setResourceFile] = useState(null)
  const [preview, setPreview] = useState(null)
  const [roomOpen, setRoomOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [openingResourceId, setOpeningResourceId] = useState('')
  const [deletingResourceId, setDeletingResourceId] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const resourceFileInput = useRef(null)
  const roomOpenRef = useRef(roomOpen)
  const selectedClassIdRef = useRef(selectedClassId)

  useEffect(() => {
    roomOpenRef.current = roomOpen
    selectedClassIdRef.current = selectedClassId
  }, [roomOpen, selectedClassId])

  const refreshClassrooms = useCallback(async () => {
    try {
      const result = await getClassrooms()
      const currentSelectionExists = result.classrooms.some(
        (classroom) => classroom.id === selectedClassIdRef.current
      )
      if (selectedClassIdRef.current && !currentSelectionExists && roomOpenRef.current) {
        setRoomOpen(false)
        setNotice('The selected class is no longer available.')
      }
      setClassrooms(result.classrooms)
      setSelectedClassId((current) => (
        result.classrooms.some((classroom) => classroom.id === current)
          ? current
          : result.classrooms[0]?.id || ''
      ))
      setError('')
    } catch (requestError) {
      setError(requestError.message)
    }
  }, [])

  useEffect(() => {
    refreshClassrooms()
    const intervalId = window.setInterval(refreshClassrooms, role === 'student' ? 5000 : 30000)
    return () => window.clearInterval(intervalId)
  }, [refreshClassrooms, role])

  const selectedClass = classrooms.find((classroom) => classroom.id === selectedClassId) || null
  const activeClasses = classrooms.filter((classroom) => !classroom.isArchived)
  const archivedClasses = classrooms.filter((classroom) => classroom.isArchived)

  useEffect(() => {
    if (roomOpen && selectedClassId && !selectedClass) {
      setRoomOpen(false)
      setNotice('The selected class is no longer available.')
    }
  }, [roomOpen, selectedClass, selectedClassId])

  const handleCreateClassroom = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await createClassroom(classTitle)
      setClassrooms((current) => [result.classroom, ...current])
      setSelectedClassId(result.classroom.id)
      setClassTitle('')
      setNotice('Class created. Share its class code with your students.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  const handleJoinClassroom = async (event) => {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const result = await joinClassroom(classCode)
      setClassrooms((current) => [
        result.classroom,
        ...current.filter((classroom) => classroom.id !== result.classroom.id),
      ])
      setSelectedClassId(result.classroom.id)
      setClassCode('')
      setNotice(`Joined ${result.classroom.title}.`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  const saveClassTitle = async (event) => {
    event.preventDefault()
    if (!selectedClass) return
    setBusy(true)
    setError('')
    try {
      const result = await updateClassroomTitle(selectedClass.id, classTitleDraft)
      setClassrooms((current) => current.map((classroom) => (
        classroom.id === result.classroom.id ? result.classroom : classroom
      )))
      setEditingClassTitle(false)
      setNotice('Class name updated.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  const toggleClassArchive = async () => {
    if (!selectedClass) return
    const shouldArchive = !selectedClass.isArchived
    if (shouldArchive && !window.confirm(
      'Archive this class? Students will lose access, any live session will stop, and all uploaded files and records will be kept. You can restore the class later.'
    )) return
    setBusy(true)
    setError('')
    try {
      const result = await setClassroomArchived(selectedClass.id, shouldArchive)
      setClassrooms((current) => current.map((classroom) => (
        classroom.id === result.classroom.id ? result.classroom : classroom
      )))
      if (shouldArchive) setRoomOpen(false)
      setNotice(shouldArchive
        ? 'Class archived. Its files and records are retained; students can no longer access it.'
        : 'Class restored and visible to its students again.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setBusy(false)
    }
  }

  const handleUpload = async (event) => {
    event.preventDefault()
    if (!selectedClass || !resourceFile) return
    setUploading(true)
    setError('')
    try {
      await uploadClassroomResource(selectedClass.id, resourceFile, resourceType, resourceTitle)
      setResourceFile(null)
      setResourceTitle('')
      if (resourceFileInput.current) resourceFileInput.current.value = ''
      await refreshClassrooms()
      setNotice('Class resource uploaded and shared with joined students.')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setUploading(false)
    }
  }

  const openResource = async (resource) => {
    if (!selectedClass) return
    setOpeningResourceId(resource.id)
    setError('')
    try {
      const result = await getClassroomResourceLink(selectedClass.id, resource.id)
      setPreview({ ...resource, url: result.url })
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setOpeningResourceId('')
    }
  }

  const deleteVideo = async (resource) => {
    if (!selectedClass || !window.confirm(
      `Permanently delete "${resource.title}"? Students will no longer be able to watch it. This cannot be undone.`
    )) return
    setDeletingResourceId(resource.id)
    setError('')
    try {
      await deleteClassroomVideo(selectedClass.id, resource.id)
      if (preview?.id === resource.id) setPreview(null)
      await refreshClassrooms()
      setNotice(`"${resource.title}" was deleted.`)
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setDeletingResourceId('')
    }
  }

  const copyClassCode = async () => {
    if (!selectedClass?.code) return
    try {
      await navigator.clipboard.writeText(selectedClass.code)
      setNotice('Class code copied.')
    } catch (clipboardError) {
      setError(`Could not copy the class code: ${clipboardError.message}`)
    }
  }

  return (
    <section className="classroom-workspace">
      <div className="classroom-workspace-heading">
        <div>
          <span className="classroom-kicker">FOCUSLEARN CLASSROOM</span>
          <h2>{role === 'teacher' ? 'Your classes' : 'Teacher classes'}</h2>
          <p>{role === 'teacher'
            ? 'Create a room, start a two-way live class, or share lecture materials.'
            : 'Join with your teacher’s code to access live classes, recordings, and PDF notes.'}</p>
        </div>
      </div>

      {role === 'teacher' ? (
        <form className="classroom-create-form" onSubmit={handleCreateClassroom}>
          <label>
            <span>New class name</span>
            <input
              value={classTitle}
              onChange={(event) => setClassTitle(event.target.value)}
              placeholder="e.g. Software Engineering — Week 4"
              maxLength={160}
              required
            />
          </label>
          <button type="submit" className="classroom-primary-button" disabled={busy}>
            {busy ? 'Creating…' : 'Create class'}
          </button>
        </form>
      ) : (
        <form className="classroom-create-form" onSubmit={handleJoinClassroom}>
          <label>
            <span>Class code from your teacher</span>
            <input
              value={classCode}
              onChange={(event) => setClassCode(event.target.value.toUpperCase())}
              placeholder="Enter class code"
              maxLength={24}
              required
            />
          </label>
          <button type="submit" className="classroom-primary-button" disabled={busy}>
            {busy ? 'Joining…' : 'Join class'}
          </button>
        </form>
      )}

      {error && <p className="classroom-error" role="alert">{error}</p>}
      {notice && <p className="classroom-notice" role="status">{notice}</p>}

      <div className="classroom-layout">
        <div className="classroom-list">
          <h3>{role === 'teacher' ? 'Classes you manage' : 'Joined classes'}</h3>
          {classrooms.length ? [...activeClasses, ...archivedClasses].map((classroom) => (
            <button
              type="button"
              key={classroom.id}
              className={`classroom-list-item${classroom.id === selectedClassId ? ' is-selected' : ''}${classroom.isArchived ? ' is-archived' : ''}`}
              onClick={() => {
                setSelectedClassId(classroom.id)
                setPreview(null)
                setEditingClassTitle(false)
                setNotice('')
              }}
            >
              <span className="classroom-list-icon"><FileText size={17} /></span>
              <span className="classroom-list-copy">
                <strong>{classroom.title}</strong>
                <small>{classroom.isArchived
                  ? `Archived · ${classroom.resources.length} retained resource${classroom.resources.length === 1 ? '' : 's'}`
                  : classroom.isLive ? 'Live now' : `${classroom.resources.length} shared resource${classroom.resources.length === 1 ? '' : 's'}`}</small>
              </span>
              {classroom.isLive && <i className="classroom-live-dot" />}
            </button>
          )) : (
            <p className="classroom-empty">{role === 'teacher'
              ? 'Create a class to share its code, run live sessions, and upload materials.'
              : 'No joined classes yet. Enter the code provided by your teacher.'}</p>
          )}
        </div>

        {selectedClass && (
          <div className="classroom-detail">
            <div className="classroom-detail-heading">
              <div>
                <span className={`classroom-status${selectedClass.isLive ? ' is-live' : ''}`}>
                  {selectedClass.isArchived ? 'ARCHIVED CLASS' : selectedClass.isLive ? 'LIVE CLASS' : 'CLASSROOM'}
                </span>
                <h3>{selectedClass.title}</h3>
              </div>
              {role === 'teacher' ? (
                <div className="classroom-detail-actions">
                  {!selectedClass.isArchived && (
                    <button type="button" className="classroom-secondary-button" onClick={copyClassCode}>
                      <Copy size={14} /> Code: {selectedClass.code}
                    </button>
                  )}
                  <button
                    type="button"
                    className="classroom-secondary-button"
                    onClick={() => {
                      setClassTitleDraft(selectedClass.title)
                      setEditingClassTitle(true)
                    }}
                  >
                    <Pencil size={14} /> Edit name
                  </button>
                  <button type="button" className="classroom-secondary-button" onClick={toggleClassArchive} disabled={busy}>
                    {selectedClass.isArchived ? <RotateCcw size={14} /> : <Archive size={14} />}
                    {selectedClass.isArchived ? 'Restore class' : 'Archive class'}
                  </button>
                  {!selectedClass.isArchived && (
                    <button
                      type="button"
                      className="classroom-primary-button"
                      onClick={() => setRoomOpen(true)}
                    >
                      <Radio size={15} /> {selectedClass.isLive ? 'Open live room' : 'Start live class'}
                    </button>
                  )}
                </div>
              ) : (
                selectedClass.isLive ? (
                  <button type="button" className="classroom-primary-button" onClick={() => setRoomOpen(true)}>
                    <Video size={15} /> Join live class
                  </button>
                ) : <span className="classroom-waiting">Teacher is not live yet</span>
              )}
            </div>

            {editingClassTitle && role === 'teacher' && (
              <form className="classroom-rename-form" onSubmit={saveClassTitle}>
                <label>
                  <span>Class name</span>
                  <input
                    value={classTitleDraft}
                    onChange={(event) => setClassTitleDraft(event.target.value)}
                    maxLength={160}
                    required
                  />
                </label>
                <button type="submit" className="classroom-primary-button" disabled={busy}>
                  <Save size={14} /> {busy ? 'Saving…' : 'Save name'}
                </button>
                <button type="button" className="classroom-secondary-button" onClick={() => setEditingClassTitle(false)}>
                  <X size={14} /> Cancel
                </button>
              </form>
            )}

            {selectedClass.isArchived && (
              <p className="classroom-archive-notice">
                This class is hidden from students. Its resources, attendance, and tasks are retained; restore it to let students access it again.
              </p>
            )}

            {role === 'teacher' && !selectedClass.isArchived && (
              <form className="classroom-upload-form" onSubmit={handleUpload}>
                <label>
                  <span>Upload type</span>
                  <select value={resourceType} onChange={(event) => setResourceType(event.target.value)}>
                    <option value="video">Recorded video (MP4/WebM, max 250 MB)</option>
                    <option value="pdf">PDF notes (max 25 MB)</option>
                  </select>
                </label>
                <label>
                  <span>Resource title</span>
                  <input
                    value={resourceTitle}
                    onChange={(event) => setResourceTitle(event.target.value)}
                    placeholder="Optional title"
                    maxLength={160}
                  />
                </label>
                <label className="classroom-file-field">
                  <span>Choose {resourceType === 'video' ? 'video' : 'PDF notes'}</span>
                  <input
                    ref={resourceFileInput}
                    type="file"
                    accept={resourceType === 'video' ? 'video/mp4,video/webm,.mp4,.webm' : 'application/pdf,.pdf'}
                    onChange={(event) => setResourceFile(event.target.files?.[0] || null)}
                    required
                  />
                </label>
                <button type="submit" className="classroom-secondary-button" disabled={uploading || !resourceFile}>
                  <Upload size={15} /> {uploading ? 'Uploading…' : 'Upload resource'}
                </button>
              </form>
            )}

            <div className="classroom-resource-list">
              <h4>Recorded lectures and PDF notes</h4>
              {selectedClass.resources.length ? selectedClass.resources.map((resource) => (
                <div className="classroom-resource-item" key={resource.id}>
                  <span className="classroom-resource-icon">
                    {resource.type === 'video' ? <Video size={16} /> : <FileText size={16} />}
                  </span>
                  <span className="classroom-resource-copy">
                    <strong>{resource.title}</strong>
                    <small>{resource.originalName} · {(resource.sizeBytes / (1024 * 1024)).toFixed(1)} MB</small>
                  </span>
                  <button
                    type="button"
                    className="classroom-secondary-button"
                    onClick={() => openResource(resource)}
                    disabled={openingResourceId === resource.id || deletingResourceId === resource.id}
                  >
                    {openingResourceId === resource.id
                      ? 'Loading…'
                      : resource.type === 'video' ? 'Watch' : 'Open PDF'}
                  </button>
                  {role === 'teacher' && resource.type === 'video' && (
                    <button
                      type="button"
                      className="classroom-secondary-button classroom-danger-button"
                      onClick={() => deleteVideo(resource)}
                      disabled={deletingResourceId === resource.id}
                      aria-label={`Permanently delete ${resource.title}`}
                    >
                      <Trash2 size={14} /> {deletingResourceId === resource.id ? 'Deleting…' : 'Delete video'}
                    </button>
                  )}
                </div>
              )) : <p className="classroom-empty">No recordings or notes have been uploaded to this class.</p>}
            </div>

            {preview && (
              <div className="classroom-resource-preview">
                <div className="classroom-preview-heading">
                  <strong>{preview.title}</strong>
                  <button type="button" className="classroom-secondary-button" onClick={() => setPreview(null)}>Close</button>
                </div>
                {preview.type === 'video'
                  ? <video controls playsInline src={preview.url} />
                  : <iframe title={preview.title} src={preview.url} />}
              </div>
            )}
          </div>
        )}
      </div>

      {roomOpen && selectedClass && (
        <LiveClassRoom
          classroom={selectedClass}
          role={role}
          user={user}
          onExit={(message = '') => {
            setRoomOpen(false)
            if (message) setNotice(message)
            refreshClassrooms()
          }}
        />
      )}
    </section>
  )
}

export default ClassroomWorkspace
