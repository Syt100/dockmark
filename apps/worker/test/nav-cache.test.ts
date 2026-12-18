import { afterEach, describe, expect, it, vi } from 'vitest'

import app from '../src/index'
import * as items from '../src/db/items'
import { getCachedNavigation } from '../src/lib/cache'
import { createMockEnv } from './mock-env'

afterEach(() => vi.restoreAllMocks())

describe('navigation cache versioning', () => {
  it('reads one version per request and fills the cache only on a miss', async () => {
    const env = createMockEnv()
    const prepare = vi.spyOn(env.DB, 'prepare')
    const put = vi.spyOn(env.KV, 'put')
    for (const expected of ['miss', 'hit']) {
      prepare.mockClear()
      const response = await app.request('/api/nav', {}, env)
      expect(response.status).toBe(200)
      expect(response.headers.get('X-Dockmark-Cache')).toBe(expected)
      expect(
        prepare.mock.calls.filter(([sql]) => /SELECT value FROM app_metadata/i.test(sql)),
      ).toHaveLength(1)
      expect(put).toHaveBeenCalledTimes(1)
    }
    expect(env.__testStore.kvPutOptions.get('nav:home:v2')).toMatchObject({
      expirationTtl: 60 * 60 * 24 * 7,
    })
  })

  it('keeps an in-flight snapshot on its old key when a write commits before backfill', async () => {
    const env = createMockEnv()
    const read = items.getNavigation
    vi.spyOn(items, 'getNavigation').mockImplementationOnce(async (db) => {
      const snapshot = await read(db)
      const write = await app.request(
        '/api/categories',
        {
          method: 'POST',
          body: JSON.stringify({ name: 'Concurrent' }),
          headers: { 'content-type': 'application/json' },
        },
        env,
      )
      expect(write.ok).toBe(true)
      return snapshot
    })
    const stale = await app.request('/api/nav', {}, env)
    expect(stale.status).toBe(200)
    await expect(getCachedNavigation(env.KV, 2)).resolves.toMatchObject({ categories: [] })
    await expect(getCachedNavigation(env.KV, 3)).resolves.toBeNull()
    const fresh = await app.request('/api/nav', {}, env)
    expect(fresh.headers.get('X-Dockmark-Cache')).toBe('miss')
    await expect(fresh.json()).resolves.toMatchObject({ categories: [{ name: 'Concurrent' }] })
  })
})
