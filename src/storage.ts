import type { Moment } from './types'
import { requireCloud, storageMode } from './cloud/client'

const API = '/api'
const LEGACY_KEYS = ['moments-archive-v2', 'moments-archive-v1']

async function legacyFile(id: string): Promise<Blob | undefined> {
  return new Promise(resolve => {
    const request = indexedDB.open('moments-archive', 1)
    request.onerror = () => resolve(undefined)
    request.onsuccess = () => {
      const db = request.result
      if (!db.objectStoreNames.contains('attachments')) { db.close(); resolve(undefined); return }
      const get = db.transaction('attachments').objectStore('attachments').get(id)
      get.onsuccess = () => { const file = get.result as Blob | undefined; db.close(); resolve(file) }
      get.onerror = () => { db.close(); resolve(undefined) }
    }
  })
}

async function migrateBrowserArchive(serverItems: Moment[]): Promise<Moment[]> {
  if (serverItems.length) return serverItems
  const raw = LEGACY_KEYS.map(key => localStorage.getItem(key)).find(Boolean)
  if (!raw) return serverItems
  const legacy = JSON.parse(raw) as Moment[]
  for (const item of legacy) {
    if (!item.fileId) continue
    const oldBlob = await legacyFile(item.fileId)
    if (oldBlob) {
      const upload = new File([oldBlob], item.fileName || '附件', { type: item.fileType || oldBlob.type })
      item.fileId = await saveFile(upload)
    } else item.fileId = undefined
  }
  await saveMoments(legacy)
  LEGACY_KEYS.forEach(key => localStorage.removeItem(key))
  await new Promise<void>(resolve => {
    const request = indexedDB.deleteDatabase('moments-archive')
    request.onsuccess = request.onerror = request.onblocked = () => resolve()
  })
  return legacy
}

export async function loadMoments(): Promise<Moment[]> {
  if (storageMode === 'supabase') {
    const client = requireCloud()
    const { data: auth, error: authError } = await client.auth.getUser()
    if (authError) throw authError
    if (!auth.user) return []
    const { data, error } = await client.from('moments_archives').select('items').eq('user_id', auth.user.id).maybeSingle()
    if (error) throw error
    return (data?.items || []) as Moment[]
  }
  const response = await fetch(`${API}/moments`)
  if (!response.ok) throw new Error('无法读取本机收藏档案')
  const items = await response.json() as Moment[]
  return migrateBrowserArchive(items)
}

