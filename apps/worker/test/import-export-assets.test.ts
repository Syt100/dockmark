import { describe, expect, it } from 'vitest'

import {
  dockmarkAssetExportSchemaVersion,
  dockmarkExportFormat,
  dockmarkExportSchemaVersion,
  dockmarkExportSource,
  managedIconKey,
  type DockmarkExportDocument,
  type DockmarkExportDocumentV2,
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

  asBucket(): R2Bucket {
    return this as unknown as R2Bucket
  }

  count(): number {
    return this.objects.size
  }

  has(key: string): boolean {
    return this.objects.has(key)
  }

  seed(key: string, bytes: Uint8Array, contentType: string) {
    this.objects.set(key, { bytes: Uint8Array.from(bytes), contentType })
  }

  async head(key: string): Promise<R2Object | null> {
    const object = this.objects.get(key)
    if (!object) return null

    return {
      key,
      size: object.bytes.byteLength,
    } as unknown as R2Object
  }

  async get(key: string): Promise<R2ObjectBody | null> {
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

function v1Document(): DockmarkExportDocument {
  return {
    format: dockmarkExportFormat,
    source: dockmarkExportSource,
    appVersion: '0.1.0-test',
    schemaVersion: dockmarkExportSchemaVersion,
    generatedAt: timestamp,
    categories: [],
    tags: [],
    items: [
      {
        id: 'item_grafana',
        categoryId: null,
        name: 'Grafana',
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
            id: 'end_grafana',
            label: 'Public',
            url: 'https://grafana.example.test',
            kind: 'public',
            isPrimary: true,
            sortOrder: 0,
            createdAt: timestamp,
            updatedAt: timestamp,
          },
        ],
        tagIds: [],
      },
    ],
  }
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes))
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('')
}

function bytesToBase64(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
}

async function importDocument(
  env: ReturnType<typeof createMockEnv>,
  document: unknown,
): Promise<Response> {
  return app.request(
    '/api/import-export/import',
    {
      method: 'POST',
      headers,
      body: JSON.stringify({ mode: 'additive', document }),
    },
    env,
  )
}

async function exportedManagedDocument() {
  const r2 = new MemoryR2()
  const env = createMockEnv({ ICONS: r2.asBucket() })
  expect((await importDocument(env, v1Document())).status).toBe(200)

  const hash = await sha256Hex(pngBytes)
  const key = managedIconKey(hash, 'image/png')
  r2.seed(key, pngBytes, 'image/png')
  env.__testStore.items[0]!.icon = key
  env.__testStore.items[0]!.icon_type = 'r2'

  const response = await app.request('/api/import-export/export', {}, env)
  expect(response.status).toBe(200)

  return {
    key,
    document: (await response.json()) as DockmarkExportDocumentV2,
  }
}

