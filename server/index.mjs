import express from 'express'
import multer from 'multer'
import { randomUUID } from 'node:crypto'
import { mkdtemp, rm, stat, unlink } from 'node:fs/promises'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ffmpeg from '@ffmpeg-installer/ffmpeg'
import { createLocalProvider } from './providers/local-provider.mjs'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const providerName = process.env.STORAGE_PROVIDER || 'local'
if (providerName !== 'local') throw new Error(`存储提供器「${providerName}」尚未配置。当前可用：local。`)
const storage = createLocalProvider({ root })
await storage.initialize()
const runFile = promisify(execFile)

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
const compressUpload = multer({
  storage: multer.diskStorage({
    destination: (_request, _file, done) => done(null, tmpdir()),
    filename: (_request, file, done) => done(null, `${randomUUID()}${path.extname(file.originalname).slice(0, 16).replace(/[^.\w-]/g, '') || '.video'}`),
  }),
  limits: { fileSize: 2 * 1024 * 1024 * 1024, files: 1 },
})

async function encodeCloudVideo(sourcePath, outputPath) {
  let duration = 0
  try { await runFile(ffmpeg.path, ['-hide_banner', '-i', sourcePath], { windowsHide: true, maxBuffer: 2 * 1024 * 1024 }) }
  catch (error) {
    const details = String(error.stderr || error.message || '')
    const match = details.match(/Duration:\s*(\d+):(\d+):([\d.]+)/)
    if (match) duration = Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
  }
  if (!Number.isFinite(duration) || duration <= 0) throw new Error('无法读取视频时长或视频编码格式不受支持。')

  const totalKbps = Math.floor((42_000_000 * 8 / duration / 1000) * 0.88)
  const audioKbps = Math.min(128, Math.max(48, Math.floor(totalKbps * 0.08)))
  const videoKbps = Math.max(180, totalKbps - audioKbps)
  await runFile(ffmpeg.path, [
    '-hide_banner', '-loglevel', 'error', '-y', '-i', sourcePath,
    '-map', '0:v:0', '-map', '0:a:0?', '-map_metadata', '-1',
    '-vf', 'scale=1280:1280:force_original_aspect_ratio=decrease',
    '-c:v', 'libx264', '-preset', 'veryfast', '-b:v', `${videoKbps}k`, '-maxrate', `${Math.ceil(videoKbps * 1.1)}k`, '-bufsize', `${videoKbps * 2}k`,
    '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', `${audioKbps}k`, '-movflags', '+faststart', outputPath,
  ], { windowsHide: true, maxBuffer: 4 * 1024 * 1024, timeout: 20 * 60 * 1000 })
  const info = await stat(outputPath)
  if (info.size > 48_000_000) throw new Error('压缩后仍超过云端单文件上限，请换用更短的视频。')
  return info.size
}

async function sendCompressedVideo(sourcePath, response, cleanupSource = async () => {}) {
  const directory = await mkdtemp(path.join(tmpdir(), 'moments-compress-'))
  const outputPath = path.join(directory, 'compressed.mp4')
  try { await encodeCloudVideo(sourcePath, outputPath) }
  catch (error) {
    await Promise.allSettled([rm(directory, { recursive: true, force: true }), cleanupSource()])
    throw error
  }
  response.type('video/mp4')
  await new Promise(resolve => response.download(outputPath, 'compressed.mp4', error => {
    if (error && !response.headersSent) response.status(500).json({ error: '发送压缩视频失败。' })
    void Promise.allSettled([rm(directory, { recursive: true, force: true }), cleanupSource()]).then(resolve)
  }))
}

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
app.post('/api/compress-upload', compressUpload.single('file'), async (request, response) => {
  if (!request.file) return response.status(400).json({ error: '没有收到视频文件。' })
  if (!request.file.mimetype.startsWith('video/')) {
    await unlink(request.file.path).catch(() => {})
    return response.status(400).json({ error: '只支持压缩视频文件。' })
  }
  try { await sendCompressedVideo(request.file.path, response, () => unlink(request.file.path).catch(() => {})) }
  catch (error) { response.status(422).json({ error: error.message || '视频压缩失败。' }) }
})
app.post('/api/media/:id/compress', async (request, response) => {
  const id = request.params.id
  if (path.basename(id) !== id || !/^[\w-]+\.[\w-]+$/.test(id)) return response.sendStatus(400)
  try { await sendCompressedVideo(storage.mediaPath(id), response) }
  catch (error) { response.status(422).json({ error: error.message || '视频压缩失败。' }) }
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
