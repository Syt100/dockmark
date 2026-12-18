import type { D1Migration } from '@cloudflare/vitest-plugin'
import { env } from 'cloudflare:test'
import { beforeEach, describe, expect, inject, it } from 'vitest'

import {
  apiRequest,
  createCategory,
  createTag,
  readJson,
  resetIntegrationDb,
  setupIntegrationSession,
} from './navigation.integration-helpers'

const migrations = inject('migrations') as D1Migration[]

describe('navigation API on real D1 and KV', () => {
  let cookie: string

  beforeEach(async () => {
    await resetIntegrationDb(migrations)
    cookie = await setupIntegrationSession()
  })

  it('requires authentication for data read APIs outside health checks', async () => {
    for (const path of [
      '/api/nav',
      '/api/categories',
      '/api/tags',
      '/api/items',
      '/api/items/item_missing',
    ]) {
      const response = await apiRequest(null, path)
      expect(response.status).toBe(401)
      await expect(response.json()).resolves.toMatchObject({
        error: {
          code: 'authentication_required',
          message: 'Authentication required',
        },
      })
    }
  })

  it('allows data read APIs when the auth adapter accepts the request', async () => {
    for (const path of ['/api/nav', '/api/categories', '/api/tags', '/api/items']) {
      const response = await apiRequest(cookie, path)
      expect(response.status).toBe(200)
    }
  })

  it('creates categories, tags, items, and navigation payloads', async () => {
    const categoryResponse = await createCategory(cookie, { name: 'Media', icon: 'play' })
    expect(categoryResponse.status).toBe(201)
    const categoryBody = await readJson<{ category: { id: string } }>(categoryResponse)

    const tagResponse = await createTag(cookie, { name: 'photos' })
    expect(tagResponse.status).toBe(201)
    const tagBody = await readJson<{ tag: { id: string } }>(tagResponse)

    const itemResponse = await apiRequest(cookie, '/api/items', {
      method: 'POST',
      body: {
        name: 'Immich',
        categoryId: categoryBody.category.id,
        credentialHint: 'Vaultwarden search Immich',
        endpoints: [
          {
            label: 'Public',
            url: 'https://photos.example.com',
            kind: 'public',
            isPrimary: true,
          },
          {
            label: 'LAN',
            url: 'http://192.168.1.20:2283',
            kind: 'lan',
          },
        ],
        tagIds: [tagBody.tag.id],
      },
    })
    expect(itemResponse.status).toBe(201)

    const navResponse = await apiRequest(cookie, '/api/nav')
    expect(navResponse.headers.get('X-Dockmark-Cache')).toBe('miss')

    const nav = await readJson<{
      categories: Array<{
        name: string
        items: Array<{ name: string; primaryEndpoint: { url: string } }>
      }>
    }>(navResponse)

    expect(nav.categories[0]?.name).toBe('Media')
    expect(nav.categories[0]?.items[0]?.name).toBe('Immich')
    expect(nav.categories[0]?.items[0]?.primaryEndpoint.url).toBe('https://photos.example.com')

    const cachedResponse = await apiRequest(cookie, '/api/nav')
    expect(cachedResponse.headers.get('X-Dockmark-Cache')).toBe('hit')
  })

  it('reads one category and one tag by id', async () => {
    const categoryResponse = await createCategory(cookie, { name: 'Media', icon: 'play' })
    const categoryBody = await readJson<{ category: { id: string } }>(categoryResponse)

    const tagResponse = await createTag(cookie, { name: 'photos' })
    const tagBody = await readJson<{ tag: { id: string } }>(tagResponse)

    const readCategory = await apiRequest(cookie, `/api/categories/${categoryBody.category.id}`)
    expect(readCategory.status).toBe(200)
    await expect(readCategory.json()).resolves.toMatchObject({
      category: {
        id: categoryBody.category.id,
        name: 'Media',
        slug: 'media',
      },
    })

    const readTag = await apiRequest(cookie, `/api/tags/${tagBody.tag.id}`)
    expect(readTag.status).toBe(200)
    await expect(readTag.json()).resolves.toMatchObject({
      tag: {
        id: tagBody.tag.id,
        name: 'photos',
        slug: 'photos',
      },
    })
  })

  it('returns not found for missing category and tag reads', async () => {
    const categoryResponse = await apiRequest(cookie, '/api/categories/cat_missing')
    expect(categoryResponse.status).toBe(404)
    await expect(categoryResponse.json()).resolves.toMatchObject({
      error: {
        code: 'not_found',
        message: 'Category not found',
      },
    })

    const tagResponse = await apiRequest(cookie, '/api/tags/tag_missing')
    expect(tagResponse.status).toBe(404)
    await expect(tagResponse.json()).resolves.toMatchObject({
      error: {
        code: 'not_found',
        message: 'Tag not found',
      },
    })
  })

  it('invalidates navigation cache after writes', async () => {
    await apiRequest(cookie, '/api/nav')
    const cached = await apiRequest(cookie, '/api/nav')
    expect(cached.headers.get('X-Dockmark-Cache')).toBe('hit')

    await createCategory(cookie, { name: 'Infra' })

    const refreshed = await apiRequest(cookie, '/api/nav')
    expect(refreshed.headers.get('X-Dockmark-Cache')).toBe('miss')
  })

  it('writes navigation cache entries with a TTL so obsolete versions expire', async () => {
    const before = Date.now()
    const response = await apiRequest(cookie, '/api/nav')
    expect(response.headers.get('X-Dockmark-Cache')).toBe('miss')

    const { keys } = await env.KV.list({ prefix: 'nav:home:v' })
    const entry = keys.find((key) => key.name === 'nav:home:v2')
    expect(entry?.expiration).toBeDefined()
    const ttlSeconds = 60 * 60 * 24 * 7
    expect(entry?.expiration).toBeGreaterThanOrEqual(Math.floor(before / 1000) + ttlSeconds - 1)
    expect(entry?.expiration).toBeLessThanOrEqual(Math.ceil(Date.now() / 1000) + ttlSeconds + 1)
  })

  it('ignores pre-versioned navigation cache entries after upgrading cache metadata', async () => {
    await env.KV.put(
      'nav:home:v1',
      JSON.stringify({
        categories: [],
        uncategorized: [],
      }),
    )

    const itemResponse = await apiRequest(cookie, '/api/items', {
      method: 'POST',
      body: {
        name: 'Grafana',
        endpoints: [
          {
            label: 'Public',
            url: 'https://grafana.example.com',
            kind: 'public',
            isPrimary: true,
          },
        ],
      },
    })
    expect(itemResponse.status).toBe(201)

    const navResponse = await apiRequest(cookie, '/api/nav')
    expect(navResponse.headers.get('X-Dockmark-Cache')).toBe('miss')

    const nav = await readJson<{
      uncategorized: Array<{ name: string }>
    }>(navResponse)
    expect(nav.uncategorized[0]?.name).toBe('Grafana')
  })

  it('does not invalidate navigation cache after failed mutations', async () => {
    await apiRequest(cookie, '/api/nav')
    const cached = await apiRequest(cookie, '/api/nav')
    expect(cached.headers.get('X-Dockmark-Cache')).toBe('hit')

    const missingUpdate = await apiRequest(cookie, '/api/tags/tag_missing', {
      method: 'PATCH',
      body: { name: 'missing' },
    })
    expect(missingUpdate.status).toBe(404)

    const stillCached = await apiRequest(cookie, '/api/nav')
    expect(stillCached.headers.get('X-Dockmark-Cache')).toBe('hit')
  })

  it('does not reuse stale navigation payloads after consecutive writes', async () => {
    await apiRequest(cookie, '/api/nav')

    for (const name of ['Infra', 'Media']) {
      const response = await createCategory(cookie, { name })
      expect(response.status).toBe(201)
    }

    const refreshed = await apiRequest(cookie, '/api/nav')
    expect(refreshed.headers.get('X-Dockmark-Cache')).toBe('miss')
    const body = await readJson<{
      categories: Array<{ name: string }>
    }>(refreshed)
    expect(body.categories.map((category) => category.name)).toEqual(['Infra', 'Media'])
  })

  it('updates tags and invalidates navigation cache', async () => {
    const tagResponse = await createTag(cookie, { name: 'media' })
    const tagBody = await readJson<{ tag: { id: string } }>(tagResponse)

    await apiRequest(cookie, '/api/nav')
    const cached = await apiRequest(cookie, '/api/nav')
    expect(cached.headers.get('X-Dockmark-Cache')).toBe('hit')

    const updateResponse = await apiRequest(cookie, `/api/tags/${tagBody.tag.id}`, {
      method: 'PATCH',
      body: { name: '媒体', slug: 'media-cn' },
    })

    expect(updateResponse.status).toBe(200)
    const updateBody = await readJson<{ tag: { name: string; slug: string } }>(updateResponse)
    expect(updateBody.tag.name).toBe('媒体')
    expect(updateBody.tag.slug).toBe('media-cn')

    const refreshed = await apiRequest(cookie, '/api/nav')
    expect(refreshed.headers.get('X-Dockmark-Cache')).toBe('miss')
  })

  it('returns not found when updating a missing tag', async () => {
    const response = await apiRequest(cookie, '/api/tags/tag_missing', {
      method: 'PATCH',
      body: { name: 'missing' },
    })

    expect(response.status).toBe(404)
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: 'not_found',
        message: 'Tag not found',
      },
    })
  })

  it('returns structured conflict errors for D1 unique constraints', async () => {
    const first = await createTag(cookie, { name: 'media' })
    expect(first.status).toBe(201)

    const duplicate = await createTag(cookie, { name: 'media' })

    expect(duplicate.status).toBe(409)
    const body = await readJson<{
      error: { code: string; message: string }
    }>(duplicate)
    expect(body).toMatchObject({
      error: {
        code: 'conflict',
        message: 'Resource already exists',
      },
    })
    expect(body.error.message).not.toContain('UNIQUE constraint failed')
    expect(body.error.message).not.toContain('tags.name')
  })
})
