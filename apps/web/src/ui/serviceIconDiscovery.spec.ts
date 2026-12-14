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
})
