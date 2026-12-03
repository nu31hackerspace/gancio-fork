import { defineEventHandler } from 'h3'
import { runtimeResolve } from '../services/config'
import { serveStoredFile } from '../helpers'
import { publicSettings } from '../services'

export default defineEventHandler(async (event) => {
  return serveStoredFile(event, publicSettings.header_image, runtimeResolve('./static/headerimage.svg'))
})
