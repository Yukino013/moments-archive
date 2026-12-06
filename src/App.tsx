import { useEffect, useMemo, useState } from 'react'
import { ArrowDownToLine, ArrowLeft, ArrowRight, BookOpen, Check, Clock3, Film, Gamepad2, GalleryHorizontal, Grid2X2, ImagePlus, Moon, Plus, Search, Sparkles, Star, Sun, X } from 'lucide-react'
import { deleteFile, loadMoments, needsVideoCompression, prepareFileForCloud, readFile, saveFile, saveMoments } from './storage'
import { mediaTypes, typeMeta, type MediaType, type Moment } from './types'
import MediaViewer from './components/MediaViewer'
import { Route, Routes, useNavigate } from 'react-router-dom'
import MomentDetailPage from './MomentDetailPage'
import StorageNotice from './components/StorageNotice'
import CloudGate from './cloud/CloudGate'
import { storageMode } from './cloud/client'

function UploadPreview({ moment, interactive = false }: { moment: Moment; interactive?: boolean }) {
  const [url, setUrl] = useState('')
  useEffect(() => {
    let current = ''
    if (moment.fileId) void readFile(moment.fileId).then(blob => { if (blob) { current = URL.createObjectURL(blob); setUrl(current) } })
    return () => { if (current) URL.revokeObjectURL(current) }
  }, [moment.fileId])
  if (!url) return <div className={'art art-' + moment.type}><span>{typeMeta[moment.type].icon}</span><Sparkles size={16} /></div>
  if (moment.fileType?.startsWith('video/')) return <MediaViewer src={url} title={moment.title} compact={!interactive}/>
  if (moment.fileType?.startsWith('image/')) return <div className="art media-art"><img src={url} alt={moment.title} /></div>
  return <div className="quote-art">{moment.quote || '把喜欢的句子，留在这里。'}</div>
}

