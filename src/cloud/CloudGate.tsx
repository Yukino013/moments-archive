import { useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { Cloud, LoaderCircle, LogOut, UserRound } from 'lucide-react'
import type { Session } from '@supabase/supabase-js'
import { cloudClient, cloudReady, storageMode } from './client'

function CloudLogin() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('')
    try {
      const result = register
        ? await cloudClient!.auth.signUp({ email, password })
        : await cloudClient!.auth.signInWithPassword({ email, password })
      if (result.error) throw result.error
      setMessage(register ? '注册请求已发送，请查收邮箱完成验证。' : '登录成功，正在打开收藏册…')
    } catch (error) { setMessage(error instanceof Error ? error.message : '登录失败') }
    finally { setBusy(false) }
  }
  return <div className="cloud-gate"><section className="cloud-login"><div className="cloud-login-mark"><Cloud size={24}/></div><small>跨设备私人收藏</small><h1>登录你的收藏册</h1><p>登录后可在电脑和手机上浏览、上传同一份收藏。</p><form onSubmit={submit}><label>邮箱<input type="email" value={email} onChange={event => setEmail(event.target.value)} required autoComplete="email" placeholder="name@example.com"/></label><label>密码<input type="password" value={password} onChange={event => setPassword(event.target.value)} required minLength={8} autoComplete={register ? 'new-password' : 'current-password'} placeholder="至少 8 位"/></label><button className="cloud-submit" disabled={busy}>{busy && <LoaderCircle className="spin" size={16}/>} {register ? '创建账号' : '登录'}</button></form>{message && <p className="cloud-message">{message}</p>}<button className="cloud-switch" onClick={() => { setRegister(value => !value); setMessage('') }}>{register ? '已有账号？登录' : '还没有账号？创建一个'}</button><p className="cloud-private-note">你的收藏由账号权限保护，仅登录后可读取。</p></section></div>
}

export default function CloudGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  useEffect(() => {
    if (!cloudReady || !cloudClient) { setLoading(false); return }
    void cloudClient.auth.getSession().then(({ data }) => setSession(data.session)).finally(() => setLoading(false))
    const { data } = cloudClient.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])
  if (storageMode === 'supabase' && !cloudReady) return <div className="cloud-config-error">已切换到云端模式，但 Supabase 配置未完成。请在项目根目录设置 <code>.env.local</code>，填写项目 URL 和 anon key。</div>
  if (loading) return <div className="cloud-loading"><LoaderCircle className="spin"/> 正在连接收藏…</div>
  if (!session) return <CloudLogin/>
  return <>{children}<button className="cloud-user-button" title="退出登录" onClick={() => void cloudClient?.auth.signOut()}><UserRound size={15}/>{session.user.email}<LogOut size={14}/></button></>
}
