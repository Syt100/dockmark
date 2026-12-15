import { discoverManifestCandidates } from '@dockmark/shared'
import { afterEach, describe, expect, it, vi } from 'vitest'
import app from '../src/index'
import { createMockEnv } from './mock-env'

import {
  assertSafeExternalUrl,
  discoverAndStoreIcon,
  fetchSafeExternal,
  storeManagedIcon,
} from '../src/services/service-icons'

const pngBytes = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00,
])

function createR2Mock() {
  const objects = new Map<string, Uint8Array>()
  const put = vi.fn(
    async (key: string, value: ReadableStream | ArrayBuffer | ArrayBufferView | string | null) => {
      if (value instanceof Uint8Array) {
        objects.set(key, value)
      } else if (ArrayBuffer.isView(value)) {
        objects.set(key, new Uint8Array(value.buffer, value.byteOffset, value.byteLength))
      } else if (value instanceof ArrayBuffer) {
        objects.set(key, new Uint8Array(value))
      } else {
        throw new Error('unexpected test value')
      }
      return {} as R2Object
    },
  )

  return {
    objects,
    put,
    bucket: {
      head: (key: string) => Promise.resolve(objects.has(key) ? ({} as R2Object) : null),
      put,
    } as unknown as R2Bucket,
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('service icon Worker boundary', () => {
  it('continues after candidate network errors but stops on storage errors', async () => {
    const get = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockRejectedValueOnce(new TypeError('network'))
      .mockResolvedValueOnce(new Response(pngBytes))
    vi.stubGlobal('fetch', get)
    const { bucket } = createR2Mock()
    await expect(discoverAndStoreIcon(bucket, 'https://example.com')).resolves.toMatchObject({
      mimeType: 'image/png',
    })
    get
      .mockResolvedValueOnce(new Response(null, { status: 403 }))
      .mockResolvedValueOnce(new Response(pngBytes))
    bucket.head = async () => {
      throw new TypeError('storage failure')
    }
    await expect(discoverAndStoreIcon(bucket, 'https://example.com')).rejects.toThrow(
      'storage failure',
    )
    expect(get).toHaveBeenCalledTimes(5)
  })

  it('requires a session for fetch, upload and asset delivery', async () => {
    const env = createMockEnv({ AUTH_MODE: 'builtin' })
    for (const [path, method] of [
      ['icons/fetch', 'POST'],
      ['icons/upload', 'POST'],
      ['icon-assets/example', 'GET'],
    ] as const) {
      expect((await app.request('/api/' + path, { method }, env)).status).toBe(401)
    }
  })

  it('rejects secret fields and avoids persisting the source URL in R2 metadata', async () => {
    const { bucket, put } = createR2Mock()
    const env = createMockEnv({ ICONS: bucket })
    const form = new FormData()
    form.set('file', new File([pngBytes], 'icon.png'))
    form.set('sourceUrl', 'https://example.com/icon?signature=private')
    form.set('token', 'private')
    const upload = () => app.request('/api/icons/upload', { method: 'POST', body: form }, env)
    expect((await upload()).status).toBe(400)
    form.delete('token')
    const res = await upload()
    expect(res.status).toBe(201)
    expect(await res.json()).toMatchObject({ candidate: { kind: 'managed' } })
    expect(JSON.stringify(put.mock.calls)).not.toContain('private')
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(pngBytes, { headers: { 'content-type': 'image/png' } })),
    )
    const fetched = await app.request(
      '/api/icons/fetch',
      { method: 'POST', body: JSON.stringify({ url: 'https://example.com/icon' }) },
      env,
    )
    expect(await fetched.json()).toMatchObject({ candidate: { kind: 'managed' } })
  })

  it('rejects missing managed references on create and update before modifying D1', async () => {
    const { bucket } = createR2Mock()
    const env = createMockEnv({ ICONS: bucket })
    const item = {
      name: 'Test',
      iconType: 'r2',
      icon: 'icons/sha256/' + 'a'.repeat(64) + '.png',
      endpoints: [{ label: 'Site', url: 'https://example.com', kind: 'public', isPrimary: true }],
    }
    const create = () =>
      app.request('/api/items', { method: 'POST', body: JSON.stringify(item) }, env)
    expect((await create()).status).toBe(400)
    expect(env.__testStore.items).toHaveLength(0)
    const { icon } = await storeManagedIcon(bucket, pngBytes, 'https://example.com/icon')
    item.icon = icon
    expect((await create()).status).toBe(201)
    const saved = env.__testStore.items[0]!
    const changed = { ...item, icon: icon.replace(/[a-f0-9]{64}/, 'b'.repeat(64)) }
    const patched = await app.request(
      '/api/items/' + saved.id,
      { method: 'PATCH', body: JSON.stringify(changed) },
      env,
    )
    expect(patched.status).toBe(400)
    expect(env.__testStore.items[0]!.icon).toBe(icon)
  })
  it('traces upstream failures without logging URLs, header parameters or response bodies', async () => {
    const trace = vi.fn()
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response('private body', {
            status: 403,
            headers: { 'content-type': 'text/html; charset=private' },
          }),
        )
        .mockImplementation(() =>
          Promise.resolve(
            new Response(null, {
              status: 429,
              headers: { 'content-type': 'private/type' },
            }),
          ),
        ),
    )
    await expect(
      discoverAndStoreIcon(
        createR2Mock().bucket,
        'https://example.com/private?token=private',
        trace,
      ),
    ).rejects.toThrow(/HTTP 403.*浏览器获取/)
    expect(trace).toHaveBeenCalledWith('page http=403 type=text/html')
    expect(trace).toHaveBeenCalledWith(expect.stringContaining('http=429 type=other'))
    expect(JSON.stringify(trace.mock.calls)).not.toMatch(/private|example\.com|token/)
  })

  it('still uses a valid conventional icon after a forbidden page response', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(new Response(null, { status: 403 }))
        .mockResolvedValueOnce(
          new Response(pngBytes, { headers: { 'content-type': 'image/png' } }),
        ),
    )
    const result = await discoverAndStoreIcon(createR2Mock().bucket, 'https://example.com/')
    expect(result.mimeType).toBe('image/png')
  })

  it('does not report a refusal for missing icons', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(null, { status: 404 })),
    )
    await expect(
      discoverAndStoreIcon(createR2Mock().bucket, 'https://example.com/'),
    ).rejects.toThrow('没有找到可用的网站图标')
  })

  it.each([
    'http://127.0.0.1:8080',
    'http://10.0.0.4',
    'http://172.16.1.2',
    'http://192.168.1.10',
    'http://100.64.1.2',
    'http://[::1]',
    'http://[::ffff:127.0.0.1]',
    'http://[::ffff:0a00:1]',
    'http://[2001:db8::1]',
    'http://grafana.local',
    'http://nas.home.arpa',
  ])('rejects server-side private target %s', (target) => {
    expect(() => assertSafeExternalUrl(target)).toThrow('本地或私有网络地址')
  })

  it('rejects embedded credentials but accepts public HTTP(S)', () => {
    expect(() => assertSafeExternalUrl('https://user:pass@example.com')).toThrow('用户名或密码')
    expect(assertSafeExternalUrl('https://example.com/app').hostname).toBe('example.com')
    expect(assertSafeExternalUrl('https://[2606:4700:4700::1111]/').hostname).toContain(
      '2606:4700:4700::1111',
    )
  })

  it('revalidates redirect destinations before following them', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, {
        status: 302,
        headers: { location: 'http://127.0.0.1/admin' },
      }),
    )
    vi.stubGlobal('fetch', fetchMock)

    await expect(fetchSafeExternal('https://example.com')).rejects.toThrow('本地或私有网络地址')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('downloads only the selected image in direct mode', async () => {
    const denied = vi.fn(async () => new Response(null, { status: 412 }))
    vi.stubGlobal('fetch', denied)
    await expect(
      discoverAndStoreIcon(
        createR2Mock().bucket,
        'https://example.com/favicon.ico',
        undefined,
        true,
      ),
    ).rejects.toThrow('HTTP 412')
    expect(denied).toHaveBeenCalledTimes(1)
    const get = vi.fn(
      async () =>
        new Response('<link rel="icon" href="/other.png">', {
          headers: { 'content-type': 'text/html' },
        }),
    )
    vi.stubGlobal('fetch', get)
    await expect(
      discoverAndStoreIcon(createR2Mock().bucket, 'https://example.com/icon', undefined, true),
    ).rejects.toThrow()
    expect(get).toHaveBeenCalledTimes(1)
  })

  it('resolves manifest icons relative to their document', () => {
    expect(
      discoverManifestCandidates(
        { icons: [{ src: 'icons/192.png', sizes: '192x192', type: 'image/png' }] },
        new URL('https://example.com/manifest.webmanifest'),
      ),
    ).toEqual([
      {
        url: 'https://example.com/icons/192.png',
        source: 'manifest',
        mimeType: 'image/png',
        size: 192,
      },
    ])
  })

  it('stores accepted bytes under a SHA-256 content-addressed key and deduplicates', async () => {
    const { bucket, objects, put } = createR2Mock()

    const first = await storeManagedIcon(bucket, pngBytes, 'https://example.com/icon.png')
    const second = await storeManagedIcon(bucket, pngBytes, 'https://example.com/icon.png')

    expect(first.icon).toMatch(/^icons\/sha256\/[a-f0-9]{64}\.png$/)
    expect(first).toEqual(second)
    expect(objects.get(first.icon)).toEqual(pngBytes)
    expect(put).toHaveBeenCalledTimes(1)
  })

  it('rejects empty SVG from same-origin managed storage', async () => {
    const { bucket } = createR2Mock()
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')

    await expect(storeManagedIcon(bucket, svg, 'https://example.com/icon.svg')).rejects.toThrow(
      'SVG 无法安全转换',
    )
  })
})
