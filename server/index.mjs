import express from 'express'
import multer from 'multer'
import { randomUUID } from 'node:crypto'
import { unlink } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createLocalProvider } from './providers/local-provider.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const providerName = process.env.STORAGE_PROVIDER || 'local'
if (providerName !== 'local') throw new Error(`存储提供器「${providerName}」尚未配置。当前可用：local。`)
const storage = createLocalProvider({ root })
await storage.initialize()

const app = express()
app.use(express.json({ limit: '12mb' }))

const upload = multer({
  storage: multer.diskStorage({
    destination: (_request, _file, done) => { void storage.initialize().then(() => done(null, storage.mediaDirectory()), done) },
    filename: (_request, file, done) => {
      const extension = path.extname(file.originalname).slice(0, 16).replace(/[^.\w-]/g, '')
      done(null, `${randomUUID()}${extension}`)
    },
  }),
  limits: { fileSize: 2 * 1024 * 1024 * 1024, files: 1 },
})

app.get('/api/settings/storage', async (_request, response) => response.json(await storage.settings()))
app.post('/api/settings/storage', async (request, response) => {
  try { response.json(await storage.changeDirectory(String(request.body?.directory || '').trim())) }
  catch (error) { response.status(400).json({ error: error.message || '切换保存路径失败' }) }
})

app.get('/api/moments', async (_request, response) => {
  try { response.json(await storage.readArchive()) }
  catch { response.status(500).json({ error: '无法读取收藏档案' }) }
})
app.put('/api/moments', async (request, response) => {
  if (!Array.isArray(request.body)) return response.status(400).json({ error: '档案格式无效' })
  try { await storage.writeArchive(request.body); response.json({ saved: request.body.length }) }
  catch { response.status(500).json({ error: '无法保存收藏档案' }) }
})

app.post('/api/media', upload.single('file'), (request, response) => {
  if (!request.file) return response.status(400).json({ error: '没有收到附件' })
  response.status(201).json({ id: request.file.filename })
})
app.get('/api/media/:id', (request, response) => {
  const id = request.params.id
  if (path.basename(id) !== id || !/^[\w-]+\.[\w-]+$/.test(id)) return response.sendStatus(400)
  response.sendFile(storage.mediaPath(id), error => { if (error && !response.headersSent) response.sendStatus(404) })
})
app.delete('/api/media/:id', async (request, response) => {
  const id = request.params.id
  if (path.basename(id) !== id || !/^[\w-]+\.[\w-]+$/.test(id)) return response.sendStatus(400)
  try { await unlink(storage.mediaPath(id)); response.sendStatus(204) }
  catch (error) { if (error?.code === 'ENOENT') response.sendStatus(204); else response.sendStatus(500) }
})

app.listen(3001, '127.0.0.1', () => console.log('本机收藏服务：http://127.0.0.1:3001'))