function ArchivePage() {
  const navigate = useNavigate()
  const [items, setItems] = useState<Moment[]>([])
  const [ready, setReady] = useState(false)
  const [active, setActive] = useState<MediaType | '全部'>('全部')
  const [search, setSearch] = useState('')
  const [dialog, setDialog] = useState(false)
  const [view, setView] = useState<'carousel' | 'grid'>('carousel')
  const [newest, setNewest] = useState(true)
  const [page, setPage] = useState(1)
  const [slide, setSlide] = useState(0)
  const [theme, setTheme] = useState<'day' | 'night'>('day')
  const [type, setType] = useState<MediaType>('漫画')
  const [file, setFile] = useState<File | null>(null)
  const [quote, setQuote] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => { void loadMoments().then(setItems).catch(error => window.alert(error.message)).finally(() => setReady(true)) }, [])
  const visible = useMemo(() => {
    const result = items.filter(item => (active === '全部' || item.type === active) && (!search || [item.title, item.source, item.note, item.quote, ...item.tags].join(' ').toLowerCase().includes(search.toLowerCase())))
    return result.sort((a, b) => newest ? b.createdAt.localeCompare(a.createdAt) : a.createdAt.localeCompare(b.createdAt))
  }, [items, active, search, newest])
  const pageSize = 6
  const pageCount = Math.max(1, Math.ceil(visible.length / pageSize))
  const pageItems = visible.slice((page - 1) * pageSize, page * pageSize)
  const carouselItems = visible.slice(0, 8)
  useEffect(() => { const turn = (event: KeyboardEvent) => { if (['INPUT','TEXTAREA','SELECT'].includes((event.target as HTMLElement)?.tagName || '')) return; if (event.key === 'ArrowRight') setSlide(x => Math.min(carouselItems.length - 1, x + 1)); if (event.key === 'ArrowLeft') setSlide(x => Math.max(0, x - 1)) }; window.addEventListener('keydown', turn); return () => window.removeEventListener('keydown', turn) }, [carouselItems.length])
  useEffect(() => { setPage(1); setSlide(0) }, [active, search])
  const count = (t: MediaType) => items.filter(item => item.type === t).length
  function startCreate(t: MediaType = '漫画') { setType(t); setFile(null); setQuote(''); setDialog(true) }
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget); setSaving(true)
    try {
      let fileId: string | undefined
      const upload = file ? await prepareFileForCloud(file) : null
      if (upload) fileId = await saveFile(upload)
      const item: Moment = { id: crypto.randomUUID(), type, title: String(form.get('title')), source: String(form.get('source')), note: String(form.get('note')), tags: String(form.get('tags')).split(/[,，]/).map(x => x.trim()).filter(Boolean), createdAt: new Date().toISOString().slice(0, 10), fileId, fileName: upload?.name, fileType: upload?.type, quote: quote || undefined }
      const next = [item, ...items]
      await saveMoments(next)
      setItems(next); setDialog(false); setActive(type)
    } finally { setSaving(false) }
  }
  async function toggleFavorite(item: Moment) { const next = items.map(x => x.id === item.id ? { ...x, favorite: !x.favorite } : x); await saveMoments(next); setItems(next) }
  async function remove(item: Moment) { const next = items.filter(x => x.id !== item.id); await saveMoments(next); if (item.fileId) await deleteFile(item.fileId); setItems(next) }
  function exportArchive() { const blob = new Blob([JSON.stringify(items, null, 2)], { type: 'application/json' }); const link = document.createElement('a'); link.href = URL.createObjectURL(blob); link.download = '精彩时刻-档案索引.json'; link.click(); URL.revokeObjectURL(link.href) }

  return <div className="app-shell" data-theme={theme}><div className="book-frame">
    <header className="topbar"><a className="brand" href="#top"><span className="brand-mark">✿</span><span>精彩时刻<small>绘画收藏册 · 私人收藏</small></span></a><span className="book-header-label">一册心动 · 慢慢翻阅</span><div className="top-actions"><span className="saved-count"><i /> {items.length} 条收藏</span><StorageNotice/><button className="round-icon theme-toggle" title={theme === 'day' ? '切换夜间模式' : '切换日间模式'} onClick={() => setTheme(theme === 'day' ? 'night' : 'day')}>{theme === 'day' ? <Moon size={17}/> : <Sun size={17}/>}</button><button className="round-icon" title="导出档案索引" onClick={exportArchive}><ArrowDownToLine size={17}/></button></div></header>
    <main id="top"><section className="collection"><div className="collection-head"><div><div className="eyebrow">私人珍藏</div><h1>{active === '全部' ? '心动收藏夹' : active + '收藏夹'}<span>。</span></h1><p className="section-intro">把那些让心跳快了一拍的瞬间，好好收藏。</p></div><div className="collection-tools"><label className="search"><Search size={16}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="找找某个瞬间…"/><kbd>/</kbd></label><button className="add-button" onClick={() => startCreate(active === '全部' ? '漫画' : active)}><Plus size={16}/> 添加收藏</button></div></div>
    <div className="category-chips"><button className={active === '全部' ? 'chosen' : ''} onClick={() => setActive('全部')}>全部瞬间 <span>{items.length}</span></button>{mediaTypes.map(t => <button key={t} className={active === t ? 'chosen' : ''} onClick={() => setActive(t)}>{typeMeta[t].icon} {t} <span>{count(t)}</span></button>)}</div>
    <div className="browse-bar"><div className="view-switch"><button className={view === 'carousel' ? 'active' : ''} onClick={() => setView('carousel')}><GalleryHorizontal size={15}/> 轮播</button><button className={view === 'grid' ? 'active' : ''} onClick={() => setView('grid')}><Grid2X2 size={15}/> 网格</button></div><button className={'sort-button ' + (newest ? 'active' : '')} onClick={() => setNewest(x => !x)}><Clock3 size={14}/>{newest ? '最新收录' : '最早收录'}</button></div>
    {view === 'carousel' ? <><div className="book-stage"><div className="book-spread book-spread-index">
<aside className="index-page">
<div className="index-kicker">目录　·　壹</div><h2>这一册的目录</h2><p>{ready ? '最近收录的心动，翻开看看。' : '正在读取本机档案…'}</p>
<div className="index-list">{carouselItems.map((entry, index) => <button key={entry.id} className={slide === index ? 'current' : ''} onClick={() => navigate('/moments/' + entry.id)}><span className="index-number">{String(index + 1).padStart(2, '0')}</span><span className="index-entry"><small>{typeMeta[entry.type].icon}　{entry.type}　·　{entry.source}</small><strong>{entry.title}</strong></span><span className="index-page-number">{index * 2 + 2}</span></button>)}</div>
<div className="index-bottom"><span>共收藏 {visible.length} 个瞬间</span><button onClick={() => startCreate(active === '全部' ? '漫画' : active)}><Plus size={14}/> 添一页</button></div>
</aside>
<article className="detail-page page-enter" key={carouselItems[slide]?.id || 'empty'}>{carouselItems[slide] ? <><div className="detail-topline"><span>{typeMeta[carouselItems[slide].type].icon}　{carouselItems[slide].type}珍藏</span><span>{String(slide * 2 + 2).padStart(2, '0')} — {String(slide * 2 + 3).padStart(2, '0')}</span></div><div className="detail-media"><UploadPreview moment={carouselItems[slide]} interactive/><button className={'favorite ' + (carouselItems[slide].favorite ? 'is-favorite' : '')} onClick={() => toggleFavorite(carouselItems[slide])} aria-label="收藏"><Star size={20} fill={carouselItems[slide].favorite ? 'currentColor' : 'none'}/></button></div><div className="detail-copy"><div className="source-line">{carouselItems[slide].source || '未注明来源'}</div><h2>{carouselItems[slide].title}</h2><button className="open-detail-link" onClick={() => navigate('/moments/' + carouselItems[slide].id)}>查看完整信息与管理　→</button>{carouselItems[slide].quote && <blockquote>{carouselItems[slide].quote}</blockquote>}<p>{carouselItems[slide].note}</p><div className="book-caption"><div className="tags">{carouselItems[slide].tags.map(tag => <span key={tag}>#{tag}</span>)}</div><time>{carouselItems[slide].createdAt}</time></div></div><button className="delete-link" onClick={() => void remove(carouselItems[slide])} aria-label="删除此记录"><X size={14}/></button><button className="page-corner" aria-label="翻到下一页" onClick={() => setSlide(x => Math.min(carouselItems.length - 1, x + 1))}/></> : <div className="empty-state"><h3>这一页还在等待新的故事</h3><button className="add-button" onClick={() => startCreate(active === '全部' ? '漫画' : active)}><Plus size={16}/> 添加收藏</button></div>}</article>
</div></div><div className="carousel-controls"><button onClick={() => setSlide(x => Math.max(0, x - 1))} disabled={slide === 0} aria-label="上一页"><ArrowLeft size={17}/></button><span>第 {String(Math.min(slide + 1, carouselItems.length)).padStart(2, '0')} 页 <i>/</i> 共 {String(carouselItems.length).padStart(2, '0')} 页</span><button onClick={() => setSlide(x => Math.min(carouselItems.length - 1, x + 1))} disabled={slide >= carouselItems.length - 1} aria-label="下一页"><ArrowRight size={17}/></button></div></> : <><div className="card-grid">{pageItems.map(item => <article className="moment-card" key={item.id}><div className="card-cover"><UploadPreview moment={item} interactive/><span className={'type-sticker sticker-' + item.type}>{typeMeta[item.type].icon} {item.type}</span><button className={'favorite ' + (item.favorite ? 'is-favorite' : '')} onClick={() => toggleFavorite(item)} aria-label="收藏"><Star size={17} fill={item.favorite ? 'currentColor' : 'none'}/></button></div><div className="card-content"><div className="source-line">{item.source || '未注明来源'}</div><h3><button className="moment-title-link" onClick={() => navigate('/moments/' + item.id)}>{item.title}</button></h3>{item.quote && <blockquote>{item.quote}</blockquote>}<p>{item.note}</p><div className="card-bottom"><div className="tags">{item.tags.map(tag => <span key={tag}>#{tag}</span>)}</div><time>{item.createdAt}</time></div><button className="delete-link" onClick={() => void remove(item)} aria-label="删除此记录"><X size={13}/></button></div></article>)}</div>{visible.length === 0 ? <div className="empty-state"><div>✿</div><h3>{search ? '还没找到这个瞬间' : '这里还空着，等你来填满'}</h3><p>当某一格、某一帧、某句话触动你，就把它收进来吧。</p><button className="add-button" onClick={() => startCreate(active === '全部' ? '漫画' : active)}><Plus size={16}/> 添加第一份收藏</button></div> : <div className="pagination"><span>共 {visible.length} 条收藏</span><div>{Array.from({ length: pageCount }, (_, i) => <button key={i} className={page === i + 1 ? 'active' : ''} onClick={() => setPage(i + 1)}>{i + 1}</button>)}</div><span>{page} / {pageCount} 页</span></div>}</>}
    <footer className="page-footer"><span>✿　把喜欢的世界，好好收藏。</span><span>收藏每一个心动　✦　始于 2026</span></footer></section></main></div>
    {dialog && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setDialog(false) }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title"><button className="modal-close" onClick={() => setDialog(false)} aria-label="关闭"><X size={20}/></button><div className="modal-eyebrow">新的一页 · 收藏瞬间</div><h2 id="modal-title">把心动留在这里<span>✦</span></h2><form onSubmit={e => void submit(e)}><label className="field">这次收藏的类型<select value={type} onChange={e => { setType(e.target.value as MediaType); setFile(null) }}>{mediaTypes.map(t => <option key={t}>{t}</option>)}</select></label><label className="field">给这一刻起个名字<input name="title" required maxLength={80} placeholder="比如：那一格的眼神"/></label><div className="form-row"><label className="field">作品 / 来源<input name="source" placeholder="作品名或出处"/></label><label className="field">标签<input name="tags" placeholder="热血, 命运, 台词"/></label></div><label className="upload-zone"><input type="file" accept={typeMeta[type].accept} onChange={e => { const f = e.target.files?.[0] || null; setFile(f); if (type === '小说' && f) void f.text().then(setQuote) }} /><span className="upload-icon">{type === '漫画' ? <ImagePlus/> : type === '小说' ? <BookOpen/> : type === '游戏' ? <Gamepad2/> : <Film/>}</span><strong>{file ? file.name : typeMeta[type].hint}</strong><small>{file ? (file.size / 1024 / 1024).toFixed(1) + ' MB' + (needsVideoCompression(file) ? ' · 上传前自动压缩成可播放视频' : '') : storageMode === 'supabase' ? '选择文件，保存到你的私人云端收藏' : '点击选择文件，内容保存在当前设备'}</small></label>{type === '小说' && <label className="field">摘录文字<textarea value={quote} onChange={e => setQuote(e.target.value)} rows={4} placeholder="粘贴或从 TXT 导入喜欢的段落…"/></label>}<label className="field">为什么想记住它？<textarea name="note" rows={2} placeholder="当时的心情，或这个瞬间对你的意义…"/></label><button className="submit-button" disabled={saving}>{saving ? '正在收藏…' : <><Check size={17}/> 好好收藏这一刻</>}</button></form></section></div>}
  </div>
}

export default function App() {
  const routes = <Routes><Route path="/" element={<ArchivePage/>}/><Route path="/moments/:id" element={<MomentDetailPage/>}/><Route path="*" element={<ArchivePage/>}/></Routes>
  return storageMode === 'supabase' ? <CloudGate>{routes}</CloudGate> : routes
}
