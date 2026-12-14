import {
  automaticIconLimits,
  conventionalIconPaths,
  isManagedIconMimeType,
  managedIconKey,
  rankIconCandidates,
  type IconCandidate,
  type ManagedIconDiscoveryResult,
  type ManagedIconMimeType,
} from '@dockmark/shared'
import { decodeHTMLAttribute } from 'entities'

export class IconDiscoveryError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'IconDiscoveryError'
  }
}

const redirectStatuses = new Set([301, 302, 303, 307, 308])

type IconTrace = (event: string) => void
const diagnosticTypes = new Set([
  'text/html',
  'text/plain',
  'application/json',
  'application/manifest+json',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/x-icon',
  'image/vnd.microsoft.icon',
  'image/svg+xml',
  'application/octet-stream',
])

// Only emit fixed labels and HTTP status codes. Upstream values can contain secrets.
function failureLabel(error: unknown) {
  if (error instanceof IconDiscoveryError) return 'validation'
  if (error instanceof DOMException && error.name === 'TimeoutError') return 'timeout'
  return 'request-error'
}

export function assertSafeExternalUrl(value: string): URL {
  let url: URL

  try {
    url = new URL(value)
  } catch {
    throw new IconDiscoveryError('图标来源地址不是有效 URL')
  }

  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new IconDiscoveryError('服务端图标获取仅支持 HTTP 或 HTTPS')
  }

  if (url.username || url.password) {
    throw new IconDiscoveryError('服务端图标获取不允许 URL 中包含用户名或密码')
  }

  const hostname = normalizeHostname(url.hostname)

  if (isLocalHostname(hostname) || isNonPublicIpLiteral(hostname)) {
    throw new IconDiscoveryError('服务端无法获取本地或私有网络地址，请改用浏览器获取')
  }

  return url
}

function normalizeHostname(hostname: string): string {
  return hostname.replace(/^\[/, '').replace(/\]$/, '').replace(/\.$/, '').toLowerCase()
}

function isLocalHostname(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.lan') ||
    hostname.endsWith('.internal') ||
    hostname === 'home.arpa' ||
    hostname.endsWith('.home.arpa')
  )
}

function isNonPublicIpLiteral(hostname: string): boolean {
  if (hostname.includes(':')) {
    return isNonPublicIpv6(hostname)
  }

  if (!/^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)) {
    return false
  }

  const octets = hostname.split('.').map(Number)
  if (octets.some((part) => part < 0 || part > 255)) {
    return true
  }

  const [a = 0, b = 0] = octets

  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0) ||
    (a === 192 && b === 0 && octets[2] === 2) ||
    (a === 198 && (b === 18 || b === 19 || b === 51)) ||
    (a === 203 && b === 0 && octets[2] === 113) ||
    a >= 224
  )
}

function isNonPublicIpv6(hostname: string): boolean {
  const value = hostname.toLowerCase()
  const firstHextet = Number.parseInt(value.split(':', 1)[0] ?? '', 16)

  // Only permit currently allocated global-unicast literal addresses (2000::/3).
  // This conservatively rejects IPv4-mapped/compatible, loopback, ULA,
  // link-local, multicast, unspecified, and transition-only literal ranges.
  if (!Number.isInteger(firstHextet) || firstHextet < 0x2000 || firstHextet > 0x3fff) {
    return true
  }

  return (
    value === '2001:2' ||
    value.startsWith('2001:2:') ||
    value === '2001:db8' ||
    value.startsWith('2001:db8:') ||
    value.startsWith('3fff:')
  )
}

