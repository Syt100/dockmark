import { afterEach, describe, expect, it, vi } from 'vitest'

import { automaticIconLimits } from '@dockmark/shared'

import { discoverIconInBrowser } from './serviceIconDiscovery'

async function firstCandidate(url: string) {
  const next = await discoverIconInBrowser(url).next()
  if (next.done) return null
  return next.value
}

class ProbeImage {
  onload: (() => void) | null = null
  onerror: (() => void) | null = null
  referrerPolicy = ''
  naturalWidth = 0
  naturalHeight = 0

  set src(value: string) {
    queueMicrotask(() => {
      if (value.endsWith('/declared.png')) {
        this.naturalWidth = 64
        this.naturalHeight = 64
        this.onload?.()
      } else {
        this.onerror?.()
      }
    })
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('browser service icon discovery', () => {
  it('passes a readable SVG to managed ingestion for rasterization', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<svg/>', { headers: { 'content-type': 'image/svg+xml' } })),
    )
    const result = await firstCandidate('https://example.test/icon.svg')
    expect(result).toMatchObject({ kind: 'blob', sourceUrl: 'https://example.test/icon.svg' })
  })
  it('can offer a declared icon as an external candidate when CORS blocks its bytes', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
      const url = String(input)

      if (url === 'https://example.test/app') {
        return Promise.resolve(
          new Response('<link rel="icon" href="/declared.png" sizes="64x64">', {
            status: 200,
            headers: { 'content-type': 'text/html' },
          }),
        )
      }

      return Promise.reject(new TypeError('CORS blocked'))
    })

    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('Image', ProbeImage as unknown as typeof Image)

    await expect(firstCandidate('https://example.test/app')).resolves.toEqual({
      kind: 'external',
      sourceUrl: 'https://example.test/declared.png',
      width: 64,
      height: 64,
    })
  })

  it('keeps early declarations but ignores links beyond the HTML budget', async () => {
    const fetchMock = vi.fn<typeof fetch>().mockImplementation((input) => {
      if (String(input) === 'https://example.test/app') {
        return Promise.resolve(
          new Response(
            '<link rel="icon" href="/declared.png">' +
              ' '.repeat(automaticIconLimits.maxHtmlBytes) +
              '<link rel="icon" href="/late.png">',
            {
              status: 200,
              headers: {
                'content-type': 'text/html',
                'content-length': String(automaticIconLimits.maxHtmlBytes + 1),
              },
            },
          ),
        )
      }

      return Promise.reject(new TypeError('CORS blocked'))
    })

    const probedUrls: string[] = []
    class FailingImage extends ProbeImage {
      override set src(value: string) {
        probedUrls.push(value)
        queueMicrotask(() => this.onerror?.())
      }
    }

    vi.stubGlobal('fetch', fetchMock)
    vi.stubGlobal('Image', FailingImage as unknown as typeof Image)

    await expect(firstCandidate('https://example.test/app')).resolves.toBeNull()

    expect(fetchMock.mock.calls.map(([input]) => String(input))).toContain(
      'https://example.test/declared.png',
    )
    expect(probedUrls).toContain('https://example.test/declared.png')
    expect(probedUrls).not.toContain('https://example.test/late.png')
  })

  it('forwards the abort signal to fetches and stops with an AbortError when cancelled', async () => {
    const signals: AbortSignal[] = []
    const controller = new AbortController()
    const fetchMock = vi.fn<typeof fetch>((_input, init) => {
      signals.push(init?.signal as AbortSignal)
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true })
      })
    })
    vi.stubGlobal('fetch', fetchMock)
    const probe = vi.fn<(url: string) => void>()
    vi.stubGlobal('Image', probe)

    const next = discoverIconInBrowser('https://example.test/app', controller.signal).next()
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    controller.abort()
    await expect(next).rejects.toMatchObject({ name: 'AbortError' })
    // The cancellation must not be treated as a CORS failure that falls back to probes.
    expect(probe).not.toHaveBeenCalled()
  })

  it('does not fetch or probe once the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort()
    const fetchMock = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fetchMock)

    await expect(
      discoverIconInBrowser('https://example.test/app', controller.signal).next(),
    ).rejects.toMatchObject({ name: 'AbortError' })
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
