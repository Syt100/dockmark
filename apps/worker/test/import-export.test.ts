import { describe, expect, it } from 'vitest'

import {
  dockmarkExportFormat,
  dockmarkExportSchemaVersion,
  dockmarkExportSource,
  importLimits,
  type DockmarkExportDocument,
} from '@dockmark/shared'

import app from '../src/index'
import { createMockEnv } from './mock-env'

const timestamp = '2026-06-21T00:00:00.000Z'
const headers = { 'content-type': 'application/json' }

async function json(response: Response): Promise<unknown> {
  return response.json()
}

function document(overrides: Partial<DockmarkExportDocument> = {}): DockmarkExportDocument {
  return {
    format: dockmarkExportFormat,
    source: dockmarkExportSource,
    appVersion: '0.1.0-test',
    schemaVersion: dockmarkExportSchemaVersion,
    generatedAt: timestamp,
    categories: [
      {
        id: 'cat_media',
        name: 'Media',
        slug: 'media',
        icon: null,
        color: null,
        sortOrder: 0,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    tags: [
      {
        id: 'tag_photo',
        name: 'Photo',
        slug: 'photo',
        createdAt: timestamp,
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
        createdAt: timestamp,
        updatedAt: timestamp,
        endpoints: [
          {
            id: 'end_immich',
            label: 'Public',
            url: 'https://photos.example.com',
            kind: 'public',
            isPrimary: true,
            sortOrder: 0,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
        ],
        tagIds: ['tag_photo'],
      },
    ],
    ...overrides,
  }
}

async function importRequest(
  env: ReturnType<typeof createMockEnv>,
  mode: 'additive' | 'additiveSkipConflicts' | 'replaceAll',
  body: DockmarkExportDocument = document(),
): Promise<Response> {
  return app.request(
    '/api/import-export/import',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode, document: body }),
    },
    env,
  )
}

