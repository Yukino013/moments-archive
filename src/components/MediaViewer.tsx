import { useEffect, useRef, useState } from 'react'
import { Maximize, Pause, Play } from 'lucide-react'
import { readFile } from '../storage'

type Props = { src?: string; fileId?: string; title: string; compact?: boolean }

export default function MediaViewer({ src, fileId, title, compact = false }: Props) {
  const video = useRef<HTMLVideoElement>(null)
  const [url, setUrl] = useState(src || '')
  const [playing, setPlaying] = useState(false)
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    if (src) { setUrl(src); return }
    let objectUrl = ''
    let cancelled = false
    if (fileId) void readFile(fileId).then(blob => {
      if (blob && !cancelled) { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl) }
    })
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [src, fileId])

  function togglePlayback() {
    if (!video.current) return
    if (video.current.paused) void video.current.play()
    else video.current.pause()
  }

  return <div className={'video-viewer ' + (compact ? 'compact' : '') + (playing ? ' playing' : '')}>
    {url && <video ref={video} src={url} playsInline preload="metadata" onClick={togglePlayback} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onTimeUpdate={() => { if (video.current?.duration) setProgress(video.current.currentTime / video.current.duration * 100) }} aria-label={title + '视频预览'} />}
    <button className="viewer-play" onClick={togglePlayback} aria-label={playing ? '暂停视频' : '播放视频'}>{playing ? <Pause size={compact ? 16 : 22} fill="currentColor"/> : <Play size={compact ? 17 : 24} fill="currentColor"/>}</button>
    <div className="viewer-controls"><button onClick={togglePlayback} aria-label={playing ? '暂停' : '播放'}>{playing ? <Pause size={15}/> : <Play size={15}/>}</button><input aria-label="视频进度" type="range" min="0" max="100" value={progress} onChange={e => { if (video.current?.duration) { const value = Number(e.target.value); video.current.currentTime = value / 100 * video.current.duration; setProgress(value) } }}/><button onClick={() => void video.current?.requestFullscreen()} aria-label="全屏播放"><Maximize size={14}/></button></div>
  </div>
}
