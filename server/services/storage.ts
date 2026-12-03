import fs from 'node:fs/promises'
import path from 'node:path'
import mime from 'mime-types'
import { type H3Event, createError, setHeader } from 'h3'
import { StoredFile } from './db'
import { get as getConfig } from './config'
import { handleCache } from '../lib/API'
import { useLogger } from '../lib/logger'

const log = useLogger('storage')

/**
 * normalize an untrusted relative path into a storage key
 * (forward slashes, no leading slash, no `.` / `..` segments)
 */
export function normalizeKey(untrustedPath: string): string {
  const segments = untrustedPath.replace(/\\/g, '/').split('/').filter(s => s && s !== '.')
  if (!segments.length || segments.some(s => s === '..')) {
    throw new Error('Invalid storage path')
  }
  return segments.join('/')
}

export async function putFile(key: string, data: Buffer, mimeType?: string) {
  const normalized = normalizeKey(key)
  await StoredFile.upsert({
    path: normalized,
    data,
    size: data.length,
    mime_type: mimeType || mime.lookup(normalized) || 'application/octet-stream'
  })
  return normalized
}

export async function getFile(key: string) {
  let normalized: string
  try {
    normalized = normalizeKey(key)
  } catch {
    return null
  }
  return StoredFile.findByPk(normalized)
}

/** file metadata without the (possibly large) binary payload */
export async function getFileInfo(key: string) {
  let normalized: string
  try {
    normalized = normalizeKey(key)
  } catch {
    return null
  }
  return StoredFile.findByPk(normalized, { attributes: ['path', 'mime_type', 'size', 'updatedAt'] })
}

export async function deleteFile(key: string) {
  return StoredFile.destroy({ where: { path: normalizeKey(key) } })
}

/**
 * Serve a stored file, handling ETag / Last-Modified caching.
 * Returns `false` if the file does not exist so the caller can fallback.
 */
export async function sendStoredFile(event: H3Event, key: string, options?: { download?: boolean, maxAge?: number }) {
  const info = await getFileInfo(key)
  if (!info) return false

  setHeader(event, 'Content-Type', options?.download ? 'application/octet-stream' : info.mime_type)
  if (options?.download) {
    const filename = path.posix.basename(info.path).replace(/[^\w.-]/g, '_')
    setHeader(event, 'Content-Disposition', `attachment; filename="${filename}"`)
  }

  if (await handleCache(event, `"${info.size}-${info.updatedAt.getTime().toString(16)}"`, options?.maxAge)) return null

  const file = await StoredFile.findByPk(info.path, { attributes: ['data'] })
  if (!file) {
    throw createError({ statusCode: 404, statusMessage: 'File not found' })
  }
  setHeader(event, 'Content-Length', file.data.length)
  return file.data
}

async function walk(dir: string): Promise<string[]> {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(() => [])
  const files: string[] = []
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) {
      files.push(...await walk(full))
    } else if (entry.isFile()) {
      files.push(full)
    }
  }
  return files
}

/**
 * One-shot import of files previously stored in `upload_path` on disk.
 * Only files missing from the database are imported, so it's safe to run at every startup.
 */
export async function importLegacyUploads() {
  const config = getConfig()
  const root = config.upload_path
  if (!root) return

  const files = await walk(root)
  if (!files.length) return

  const existing = new Set((await StoredFile.findAll({ attributes: ['path'], raw: true })).map(f => f.path))
  let imported = 0
  for (const file of files) {
    const key = path.relative(root, file).split(path.sep).join('/')
    if (existing.has(key)) continue
    const type = mime.lookup(key)
    if (!type || !type.startsWith('image/')) continue
    try {
      await putFile(key, await fs.readFile(file), type)
      imported++
    } catch (e) {
      log.warn(`Cannot import ${file}: ${String(e)}`)
    }
  }
  if (imported) {
    log.info(`Imported ${imported} files from ${root} into the database`)
  }
}
