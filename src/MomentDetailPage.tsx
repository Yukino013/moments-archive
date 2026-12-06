import { useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, Check, Moon, Pencil, Sun, Trash2, X } from 'lucide-react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { deleteFile, loadMoments, needsVideoCompression, prepareFileForCloud, readFile, saveFile, saveMoments } from './storage'
import MediaViewer from './components/MediaViewer'
import StorageNotice from './components/StorageNotice'
import { typeMeta, type Moment } from './types'

function Attachment({ item }: { item: Moment }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let objectUrl = ''
    let cancelled = false
    if (item.fileId) void readFile(item.fileId).then(blob => { if (blob && !cancelled) { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl) } })
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl) }
  }, [item.fileId])
  if (item.fileType?.startsWith('video/')) return <MediaViewer fileId={item.fileId} title={item.title} />
  if (url && item.fileType?.startsWith('image/')) return <img className="detail-image" src={url} alt={item.title}/>
  if (item.type === '小说') return <div className="detail-quote">“{item.quote || item.note || '此处还没有摘录文字。'}”</div>
  return <div className="detail-art">{typeMeta[item.type].icon}</div>
}

export default function MomentDetailPage() {
  const { id = '' } = useParams()
  const navigate = useNavigate()
  const [item, setItem] = useState<Moment | null>(null)
  const [editing, setEditing] = useState(false)
  const [replacement, setReplacement] = useState<File | null>(null)
  const [theme, setTheme] = useState<'day' | 'night'>('day')
  useEffect(() => { let cancelled = false; void loadMoments().then(items => { if (!cancelled) setItem(items.find(entry => entry.id === id) || null) }); setEditing(false); return () => { cancelled = true } }, [id])

  async function update(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!item) return
    const form = new FormData(event.currentTarget)
    let fileId = item.fileId
    let upload = replacement
    if (replacement) {
      upload = await prepareFileForCloud(replacement)
      fileId = await saveFile(upload)
      if (item.fileId) await deleteFile(item.fileId)
    }
    const updated: Moment = { ...item, title: String(form.get('title')), source: String(form.get('source')), note: String(form.get('note')), quote: String(form.get('quote') || ''), tags: String(form.get('tags')).split(/[,，]/).map(value => value.trim()).filter(Boolean), fileId, fileName: upload?.name || item.fileName, fileType: upload?.type || item.fileType }
    const all = await loadMoments()
    await saveMoments(all.map(entry => entry.id === updated.id ? updated : entry))
    setItem(updated); setReplacement(null); setEditing(false)
  }

  async function remove() {
    if (!item || !window.confirm('确定要删除这条收藏吗？删除后无法恢复。')) return
    if (item.fileId) await deleteFile(item.fileId)
    await saveMoments((await loadMoments()).filter(entry => entry.id !== item.id))
    navigate('/')
  }

  return <div className="app-shell" data-theme={theme}><div className="book-frame detail-book-frame">
    <header className="topbar"><Link className="brand" to="/"><span className="brand-mark">✿</span><span>精彩时刻<small>绘画收藏册 · 私人收藏</small></span></Link><span className="book-header-label">收藏详情 · 单页阅读</span><div className="top-actions"><StorageNotice/><button className="round-icon theme-toggle" title={theme === 'day' ? '切换夜间模式' : '切换日间模式'} onClick={() => setTheme(theme === 'day' ? 'night' : 'day')}>{theme === 'day' ? <Moon size={17}/> : <Sun size={17}/>}</button><Link className="round-icon back-icon" to="/" aria-label="返回目录"><ArrowLeft size={17}/></Link></div></header>
    <main className="moment-detail-main">{!item ? <div className="detail-not-found"><h1>没有找到这条收藏</h1><p>它可能已经被删除，或当前浏览器里还没有同步这条记录。</p><Link className="detail-action" to="/">返回收藏目录</Link></div> : <><div className="detail-route-head"><Link to="/" className="back-to-book"><ArrowLeft size={16}/> 返回目录</Link><span>第 {item.createdAt} 页</span></div><article className="detail-sheet"><div className="detail-attachment"><Attachment item={item}/></div><div className="detail-information"><div className="detail-type-label">{typeMeta[item.type].icon}　{item.type}珍藏</div><h1>{item.title}</h1><p className="detail-source">作品 / 来源　{item.source || '未注明'}</p>{item.quote && <blockquote>{item.quote}</blockquote>}<p className="detail-note">{item.note || '没有添加备注。'}</p><div className="detail-tags">{item.tags.map(tag => <span key={tag}>#{tag}</span>)}</div><dl className="detail-metadata"><div><dt>收录日期</dt><dd>{item.createdAt}</dd></div><div><dt>收藏类型</dt><dd>{item.type}</dd></div>{item.fileName && <div><dt>本地附件</dt><dd title={item.fileName}>{item.fileName}</dd></div>}</dl><div className="detail-actions"><button className="detail-action primary" onClick={() => setEditing(true)}><Pencil size={15}/> 修改这条记录</button><button className="detail-action danger" onClick={() => void remove()}><Trash2 size={15}/> 删除</button></div></div></article></>}
    </main>
  </div>
  {editing && item && <div className="modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setEditing(false) }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="edit-heading"><button className="modal-close" onClick={() => setEditing(false)} aria-label="关闭"><X size={20}/></button><div className="modal-eyebrow">编辑收藏</div><h2 id="edit-heading">修改这一页</h2><form onSubmit={event => void update(event)}><label className="field">标题<input name="title" defaultValue={item.title} required/></label><div className="form-row"><label className="field">作品 / 来源<input name="source" defaultValue={item.source}/></label><label className="field">标签<input name="tags" defaultValue={item.tags.join(', ')}/></label></div>{item.type === '小说' && <label className="field">摘录文字<textarea name="quote" rows={4} defaultValue={item.quote}/></label>}<label className="field">备注<textarea name="note" rows={3} defaultValue={item.note}/></label><label className="field">替换附件<input type="file" accept={typeMeta[item.type].accept} onChange={event => setReplacement(event.target.files?.[0] || null)}/>{replacement && <small>已选择：{replacement.name}{needsVideoCompression(replacement) ? ' · 上传前自动压缩成可播放视频' : ''}</small>}</label><button className="submit-button"><Check size={16}/> 保存修改</button></form></section></div>}
  </div>
}
