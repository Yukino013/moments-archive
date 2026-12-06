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
  if (current?.items?.length) throw new Error('云端账号已有收藏，为避免覆盖，本次没有导入。')

  const response = await fetch(`${API}/moments`)
  if (!response.ok) throw new Error('无法读取本机档案。请在本机启动 npm run dev 后再导入。')
  const items = await response.json() as Moment[]
  for (const item of items) {
    if (!item.fileId) continue
    const localMedia = await fetch(`${API}/media/${encodeURIComponent(item.fileId)}`)
    if (!localMedia.ok) { item.fileId = undefined; continue }
    const blob = await localMedia.blob()
    const name = item.fileName || '附件'
    item.fileId = await saveFile(new File([blob], name, { type: item.fileType || blob.type }))
  }
  await saveMoments(items)
  return items.length
}
