import { defineEventHandler, getQuery, getValidatedRouterParams, createError, setHeader } from 'h3'

import { exportICS } from '~~/server/services/ics'
import { exportFeed } from '~~/server/services/rss'
import { Collection, Event, getMaxLastModifieds, publicSettings, publicSettingsLastModified } from '~~/server/services'
import { formatSchema } from '~~/server/types/validator'
import { useLogger } from '~~/server/lib/logger'
import { getEvents, mapEvents } from '~~/server/services/events'
import { getCollectionEvents } from '~~/server/services/collections'
import { handleCache } from '~~/server/lib/API'

/**
 * Return events in different formats: rss, ics, json
 *
 */
export default defineEventHandler(async (evt) => {
  const log = useLogger('feed events')
  const { format } = await getValidatedRouterParams(evt, formatSchema.parse)
  const opt = getQuery(evt)
  // Export description by default
  if (opt.include_description == null) {
    opt.include_description = true
  }

  const lastModified = getMaxLastModifieds([
    await Event.max('updatedAt') as Date | undefined,
    await Collection.max('updatedAt') as Date | undefined,
    publicSettingsLastModified['collection_in_home']
  ])
  if (await handleCache(evt, lastModified)) return

  // an explicit collection (e.g. from /feed/:format/collection/:name), else the one in home if no other filter is set
  const collection = typeof opt.collection === 'string' && opt.collection
    ? opt.collection
    : publicSettings.collection_in_home && !(opt.tags || opt.places || opt.query) ? publicSettings.collection_in_home : ''

  let events: Event[]
  if (collection) {
    log.debug('get collection events', collection)
    events = await getCollectionEvents({ ...opt, name: collection })
  } else {
    events = await getEvents(opt)
  }

  switch (format) {
    case 'rss':
      return exportFeed(evt, events)
    case 'ics':
      return exportICS(evt, events)
    case 'json':
      setHeader(evt, 'Content-Type', 'application/json')
      return mapEvents(events)
    // case 'json-ld':
    //   return mapEventsJSONLD(events)
  }
  throw createError({ status: 400, message: 'Please specify a valid format: rss, feed, ics or json' })
})