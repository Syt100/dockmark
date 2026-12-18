import { automaticIconLimits, discoverManifestCandidates } from '@dockmark/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import app from '../src/index'
import { createMockEnv } from './mock-env'

import {
  assertSafeExternalUrl,
  discoverAndStoreIcon,
  fetchSafeExternal,
  IconDiscoveryTimeoutError,
  readBoundedBytes,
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
    let mode: 'recover' | 'storage' = 'recover'
    const get = vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      if (mode === 'storage') {
        if (url === 'https://example.com/') return new Response(null, { status: 403 })
        return new Response(pngBytes)
      }
      if (url === 'https://example.com/') return new Response(null, { status: 403 })
      if (url.endsWith('/favicon.ico')) return new Response(null, { status: 403 })
      if (url.endsWith('/favicon.png')) throw new TypeError('network')
      if (url.endsWith('/favicon.svg')) return new Response(pngBytes)
      return new Response(null, { status: 404 })
    })
    vi.stubGlobal('fetch', get)
    const { bucket } = createR2Mock()
    await expect(discoverAndStoreIcon(bucket, 'https://example.com')).resolves.toMatchObject({
      mimeType: 'image/png',
    })
    get.mockClear()
    mode = 'storage'
    bucket.head = async () => {
      throw new TypeError('storage failure')
    }
    await expect(discoverAndStoreIcon(bucket, 'https://example.com')).rejects.toThrow(
      'storage failure',
    )
    expect(get).toHaveBeenCalled()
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

function pngBytesWith(tag: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(13)
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x00, tag])
  return bytes
}

// Minimal HTMLRewriter stand-in for Node-based unit tests: invokes <link>
// handlers with parsed attributes and discards the transformed markup.
function stubHtmlRewriter() {
  class FakeHTMLRewriter {
    private linkHandlers: Array<(element: { getAttribute(name: string): string | null }) => void> =
      []

    on(
      selector: string,
      handlers: { element?: (element: { getAttribute(name: string): string | null }) => void },
    ) {
      if (selector === 'link' && handlers.element) this.linkHandlers.push(handlers.element)
      return this
    }

    transform(response: Response): Response {
      const input = response.body
      const handlers = this.linkHandlers
      const stream = new ReadableStream<Uint8Array>({
        async start(controller) {
          const text = input ? await new Response(input).text() : ''
          const pattern = /<link\b([^>]*)>/gi
          let match: RegExpExecArray | null
          while ((match = pattern.exec(text))) {
            const attrs = new Map<string, string>()
            const attrPattern = /([a-zA-Z-]+)\s*=\s*"([^"]*)"/g
            let attr: RegExpExecArray | null
            while ((attr = attrPattern.exec(match[1] ?? ''))) {
              attrs.set(attr[1]!.toLowerCase(), attr[2]!)
            }
            for (const handler of handlers) {
              handler({ getAttribute: (name) => attrs.get(name.toLowerCase()) ?? null })
            }
          }
          controller.close()
        },
      })
      return new Response(stream, { headers: response.headers })
    }
  }
  vi.stubGlobal('HTMLRewriter', FakeHTMLRewriter)
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

function htmlWithIcons(urls: Array<{ url: string; rel?: string; size?: number }>): Response {
  return new Response(
    `<head>${urls
      .map(
        ({ url, rel = 'icon', size }) =>
          `<link rel="${rel}" href="${url}" type="image/png"${size ? ` sizes="${size}x${size}"` : ''}>`,
      )
      .join('')}</head><body></body>`,
    { headers: { 'content-type': 'text/html' } },
  )
}

