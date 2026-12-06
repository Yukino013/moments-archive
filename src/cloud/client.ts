import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL
const key = import.meta.env.VITE_SUPABASE_ANON_KEY
export const storageMode = import.meta.env.VITE_STORAGE_PROVIDER || 'local'
export const cloudProjectUrl = url || ''
export const cloudReady = storageMode === 'supabase' && Boolean(url && key)
export const cloudClient = cloudReady ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } }) : null

export function requireCloud() {
  if (!cloudReady || !cloudClient) throw new Error('云端尚未配置，请先填写 Supabase 项目地址与公开 anon key。')
  return cloudClient
}
