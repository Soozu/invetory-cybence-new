import { useEffect, useRef, useState } from 'react'
import { Camera, SwitchCamera } from 'lucide-react'
import { Button, IconButton } from './ui.jsx'

export default function ScanCamera({ captured, close, full, busy = false, hasPages = false }) {
  const video = useRef(null)
  const [facing, setFacing] = useState('environment')
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [capturing, setCapturing] = useState(false)

  useEffect(() => {
    const frame = video.current
    let stream
    let active = true
    setReady(false)
    setError('')
    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setError('Camera access requires HTTPS or localhost and a supported browser. You can still choose files.')
        return
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1920 } },
          audio: false,
        })
        if (!active) {
          stream.getTracks().forEach(track => track.stop())
          return
        }
        stream.getVideoTracks()[0].onended = () => {
          if (active) { setReady(false); setError('Camera disconnected. Reopen the camera or choose files.') }
        }
        frame.srcObject = stream
      } catch (failure) {
        if (active) setError(failure.name === 'NotAllowedError'
          ? 'Camera access was denied. Allow access in your browser settings or choose files.'
          : 'Camera unavailable. Check that the camera is connected and free, or choose files.')
      }
    }
    start()
    return () => {
      active = false
      stream?.getTracks().forEach(track => track.stop())
      frame.srcObject = null
    }
  }, [facing])

  async function capture() {
    const frame = video.current
    if (!frame.videoWidth || !frame.videoHeight || full || busy || capturing) return
    const canvas = document.createElement('canvas')
    setCapturing(true)
    try {
      const scale = Math.min(1, 2200 / Math.max(frame.videoWidth, frame.videoHeight))
      canvas.width = Math.round(frame.videoWidth * scale)
      canvas.height = Math.round(frame.videoHeight * scale)
      canvas.getContext('2d').drawImage(frame, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', 0.94))
      if (!blob) throw new Error()
      if (video.current === frame) await captured(new File([blob], 'Camera scan.jpg', { type: 'image/jpeg' }))
    } catch {
      setError('The photo could not be captured. Reopen the camera and try again.')
    } finally {
      canvas.width = canvas.height = 0
      setCapturing(false)
    }
  }

  return <div className="space-y-3">
    {error && <p role="alert" className="text-sm text-rose-600 dark:text-rose-300">{error}</p>}
    <div className={error ? 'hidden' : 'relative overflow-hidden rounded-xl bg-slate-950'}>
      <video ref={video} autoPlay muted playsInline onLoadedData={() => setReady(true)}
        className="h-[min(42dvh,380px)] w-full object-contain" aria-label="Camera preview"/>
      {!ready && <p className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-white" role="status">Waiting for camera access…</p>}
      {ready && <div className="pointer-events-none absolute inset-[8%] rounded-sm border border-dashed border-white/70" aria-hidden="true"/>}
    </div>
    <div className="flex flex-wrap items-center justify-center gap-2">
      {!error && <>
        <IconButton type="button" icon={SwitchCamera} label="Switch camera" disabled={capturing || busy}
          onClick={() => setFacing(value => value === 'environment' ? 'user' : 'environment')}/>
        <Button type="button" icon={Camera} disabled={!ready || full || busy} loading={capturing} onClick={capture}>Capture page</Button>
      </>}
      <Button type="button" variant="secondary" disabled={capturing || busy} onClick={close}>{hasPages ? 'Review pages' : 'Close camera'}</Button>
    </div>
  </div>
}