export async function fetchSafeExternal(
  input: string | URL,
  init: RequestInit = {},
  trace?: IconTrace,
): Promise<Response> {
  let current = assertSafeExternalUrl(String(input))

  for (let redirects = 0; ; redirects += 1) {
    const response = await fetch(current, {
      ...init,
      redirect: 'manual',
      credentials: 'omit',
      headers: {
        accept: '*/*',
        'user-agent': 'Dockmark/1.0 service-icon-discovery',
        ...init.headers,
      },
      signal: AbortSignal.timeout(automaticIconLimits.timeoutMs),
    })

    if (trace) {
      const mime = response.headers.get('content-type')?.split(';')[0]?.trim().toLowerCase()
      trace(`http=${response.status} type=${mime && diagnosticTypes.has(mime) ? mime : 'other'}`)
    }
    if (!redirectStatuses.has(response.status)) {
      return response
    }

    if (redirects >= automaticIconLimits.maxRedirects) {
      throw new IconDiscoveryError('图标来源重定向次数过多')
    }

    const location = response.headers.get('location')
    if (!location) {
      throw new IconDiscoveryError('图标来源返回了无效重定向')
    }

    current = assertSafeExternalUrl(new URL(location, current).toString())
  }
}

export async function readBoundedBytes(response: Response, limit: number): Promise<Uint8Array> {
  const declaredLength = Number(response.headers.get('content-length') ?? 0)
  if (Number.isFinite(declaredLength) && declaredLength > limit) {
    throw new IconDiscoveryError(`响应内容超过 ${limit} 字节限制`)
  }

  if (!response.body) {
    return new Uint8Array(await response.arrayBuffer())
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      if (!value) continue

      total += value.byteLength
      if (total > limit) {
        await reader.cancel()
        throw new IconDiscoveryError(`响应内容超过 ${limit} 字节限制`)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const output = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

async function readBoundedText(response: Response, limit: number): Promise<string> {
  return new TextDecoder().decode(await readBoundedBytes(response, limit))
}

function largestDeclaredSize(value: string | undefined): number | undefined {
  if (!value) return undefined

  let largest = 0
  for (const token of value.toLowerCase().split(/\s+/)) {
    const match = /^(\d+)x(\d+)$/.exec(token)
    if (!match) continue
    largest = Math.max(largest, Number(match[1]), Number(match[2]))
  }

  return largest || undefined
}

export async function discoverHtmlCandidates(response: Response, pageUrl: URL) {
  const candidates: IconCandidate[] = []
  const manifestUrls: string[] = []
  const input = response.body?.getReader()
  if (!input) return { candidates, manifestUrls, truncated: false }

  let remaining: number = automaticIconLimits.maxHtmlBytes
  let done = false
  const prefix = new ReadableStream<Uint8Array>(
    {
      async pull(controller) {
        if (!remaining || done) return controller.close()
        const chunk = await input.read()
        if (chunk.done) return controller.close()
        const part = chunk.value.subarray(0, remaining)
        remaining -= part.byteLength
        controller.enqueue(part)
      },
    },
    { highWaterMark: 0 },
  )
  const parser = new HTMLRewriter()
    .on('head', {
      element(head) {
        head.onEndTag(() => {
          done = true
        })
      },
    })
    .on('body', {
      element() {
        done = true
      },
    })
    .on('link', {
      element(link) {
        if (done) return
        const href = link.getAttribute('href')?.trim()
        if (!href || href.length > automaticIconLimits.maxSourceUrlLength) return
        const rel = (link.getAttribute('rel') ?? '').toLowerCase().split(/\s+/)
        let url: string
        try {
          url = new URL(decodeHTMLAttribute(href), pageUrl).toString()
        } catch {
          return
        }
        if (rel.includes('manifest') && !manifestUrls.length) manifestUrls.push(url)
        const apple =
          rel.includes('apple-touch-icon') || rel.includes('apple-touch-icon-precomposed')
        if ((!apple && !rel.includes('icon')) || candidates.length >= 64) return
        candidates.push({
          url,
          source: apple ? 'apple-touch-icon' : 'html-icon',
          mimeType: link.getAttribute('type') || undefined,
          size: largestDeclaredSize(link.getAttribute('sizes') ?? undefined),
        })
      },
    })
  try {
    const output = parser.transform(new Response(prefix)).body
    if (output)
      await output.pipeTo(
        new WritableStream({
          write() {
            /* discard transformed markup */
          },
        }),
      )
  } finally {
    await input.cancel().catch(() => {})
    input.releaseLock()
  }
  return { candidates, manifestUrls, truncated: !done && !remaining }
}

export function discoverManifestCandidates(manifest: unknown, manifestUrl: URL): IconCandidate[] {
  if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest)) {
    return []
  }

  const icons = (manifest as Record<string, unknown>).icons
  if (!Array.isArray(icons)) return []

  const candidates: IconCandidate[] = []
  for (const icon of icons) {
    if (typeof icon !== 'object' || icon === null || Array.isArray(icon)) continue
    const record = icon as Record<string, unknown>
    if (typeof record.src !== 'string' || !record.src.trim()) continue

    try {
      candidates.push({
        url: new URL(record.src, manifestUrl).toString(),
        source: 'manifest',
        mimeType: typeof record.type === 'string' ? record.type : undefined,
        size: largestDeclaredSize(typeof record.sizes === 'string' ? record.sizes : undefined),
      })
    } catch {
      // Ignore malformed manifest candidates.
    }
  }

  return candidates
}

function conventionalCandidates(pageUrl: URL): IconCandidate[] {
  return conventionalIconPaths.map((path) => ({
    url: new URL(path, pageUrl.origin).toString(),
    source: 'conventional' as const,
  }))
}

export function detectManagedIconMimeType(bytes: Uint8Array): ManagedIconMimeType | null {
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png'
  }

  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg'
  }

  if (
    bytes.length >= 12 &&
    String.fromCharCode(...bytes.slice(0, 4)) === 'RIFF' &&
    String.fromCharCode(...bytes.slice(8, 12)) === 'WEBP'
  ) {
    return 'image/webp'
  }

  if (bytes.length >= 6) {
    const signature = String.fromCharCode(...bytes.slice(0, 6))
    if (signature === 'GIF87a' || signature === 'GIF89a') {
      return 'image/gif'
    }
  }

  if (
    bytes.length >= 4 &&
    bytes[0] === 0x00 &&
    bytes[1] === 0x00 &&
    bytes[2] === 0x01 &&
    bytes[3] === 0x00
  ) {
    return 'image/x-icon'
  }

  return null
}

