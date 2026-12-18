import { env, SELF, applyD1Migrations } from 'cloudflare:test'
import { beforeEach, describe, expect, inject, it } from 'vitest'
import type { D1Migration } from '@cloudflare/vitest-plugin'
import type { DockmarkExportDocument } from '@dockmark/shared'

const migrations = inject('migrations') as D1Migration[]

const setupBody = {
  setupToken: 'setup-secret',
  email: 'owner@example.com',
  password: 'correct horse battery staple',
}

async function resetDb() {
  await applyD1Migrations(env.DB, migrations)
  await env.DB.batch([
    env.DB.prepare('DELETE FROM item_tags'),
    env.DB.prepare('DELETE FROM endpoints'),
    env.DB.prepare('DELETE FROM items'),
    env.DB.prepare('DELETE FROM tags'),
    env.DB.prepare('DELETE FROM categories'),
    env.DB.prepare('DELETE FROM auth_sessions'),
    env.DB.prepare('DELETE FROM auth_users'),
    env.DB.prepare("DELETE FROM app_metadata WHERE key <> 'schema_version'"),
  ])
}

async function setupSession(): Promise<string> {
  const response = await SELF.fetch('https://dockmark.test/api/auth/setup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(setupBody),
  })
  const cookie = response.headers.get('set-cookie')?.split(';')[0]

  if (!cookie) {
    throw new Error('Expected setup to issue a session cookie')
  }

  return cookie
}

async function json(response: Response): Promise<unknown> {
  return response.json()
}

const exportTimestamp = '2026-06-21T00:00:00.000Z'

function exportDocument(overrides: Partial<DockmarkExportDocument> = {}): DockmarkExportDocument {
  return {
    format: 'dockmark-navigation-export',
    source: 'dockmark',
    appVersion: '0.1.0-test',
    schemaVersion: 1,
    generatedAt: exportTimestamp,
    categories: [
      {
        id: 'cat_media',
        name: 'Media',
        slug: 'media',
        icon: null,
        color: null,
        sortOrder: 0,
        createdAt: exportTimestamp,
        updatedAt: exportTimestamp,
      },
    ],
    tags: [
      {
        id: 'tag_photo',
        name: 'Photo',
        slug: 'photo',
        createdAt: exportTimestamp,
      },
    ],
    items: [
      {
        id: 'item_immich',
        categoryId: 'cat_media',
        name: 'Immich',
        description: null,
        icon: null,
        iconType: 'favicon',
        credentialHint: 'Vaultwarden search Immich',
        note: null,
        status: 'active',
        sortOrder: 0,
        createdAt: exportTimestamp,
        updatedAt: exportTimestamp,
        endpoints: [
          {
            id: 'end_immich',
            label: 'Public',
            url: 'https://photos.example.com',
            kind: 'public',
            isPrimary: true,
            sortOrder: 0,
            createdAt: exportTimestamp,
            updatedAt: exportTimestamp,
          },
        ],
        tagIds: ['tag_photo'],
      },
    ],
    ...overrides,
  }
}

function categoryRecords(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `cat_${index}`,
    name: `Category ${String(index).padStart(4, '0')}`,
    slug: `category-${index}`,
    icon: null,
    color: null,
    sortOrder: index,
    createdAt: exportTimestamp,
    updatedAt: exportTimestamp,
  }))
}

function tagRecords(count: number) {
  return Array.from({ length: count }, (_, index) => ({
    id: `tag_${index}`,
    name: `Tag ${String(index).padStart(4, '0')}`,
    slug: `tag-${index}`,
    createdAt: exportTimestamp,
  }))
}

function itemRecords(
  count: number,
  options: { withCategory?: boolean; tagIds?: (index: number) => string[] } = {},
) {
  return Array.from({ length: count }, (_, index) => ({
    id: `item_${index}`,
    categoryId: options.withCategory ? `cat_${index}` : null,
    name: `Item ${String(index).padStart(4, '0')}`,
    description: null,
    icon: null,
    iconType: 'emoji' as const,
    credentialHint: null,
    note: null,
    status: 'active' as const,
    sortOrder: index,
    createdAt: exportTimestamp,
    updatedAt: exportTimestamp,
    endpoints: [
      {
        id: `end_${index}`,
        label: 'Public',
        url: `https://item-${index}.example.com`,
        kind: 'public' as const,
        isPrimary: true,
        sortOrder: 0,
        createdAt: exportTimestamp,
        updatedAt: exportTimestamp,
      },
    ],
    tagIds: options.tagIds?.(index) ?? [],
  }))
}

