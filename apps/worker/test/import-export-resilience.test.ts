import { describe, expect, it } from 'vitest'

import {
  dockmarkAssetExportSchemaVersion,
  dockmarkExportFormat,
  dockmarkExportSchemaVersion,
  dockmarkExportSource,
  importLimits,
  managedIconKey,
  validatePortableDockmarkExportDocument,
  type DockmarkExportDocument,
  type DockmarkExportDocumentV2,
  type ExportItem,
} from '@dockmark/shared'

import app from '../src/index'
import { createMockEnv } from './mock-env'

const timestamp = '2026-09-11T00:00:00.000Z'
const headers = { 'content-type': 'application/json' }
const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00])

type MemoryObject = {
  bytes: Uint8Array<ArrayBuffer>
  contentType: string
}

class MemoryR2 {
  private readonly objects = new Map<string, MemoryObject>()
  reads = 0

  asBucket(): R2Bucket {
    return this as unknown as R2Bucket
  }

  seed(key: string, bytes: Uint8Array, contentType: string) {
    this.objects.set(key, { bytes: Uint8Array.from(bytes), contentType })
  }

  async head(key: string): Promise<R2Object | null> {
    const object = this.objects.get(key)
    if (!object) return null
    return { key, size: object.bytes.byteLength } as unknown as R2Object
  }

  async get(key: string): Promise<R2ObjectBody | null> {
    this.reads += 1
    const object = this.objects.get(key)
    if (!object) return null

    return {
      key,
      size: object.bytes.byteLength,
      httpMetadata: { contentType: object.contentType },
      arrayBuffer: async () => Uint8Array.from(object.bytes).buffer,
    } as unknown as R2ObjectBody
  }

  async put(
    key: string,
    value: unknown,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<R2Object> {
    if (!(value instanceof Uint8Array)) {
      throw new Error('MemoryR2 only accepts Uint8Array test values')
    }

    this.objects.set(key, {
      bytes: Uint8Array.from(value),
      contentType: options?.httpMetadata?.contentType ?? 'application/octet-stream',
    })

    return (await this.head(key)) as R2Object
  }
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes))
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('')
}

function makeItem(overrides: Partial<ExportItem> & { id: string; name: string }): ExportItem {
  return {
    categoryId: 'cat_media',
    description: null,
    icon: null,
    iconType: 'favicon',
    credentialHint: null,
    note: null,
    status: 'active',
    sortOrder: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
    endpoints: [
      {
        id: `end_${overrides.id}`,
        label: 'Public',
        url: `https://${overrides.id}.example.test`,
        kind: 'public',
        isPrimary: true,
        sortOrder: 0,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ],
    tagIds: ['tag_photo'],
    ...overrides,
  }
}

function baseDocument(): DockmarkExportDocument {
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
      makeItem({
        id: 'item_grafana',
        name: 'Grafana',
        icon: '📊',
        iconType: 'emoji',
        credentialHint: 'Vaultwarden 搜 Grafana',
        sortOrder: 0,
      }),
      makeItem({
        id: 'item_immich',
        name: 'Immich',
        icon: 'https://immich.app/logo.svg',
        iconType: 'url',
        sortOrder: 1,
      }),
      makeItem({
        id: 'item_vaultwarden',
        name: 'Vaultwarden',
        sortOrder: 2,
      }),
    ],
  }
}

async function importDocument(
  env: ReturnType<typeof createMockEnv>,
  document: unknown,
  mode = 'additive',
): Promise<Response> {
  return app.request(
    '/api/import-export/import',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode, document }),
    },
    env,
  )
}

async function previewDocument(
  env: ReturnType<typeof createMockEnv>,
  document: unknown,
  mode = 'replaceAll',
): Promise<Response> {
  return app.request(
    '/api/import-export/preview',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode, document }),
    },
    env,
  )
}

async function managedSourceEnv() {
  const r2 = new MemoryR2()
  const env = createMockEnv({ ICONS: r2.asBucket() })
  expect((await importDocument(env, baseDocument())).status).toBe(200)

  const hash = await sha256Hex(pngBytes)
  const key = managedIconKey(hash, 'image/png')
  r2.seed(key, pngBytes, 'image/png')
  const managed = env.__testStore.items.find((item) => item.id === 'item_vaultwarden')!
  managed.icon = key
  managed.icon_type = 'r2'
  return { env, r2, key }
}

