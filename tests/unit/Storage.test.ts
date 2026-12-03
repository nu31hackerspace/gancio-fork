import { describe, it, expect } from 'vitest'
import sharp from 'sharp'
import { saveEventImage, saveUploadedImage } from '../../server/lib/parseMultipartForm'
import { getImageFromLocalURL } from '../../server/helpers'
import { getFile, putFile, deleteFile, normalizeKey, sendStoredFile } from '../../server/services/storage'
import { mockH3Event } from './utils'

const png = await sharp({ create: { width: 1600, height: 800, channels: 3, background: '#ff0000' } }).png().toBuffer()

describe('Storage', () => {
  it('should reject path traversal keys', () => {
    expect(() => normalizeKey('../etc/passwd')).toThrow()
    expect(() => normalizeKey('thumb/../../x')).toThrow()
    expect(normalizeKey('/thumb//a.jpg')).toBe('thumb/a.jpg')
  })

  it('should store, read and delete a file', async () => {
    await putFile('test/a.txt', Buffer.from('hello'), 'text/plain')
    const file = await getFile('test/a.txt')
    expect(file?.data.toString()).toBe('hello')
    expect(file?.size).toBe(5)
    await deleteFile('test/a.txt')
    expect(await getFile('test/a.txt')).toBeNull()
  })

  it('should store an event image with its thumbnail', async () => {
    const media = await saveEventImage(sharp(png), 'test image', [0, 0])
    expect(media.width).toBe(1200)
    expect(media.height).toBe(600)
    const [normal, thumb] = await Promise.all([getFile(media.url), getFile(`thumb/${media.url}`)])
    expect(normal?.mime_type).toBe('image/jpeg')
    expect((await sharp(thumb!.data).metadata()).width).toBe(500)
  })

  it('should copy a local image (clone)', async () => {
    const media = await saveEventImage(sharp(png), 'orig')
    const copy = await getImageFromLocalURL(media.url, 'copy')
    expect(copy.url).not.toBe(media.url)
    expect(copy.width).toBe(1200)
    expect(await getFile(`thumb/${copy.url}`)).not.toBeNull()
  })

  it('should save custom logo as png', async () => {
    const key = await saveUploadedImage({ data: png, filename: 'logo.png', type: 'image/png' }, 'custom_logo')
    expect(key).toBe('custom_logo.png')
    const file = await getFile(key)
    expect(file?.mime_type).toBe('image/png')
  })

  it('should serve a stored file and handle missing ones', async () => {
    await putFile('serve.txt', Buffer.from('content'), 'text/plain')
    const evt = mockH3Event({ method: 'GET' })
    const ret = await sendStoredFile(evt, 'serve.txt')
    expect(Buffer.isBuffer(ret) && ret.toString()).toBe('content')
    expect(evt.node.res.getHeader('content-type')).toBe('text/plain')
    expect(await sendStoredFile(mockH3Event({ method: 'GET' }), 'missing.jpg')).toBe(false)
  })
})
