import { Hono } from 'hono'

import { getNavigation } from '../db/items'
import { getCachedNavigation, getNavCacheVersion, putCachedNavigation } from '../lib/cache'
import type { AppEnv } from '../lib/env'
import { requireAuth } from '../middleware/auth'

export const navRoute = new Hono<AppEnv>()

navRoute.get('/', requireAuth, async (c) => {
  // Read the cache version once per request so a miss is backfilled under the same version it
  // was read from. A concurrent write bumps the version, leaving this payload on an obsolete key.
  const version = await getNavCacheVersion(c.env.DB)
  const cached = await getCachedNavigation(c.env.KV, version)

  if (cached) {
    return c.json(cached, 200, {
      'X-Dockmark-Cache': 'hit',
    })
  }

  const payload = await getNavigation(c.env.DB)
  await putCachedNavigation(c.env.KV, version, payload)

  return c.json(payload, 200, {
    'X-Dockmark-Cache': 'miss',
  })
})