async function exportJson<T = unknown>(env: ReturnType<typeof createMockEnv>, query = '') {
  const response = await app.request(`/api/import-export/export${query}`, {}, env)
  return { response, body: (await response.json()) as T }
}

describe('backup resilience and records-only export', () => {
  it('keeps the default full export asset-aware with embedded managed icons', async () => {
    const { env } = await managedSourceEnv()

    const full = await exportJson<DockmarkExportDocumentV2>(env)

    expect(full.response.status).toBe(200)
    expect(full.response.headers.get('content-disposition')).toContain('dockmark-export-')
    expect(full.body.schemaVersion).toBe(dockmarkAssetExportSchemaVersion)
    expect(full.body.assets).toHaveLength(1)
    expect(full.body.items.find((item) => item.id === 'item_vaultwarden')).toMatchObject({
      iconType: 'r2',
    })

    const explicit = await exportJson<DockmarkExportDocumentV2>(env, '?includeAssets=true')
    expect(explicit.response.status).toBe(200)
    expect(explicit.body.schemaVersion).toBe(dockmarkAssetExportSchemaVersion)
    expect(explicit.body.assets).toHaveLength(1)
  })

  it('strips managed icon references from records-only exports while keeping records intact', async () => {
    const { env, r2 } = await managedSourceEnv()

    const { response, body } = await exportJson<DockmarkExportDocument>(env, '?includeAssets=false')

    expect(response.status).toBe(200)
    expect(response.headers.get('content-disposition')).toContain('dockmark-records-export-')
    expect(r2.reads).toBe(0)
    expect(body.schemaVersion).toBe(dockmarkExportSchemaVersion)
    expect('assets' in body).toBe(false)
    expect(
      validatePortableDockmarkExportDocument(body),
      'records-only export should pass portable validation',
    ).toMatchObject({ ok: true })
    expect(body.items.some((item) => item.iconType === 'r2')).toBe(false)

    const before = baseDocument().items.map((item) => ({
      id: item.id,
      categoryId: item.categoryId,
      description: item.description,
      credentialHint: item.credentialHint,
      note: item.note,
      status: item.status,
      sortOrder: item.sortOrder,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt,
      endpoints: item.endpoints,
      tagIds: item.tagIds,
    }))
    expect(
      body.items.map((item) => ({
        id: item.id,
        categoryId: item.categoryId,
        description: item.description,
        credentialHint: item.credentialHint,
        note: item.note,
        status: item.status,
        sortOrder: item.sortOrder,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        endpoints: item.endpoints,
        tagIds: item.tagIds,
      })),
    ).toEqual(before)

    expect(body.items.find((item) => item.id === 'item_vaultwarden')).toMatchObject({
      icon: null,
      iconType: 'favicon',
    })
    expect(body.items.find((item) => item.id === 'item_grafana')).toMatchObject({
      icon: '📊',
      iconType: 'emoji',
    })
    expect(body.items.find((item) => item.id === 'item_immich')).toMatchObject({
      icon: 'https://immich.app/logo.svg',
      iconType: 'url',
    })
  })

  it('restores a records-only export through existing import preview and import without managed icons', async () => {
    const { env: sourceEnv } = await managedSourceEnv()
    const exported = await exportJson<DockmarkExportDocument>(sourceEnv, '?includeAssets=false')

    const preview = await previewDocument(createMockEnv(), exported.body, 'replaceAll')
    expect(preview.status).toBe(200)
    await expect(preview.json()).resolves.toMatchObject({
      ok: true,
      errors: [],
      summary: { categories: 1, tags: 1, items: 3, endpoints: 3 },
    })

    const targetEnv = createMockEnv()
    const imported = await importDocument(targetEnv, exported.body, 'replaceAll')
    expect(imported.status).toBe(200)

    const restored = targetEnv.__testStore.items.find((item) => item.id === 'item_vaultwarden')!
    expect(restored).toMatchObject({ icon: null, icon_type: 'favicon' })
    expect(targetEnv.__testStore.items.find((item) => item.id === 'item_grafana')).toMatchObject({
      icon: '📊',
      icon_type: 'emoji',
    })
    expect(targetEnv.__testStore.endpoints).toHaveLength(3)
    expect(targetEnv.__testStore.itemTags).toHaveLength(3)

    const reExported = await exportJson<DockmarkExportDocument>(targetEnv)
    expect(reExported.response.status).toBe(200)
    expect(reExported.body.schemaVersion).toBe(dockmarkExportSchemaVersion)
    expect(reExported.body.items).toHaveLength(3)
  })

  it('falls back to records-only export when the full export cannot include managed icons', async () => {
    const env = createMockEnv()
    expect((await importDocument(env, baseDocument())).status).toBe(200)
    const managed = env.__testStore.items.find((item) => item.id === 'item_vaultwarden')!
    managed.icon = managedIconKey('a'.repeat(64), 'image/png')
    managed.icon_type = 'r2'

    const full = await exportJson<{ error: { code: string; message: string } }>(env)
    expect(full.response.status).toBe(500)
    expect(full.body.error.code).toBe('config_error')
    expect(full.body.error.message).toContain('Managed icon storage is not configured')

    const recordsOnly = await exportJson<DockmarkExportDocument>(env, '?includeAssets=false')
    expect(recordsOnly.response.status).toBe(200)
    expect(recordsOnly.body.items.find((item) => item.id === 'item_vaultwarden')).toMatchObject({
      icon: null,
      iconType: 'favicon',
    })

    managed.icon = null
    const missingIcon = await exportJson<{ error: { code: string; message: string } }>(env)
    expect(missingIcon.response.status).toBe(400)
    expect(missingIcon.body.error.code).toBe('validation_failed')
    expect(missingIcon.body.error.message).toContain('缺少托管图标')
    expect((await exportJson(env, '?includeAssets=false')).response.status).toBe(200)
  })

  it('does not read managed icon bytes for records-only exports', async () => {
    const env = createMockEnv({
      ICONS: {
        async get(): Promise<never> {
          throw new Error('records-only export must not read R2')
        },
      } as unknown as R2Bucket,
    })
    expect((await importDocument(env, baseDocument())).status).toBe(200)
    const managed = env.__testStore.items.find((item) => item.id === 'item_vaultwarden')!
    managed.icon = managedIconKey('a'.repeat(64), 'image/png')
    managed.icon_type = 'r2'

    const recordsOnly = await exportJson<DockmarkExportDocument>(env, '?includeAssets=false')

    expect(recordsOnly.response.status).toBe(200)
    expect(recordsOnly.body.items.find((item) => item.id === 'item_vaultwarden')).toMatchObject({
      icon: null,
      iconType: 'favicon',
    })
  })

  it('rejects records-only exports that exceed record count limits without truncating', async () => {
    const env = createMockEnv()
    env.__testStore.categories.push(
      ...Array.from({ length: importLimits.maxCategories + 1 }, (_, index) => ({
        id: `cat_${index}`,
        name: `Category ${index}`,
        slug: `category-${index}`,
        icon: null,
        color: null,
        sort_order: index,
        created_at: timestamp,
        updated_at: timestamp,
      })),
    )

    const { response, body } = await exportJson<{
      error?: { code: string; message: string }
      categories?: unknown[]
    }>(env, '?includeAssets=false')

    expect(response.status).toBe(400)
    expect(body.error?.code).toBe('validation_failed')
    expect(body.error?.message).toContain(
      `categories must be at most ${importLimits.maxCategories}`,
    )
    expect(body.error?.message).toContain('未截断')
    expect(body.categories).toBeUndefined()
  })

  it('rejects records-only exports that exceed payload size limits without truncating', async () => {
    const env = createMockEnv()
    expect((await importDocument(env, baseDocument())).status).toBe(200)
    env.__testStore.items[0]!.note = 'x'.repeat(1024 * 1024)

    const { response, body } = await exportJson<{ error?: { message: string }; items?: unknown }>(
      env,
      '?includeAssets=false',
    )

    expect(response.status).toBe(400)
    expect(body.error?.message).toContain(String(importLimits.maxJsonBytes))
    expect(body.error?.message).toContain('未截断')
    expect(body.items).toBeUndefined()
  })

  it('rejects unsupported includeAssets query values', async () => {
    const env = createMockEnv()

    for (const value of ['maybe', '', '0', 'FALSE']) {
      const { response, body } = await exportJson<{ error?: { code: string; message: string } }>(
        env,
        `?includeAssets=${encodeURIComponent(value)}`,
      )
      expect(response.status).toBe(400)
      expect(body.error).toMatchObject({
        code: 'validation_failed',
        message: 'includeAssets must be true or false',
      })
    }
  })
})
