import { randomUUID } from 'node:crypto'
import { access, cp, mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'

/** Local adapter contract: settings(), changeDirectory(path), readArchive(), writeArchive(items), mediaDirectory(), mediaPath(id). */
export function createLocalProvider({ root }) {
  const defaultDirectory = path.join(root, 'data')
  const settingsFile = path.join(root, 'storage-settings.json')
  let directory = defaultDirectory

  async function initialize() {
    try {
      const settings = JSON.parse(await readFile(settingsFile, 'utf8'))
      if (typeof settings.directory === 'string' && path.isAbsolute(settings.directory)) directory = path.resolve(settings.directory)
    } catch { /* first run */ }
    await mkdir(mediaDirectory(), { recursive: true })
    try { await readFile(path.join(directory, 'archive.json')) }
    catch { await writeFile(path.join(directory, 'archive.json'), '[]\n', 'utf8') }
  }

  const mediaDirectory = () => path.join(directory, 'media')
  const mediaPath = id => path.join(mediaDirectory(), id)

  async function settings() { return { directory } }
  async function readArchive() { return JSON.parse(await readFile(path.join(directory, 'archive.json'), 'utf8')) }
  async function writeArchive(items) {
    const archive = path.join(directory, 'archive.json')
    const temp = archive + '.tmp'
    await writeFile(temp, JSON.stringify(items, null, 2) + '\n', 'utf8')
    await rename(temp, archive)
  }

  async function changeDirectory(requested) {
    if (!requested || !path.isAbsolute(requested)) throw new Error('请输入完整的绝对路径。')
    const target = path.resolve(requested)
    if (target === directory) return { directory, unchanged: true }
    const inside = (parent, child) => child.toLowerCase().startsWith(parent.toLowerCase() + path.sep)
    if (inside(directory, target) || inside(target, directory)) throw new Error('新路径不能是当前收藏目录的父目录或子目录。')

    await mkdir(target, { recursive: true })
    await access(target)
    const existing = await readdir(target)
    if (existing.includes('archive.json')) {
      const archive = JSON.parse(await readFile(path.join(target, 'archive.json'), 'utf8'))
      if (!Array.isArray(archive)) throw new Error('目标文件夹中的 archive.json 格式无效。')
      await mkdir(path.join(target, 'media'), { recursive: true })
      await saveSettings(target)
      directory = target
      return { directory, loadedExisting: true }
    }
    if (existing.includes('media')) throw new Error('目标文件夹已有 media 文件夹但没有 archive.json，为避免覆盖，请选择其他路径。')

    const staging = path.join(target, `.moments-transfer-${randomUUID()}`)
    try {
      await cp(directory, staging, { recursive: true, errorOnExist: true, force: false })
      await rename(path.join(staging, 'archive.json'), path.join(target, 'archive.json'))
      try { await rename(path.join(staging, 'media'), path.join(target, 'media')) }
      catch (error) { if (error?.code !== 'ENOENT') throw error }
      await rm(staging, { recursive: true, force: true })
      await saveSettings(target)
      directory = target
      return { directory, copied: true }
    } catch (error) {
      await rm(staging, { recursive: true, force: true }).catch(() => {})
      throw error
    }
  }

  async function saveSettings(target) {
    const temp = settingsFile + '.tmp'
    await writeFile(temp, JSON.stringify({ directory: target }, null, 2) + '\n', 'utf8')
    await rename(temp, settingsFile)
  }

  return { initialize, settings, changeDirectory, readArchive, writeArchive, mediaDirectory, mediaPath }
}