function mixedDocument(count: number): DockmarkExportDocument {
  const categories = categoryRecords(count)
  categories[count - 1] = {
    ...categories[count - 1]!,
    id: 'cat_extra',
    name: 'Category extra',
    slug: 'category-extra',
  }
  const tags = tagRecords(count)
  tags[count - 1] = {
    ...tags[count - 1]!,
    id: 'tag_extra',
    name: 'Tag extra',
    slug: 'tag-extra',
  }
  const items = itemRecords(count, { withCategory: true, tagIds: () => ['tag_0'] })
  items[count - 1] = {
    ...items[count - 1]!,
    id: 'item_extra',
    categoryId: 'cat_extra',
    name: 'Item extra',
    endpoints: [
      {
        ...items[count - 1]!.endpoints[0]!,
        id: 'end_extra',
        url: 'https://extra.example.com',
      },
    ],
    tagIds: ['tag_0'],
  }

  return exportDocument({ categories, tags, items })
}

async function importRequest(
  cookie: string,
  mode: 'additive' | 'additiveSkipConflicts' | 'replaceAll',
  document: DockmarkExportDocument,
): Promise<Response> {
  return SELF.fetch('https://dockmark.test/api/import-export/import', {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ mode, document }),
  })
}

describe('runtime-backed Worker integration', () => {
  beforeEach(async () => {
    await resetDb()
  })

  it('serves uploaded images only through the authenticated immutable asset route', async () => {
    const cookie = await setupSession()
    const form = new FormData()
    form.set('sourceUrl', 'https://example.org/asset.png?signature=example')
    form.set(
      'file',
      new File(
        [
          Uint8Array.from(
            atob(
              'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
            ),
            (c) => c.charCodeAt(0),
          ),
        ],
        'asset.png',
        { type: 'image/png' },
      ),
    )
    const upload = await SELF.fetch('https://dockmark.test/api/icons/upload', {
      method: 'POST',
      headers: { cookie },
      body: form,
    })
    expect(upload.status).toBe(201)
    const { candidate } = await upload.json<{ candidate: { assetUrl: string; icon: string } }>()
    expect((await env.ICONS.head(candidate.icon))?.customMetadata?.sourceUrl).toBeUndefined()
    const url = 'https://dockmark.test' + candidate.assetUrl
    expect((await SELF.fetch(url)).status).toBe(401)
    const response = await SELF.fetch(url, { headers: { cookie } })
    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toBe('image/png')
    expect(response.headers.get('cache-control')).toContain('private')
    expect(response.headers.get('cache-control')).toContain('immutable')
    expect(response.headers.get('etag')).toBeTruthy()
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect((await response.arrayBuffer()).byteLength).toBeGreaterThan(0)
  })

  it('applies D1 migrations and exercises built-in auth lifecycle', async () => {
    const setup = await SELF.fetch('https://dockmark.test/api/auth/setup')
    await expect(setup.json()).resolves.toMatchObject({
      authMode: 'builtin',
      needsSetup: true,
    })

    const cookie = await setupSession()

    const me = await SELF.fetch('https://dockmark.test/api/auth/me', {
      headers: { cookie },
    })
    expect(me.status).toBe(200)
    await expect(me.json()).resolves.toMatchObject({
      user: { email: 'owner@example.com' },
    })

    const logout = await SELF.fetch('https://dockmark.test/api/auth/logout', {
      method: 'POST',
      headers: { cookie },
    })
    expect(logout.status).toBe(204)

    const rejected = await SELF.fetch('https://dockmark.test/api/nav', {
      headers: { cookie },
    })
    expect(rejected.status).toBe(401)
    await expect(rejected.json()).resolves.toMatchObject({
      error: { code: 'authentication_required' },
    })
  })

  it('exercises service navigation D1 writes and KV cache invalidation', async () => {
    const cookie = await setupSession()
    const headers = { cookie, 'content-type': 'application/json' }

    const categoryResponse = await SELF.fetch('https://dockmark.test/api/categories', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Media' }),
    })
    expect(categoryResponse.status).toBe(201)
    const categoryBody = (await json(categoryResponse)) as {
      category: { id: string }
    }

    const tagResponse = await SELF.fetch('https://dockmark.test/api/tags', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'photos' }),
    })
    expect(tagResponse.status).toBe(201)
    const tagBody = (await json(tagResponse)) as { tag: { id: string } }

    const itemResponse = await SELF.fetch('https://dockmark.test/api/items', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        name: 'Immich',
        categoryId: categoryBody.category.id,
        endpoints: [
          {
            label: 'Public',
            url: 'https://photos.example.com',
            kind: 'public',
            isPrimary: true,
          },
        ],
        tagIds: [tagBody.tag.id],
      }),
    })
    expect(itemResponse.status).toBe(201)

    const nav = await SELF.fetch('https://dockmark.test/api/nav', {
      headers: { cookie },
    })
    expect(nav.headers.get('X-Dockmark-Cache')).toBe('miss')

    const cached = await SELF.fetch('https://dockmark.test/api/nav', {
      headers: { cookie },
    })
    expect(cached.headers.get('X-Dockmark-Cache')).toBe('hit')

    const missingUpdate = await SELF.fetch('https://dockmark.test/api/tags/tag_missing', {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ name: 'missing' }),
    })
    expect(missingUpdate.status).toBe(404)

    const stillCached = await SELF.fetch('https://dockmark.test/api/nav', {
      headers: { cookie },
    })
    expect(stillCached.headers.get('X-Dockmark-Cache')).toBe('hit')

    const updated = await SELF.fetch(`https://dockmark.test/api/tags/${tagBody.tag.id}`, {
      method: 'PATCH',
      headers,
      body: JSON.stringify({ name: 'photos-updated' }),
    })
    expect(updated.status).toBe(200)

    const refreshed = await SELF.fetch('https://dockmark.test/api/nav', {
      headers: { cookie },
    })
    expect(refreshed.headers.get('X-Dockmark-Cache')).toBe('miss')
  })

  it('uses D1 constraints and structured errors for invalid writes', async () => {
    const cookie = await setupSession()
    const headers = { cookie, 'content-type': 'application/json' }

    const first = await SELF.fetch('https://dockmark.test/api/tags', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'media' }),
    })
    expect(first.status).toBe(201)

    const duplicate = await SELF.fetch('https://dockmark.test/api/tags', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'media' }),
    })
    expect(duplicate.status).toBe(409)
    const duplicateBody = (await duplicate.json()) as {
      error: { code: string; message: string }
    }
    expect(duplicateBody).toMatchObject({
      error: { code: 'conflict', message: 'Resource already exists' },
    })
    expect(duplicateBody.error.message).not.toContain('UNIQUE constraint failed')
    expect(duplicateBody.error.message).not.toContain('tags.name')

    const invalid = await SELF.fetch('https://dockmark.test/api/items', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Broken', endpoints: [] }),
    })
    expect(invalid.status).toBe(400)
    await expect(invalid.json()).resolves.toMatchObject({
      error: {
        code: 'validation_failed',
        message: expect.stringContaining('at least one endpoint is required'),
      },
    })
  })

  it('imports and exports replace-all data through real D1 storage', async () => {
    const cookie = await setupSession()
    const headers = { cookie, 'content-type': 'application/json' }

    const oldCategory = await SELF.fetch('https://dockmark.test/api/categories', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Old' }),
    })
    expect(oldCategory.status).toBe(201)

    const preview = await SELF.fetch('https://dockmark.test/api/import-export/preview', {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode: 'replaceAll', document: exportDocument() }),
    })
    expect(preview.status).toBe(200)
    await expect(preview.json()).resolves.toMatchObject({
      ok: true,
      summary: { categories: 1, tags: 1, items: 1, endpoints: 1 },
      currentSummary: { categories: 1, tags: 0, items: 0, endpoints: 0 },
    })

    const imported = await SELF.fetch('https://dockmark.test/api/import-export/import', {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode: 'replaceAll', document: exportDocument() }),
    })
    expect(imported.status).toBe(200)

    const exported = await SELF.fetch('https://dockmark.test/api/import-export/export', {
      headers: { cookie },
    })
    expect(exported.status).toBe(200)
    const body = (await exported.json()) as DockmarkExportDocument
    expect(body.categories).toHaveLength(1)
    expect(body.categories[0]).toMatchObject({ id: 'cat_media', name: 'Media' })
    expect(body.items[0]).toMatchObject({
      id: 'item_immich',
      endpoints: [{ id: 'end_immich', url: 'https://photos.example.com' }],
      tagIds: ['tag_photo'],
    })
  })

  it('leaves existing real D1 data unchanged when replace-all validation fails', async () => {
    const cookie = await setupSession()
    const headers = { cookie, 'content-type': 'application/json' }

    const oldCategory = await SELF.fetch('https://dockmark.test/api/categories', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: 'Old' }),
    })
    expect(oldCategory.status).toBe(201)

    const invalid = exportDocument({
      items: [
        {
          ...exportDocument().items[0],
          tagIds: ['tag_missing'],
        },
      ],
    })

    const response = await SELF.fetch('https://dockmark.test/api/import-export/import', {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode: 'replaceAll', document: invalid }),
    })
    expect(response.status).toBe(400)

    const categories = await SELF.fetch('https://dockmark.test/api/categories', {
      headers: { cookie },
    })
    await expect(categories.json()).resolves.toMatchObject({
      categories: [{ name: 'Old' }],
    })
  })

  it('rejects oversized imports before writing to real D1', async () => {
    const cookie = await setupSession()
    const headers = { cookie, 'content-type': 'application/json' }

    const oversized = exportDocument({
      categories: Array.from({ length: 501 }, (_, index) => ({
        id: `cat_${index}`,
        name: `Category ${index}`,
        slug: `category-${index}`,
        icon: null,
        color: null,
        sortOrder: index,
        createdAt: exportTimestamp,
        updatedAt: exportTimestamp,
      })),
      items: [],
    })

    const response = await SELF.fetch('https://dockmark.test/api/import-export/import', {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode: 'additive', document: oversized }),
    })
    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({
      error: { message: 'categories must be at most 500' },
    })

    const categories = await SELF.fetch('https://dockmark.test/api/categories', {
      headers: { cookie },
    })
    await expect(categories.json()).resolves.toMatchObject({
      categories: [],
    })
  })

  it('imports safe additive skip-conflicts records through real D1 storage', async () => {
    const cookie = await setupSession()
    const headers = { cookie, 'content-type': 'application/json' }

    const first = await SELF.fetch('https://dockmark.test/api/import-export/import', {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode: 'additive', document: exportDocument() }),
    })
    expect(first.status).toBe(200)

    const mixed = exportDocument({
      categories: [
        ...exportDocument().categories,
        {
          id: 'cat_books',
          name: 'Books',
          slug: 'books',
          icon: null,
          color: null,
          sortOrder: 1,
          createdAt: exportTimestamp,
          updatedAt: exportTimestamp,
        },
      ],
      tags: [
        ...exportDocument().tags,
        {
          id: 'tag_reading',
          name: 'Reading',
          slug: 'reading',
          createdAt: exportTimestamp,
        },
      ],
      items: [
        ...exportDocument().items,
        {
          id: 'item_calibre',
          categoryId: 'cat_books',
          name: 'Calibre',
          description: null,
          icon: null,
          iconType: 'favicon',
          credentialHint: null,
          note: null,
          status: 'active',
          sortOrder: 1,
          createdAt: exportTimestamp,
          updatedAt: exportTimestamp,
          endpoints: [
            {
              id: 'end_calibre',
              label: 'Public',
              url: 'https://books.example.com',
              kind: 'public',
              isPrimary: true,
              sortOrder: 0,
              createdAt: exportTimestamp,
              updatedAt: exportTimestamp,
            },
          ],
          tagIds: ['tag_photo', 'tag_reading'],
        },
      ],
    })

    const preview = await SELF.fetch('https://dockmark.test/api/import-export/preview', {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode: 'additiveSkipConflicts', document: mixed }),
    })
    expect(preview.status).toBe(200)
    await expect(preview.json()).resolves.toMatchObject({
      ok: true,
      importable: { categories: 1, tags: 1, items: 1, endpoints: 1 },
      skipped: { categories: 1, tags: 1, items: 1, endpoints: 1 },
    })

    const imported = await SELF.fetch('https://dockmark.test/api/import-export/import', {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode: 'additiveSkipConflicts', document: mixed }),
    })
    expect(imported.status).toBe(200)

    const exported = await SELF.fetch('https://dockmark.test/api/import-export/export', {
      headers: { cookie },
    })
    const body = (await exported.json()) as DockmarkExportDocument
    expect(body.items.map((item) => item.id)).toEqual(['item_immich', 'item_calibre'])
    expect(body.items.find((item) => item.id === 'item_calibre')?.tagIds).toEqual(['tag_reading'])
  })

  it.each([99, 100, 101, 500])(
    'prechecks conflicts and restores skip-conflicts records in order for %i records on real D1',
    async (count) => {
      const cookie = await setupSession()
      const headers = { cookie, 'content-type': 'application/json' }
      const original = exportDocument({
        categories: categoryRecords(count),
        tags: tagRecords(count),
        items: itemRecords(count, { withCategory: true, tagIds: () => ['tag_0'] }),
      })

      expect((await importRequest(cookie, 'additive', original)).status).toBe(200)

      const conflictPreview = await SELF.fetch('https://dockmark.test/api/import-export/preview', {
        method: 'POST',
        headers,
        body: JSON.stringify({ mode: 'additive', document: original }),
      })
      expect(conflictPreview.status).toBe(200)
      const conflictBody = (await conflictPreview.json()) as {
        ok: boolean
        errors: string[]
      }
      expect(conflictBody.ok).toBe(false)
      expect(conflictBody.errors).toHaveLength(count * 7)
      expect(conflictBody.errors).toContain('分类 ID 已存在：Category 0000 (cat_0)')
      expect(conflictBody.errors).toContain(
        `分类 slug 已存在：Category ${String(count - 1).padStart(4, '0')} (category-${count - 1})`,
      )
      expect(conflictBody.errors).toContain('标签 ID 已存在：Tag 0000 (tag_0)')
      expect(conflictBody.errors).toContain(
        `标签名称 已存在：Tag ${String(count - 1).padStart(4, '0')} (Tag ${String(count - 1).padStart(4, '0')})`,
      )
      expect(conflictBody.errors).toContain('服务 ID 已存在：Item 0000 (item_0)')
      expect(conflictBody.errors).toContain(`地址 ID 已存在：Public (end_${count - 1})`)

      const mixed = mixedDocument(count)
      const mixedPreview = await SELF.fetch('https://dockmark.test/api/import-export/preview', {
        method: 'POST',
        headers,
        body: JSON.stringify({ mode: 'additiveSkipConflicts', document: mixed }),
      })
      expect(mixedPreview.status).toBe(200)
      await expect(mixedPreview.json()).resolves.toMatchObject({
        ok: true,
        importable: { categories: 1, tags: 1, items: 1, endpoints: 1 },
        skipped: {
          categories: count - 1,
          tags: count - 1,
          items: count - 1,
          endpoints: count - 1,
        },
        details: {
          importable: {
            categories: [{ id: 'cat_extra', name: 'Category extra' }],
            tags: [{ id: 'tag_extra', name: 'Tag extra' }],
            items: [{ id: 'item_extra', name: 'Item extra' }],
          },
        },
      })

      expect((await importRequest(cookie, 'additiveSkipConflicts', mixed)).status).toBe(200)

      const exported = await SELF.fetch('https://dockmark.test/api/import-export/export', {
        headers: { cookie },
      })
      expect(exported.status).toBe(200)
      const body = (await exported.json()) as DockmarkExportDocument
      expect(body.categories).toHaveLength(count + 1)
      expect(body.categories.map((category) => category.id)).toEqual([
        ...Array.from({ length: count }, (_, index) => `cat_${index}`),
        'cat_extra',
      ])
      expect(body.tags).toHaveLength(count + 1)
      expect(body.tags.map((tag) => tag.id)).toEqual([
        ...Array.from({ length: count }, (_, index) => `tag_${index}`),
        'tag_extra',
      ])
      expect(body.items).toHaveLength(count + 1)
      expect(body.items.map((item) => item.id)).toEqual([
        ...Array.from({ length: count }, (_, index) => `item_${index}`),
        'item_extra',
      ])
      expect(body.items[0]).toMatchObject({
        categoryId: 'cat_0',
        endpoints: [{ id: 'end_0', label: 'Public' }],
        tagIds: ['tag_0'],
      })
      expect(body.items[count]).toMatchObject({
        id: 'item_extra',
        categoryId: 'cat_extra',
        endpoints: [{ id: 'end_extra', label: 'Public' }],
        tagIds: [],
      })
    },
  )

  it('exports, prechecks, and restores 2000 items through real D1 without parameter overflow', async () => {
    const cookie = await setupSession()
    const headers = { cookie, 'content-type': 'application/json' }
    const original = exportDocument({
      categories: [],
      tags: [tagRecords(1)[0]!],
      items: itemRecords(2000, {
        tagIds: (index) => (index < 200 ? ['tag_0'] : []),
      }),
    })

    expect(JSON.stringify(original).length).toBeLessThan(1024 * 1024)
    expect((await importRequest(cookie, 'additive', original)).status).toBe(200)

    const exported = await SELF.fetch('https://dockmark.test/api/import-export/export', {
      headers: { cookie },
    })
    expect(exported.status).toBe(200)
    const body = (await exported.json()) as DockmarkExportDocument
    expect(body.items).toHaveLength(2000)
    expect(body.items[0]).toMatchObject({
      id: 'item_0',
      endpoints: [{ id: 'end_0', label: 'Public' }],
      tagIds: ['tag_0'],
    })
    expect(body.items[199]).toMatchObject({
      id: 'item_199',
      endpoints: [{ id: 'end_199' }],
      tagIds: ['tag_0'],
    })
    expect(body.items[200]).toMatchObject({
      id: 'item_200',
      endpoints: [{ id: 'end_200' }],
      tagIds: [],
    })
    expect(body.items[1999]).toMatchObject({
      id: 'item_1999',
      endpoints: [{ id: 'end_1999', label: 'Public' }],
      tagIds: [],
    })
    expect(body.items.map((item) => item.id)).toEqual(
      Array.from({ length: 2000 }, (_, index) => `item_${index}`),
    )

    const conflictPreview = await SELF.fetch('https://dockmark.test/api/import-export/preview', {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode: 'additive', document: original }),
    })
    expect(conflictPreview.status).toBe(200)
    const conflictBody = (await conflictPreview.json()) as {
      ok: boolean
      errors: string[]
    }
    expect(conflictBody.ok).toBe(false)
    expect(conflictBody.errors).toHaveLength(2000 + 2000 + 3)
    expect(conflictBody.errors).toContain('服务 ID 已存在：Item 0000 (item_0)')
    expect(conflictBody.errors).toContain('服务 ID 已存在：Item 1999 (item_1999)')
    expect(conflictBody.errors).toContain('地址 ID 已存在：Public (end_0)')
    expect(conflictBody.errors).toContain('地址 ID 已存在：Public (end_1999)')

    const items = itemRecords(2000, {
      tagIds: (index) => (index < 200 ? ['tag_0'] : []),
    })
    items[1999] = {
      ...items[1999]!,
      id: 'item_extra',
      name: 'Item extra',
      endpoints: [
        {
          ...items[1999]!.endpoints[0]!,
          id: 'end_extra',
          url: 'https://extra.example.com',
        },
      ],
      tagIds: ['tag_0'],
    }
    const mixed = exportDocument({
      categories: [],
      tags: [tagRecords(1)[0]!],
      items,
    })

    const mixedPreview = await SELF.fetch('https://dockmark.test/api/import-export/preview', {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode: 'additiveSkipConflicts', document: mixed }),
    })
    expect(mixedPreview.status).toBe(200)
    await expect(mixedPreview.json()).resolves.toMatchObject({
      ok: true,
      importable: { categories: 0, tags: 0, items: 1, endpoints: 1 },
      skipped: { categories: 0, tags: 1, items: 1999, endpoints: 1999 },
      details: {
        importable: {
          items: [{ id: 'item_extra', name: 'Item extra' }],
        },
      },
    })

    expect((await importRequest(cookie, 'additiveSkipConflicts', mixed)).status).toBe(200)

    const finalExport = await SELF.fetch('https://dockmark.test/api/import-export/export', {
      headers: { cookie },
    })
    expect(finalExport.status).toBe(200)
    const finalBody = (await finalExport.json()) as DockmarkExportDocument
    expect(finalBody.items).toHaveLength(2001)
    expect(finalExport.headers.get('X-Dockmark-Export-Warning')).toBe('exceeds-import-limits')
    expect(finalExport.headers.get('content-disposition')).toContain('dockmark-raw-')
    expect(finalBody.items.map((item) => item.id)).toEqual([
      ...Array.from({ length: 2000 }, (_, index) => `item_${index}`),
      'item_extra',
    ])
    expect(finalBody.items[2000]).toMatchObject({
      id: 'item_extra',
      endpoints: [{ id: 'end_extra', label: 'Public' }],
      tagIds: [],
    })
  })
})
