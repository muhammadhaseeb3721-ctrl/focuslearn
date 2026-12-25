import { useEffect, useRef, useState } from 'react'

const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
const WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm'
const STATIC_ABSENCE_SECONDS = 15
const MOVEMENT_DELTA_THRESHOLD = 0.0025

const distance = (first, second) => Math.hypot(first.x - second.x, first.y - second.y)

const eyeAspectRatio = (landmarks, indices) => {
  const [outer, upperA, upperB, inner, lowerA, lowerB] = indices.map((index) => landmarks[index])
  return (distance(upperA, lowerA) + distance(upperB, lowerB)) / (2 * distance(outer, inner))
}

function FaceLivenessMonitor({ stream, enabled, onMetrics, reportIntervalMs = 10000 }) {
  const videoRef = useRef(null)
  const onMetricsRef = useRef(onMetrics)
  onMetricsRef.current = onMetrics

  const metricsRef = useRef({
    camera_on: false,
    face_present: false,
    live_status: 'unverified',
    attendance_status: 'PRESENT',
    eyes_closed_seconds: 0,
    blink_count: 0,
    movement_score: 0,
    static_seconds: 0,
    face_in_frame_pct: 0,
    head_movement_pct: 0,
    eye_open_pct: 0,
    status_detail: 'Camera liveness check is not active.',
  })
  const [metrics, setMetrics] = useState(metricsRef.current)
  const [loadError, setLoadError] = useState('')

  useEffect(() => {
    let cancelled = false
    let animationFrame = 0
    let lastDetectionAt = 0
    let closedSince = 0
    let headDroppedSince = 0
    let noseEyeBaseline = null
    let lastEar = 1
    let lastBlinkAt = performance.now()
    let lastMovementAt = performance.now()
    let noFaceSince = 0
    let previousPoint = null
    let blinkCount = 0
    let movementSamples = []
    let landmarker

    const publish = (next) => {
      metricsRef.current = next
      setMetrics(next)
    }

    if (!enabled || !stream?.getVideoTracks().some((track) => track.enabled && track.readyState === 'live')) {
      publish({
        camera_on: false,
        face_present: false,
        live_status: 'camera_off',
        attendance_status: 'PRESENT',
        eyes_closed_seconds: 0,
        blink_count: blinkCount,
        movement_score: 0,
        static_seconds: 0,
        face_in_frame_pct: 0,
        head_movement_pct: 0,
        eye_open_pct: 0,
        status_detail: 'Camera is off.',
      })
      setLoadError('')
      return () => {}
    }

    const video = videoRef.current
    if (!video) return () => {}
    video.srcObject = stream

    const processFrame = (now) => {
      if (cancelled) return
      animationFrame = requestAnimationFrame(processFrame)
      if (video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA || now - lastDetectionAt < 400) return
      lastDetectionAt = now

      try {
        const result = landmarker.detectForVideo(video, now)
        const landmarks = result.faceLandmarks?.[0]
        if (!landmarks) {
          closedSince = 0
          headDroppedSince = 0
          noseEyeBaseline = null
          previousPoint = null
          movementSamples = []
          if (!noFaceSince) noFaceSince = now
          const noFaceSeconds = (now - noFaceSince) / 1000
          const isAbsent = noFaceSeconds >= STATIC_ABSENCE_SECONDS
          publish({
            camera_on: true,
            face_present: false,
            live_status: 'away',
            attendance_status: isAbsent ? 'ABSENT' : 'PRESENT',
            eyes_closed_seconds: 0,
            blink_count: blinkCount,
            movement_score: 0,
            static_seconds: Number(noFaceSeconds.toFixed(1)),
            face_in_frame_pct: 0,
            head_movement_pct: 0,
            eye_open_pct: 0,
            status_detail: isAbsent
              ? 'No face detected for 15 seconds — marked ABSENT.'
              : 'No face detected in the camera frame.',
          })
          return
        }

        // Face is back in frame — reset no-face timer
        noFaceSince = 0

        const ear = (
          eyeAspectRatio(landmarks, [33, 159, 158, 133, 145, 153])
          + eyeAspectRatio(landmarks, [362, 386, 387, 263, 374, 380])
        ) / 2
        const eyeMidY = (landmarks[33].y + landmarks[263].y) / 2
        const nose = landmarks[1]
        const noseEyeDistance = nose.y - eyeMidY
        if (noseEyeBaseline === null) noseEyeBaseline = noseEyeDistance
        if (noseEyeDistance - noseEyeBaseline > 0.04) {
          if (!headDroppedSince) headDroppedSince = now
        } else {
          headDroppedSince = 0
        }

        let movedThisFrame = false
        if (ear < 0.19) {
          if (!closedSince) closedSince = now
        } else {
          if (lastEar < 0.19) {
            blinkCount += 1
            lastBlinkAt = now
            movedThisFrame = true
          }
          closedSince = 0
        }
        lastEar = ear

        if (previousPoint) {
          const frameDelta = Math.hypot(nose.x - previousPoint.x, nose.y - previousPoint.y)
          if (frameDelta >= MOVEMENT_DELTA_THRESHOLD) {
            movedThisFrame = true
          }
        } else {
          movedThisFrame = true
        }
        previousPoint = { x: nose.x, y: nose.y }

        if (movedThisFrame) {
          lastMovementAt = now
        }

        movementSamples.push({ at: now, x: nose.x, y: nose.y })
        movementSamples = movementSamples.filter((sample) => now - sample.at <= 15000)
        const xRange = movementSamples.length
          ? Math.max(...movementSamples.map((sample) => sample.x)) - Math.min(...movementSamples.map((sample) => sample.x))
          : 0
        const yRange = movementSamples.length
          ? Math.max(...movementSamples.map((sample) => sample.y)) - Math.min(...movementSamples.map((sample) => sample.y))
          : 0
        const movementScore = Math.min(1, (xRange + yRange) / 0.05)
        const eyesClosedSeconds = closedSince ? (now - closedSince) / 1000 : 0
        const headDroppedSeconds = headDroppedSince ? (now - headDroppedSince) / 1000 : 0
        const staticSeconds = Math.max(0, (now - lastMovementAt) / 1000)
        const hasLongObservation = movementSamples.length >= 30 && now - movementSamples[0].at >= 14000
        const noRecentBlink = now - lastBlinkAt >= STATIC_ABSENCE_SECONDS * 1000
        const staticFor15Seconds = staticSeconds >= STATIC_ABSENCE_SECONDS
        const likelyStaticPhoto = staticFor15Seconds || (hasLongObservation && noRecentBlink && xRange + yRange < 0.008)
        const sleeping = eyesClosedSeconds >= 5 || headDroppedSeconds >= 5

        const headMovementPct = Math.round(Math.max(0, Math.min(100, movementScore * 100)))
        const eyeOpenPct = Math.round(Math.max(0, Math.min(100, 100 - Math.min(5, eyesClosedSeconds) * 20)))

        publish({
          camera_on: true,
          face_present: true,
          live_status: likelyStaticPhoto ? 'spoof' : sleeping ? 'sleeping' : 'active',
          attendance_status: likelyStaticPhoto ? 'ABSENT' : 'PRESENT',
          eyes_closed_seconds: Number(eyesClosedSeconds.toFixed(1)),
          blink_count: blinkCount,
          movement_score: Number(movementScore.toFixed(4)),
          static_seconds: Number(staticSeconds.toFixed(1)),
          face_in_frame_pct: 100,
          head_movement_pct: headMovementPct,
          eye_open_pct: eyeOpenPct,
          status_detail: likelyStaticPhoto
            ? 'No face/head movement detected for 15 seconds — marked ABSENT.'
            : sleeping
              ? eyesClosedSeconds >= 5
                ? 'Eyes appear closed for more than five seconds.'
                : 'Head position appears lowered for more than five seconds.'
              : '',
        })
      } catch (error) {
        setLoadError(`Local face analysis stopped: ${error.message}`)
        publish({
          camera_on: true,
          face_present: false,
          live_status: 'unverified',
          attendance_status: 'PRESENT',
          eyes_closed_seconds: 0,
          blink_count: blinkCount,
          movement_score: 0,
          static_seconds: 0,
          face_in_frame_pct: 0,
          head_movement_pct: 0,
          eye_open_pct: 0,
          status_detail: 'Liveness check unavailable; attendance was not inferred from face analysis.',
        })
        cancelled = true
      }
    }

    const loadModel = async () => {
      try {
        const { FaceLandmarker, FilesetResolver } = await import('@mediapipe/tasks-vision')
        const fileset = await FilesetResolver.forVisionTasks(WASM_URL)
        const options = {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: 'GPU' },
          runningMode: 'VIDEO',
          numFaces: 1,
        }
        try {
          landmarker = await FaceLandmarker.createFromOptions(fileset, options)
        } catch {
          landmarker = await FaceLandmarker.createFromOptions(fileset, {
            ...options,
            baseOptions: { modelAssetPath: MODEL_URL, delegate: 'CPU' },
          })
        }
        if (cancelled) {
          landmarker.close()
          return
        }
        animationFrame = requestAnimationFrame(processFrame)
      } catch (error) {
        if (cancelled) return
        setLoadError(`Could not load the local face check: ${error.message}`)
        publish({
          camera_on: true,
          face_present: false,
          live_status: 'unverified',
          attendance_status: 'PRESENT',
          eyes_closed_seconds: 0,
          blink_count: blinkCount,
          movement_score: 0,
          static_seconds: 0,
          face_in_frame_pct: 0,
          head_movement_pct: 0,
          eye_open_pct: 0,
          status_detail: 'Liveness check unavailable; attendance was not inferred from face analysis.',
        })
      }
    }
    loadModel()

    return () => {
      cancelled = true
      cancelAnimationFrame(animationFrame)
      landmarker?.close()
      video.srcObject = null
    }
  }, [enabled, stream])

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      onMetricsRef.current?.(metricsRef.current)
    }, reportIntervalMs)
    return () => window.clearInterval(intervalId)
  }, [reportIntervalMs])

  return (
    <>
      <video ref={videoRef} autoPlay muted playsInline className="classroom-analysis-video" aria-hidden="true" />
      {loadError && <p className="classroom-notice" role="status">{loadError}</p>}
      {metrics.live_status === 'sleeping' && (
        <p className="classroom-live-alert" role="alert">Possible drowsiness detected. Please sit upright and check your camera.</p>
      )}
      {metrics.live_status === 'spoof' && (
        <p className="classroom-live-alert" role="alert">No movement detected for 15 seconds — attendance marked ABSENT. Resume movement to return to PRESENT.</p>
      )}
    </>
  )
}

export default FaceLivenessMonitor
