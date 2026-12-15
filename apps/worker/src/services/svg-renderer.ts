import { Resvg, initWasm } from '@resvg/resvg-wasm'
import wasm from '@resvg/resvg-wasm/index_bg.wasm'
import { SaxesParser } from 'saxes'

const allowed = new Set([
  'svg',
  'g',
  'path',
  'rect',
  'circle',
  'ellipse',
  'polygon',
  'polyline',
  'line',
  'defs',
  'linearGradient',
  'radialGradient',
  'stop',
  'title',
  'desc',
  'style',
])
let ready: Promise<void> | undefined

// Accept static geometry and local paint references only. Never serve the source XML.
function checkSvg(xml: string) {
  const parser = new SaxesParser()
  let count = 0
  let depth = 0
  let shape = false
  function reject(): never {
    throw new Error('Unsupported SVG')
  }
  function checkPaint(value: string) {
    if (/@|\\|\/\*|(?:data|https?|file):|url\s*\(/i.test(value.replace(/url\(#[\w.-]+\)/gi, '')))
      reject()
  }
  parser.on('doctype', reject)
  parser.on('processinginstruction', reject)
  parser.on('cdata', reject)
  parser.on('text', checkPaint)
  parser.on('opentag', (tag) => {
    if (++count > 1024 || ++depth > 32 || !allowed.has(tag.name)) reject()
    if ((depth === 1) !== (tag.name === 'svg')) reject()
    if (/^(path|rect|circle|ellipse|polygon|polyline|line)$/.test(tag.name)) shape = true
    for (const [name, value] of Object.entries(tag.attributes)) {
      if (name === 'xmlns' && value === 'http://www.w3.org/2000/svg') continue
      if (name === 'xmlns:xlink' && value === 'http://www.w3.org/1999/xlink') continue
      if (/^on|:|href|filter|mask|src/i.test(name)) reject()
      checkPaint(value)
    }
  })
  parser.on('closetag', () => {
    depth--
  })
  parser.write(xml).close()
  if (!shape) reject()
}

export async function rasterizeSvg(bytes: Uint8Array) {
  if (bytes.length > 128 * 1024) throw new Error('SVG too large')
  const xml = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  checkSvg(xml)
  ready ??= initWasm(wasm)
  await ready
  const renderer = new Resvg(xml, { font: { loadSystemFonts: false } })
  try {
    const longest = Math.max(renderer.width, renderer.height)
    if (!longest || longest > 8192) throw new Error('Invalid SVG size')
    const scaled = new Resvg(xml, {
      font: { loadSystemFonts: false },
      fitTo: { mode: renderer.width >= renderer.height ? 'width' : 'height', value: 256 },
    })
    try {
      const image = scaled.render()
      try {
        if (!image.pixels.some((value, i) => i % 4 === 3 && value > 0)) throw new Error('Empty SVG')
        return Uint8Array.from(image.asPng())
      } finally {
        image.free()
      }
    } finally {
      scaled.free()
    }
  } finally {
    renderer.free()
  }
}