describe('managed icon import/export portability', () => {
  it('isolates PR assets across upload, validation, delivery and portable restore', async () => {
    const r2 = new MemoryR2()
    const preview = (pr: string) => createMockEnv({ ICONS: r2.asBucket(), PREVIEW_PR_NUMBER: pr })
    const first = preview('33')
    const second = preview('330')
    const { key, document } = await exportedManagedDocument()
    r2.seed(key, pngBytes, 'image/png')
    const form = new FormData()
    form.set('file', new File([pngBytes], 'icon.png'))
    form.set('sourceUrl', 'https://example.com/icon')
    const res = await app.request('/api/icons/upload', { method: 'POST', body: form }, first)
    const url = '/api/icon-assets/' + key
    expect(await res.json()).toMatchObject({ candidate: { icon: key, assetUrl: url } })
    expect(r2.has('pr-33/' + key)).toBe(true)
    expect((await app.request(url, {}, second)).status).toBe(404)
    const body = JSON.stringify({
      name: 'Test',
      iconType: 'r2',
      icon: key,
      endpoints: [{ label: 'Site', url: 'https://example.com', kind: 'public', isPrimary: true }],
    })
    expect((await app.request('/api/items', { method: 'POST', body }, second)).status).toBe(400)
    expect((await app.request('/api/items', { method: 'POST', body }, first)).status).toBe(201)
    expect((await importDocument(second, document)).status).toBe(200)
    expect(r2.has('pr-330/' + key)).toBe(true)
    expect(r2.count()).toBe(3)
    r2.seed(key, new Uint8Array([0]), 'image/png')
    const exported = await app.request('/api/import-export/export', {}, second)
    expect(await exported.json()).toMatchObject({
      assets: [{ key, dataBase64: bytesToBase64(pngBytes) }],
    })
    expect((await app.request(url, {}, preview(''))).status).toBe(500)
  })

  it('stops before reading bodies beyond the cumulative asset budget', async () => {
    const keys = new Map<string, number>()
    const bytes = new Uint8Array(1024 * 1024)
    bytes.set(pngBytes)
    let reads = 0
    let bodies = 0
    const bucket = {
      async get(key: string) {
        reads++
        return {
          size: bytes.length,
          async arrayBuffer() {
            bodies++
            const copy = bytes.slice()
            copy[8] = keys.get(key)!
            return copy.buffer
          },
        }
      },
    } as unknown as R2Bucket
    const env = createMockEnv({ ICONS: bucket })
    await importDocument(env, v1Document())
    const original = env.__testStore.items.pop()!
    for (let i = 0; i < 28; i++) {
      bytes[8] = i
      const icon = managedIconKey(await sha256Hex(bytes), 'image/png')
      keys.set(icon, i)
      env.__testStore.items.push({ ...original, id: 'row_' + i, icon_type: 'r2', icon })
    }
    const res = await app.request('/api/import-export/export', {}, env)
    expect(res.status).toBe(400)
    expect(await res.text()).toContain('20 MiB')
    expect(bodies).toBe(20)
    expect(reads).toBeLessThan(keys.size)
  })
  it('rejects records exceeding restore limits before reading any icon', async () => {
    const env = createMockEnv({ ICONS: new MemoryR2().asBucket() })
    await importDocument(env, v1Document())
    Object.assign(env.__testStore.items[0]!, {
      icon_type: 'r2',
      icon: managedIconKey('a'.repeat(64), 'image/png'),
      note: 'x'.repeat(1024 * 1024),
    })
    const res = await app.request('/api/import-export/export', {}, env)
    expect(res.status).toBe(400)
    expect(await res.text()).toContain('1048576')
  })

  it('keeps unreferenced bytes from a skipped item out of the import plan', async () => {
    const { document } = await exportedManagedDocument()
    const r2 = new MemoryR2()
    const env = createMockEnv({ ICONS: r2.asBucket() })
    await importDocument(env, v1Document())
    const other = v1Document().items[0]!
    other.id = 'new'
    other.endpoints[0]!.id = 'new-end'
    document.items.push(other)
    document.assets[0]!.dataBase64 = bytesToBase64(new Uint8Array(pngBytes.length))
    const res = await app.request(
      '/api/import-export/import',
      {
        method: 'POST',
        headers,
        body: JSON.stringify({ mode: 'additiveSkipConflicts', document }),
      },
      env,
    )
    expect(res.status).toBe(200)
    expect(r2.count()).toBe(0)
    expect(env.__testStore.items).toHaveLength(2)
  })

  it('does not expose storage errors or write D1 records after a failed restore', async () => {
    const { document } = await exportedManagedDocument()
    const bucket = new MemoryR2().asBucket()
    bucket.head = async () => {
      throw new Error('internal storage detail')
    }
    const env = createMockEnv({ ICONS: bucket })
    const res = await importDocument(env, document)
    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain('internal storage detail')
    expect(env.__testStore.items).toHaveLength(0)
  })
  it('exports referenced R2 icons once in schema v2', async () => {
    const { key, document } = await exportedManagedDocument()

    expect(document.schemaVersion).toBe(dockmarkAssetExportSchemaVersion)
    expect(document.items[0]).toMatchObject({ iconType: 'r2', icon: key })
    expect(document.assets).toHaveLength(1)
    expect(document.assets[0]).toMatchObject({
      key,
      mimeType: 'image/png',
      byteLength: pngBytes.byteLength,
      dataBase64: bytesToBase64(pngBytes),
    })
  })

  it('restores verified managed assets before importing their references', async () => {
    const { key, document } = await exportedManagedDocument()
    const targetR2 = new MemoryR2()
    const targetEnv = createMockEnv({ ICONS: targetR2.asBucket() })

    const response = await importDocument(targetEnv, document)

    expect(response.status).toBe(200)
    expect(targetR2.has(key)).toBe(true)
    expect(targetEnv.__testStore.items[0]).toMatchObject({ icon: key, icon_type: 'r2' })
  })

  it('rejects tampered icon bytes before writing R2 or D1', async () => {
    const { document } = await exportedManagedDocument()
    const tampered = structuredClone(document)
    const altered = Uint8Array.from(pngBytes)
    altered[altered.length - 1] = 0x01
    tampered.assets[0]!.dataBase64 = bytesToBase64(altered)

    const targetR2 = new MemoryR2()
    const targetEnv = createMockEnv({ ICONS: targetR2.asBucket() })
    const response = await importDocument(targetEnv, tampered)

    expect(response.status).toBe(400)
    const body = (await response.json()) as { error: { message: string } }
    expect(body.error.message).toContain('SHA-256')
    expect(targetR2.count()).toBe(0)
    expect(targetEnv.__testStore.items).toHaveLength(0)
  })
})