function looksLikeSvg(bytes: Uint8Array) {
  return /^\s*<(?:svg\b|\?xml\b|!--)/i.test(new TextDecoder().decode(bytes.subarray(0, 512)))
}

function bytesToHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((value) => value.toString(16).padStart(2, '0')).join('')
}

export async function storeManagedIcon(
  bucket: R2Bucket,
  bytes: Uint8Array,
  sourceUrl: string,
): Promise<ManagedIconDiscoveryResult> {
  if (bytes.byteLength === 0 || bytes.byteLength > automaticIconLimits.maxIconBytes) {
    throw new IconDiscoveryError(`图标大小必须在 1 到 ${automaticIconLimits.maxIconBytes} 字节之间`)
  }

  if (looksLikeSvg(bytes)) {
    try {
      const { rasterizeSvg } = await import('./svg-renderer')
      bytes = await rasterizeSvg(bytes)
    } catch {
      throw new IconDiscoveryError('SVG 无法安全转换，请使用静态图标或 PNG 图片')
    }
  }
  const mimeType = detectManagedIconMimeType(bytes)
  if (!mimeType || !isManagedIconMimeType(mimeType)) {
    throw new IconDiscoveryError('仅支持 PNG、JPEG、WebP、GIF 或 ICO 作为托管图标')
  }

  const digestInput = Uint8Array.from(bytes)
  const hash = bytesToHex(await crypto.subtle.digest('SHA-256', digestInput))
  const key = managedIconKey(hash, mimeType)

  const existing = await bucket.head(key)
  if (!existing) {
    await bucket.put(key, bytes, {
      httpMetadata: { contentType: mimeType },
      customMetadata: { sourceUrl },
    })
  }

  return {
    kind: 'managed',
    iconType: 'r2',
    icon: key,
    assetUrl: `/api/icon-assets/${key}`,
    sourceUrl,
    mimeType,
    byteLength: bytes.byteLength,
  }
}

