import { useEffect, useState, type FormEvent } from 'react'
import { Cloud, Database, HardDrive, LoaderCircle, X } from 'lucide-react'
import { cloudProjectUrl, storageMode } from '../cloud/client'
import { migrateLocalArchiveToCloud } from '../storage'

type StorageSettings = { directory: string }

export default function StorageNotice() {
  const isCloud = storageMode === 'supabase'
  const [open, setOpen] = useState(false)
  const [directory, setDirectory] = useState('')
  const [nextDirectory, setNextDirectory] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState(false)

  useEffect(() => {
    if (!open || isCloud) return
    void fetch('/api/settings/storage').then(async response => {
      if (!response.ok) throw new Error('读取当前保存路径失败')
      const settings = await response.json() as StorageSettings
      setDirectory(settings.directory); setNextDirectory(settings.directory)
    }).catch(reason => { setError(true); setMessage(reason.message) })
  }, [open, isCloud])

  async function changeDirectory(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (nextDirectory.trim() === directory) { setMessage('当前已使用这个文件夹。'); setError(false); return }
    if (!window.confirm('将当前收藏和附件复制到新文件夹并切换保存位置。旧文件夹会保留一份原始备份。继续吗？')) return
    setBusy(true); setMessage('正在复制收藏和附件…'); setError(false)
    try {
      const response = await fetch('/api/settings/storage', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ directory: nextDirectory.trim() }) })
      const result = await response.json() as StorageSettings & { error?: string; loadedExisting?: boolean }
      if (!response.ok) throw new Error(result.error || '切换路径失败')
      setDirectory(result.directory); setNextDirectory(result.directory)
      if (result.loadedExisting) { setMessage('已切换到该文件夹现有的收藏档案，正在重新读取…'); window.setTimeout(() => window.location.reload(), 700) }
      else setMessage('已将当前收藏复制到新路径并切换，原文件夹保留为备份。')
    } catch (reason) { setError(true); setMessage(reason instanceof Error ? reason.message : '切换路径失败') }
    finally { setBusy(false) }
  }

  async function importLocalArchive() {
    if (!window.confirm('将把本机收藏复制到当前云端账号。超过 50 MB 的视频会压缩为可播放视频后上传，原视频和本机档案会保留在这台电脑。继续吗？')) return
    setBusy(true); setError(false); setMessage('正在压缩并上传本机收藏和媒体附件…')
    try {
      const count = await migrateLocalArchiveToCloud()
      setMessage(`合并完成，云端现有 ${count} 条收藏，正在重新读取…`)
      window.setTimeout(() => window.location.reload(), 900)
    } catch (reason) { setError(true); setMessage(reason instanceof Error ? reason.message : '导入本机收藏失败') }
    finally { setBusy(false) }
  }

  return <>
    <button className="storage-trigger" onClick={() => { setMessage(''); setError(false); setOpen(true) }}>{isCloud ? <Cloud size={14}/> : <Database size={14}/>} {isCloud ? '云端存储' : '保存位置'}</button>
    {open && <div className="storage-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) setOpen(false) }}><section className="storage-dialog storage-settings" role="dialog" aria-modal="true" aria-labelledby="storage-title"><button className="storage-close" onClick={() => setOpen(false)} aria-label="关闭" disabled={busy}><X size={18}/></button><div className="storage-icon">{isCloud ? <Cloud size={20}/> : <HardDrive size={20}/>}</div><small>{isCloud ? '跨设备私人收藏' : '本机档案设置'}</small><h2 id="storage-title">{isCloud ? '收藏已连接云端' : '收藏保存位置'}</h2>{isCloud ? <><p>登录后的电脑和手机共用同一份云端收藏。档案信息保存在 Supabase 数据库，附件保存在私有对象存储中。</p><div className="current-directory"><span>云端项目</span><code>{cloudProjectUrl || '尚未配置'}</code><small>私有存储桶：moments-media　·　账号权限隔离</small></div><div className="storage-detail"><div><b>条目信息</b><span>云端数据库 moments_archives</span></div><div><b>图片、视频与 TXT</b><span>私有云存储 moments-media</span></div></div><button className="path-submit" disabled={busy} onClick={() => void importLocalArchive()}>{busy && <LoaderCircle className="spin" size={15}/>} {busy ? '正在导入…' : '从这台电脑导入本机收藏'}</button>{message && <p className={'storage-message ' + (error ? 'error' : '')}>{message}</p>}<p className="storage-footnote">第一次导入需在存有本机收藏的电脑上进行。上传和浏览由 Supabase 账号授权。</p></> : <><p>打开网页时会从此文件夹读取收藏；新增、修改和上传的内容也会写回这里。</p><div className="current-directory"><span>当前文件夹</span><code title={directory}>{directory || '正在读取…'}</code><small>条目：archive.json　·　附件：media 文件夹</small></div><form className="path-form" onSubmit={changeDirectory}><label htmlFor="archive-path">更改保存文件夹</label><input id="archive-path" value={nextDirectory} onChange={event => setNextDirectory(event.target.value)} placeholder={'例如：D:\\我的收藏'} required/><small>可切换到已有的 archive.json 档案，或指定新文件夹；为避免覆盖，新路径中的 media 文件夹会被拒绝。</small><button className="path-submit" disabled={busy || !nextDirectory.trim()}>{busy && <LoaderCircle className="spin" size={15}/>} {busy ? '正在迁移…' : '复制并切换到此路径'}</button></form>{message && <p className={'storage-message ' + (error ? 'error' : '')}>{message}</p>}<div className="storage-detail"><div><b>条目信息</b><span>archive.json</span></div><div><b>图片、视频与 TXT</b><span>media 文件夹</span></div></div><p className="storage-footnote">切换到新文件夹会复制全部现有收藏，旧文件夹不会删除；切换到已有档案则会读取该档案。云端尚未配置；备份时复制当前文件夹即可。</p></>}</section></div>}
  </>
}
