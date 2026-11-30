import { defineEventHandler, getRequestURL, getRouterParams, sendRedirect } from 'h3'
export default defineEventHandler((evt) => {
  const { format, name } = getRouterParams(evt, { decode: true })
  // keep the other query parameters (e.g. start, max, show_recurrent)
  const { searchParams } = getRequestURL(evt)
  searchParams.set('collection', name as string)
  return sendRedirect(evt, `/feed/${format}?${searchParams}`, 302)
})
