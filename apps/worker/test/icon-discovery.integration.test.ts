import { describe, expect, it } from 'vitest'
import { discoverHtmlCandidates, storeManagedIcon } from '../src/services/service-icons'
import { env } from 'cloudflare:test'

describe('Worker icon discovery', () => {
  it.each([
    '<script/>',
    '<image href="https://example.com/a"/>',
    '<use href="#x"/>',
    '<path onload="x"/>',
    '<style>@import "bad";</style>',
  ])('rejects unsafe SVG containing %s', async (fragment) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/>${fragment}</svg>`
    await expect(
      storeManagedIcon(env.ICONS, new TextEncoder().encode(svg), 'https://example.com/icon.svg'),
    ).rejects.toThrow('SVG 无法安全转换')
  })
  it('stops consuming a streamed page after its head', async () => {
    let cancelled = false
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          new TextEncoder().encode('<head><link rel="icon" href="/good.ico"></head>'),
        )
      },
      cancel() {
        cancelled = true
      },
    })
    const result = await discoverHtmlCandidates(
      new Response(stream),
      new URL('https://example.com'),
    )
    expect(result.candidates[0]?.url).toBe('https://example.com/good.ico')
    expect(cancelled).toBe(true)
  })
  it('reads early metadata from oversized pages, ignoring scripts, comments and body links', async () => {
    const page = new Response(
      `<head><!-- <link rel="icon" href="/ignored"> -->
     <script>const s = '<link rel="icon" href="/fake">'</script>
     <link rel="shortcut icon" href="./assets/icon.png?a=1&amp;b=2" sizes="64x64" type="image/png">
     <link rel="apple-touch-icon" href="/touch.png" sizes="180x180">
     <link rel="manifest" href="/manifest.webmanifest">
     </head><body><link rel="icon" href="/bad">${'x'.repeat(600000)}</body>`,
      { headers: { 'content-length': '601000' } },
    )
    const discovered = await discoverHtmlCandidates(
      page,
      new URL('https://example.com/app/index.html'),
    )
    expect(discovered.candidates).toEqual([
      {
        url: 'https://example.com/app/assets/icon.png?a=1&b=2',
        source: 'html-icon',
        mimeType: 'image/png',
        size: 64,
      },
      { url: 'https://example.com/touch.png', source: 'apple-touch-icon', size: 180 },
    ])
    expect(discovered.manifestUrls).toEqual(['https://example.com/manifest.webmanifest'])
  })
  it('stores PNG only for a styled SVG', async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128"><style>.a {fill:#42b883}</style><path class="a" d="M0 0h128L64 128Z"/></svg>'
    const result = await storeManagedIcon(
      env.ICONS,
      new TextEncoder().encode(svg),
      'https://example.com/icon.svg',
    )
    expect(result.mimeType).toBe('image/png')
    expect(result.icon).toMatch(/\.png$/)
    const obj = await env.ICONS.get(result.icon)
    expect(new Uint8Array(await obj!.arrayBuffer()).slice(0, 4)).toEqual(
      new Uint8Array([137, 80, 78, 71]),
    )
  })
})