export async function saveMoments(items: Moment[]): Promise<void> {
  if (storageMode === 'supabase') {
    const client = requireCloud()
    const { data: auth, error: authError } = await client.auth.getUser()
    if (authError) throw authError
    if (!auth.user) throw new Error('请先登录云端收藏账号。')
    const { error } = await client.from('moments_archives').upsert({ user_id: auth.user.id, items, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
    if (error) throw error
    return
  }
  const response = await fetch(`${API}/moments`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(items) })
  if (!response.ok) throw new Error('无法保存到本机档案文件')
}

export const CLOUD_UPLOAD_LIMIT_BYTES = 50_000_000

export function needsVideoCompression(file: File): boolean {
  return storageMode === 'supabase' && file.type.startsWith('video/') && file.size > CLOUD_UPLOAD_LIMIT_BYTES
}

export async function prepareFileForCloud(file: File): Promise<File> {
  if (!needsVideoCompression(file)) return file
  const form = new FormData()
  form.append('file', file)
  let response: Response
  try { response = await fetch(`${API}/compress-upload`, { method: 'POST', body: form }) }
  catch { throw new Error('大视频压缩需要本机收藏服务。请在这台电脑打开本机导入页后重试。') }
  if (!response.ok) {
    const result = await response.json().catch(() => ({})) as { error?: string }
    throw new Error(result.error || '视频压缩失败，原文件未上传。')
  }
  const compressed = await response.blob()
  if (compressed.size > CLOUD_UPLOAD_LIMIT_BYTES) throw new Error('压缩后的视频仍超过云端单文件上限，原文件未上传。')
  const stem = file.name.replace(/\.[^.]+$/, '') || '视频'
  return new File([compressed], `${stem}-压缩版.mp4`, { type: 'video/mp4' })
}

export async function saveFile(file: File): Promise<string> {
  if (storageMode === 'supabase') {
    const client = requireCloud()
    const { data: auth, error: authError } = await client.auth.getUser()
    if (authError) throw authError
    if (!auth.user) throw new Error('请先登录云端收藏账号。')
    const extension = file.name.includes('.') ? file.name.slice(file.name.lastIndexOf('.')).replace(/[^.\w-]/g, '') : ''
    const id = `${auth.user.id}/${crypto.randomUUID()}${extension}`
    const { error } = await client.storage.from('moments-media').upload(id, file, { contentType: file.type || 'application/octet-stream', upsert: false })
    if (error) throw error
    return id
  }
  const form = new FormData()
  form.append('file', file)
  const response = await fetch(`${API}/media`, { method: 'POST', body: form })
  if (!response.ok) throw new Error('附件写入本机文件夹失败')
  const result = await response.json() as { id: string }
  return result.id
}

export async function readFile(id: string): Promise<Blob | undefined> {
  if (storageMode === 'supabase') {
    const { data, error } = await requireCloud().storage.from('moments-media').createSignedUrl(id, 90)
    if (error) throw error
    const response = await fetch(data.signedUrl)
    return response.ok ? response.blob() : undefined
  }
  const response = await fetch(`${API}/media/${encodeURIComponent(id)}`)
  return response.ok ? response.blob() : undefined
}

export async function deleteFile(id: string): Promise<void> {
  if (storageMode === 'supabase') {
    const { error } = await requireCloud().storage.from('moments-media').remove([id])
    if (error) throw error
    return
  }
  const response = await fetch(`${API}/media/${encodeURIComponent(id)}`, { method: 'DELETE' })
  if (!response.ok) throw new Error('无法删除本机附件')
}

export async function migrateLocalArchiveToCloud(): Promise<number> {
  const client = requireCloud()
  const { data: auth, error: authError } = await client.auth.getUser()
  if (authError) throw authError
  if (!auth.user) throw new Error('请先登录云端收藏账号。')
  const { data: current, error: lookupError } = await client.from('moments_archives').select('items').eq('user_id', auth.user.id).maybeSingle()
  if (lookupError) throw lookupError
  const cloudItems = (current?.items || []) as Moment[]
  const cloudIds = new Set(cloudItems.map(item => item.id))

  const response = await fetch(`${API}/moments`)
  if (!response.ok) throw new Error('无法读取本机档案。请在本机启动 npm run dev 后再导入。')
  const items = await response.json() as Moment[]
  const additions = items.filter(item => !cloudIds.has(item.id))
  for (const item of additions) {
    if (!item.fileId) continue
    const localMedia = await fetch(`${API}/media/${encodeURIComponent(item.fileId)}`)
    if (!localMedia.ok) { item.fileId = undefined; continue }
    const blob = await localMedia.blob()
    const name = item.fileName || '附件'
    let upload = new File([blob], name, { type: item.fileType || blob.type })
    if (needsVideoCompression(upload)) {
      const compressedResponse = await fetch(`${API}/media/${encodeURIComponent(item.fileId)}/compress`, { method: 'POST' })
      if (!compressedResponse.ok) {
        const result = await compressedResponse.json().catch(() => ({})) as { error?: string }
        throw new Error(result.error || '视频压缩失败，原文件未上传。')
      }
      const compressed = await compressedResponse.blob()
      if (compressed.size > CLOUD_UPLOAD_LIMIT_BYTES) throw new Error('压缩后的视频仍超过云端单文件上限，原文件未上传。')
      const stem = name.replace(/\.[^.]+$/, '') || '视频'
      upload = new File([compressed], `${stem}-压缩版.mp4`, { type: 'video/mp4' })
    }
    item.fileName = upload.name
    item.fileType = upload.type
    item.fileId = await saveFile(upload)
  }
  const merged = [...cloudItems, ...additions]
  await saveMoments(merged)
  return merged.length
}