async function tryStoreCandidate(
  bucket: R2Bucket,
  candidate: IconCandidate,
  trace?: IconTrace,
): Promise<ManagedIconDiscoveryResult | null> {
  try {
    const response = await fetchSafeExternal(
      candidate.url,
      {
        headers: {
          accept: 'image/svg+xml,image/webp,image/png,image/jpeg,image/gif,image/x-icon,*/*;q=0.5',
        },
      },
      trace,
    )
    if (!response.ok) return null

    const bytes = await readBoundedBytes(response, automaticIconLimits.maxIconBytes)
    return await storeManagedIcon(bucket, bytes, response.url || candidate.url)
  } catch (error) {
    trace?.(failureLabel(error))
    if (error instanceof IconDiscoveryError || error instanceof DOMException) {
      return null
    }
    throw error
  }
}

export async function discoverAndStoreIcon(
  bucket: R2Bucket,
  sourceUrl: string,
  trace?: IconTrace,
  direct = false,
): Promise<ManagedIconDiscoveryResult> {
  const stage = (name: string) => trace && ((event: string) => trace(`${name} ${event}`))
  const pageUrl = assertSafeExternalUrl(sourceUrl)
  const response = await fetchSafeExternal(
    pageUrl,
    {
      headers: { accept: 'text/html,application/xhtml+xml,image/*;q=0.8,*/*;q=0.5' },
    },
    stage('page'),
  )

  if (response.ok) {
    const contentType =
      (response.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? ''
    if (contentType.startsWith('image/')) {
      const bytes = await readBoundedBytes(response, automaticIconLimits.maxIconBytes)
      return storeManagedIcon(bucket, bytes, response.url || pageUrl.toString())
    }
  }

  if (direct) {
    if (!response.ok)
      throw new IconDiscoveryError(`图片下载失败（HTTP ${response.status}），可保留外部图标`)
    const bytes = await readBoundedBytes(response, automaticIconLimits.maxIconBytes)
    return storeManagedIcon(bucket, bytes, response.url || pageUrl.toString())
  }
  let truncated = false
  const effectivePageUrl = assertSafeExternalUrl(response.url || pageUrl.toString())
  const candidates: IconCandidate[] = []

  if (response.ok) {
    try {
      const discovered = await discoverHtmlCandidates(response, effectivePageUrl)
      truncated = discovered.truncated
      trace?.(
        truncated
          ? 'page limit'
          : discovered.candidates.length
            ? 'page declared'
            : 'page undeclared',
      )
      candidates.push(...discovered.candidates)

      for (const manifestUrl of discovered.manifestUrls) {
        try {
          const manifestResponse = await fetchSafeExternal(
            manifestUrl,
            {
              headers: { accept: 'application/manifest+json,application/json,*/*;q=0.5' },
            },
            stage('manifest'),
          )
          if (!manifestResponse.ok) continue
          const manifestText = await readBoundedText(
            manifestResponse,
            automaticIconLimits.maxManifestBytes,
          )
          candidates.push(
            ...discoverManifestCandidates(
              JSON.parse(manifestText),
              new URL(manifestResponse.url || manifestUrl),
            ),
          )
        } catch (error) {
          trace?.(`manifest ${failureLabel(error)}`)
          // Manifest discovery is optional; conventional candidates still apply.
        }
      }
    } catch (error) {
      trace?.(`page ${failureLabel(error)}`)
      if (!(error instanceof IconDiscoveryError)) throw error
    }
  }

  candidates.push(...conventionalCandidates(effectivePageUrl))

  for (const candidate of rankIconCandidates(candidates)) {
    const result = await tryStoreCandidate(bucket, candidate, stage(candidate.source))
    if (result) return result
  }

  if (response.status === 403) {
    throw new IconDiscoveryError('目标网站拒绝了服务端请求（HTTP 403），请尝试“浏览器获取”')
  }
  if (truncated)
    throw new IconDiscoveryError('网页头部超过读取限制，未找到可用图标，请尝试“浏览器获取”')
  if (!response.ok && response.status !== 404)
    throw new IconDiscoveryError(`网页请求失败（HTTP ${response.status}），请尝试“浏览器获取”`)
  throw new IconDiscoveryError('没有找到可用的网站图标，请尝试“浏览器获取”或填写图片 URL')
}