describe('import/export API', () => {
  it('exports service navigation data without auth records', async () => {
    const env = createMockEnv()

    const imported = await importRequest(env, 'additive')
    expect(imported.status).toBe(200)

    const response = await app.request('/api/import-export/export', {}, env)
    expect(response.status).toBe(200)
    expect(response.headers.get('content-disposition')).toContain('dockmark-export-')

    const body = (await json(response)) as DockmarkExportDocument & {
      authUsers?: unknown
      sessions?: unknown
    }
    expect(body.schemaVersion).toBe(1)
    expect(body).toMatchObject({
      format: dockmarkExportFormat,
      source: dockmarkExportSource,
      appVersion: '0.1.0-test',
    })
    expect(body.categories[0]).toMatchObject({ id: 'cat_media', slug: 'media' })
    expect(body.items[0]).toMatchObject({
      id: 'item_immich',
      endpoints: [{ id: 'end_immich' }],
      tagIds: ['tag_photo'],
    })
    expect(body.authUsers).toBeUndefined()
    expect(body.sessions).toBeUndefined()
  })

  it('previews imports without writing D1 records', async () => {
    const env = createMockEnv()

    const response = await app.request(
      '/api/import-export/preview',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ mode: 'additive', document: document() }),
      },
      env,
    )

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toEqual({
      ok: true,
      mode: 'additive',
      summary: { categories: 1, tags: 1, items: 1, endpoints: 1 },
      details: {
        importable: {
          categories: [{ id: 'cat_media', name: 'Media' }],
          tags: [{ id: 'tag_photo', name: 'Photo' }],
          items: [{ id: 'item_immich', name: 'Immich' }],
        },
        skipped: { categories: [], tags: [], items: [] },
      },
      issues: [],
      errors: [],
    })
    expect(env.__testStore.categories).toHaveLength(0)
    expect(env.__testStore.items).toHaveLength(0)
  })

  it('rejects additive imports when records conflict', async () => {
    const env = createMockEnv()
    expect((await importRequest(env, 'additive')).status).toBe(200)

    const response = await app.request(
      '/api/import-export/preview',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ mode: 'additive', document: document() }),
      },
      env,
    )

    expect(response.status).toBe(200)
    const body = (await json(response)) as { ok: boolean; errors: string[] }
    expect(body.ok).toBe(false)
    expect(body.errors).toEqual(
      expect.arrayContaining([
        '分类 ID 已存在：Media (cat_media)',
        '分类 slug 已存在：Media (media)',
        '标签 ID 已存在：Photo (tag_photo)',
        '标签名称 已存在：Photo (Photo)',
        '标签 slug 已存在：Photo (photo)',
        '服务 ID 已存在：Immich (item_immich)',
        '地址 ID 已存在：Public (end_immich)',
      ]),
    )

    const importAgain = await importRequest(env, 'additive')
    expect(importAgain.status).toBe(400)
    expect(env.__testStore.categories).toHaveLength(1)
  })

  it('groups additive conflicts as structured issues', async () => {
    const env = createMockEnv()
    expect((await importRequest(env, 'additive')).status).toBe(200)

    const response = await app.request(
      '/api/import-export/preview',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ mode: 'additive', document: document() }),
      },
      env,
    )

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      issues: expect.arrayContaining([
        {
          severity: 'error',
          kind: 'conflict',
          entityType: 'category',
          entityId: 'cat_media',
          entityName: 'Media',
          field: 'id',
          value: 'cat_media',
          message: '分类 ID 已存在：Media (cat_media)',
        },
        {
          severity: 'error',
          kind: 'conflict',
          entityType: 'item',
          entityId: 'item_immich',
          entityName: 'Immich',
          field: 'id',
          value: 'item_immich',
          message: '服务 ID 已存在：Immich (item_immich)',
        },
      ]),
    })
  })

  it('warns when import text resembles stored secrets', async () => {
    const env = createMockEnv()
    const response = await app.request(
      '/api/import-export/preview',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({
          mode: 'additive',
          document: document({
            items: [
              {
                ...document().items[0],
                credentialHint: 'password=correct-horse-battery-staple',
              },
            ],
          }),
        }),
      },
      env,
    )

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({
      ok: true,
      issues: [
        {
          severity: 'warning',
          kind: 'secret',
          entityType: 'item',
          entityId: 'item_immich',
          entityName: 'Immich',
          field: 'credentialHint',
          message: '服务 Immich 的凭据提示可能包含敏感内容',
        },
      ],
      errors: [],
    })
  })

  it('imports safe records in additive skip-conflicts mode', async () => {
    const env = createMockEnv()
    expect((await importRequest(env, 'additive')).status).toBe(200)

    const mixed = document({
      categories: [
        ...document().categories,
        {
          id: 'cat_books',
          name: 'Books',
          slug: 'books',
          icon: null,
          color: null,
          sortOrder: 1,
          createdAt: timestamp,
          updatedAt: timestamp,
        },
      ],
      tags: [
        ...document().tags,
        {
          id: 'tag_reading',
          name: 'Reading',
          slug: 'reading',
          createdAt: timestamp,
        },
      ],
      items: [
        ...document().items,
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
          createdAt: timestamp,
          updatedAt: timestamp,
          endpoints: [
            {
              id: 'end_calibre',
              label: 'Public',
              url: 'https://books.example.com',
              kind: 'public',
              isPrimary: true,
              sortOrder: 0,
              createdAt: timestamp,
              updatedAt: timestamp,
            },
          ],
          tagIds: ['tag_photo', 'tag_reading'],
        },
      ],
    })

    const preview = await app.request(
      '/api/import-export/preview',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ mode: 'additiveSkipConflicts', document: mixed }),
      },
      env,
    )

    expect(preview.status).toBe(200)
    await expect(preview.json()).resolves.toMatchObject({
      ok: true,
      mode: 'additiveSkipConflicts',
      importable: { categories: 1, tags: 1, items: 1, endpoints: 1 },
      skipped: { categories: 1, tags: 1, items: 1, endpoints: 1 },
      details: {
        importable: {
          categories: [{ id: 'cat_books', name: 'Books' }],
          tags: [{ id: 'tag_reading', name: 'Reading' }],
          items: [{ id: 'item_calibre', name: 'Calibre' }],
        },
        skipped: {
          categories: [{ id: 'cat_media', name: 'Media', reason: '冲突或依赖冲突' }],
          tags: [{ id: 'tag_photo', name: 'Photo', reason: '冲突' }],
          items: [{ id: 'item_immich', name: 'Immich', reason: '冲突或依赖冲突' }],
        },
      },
      issues: expect.arrayContaining([
        expect.objectContaining({
          severity: 'warning',
          kind: 'conflict',
          entityType: 'category',
        }),
        expect.objectContaining({
          severity: 'warning',
          kind: 'skip',
          entityType: 'item',
          entityId: 'item_immich',
        }),
      ]),
    })

    const imported = await importRequest(env, 'additiveSkipConflicts', mixed)
    expect(imported.status).toBe(200)
    await expect(imported.json()).resolves.toMatchObject({
      imported: { categories: 1, tags: 1, items: 1, endpoints: 1 },
      details: {
        importable: {
          items: [{ id: 'item_calibre', name: 'Calibre' }],
        },
      },
    })

    const items = await app.request('/api/items', {}, env)
    const itemsBody = (await items.json()) as {
      items: Array<{
        id: string
        tags: Array<{ id: string; name: string; slug: string; createdAt: string }>
      }>
    }
    const importedItem = itemsBody.items.find((item) => item.id === 'item_calibre')
    expect(importedItem?.tags).toEqual([
      { id: 'tag_reading', name: 'Reading', slug: 'reading', createdAt: timestamp },
    ])
  })

  it('replace-all restores a full document and removes previous records', async () => {
    const env = createMockEnv()

    await app.request(
      '/api/categories',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: 'Old' }),
      },
      env,
    )

    const response = await importRequest(env, 'replaceAll')
    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({
      imported: { categories: 1, tags: 1, items: 1, endpoints: 1 },
      details: {
        importable: {
          items: [{ id: 'item_immich', name: 'Immich' }],
        },
      },
    })

    const categories = await app.request('/api/categories', {}, env)
    await expect(categories.json()).resolves.toMatchObject({
      categories: [{ id: 'cat_media', name: 'Media' }],
    })
    expect(env.__testStore.categories.some((category) => category.name === 'Old')).toBe(false)
  })

  it('rolls back replace-all when cache invalidation fails', async () => {
    const env = createMockEnv()

    await app.request(
      '/api/categories',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ name: 'Old' }),
      },
      env,
    )

    env.__testStore.failNextNavCacheVersionIncrement = true
    const response = await importRequest(env, 'replaceAll')

    expect(response.status).toBe(500)
    expect(env.__testStore.categories.map((category) => category.name)).toEqual(['Old'])
    expect(env.__testStore.items).toHaveLength(0)
  })

  it('invalidates navigation cache after successful imports', async () => {
    const env = createMockEnv()

    await app.request('/api/nav', {}, env)
    const cached = await app.request('/api/nav', {}, env)
    expect(cached.headers.get('X-Dockmark-Cache')).toBe('hit')

    const response = await importRequest(env, 'additive')
    expect(response.status).toBe(200)

    const refreshed = await app.request('/api/nav', {}, env)
    expect(refreshed.headers.get('X-Dockmark-Cache')).toBe('miss')
  })

  it('rejects imports that exceed record limits without writing data', async () => {
    const env = createMockEnv()
    const oversized = document({
      categories: Array.from({ length: importLimits.maxCategories + 1 }, (_, index) => ({
        id: `cat_${index}`,
        name: `Category ${index}`,
        slug: `category-${index}`,
        icon: null,
        color: null,
        sortOrder: index,
        createdAt: timestamp,
        updatedAt: timestamp,
      })),
      items: [],
    })

    const response = await app.request(
      '/api/import-export/preview',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ mode: 'additive', document: oversized }),
      },
      env,
    )

    expect(response.status).toBe(200)
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      errors: [`categories must be at most ${importLimits.maxCategories}`],
    })

    const imported = await importRequest(env, 'additive', oversized)
    expect(imported.status).toBe(400)
    expect(env.__testStore.categories).toHaveLength(0)
  })

  it.each([99, 100, 101, 500])(
    'previews additive conflicts beyond the D1 parameter limit for %i categories and endpoints',
    async (count) => {
      const env = createMockEnv()
      const categories = Array.from({ length: count }, (_, index) => ({
        id: `cat_${index}`,
        name: `Category ${index}`,
        slug: `category-${index}`,
        icon: null,
        color: null,
        sortOrder: index,
        createdAt: timestamp,
        updatedAt: timestamp,
      }))
      const items = Array.from({ length: count }, (_, index) => ({
        id: `item_${index}`,
        categoryId: null,
        name: `Item ${index}`,
        description: null,
        icon: null,
        iconType: 'favicon' as const,
        credentialHint: null,
        note: null,
        status: 'active' as const,
        sortOrder: index,
        createdAt: timestamp,
        updatedAt: timestamp,
        endpoints: [
          {
            id: `end_${index}_primary`,
            label: 'Public',
            url: `https://item-${index}.example.com`,
            kind: 'public' as const,
            isPrimary: true,
            sortOrder: 0,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
          {
            id: `end_${index}_backup`,
            label: 'Backup',
            url: `https://backup-${index}.example.com`,
            kind: 'backup' as const,
            isPrimary: false,
            sortOrder: 1,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
        ],
        tagIds: [],
      }))

      expect((await importRequest(env, 'additive', document({ categories, items }))).status).toBe(
        200,
      )

      const preview = await app.request(
        '/api/import-export/preview',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({ mode: 'additive', document: document({ categories, items }) }),
        },
        env,
      )
      expect(preview.status).toBe(200)
      const body = (await json(preview)) as { ok: boolean; errors: string[]; issues: unknown[] }
      expect(body.ok).toBe(false)
      expect(body.errors).toHaveLength(count * 5 + 3)
      expect(body.errors).toContain(`分类 ID 已存在：Category 0 (cat_0)`)
      expect(body.errors).toContain(
        `分类 slug 已存在：Category ${count - 1} (category-${count - 1})`,
      )
      expect(body.errors).toContain(`标签 ID 已存在：Photo (tag_photo)`)
      expect(body.errors).toContain(`标签名称 已存在：Photo (Photo)`)
      expect(body.errors).toContain(`标签 slug 已存在：Photo (photo)`)
      expect(body.errors).toContain(`服务 ID 已存在：Item 0 (item_0)`)
      expect(body.errors).toContain(`地址 ID 已存在：Public (end_${count - 1}_primary)`)
      expect(body.errors).toContain(`地址 ID 已存在：Backup (end_0_backup)`)
      expect(env.__testStore.categories).toHaveLength(count)
      expect(env.__testStore.items).toHaveLength(count)
    },
  )

  it.each([99, 100, 101, 500])(
    'skips conflicted tags and keeps order for %i records beyond the D1 parameter limit',
    async (count) => {
      const env = createMockEnv()
      const tags = Array.from({ length: count }, (_, index) => ({
        id: `tag_${index}`,
        name: `Tag ${String(index).padStart(4, '0')}`,
        slug: `tag-${index}`,
        createdAt: timestamp,
      }))

      expect((await importRequest(env, 'additive', document({ tags, items: [] }))).status).toBe(200)

      const incoming = tags.map((tag) => ({ ...tag }))
      const extra = {
        id: 'tag_extra',
        name: 'Tag extra',
        slug: 'tag-extra',
        createdAt: timestamp,
      }

      const preview = await app.request(
        '/api/import-export/preview',
        {
          method: 'POST',
          headers,
          body: JSON.stringify({
            mode: 'additiveSkipConflicts',
            document: document({ tags: [...incoming, extra], items: [] }),
          }),
        },
        env,
      )
      expect(preview.status).toBe(200)
      await expect(preview.json()).resolves.toMatchObject({
        ok: true,
        importable: { tags: 1 },
        skipped: { tags: count },
        details: {
          importable: { tags: [{ id: 'tag_extra', name: 'Tag extra' }] },
        },
      })

      const imported = await importRequest(
        env,
        'additiveSkipConflicts',
        document({ tags: [...incoming, extra], items: [] }),
      )
      expect(imported.status).toBe(200)

      const exported = await app.request('/api/import-export/export', {}, env)
      const body = (await json(exported)) as DockmarkExportDocument
      expect(body.tags).toHaveLength(count + 1)
      expect(new Set(body.tags.map((tag) => tag.id)).size).toBe(count + 1)
      expect(body.tags.find((tag) => tag.id === 'tag_extra')?.name).toBe('Tag extra')
      const names = body.tags.map((tag) => tag.name)
      expect(names).toEqual([...names].sort((left, right) => left.localeCompare(right)))
    },
  )

  it.each([99, 100, 101])(
    'hydrates %i items with endpoints and tags without exceeding D1 parameters',
    async (count) => {
      const env = createMockEnv()
      const tags = Array.from({ length: count }, (_, index) => ({
        id: `tag_${index}`,
        name: `Tag ${index}`,
        slug: `tag-${index}`,
        createdAt: timestamp,
      }))
      const items = Array.from({ length: count }, (_, index) => ({
        id: `item_${index}`,
        categoryId: null,
        name: `Item ${String(index).padStart(4, '0')}`,
        description: null,
        icon: null,
        iconType: 'emoji' as const,
        credentialHint: null,
        note: null,
        status: 'active' as const,
        sortOrder: count - index,
        createdAt: timestamp,
        updatedAt: timestamp,
        endpoints: [
          {
            id: `end_${index}_primary`,
            label: 'Public',
            url: `https://item-${index}.example.com`,
            kind: 'public' as const,
            isPrimary: true,
            sortOrder: 0,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
          {
            id: `end_${index}_backup`,
            label: 'Backup',
            url: `https://backup-${index}.example.com`,
            kind: 'backup' as const,
            isPrimary: false,
            sortOrder: 1,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
        ],
        tagIds: [`tag_${index}`],
      }))

      expect((await importRequest(env, 'additive', document({ tags, items }))).status).toBe(200)

      const response = await app.request('/api/items', {}, env)
      expect(response.status).toBe(200)
      const body = (await json(response)) as {
        items: Array<{
          id: string
          endpoints: Array<{ id: string }>
          tags: Array<{ id: string; name: string }>
        }>
      }
      expect(body.items).toHaveLength(count)
      expect(body.items[0]).toMatchObject({
        id: `item_${count - 1}`,
        endpoints: [{ id: `end_${count - 1}_primary` }, { id: `end_${count - 1}_backup` }],
        tags: [{ id: `tag_${count - 1}`, name: `Tag ${count - 1}` }],
      })
      expect(body.items[count - 1]).toMatchObject({
        id: 'item_0',
        endpoints: [{ id: 'end_0_primary' }, { id: 'end_0_backup' }],
        tags: [{ id: 'tag_0', name: 'Tag 0' }],
      })
    },
  )
})
