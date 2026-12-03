import { type H3Event, type MultiPartData, readMultipartFormData } from 'h3'
import { putFile } from '../services/storage'
import sharp, { type Sharp } from 'sharp'
import { useLogger } from './logger'
import { z } from 'zod'
import type { Media } from '../services'
const log = useLogger('parseMultipartForm')

export const multipartFileSchema = z.object({
  name: z.string(),
  filename: z.string().min(1),
  type: z.string().startsWith('image/'),
  data: z.instanceof(Buffer)
})

export async function parseMultipartFormData(event: H3Event) {
  const form = await readMultipartFormData(event)
  if (!form) return

  const fields: Record<string, unknown> = {}

  for (const item of form) {
    if (!item.name) continue

    const isArrayField = item.name.endsWith('[]')
    const key = isArrayField ? item.name.slice(0, -2) : item.name

    const value = item.filename ? item : item.data.toString('utf8')

    if (isArrayField) {
      if (!fields[key]) {
        fields[key] = []
      }
      fields[key].push(value)
    } else {
      if (fields[key]) {
        // If field already exists, convert to array to preserve both
        if (Array.isArray(fields[key])) {
          fields[key].push(value)
        } else {
          fields[key] = [fields[key], value]
        }
      } else {
        fields[key] = value
      }
    }
  }

  return fields
}

export async function saveUploadedImage(image: MultiPartData, dest: 'custom_logo' | 'custom_header_image' | 'custom_fallback_image') {
  // convert and resize to png
  const data = await sharp(image.data)
    .rotate()
    .resize(400)
    .png({ quality: 90 })
    .toBuffer()

  return putFile(dest + '.png', data, 'image/png')
}

export async function saveUploadedEventImage(image: MultiPartData, name: string, focalpoint: [number, number]): Promise<Media | undefined> {
  try {
    return await saveEventImage(sharp(image.data, { failOn: 'error' }), name, focalpoint)
  } catch (e) {
    log.error(e)
  }
}

/**
 * Store an event image (resized to 1200px) and its thumbnail (500px) as jpeg
 * and return the related Media
 */
export async function saveEventImage(image: Sharp, name: string, focalpoint?: [number, number]): Promise<Media> {
  const filename = crypto.randomUUID() + '.jpg'
  const [thumb, normal] = await Promise.all([
    image.clone().rotate().resize(500, null, { withoutEnlargement: true })
      .jpeg({ mozjpeg: true, progressive: true }).toBuffer({ resolveWithObject: true }),
    image.clone().rotate().resize(1200, null, { withoutEnlargement: true })
      .jpeg({ quality: 95, mozjpeg: true, progressive: true }).toBuffer({ resolveWithObject: true })
  ])

  await Promise.all([
    putFile(`thumb/${filename}`, thumb.data, 'image/jpeg'),
    putFile(filename, normal.data, 'image/jpeg')
  ])

  return {
    name,
    url: filename,
    ...(normal.info.height && { height: normal.info.height }),
    ...(normal.info.width && { width: normal.info.width }),
    ...(normal.info.size && { size: normal.info.size }),
    focalpoint
  }
}
