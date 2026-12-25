import { useEffect, useRef, useState } from 'react'
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'

function ClassroomPdfReader({ title, url, onProgress }) {
  const readerRef = useRef(null)
  const onProgressRef = useRef(onProgress)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    onProgressRef.current = onProgress
  }, [onProgress])

  useEffect(() => {
    let cancelled = false
    let documentHandle
    const container = readerRef.current
    if (!container) return () => {}
    container.replaceChildren()
    setError('')
    setLoading(true)

    const renderPdf = async () => {
      try {
        const pdfjs = await import('pdfjs-dist')
        pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl
        documentHandle = await pdfjs.getDocument(url).promise
        if (cancelled) return
        const width = Math.max(320, container.clientWidth || 720)
        for (let pageNumber = 1; pageNumber <= documentHandle.numPages; pageNumber += 1) {
          const page = await documentHandle.getPage(pageNumber)
          if (cancelled) return
          const baseViewport = page.getViewport({ scale: 1 })
          const viewport = page.getViewport({ scale: Math.min(1.5, width / baseViewport.width) })
          const canvas = document.createElement('canvas')
          canvas.className = 'classroom-pdf-page'
          canvas.width = Math.floor(viewport.width * window.devicePixelRatio)
          canvas.height = Math.floor(viewport.height * window.devicePixelRatio)
          canvas.style.width = `${Math.floor(viewport.width)}px`
          canvas.style.height = `${Math.floor(viewport.height)}px`
          container.appendChild(canvas)
          const context = canvas.getContext('2d')
          if (!context) throw new Error('This browser cannot render the PDF.')
          await page.render({
            canvasContext: context,
            viewport,
            transform: window.devicePixelRatio === 1
              ? undefined
              : [window.devicePixelRatio, 0, 0, window.devicePixelRatio, 0, 0],
          }).promise
        }
        if (!cancelled) setLoading(false)
      } catch (renderError) {
        if (!cancelled) {
          setError(`Could not display this PDF: ${renderError.message}`)
          setLoading(false)
        }
      }
    }
    renderPdf()

    return () => {
      cancelled = true
      documentHandle?.destroy()
      container.replaceChildren()
    }
  }, [url])

  useEffect(() => {
    let activeSeconds = 0
    let scrolled = false
    let maxProgress = 0
    const container = readerRef.current
    if (!container) return () => {}

    const trackScroll = () => {
      if (container.scrollTop > 20) scrolled = true
      const scrollable = container.scrollHeight - container.clientHeight
      if (scrollable > 0) {
        maxProgress = Math.max(maxProgress, Math.min(100, (container.scrollTop / scrollable) * 100))
      } else if (container.scrollHeight > 0) {
        maxProgress = 100
      }
    }
    container.addEventListener('scroll', trackScroll, { passive: true })
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible' && document.hasFocus()) activeSeconds += 1
      if (activeSeconds >= 10) {
        if (container.children.length === 1) {
          scrolled = true
          maxProgress = 100
        }
        onProgressRef.current({
          active_seconds: activeSeconds,
          scrolled,
          progress_pct: Number(maxProgress.toFixed(1)),
        })
        activeSeconds = 0
      }
    }, 1000)

    return () => {
      window.clearInterval(intervalId)
      container.removeEventListener('scroll', trackScroll)
      if (activeSeconds > 0) {
        onProgressRef.current({
          active_seconds: activeSeconds,
          scrolled,
          progress_pct: Number(maxProgress.toFixed(1)),
        })
      }
    }
  }, [url])

  return (
    <section className="classroom-pdf-reader" aria-label={`PDF reader: ${title}`}>
      <strong>{title}</strong>
      {loading && <p className="classroom-empty">Loading PDF pages…</p>}
      {error && <p className="classroom-error" role="alert">{error}</p>}
      <div ref={readerRef} className="classroom-pdf-pages" />
      <small>Reading time counts only while this tab is visible and focused. Scroll progress is an estimate.</small>
    </section>
  )
}

export default ClassroomPdfReader