describe('service icon deadline and bounded candidate fetching', () => {
  beforeEach(() => {
    stubHtmlRewriter()
  })

  it('exposes explicit overall deadline and bounded concurrency limits', () => {
    expect(automaticIconLimits.overallTimeoutMs).toBe(12_000)
    expect(automaticIconLimits.overallTimeoutMs).toBeGreaterThan(automaticIconLimits.timeoutMs)
    expect(automaticIconLimits.iconFetchConcurrency).toBeGreaterThanOrEqual(2)
  })

  it('stops multi-step discovery at the overall deadline across redirects and candidates', async () => {
    vi.useFakeTimers()
    try {
      const hanging = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        const signal = init?.signal
        return new Promise<Response>((_resolve, reject) => {
          signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
        })
      })
      vi.stubGlobal('fetch', hanging)
      const started = Date.now()
      const attempt = discoverAndStoreIcon(
        createR2Mock().bucket,
        'https://example.com/',
        undefined,
        false,
        { overallTimeoutMs: 50 },
      )
      const settled = attempt.catch((error: unknown) => error)
      await vi.advanceTimersByTimeAsync(49)
      expect(hanging).toHaveBeenCalledTimes(1)
      await vi.advanceTimersByTimeAsync(1)
      const error = await settled
      expect(error).toBeInstanceOf(IconDiscoveryTimeoutError)
      expect(Date.now() - started).toBe(50)
      const signal = hanging.mock.calls[0]?.[1]?.signal
      expect(signal?.aborted).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('aborts stalled response bodies when the overall deadline expires', async () => {
    vi.useFakeTimers()
    try {
      let cancelled = false
      const stalled = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new TextEncoder().encode('<head><link rel="icon" href="/a.png">'))
        },
        cancel() {
          cancelled = true
        },
      })
      const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input)
        if (url === 'https://example.com/') {
          return new Response(stalled, { headers: { 'content-type': 'text/html' } })
        }
        return new Promise<Response>((_resolve, reject) => {
          // Candidate requests also hang until aborted.
          reject(new TypeError('aborted'))
        })
      })
      vi.stubGlobal('fetch', fetchMock)
      const attempt = discoverAndStoreIcon(createR2Mock().bucket, 'https://example.com/')
      const settled = attempt.catch((error: unknown) => error)
      await vi.advanceTimersByTimeAsync(automaticIconLimits.overallTimeoutMs)
      const error = await settled
      expect(error).toBeInstanceOf(IconDiscoveryTimeoutError)
      expect(cancelled).toBe(true)
    } finally {
      vi.useRealTimers()
    }
  })

  it('revalidates every redirect hop and keeps the public target check under concurrency', async () => {
    const urls: string[] = []
    const fetchMock = vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      urls.push(url)
      if (url === 'https://example.com/')
        return htmlWithIcons([{ url: '/one.png' }, { url: '/two.png' }])
      if (url === 'https://example.com/one.png') {
        return new Response(null, {
          status: 302,
          headers: { location: 'http://127.0.0.1/secret.png' },
        })
      }
      if (url === 'https://example.com/two.png') {
        return new Response(pngBytesWith(2), { headers: { 'content-type': 'image/png' } })
      }
      return new Response(null, { status: 404 })
    })
    vi.stubGlobal('fetch', fetchMock)
    const result = await discoverAndStoreIcon(createR2Mock().bucket, 'https://example.com/')
    expect(result.mimeType).toBe('image/png')
    expect(urls).not.toContain('http://127.0.0.1/secret.png')
    const candidateCall = fetchMock.mock.calls.find(
      ([input]) => String(input) === 'https://example.com/one.png',
    )
    expect(candidateCall?.[1]).toMatchObject({ redirect: 'manual', credentials: 'omit' })
  })

  it('bounds concurrent candidate downloads while selecting the highest-priority success', async () => {
    const high = deferred<Response>()
    const third = deferred<Response>()
    const low = deferred<Response>()
    let inFlight = 0
    let peak = 0
    const aborted: string[] = []
    const fetchMock = vi.fn<typeof fetch>((input, init) => {
      const url = String(input)
      if (url === 'https://example.com/') {
        return Promise.resolve(
          htmlWithIcons([
            { url: '/low.png', size: 16 },
            { url: '/high.png', size: 256 },
            { url: '/third.png', size: 64 },
          ]),
        )
      }
      if (
        url.endsWith('/favicon.ico') ||
        url.endsWith('/favicon.png') ||
        url.endsWith('/favicon.svg') ||
        url.endsWith('/apple-touch-icon.png')
      ) {
        return Promise.resolve(new Response(null, { status: 404 }))
      }
      inFlight += 1
      peak = Math.max(peak, inFlight)
      init?.signal?.addEventListener('abort', () => aborted.push(url), { once: true })
      const response = url.endsWith('/high.png') ? high : url.endsWith('/third.png') ? third : low
      return response.promise.finally(() => {
        inFlight -= 1
      })
    })
    vi.stubGlobal('fetch', fetchMock)

    const { bucket, objects, put } = createR2Mock()
    const attempt = discoverAndStoreIcon(bucket, 'https://example.com/')
    let settled = false
    const tracked = attempt.then((value) => {
      settled = true
      return value
    })
    await vi.waitFor(() => expect(inFlight).toBe(automaticIconLimits.iconFetchConcurrency))
    expect(peak).toBe(automaticIconLimits.iconFetchConcurrency)
    // The lower-priority candidate finishes first, but the Worker must wait for
    // the higher-priority candidate before deciding.
    third.resolve(new Response(pngBytesWith(2), { headers: { 'content-type': 'image/png' } }))
    await new Promise((resolve) => setTimeout(resolve, 10))
    expect(settled).toBe(false)
    high.resolve(new Response(pngBytesWith(1), { headers: { 'content-type': 'image/png' } }))
    const result = await tracked
    expect(put).toHaveBeenCalledTimes(1)
    expect(objects.get(result.icon)).toEqual(pngBytesWith(1))
    expect(result.byteLength).toBe(pngBytesWith(1).byteLength)
    expect(fetchMock.mock.calls.map(([input]) => String(input))).toContain(
      'https://example.com/third.png',
    )
    const thirdCall = fetchMock.mock.calls.find(
      ([input]) => String(input) === 'https://example.com/third.png',
    )
    expect(thirdCall?.[1]).toMatchObject({ redirect: 'manual', credentials: 'omit' })
    expect(aborted).toContain('https://example.com/third.png')
    expect(fetchMock.mock.calls.map(([input]) => String(input))).not.toContain(
      'https://example.com/low.png',
    )
  })

  it('falls back to an already completed lower-priority candidate when the higher-priority one fails', async () => {
    const first = deferred<Response>()
    const second = deferred<Response>()
    let candidateRequests = 0
    const fetchMock = vi.fn<typeof fetch>((input) => {
      const url = String(input)
      if (url === 'https://example.com/') {
        return Promise.resolve(
          htmlWithIcons([
            { url: '/low.png', size: 16 },
            { url: '/high.png', size: 256 },
          ]),
        )
      }
      if (url.endsWith('/low.png') || url.endsWith('/high.png')) {
        candidateRequests += 1
        return url.endsWith('/high.png') ? first.promise : second.promise
      }
      return Promise.resolve(new Response(null, { status: 404 }))
    })
    vi.stubGlobal('fetch', fetchMock)
    const attempt = discoverAndStoreIcon(createR2Mock().bucket, 'https://example.com/')
    await vi.waitFor(() => expect(candidateRequests).toBe(2))
    second.resolve(new Response(pngBytesWith(9), { headers: { 'content-type': 'image/png' } }))
    await Promise.resolve()
    first.resolve(new Response(null, { status: 500 }))
    const result = await attempt
    expect(result.byteLength).toBe(pngBytesWith(9).byteLength)
    expect(candidateRequests).toBe(2)
  })

  it('stops discovery with a timeout when the deadline expires while candidates are pending', async () => {
    vi.useFakeTimers()
    try {
      const pending = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input)
        if (url === 'https://example.com/') {
          return Promise.resolve(
            htmlWithIcons([
              { url: '/a.png', size: 256 },
              { url: '/b.png', size: 16 },
            ]),
          )
        }
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
        })
      })
      vi.stubGlobal('fetch', pending)
      const attempt = discoverAndStoreIcon(createR2Mock().bucket, 'https://example.com/')
      const settled = attempt.catch((error: unknown) => error)
      await vi.advanceTimersByTimeAsync(automaticIconLimits.overallTimeoutMs)
      const error = await settled
      expect(error).toBeInstanceOf(IconDiscoveryTimeoutError)
    } finally {
      vi.useRealTimers()
    }
  })

  it('maps the overall deadline to the existing 408 timeout response', async () => {
    vi.useFakeTimers()
    try {
      const { bucket } = createR2Mock()
      const env = createMockEnv({ ICONS: bucket })
      vi.stubGlobal(
        'fetch',
        vi.fn(
          (_input: RequestInfo | URL, init?: RequestInit) =>
            new Promise<Response>((_resolve, reject) => {
              init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), {
                once: true,
              })
            }),
        ),
      )
      const responsePromise = app.request(
        '/api/icons/fetch',
        { method: 'POST', body: JSON.stringify({ url: 'https://example.com/' }) },
        env,
      )
      await vi.advanceTimersByTimeAsync(automaticIconLimits.overallTimeoutMs)
      const response = await responsePromise
      expect(response.status).toBe(408)
      await expect(response.json()).resolves.toMatchObject({
        error: { code: 'validation_failed', message: expect.stringContaining('超时') },
      })
    } finally {
      vi.useRealTimers()
    }
  })

  it('cancels upstream requests when the caller aborts discovery', async () => {
    const controller = new AbortController()
    let aborted = false
    vi.stubGlobal(
      'fetch',
      vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
        return new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            aborted = true
            reject(init.signal?.reason)
          })
        })
      }),
    )
    const attempt = discoverAndStoreIcon(
      createR2Mock().bucket,
      'https://example.com/',
      undefined,
      false,
      {
        signal: controller.signal,
      },
    )
    controller.abort()
    await expect(attempt).rejects.toMatchObject({ name: 'AbortError' })
    expect(aborted).toBe(true)
  })

  it('does not begin an R2 write after cancellation during the existence check', async () => {
    const { bucket, put } = createR2Mock()
    const head = deferred<null>()
    const controller = new AbortController()
    bucket.head = vi.fn(() => head.promise)
    vi.stubGlobal('fetch', async () => new Response(pngBytes))
    const attempt = discoverAndStoreIcon(bucket, 'https://example.com/icon', undefined, true, {
      signal: controller.signal,
    })
    await vi.waitFor(() => expect(bucket.head).toHaveBeenCalled())
    controller.abort()
    await expect(attempt).rejects.toMatchObject({ name: 'AbortError' })
    head.resolve(null)
    await head.promise
    expect(put).not.toHaveBeenCalled()
  })

  it('reports a timeout for a stalled bounded body read', async () => {
    vi.useFakeTimers()
    try {
      const stream = new ReadableStream<Uint8Array>({
        start(controller) {
          controller.enqueue(new Uint8Array([1, 2, 3]))
        },
      })
      const controller = new AbortController()
      const read = readBoundedBytes(new Response(stream), 1024, controller.signal)
      const settled = read.catch((error: unknown) => error)
      controller.abort(new IconDiscoveryTimeoutError())
      await vi.advanceTimersByTimeAsync(0)
      expect(await settled).toBeInstanceOf(IconDiscoveryTimeoutError)
    } finally {
      vi.useRealTimers()
    }
  })
})
