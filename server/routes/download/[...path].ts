import { defineEventHandler, getRouterParam, sendRedirect } from 'h3'
import { sendStoredFile } from '~~/server/services/storage'

export default defineEventHandler(async (event) => {
  const path = getRouterParam(event, 'path') || ''
  const ret = await sendStoredFile(event, path, { download: true, maxAge: 31536000 })
  if (ret === false) {
    return sendRedirect(event, '/fallbackimage.png', 302)
  }
  return ret ?? undefined
})
