import {
  automaticIconLimits,
  conventionalCandidates,
  discoverManifestCandidates,
  largestDeclaredSize,
  rankIconCandidates,
  type IconCandidate,
} from '@dockmark/shared'

export type BrowserIconDiscoveryResult =
  | {
      kind: 'blob'
      blob: Blob
      sourceUrl: string
    }
  | {
      kind: 'external'
      sourceUrl: string
      width?: number
      height?: number
    }

function declaredCandidates(
  document: Document,
  pageUrl: URL,
): {
  candidates: IconCandidate[]
  manifestUrls: string[]
} {
  const candidates: IconCandidate[] = []
  const manifestUrls: string[] = []

  for (const link of document.querySelectorAll('link[href]')) {
    const href = link.getAttribute('href')?.trim()
    if (!href) continue

    let url: string
    try {
      url = new URL(href, pageUrl).toString()
    } catch {
      continue
    }

    const rel = (link.getAttribute('rel') ?? '').toLowerCase().split(/\s+/).filter(Boolean)

    if (rel.includes('manifest')) {
      manifestUrls.push(url)
      continue
    }

    const isApple = rel.includes('apple-touch-icon') || rel.includes('apple-touch-icon-precomposed')
    const isIcon = rel.includes('icon') || (rel.includes('shortcut') && rel.includes('icon'))
    if (!isApple && !isIcon) continue

    candidates.push({
      url,
      source: isApple ? 'apple-touch-icon' : 'html-icon',
      mimeType: link.getAttribute('type') || undefined,
      size: largestDeclaredSize(link.getAttribute('sizes') ?? undefined),
    })
  }

  return {
    candidates,
    manifestUrls: [...new Set(manifestUrls)].slice(0, 1),
  }
}

function abortedError(): Error {
  if (typeof DOMException !== 'undefined') {
    return new DOMException('浏览器图标获取已取消', 'AbortError')
  }
  const error = new Error('浏览器图标获取已取消')
  error.name = 'AbortError'
  return error
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortedError()
}

function combineWithTimeout(signal?: AbortSignal): AbortSignal {
  const timeout = AbortSignal.timeout(automaticIconLimits.timeoutMs)
  if (!signal) return timeout
  const controller = new AbortController()
  const abort = (reason: unknown) => {
    if (!controller.signal.aborted) controller.abort(reason)
  }
  if (signal.aborted) abort(signal.reason)
  if (timeout.aborted) abort(timeout.reason)
  signal.addEventListener('abort', () => abort(signal.reason), { once: true })
  timeout.addEventListener('abort', () => abort(timeout.reason), { once: true })
  return controller.signal
}

async function fetchWithTimeout(
  url: string,
  accept: string,
  signal?: AbortSignal,
): Promise<Response> {
  throwIfAborted(signal)
  return fetch(url, {
    credentials: 'omit',
    mode: 'cors',
    redirect: 'follow',
    referrerPolicy: 'no-referrer',
    headers: { accept },
    signal: combineWithTimeout(signal),
  })
}

async function readBoundedBytes(
  response: Response,
  limit: number,
  prefix = false,
  signal?: AbortSignal,
): Promise<Uint8Array<ArrayBuffer>> {
  const declaredLength = Number(response.headers.get('content-length') ?? 0)
  if (!prefix && Number.isFinite(declaredLength) && declaredLength > limit) {
    throw new Error(`响应内容超过 ${limit} 字节限制`)
  }

  if (!response.body) {
    const buffer = await raceAbort(response.arrayBuffer(), signal)
    const bytes = new Uint8Array(buffer)
    if (bytes.byteLength > limit) throw new Error(`响应内容超过 ${limit} 字节限制`)
    return Uint8Array.from(bytes)
  }

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0

  try {
    while (true) {
      throwIfAborted(signal)
      const { done, value } = await raceAbort(reader.read(), signal)
      if (done) break
      if (!value) continue

      if (prefix && total + value.byteLength >= limit) {
        chunks.push(value.subarray(0, limit - total))
        total = limit
        await reader.cancel()
        break
      }
      total += value.byteLength
      if (total > limit) {
        await reader.cancel()
        throw new Error(`响应内容超过 ${limit} 字节限制`)
      }
      chunks.push(value)
    }
  } finally {
    if (signal?.aborted) {
      await reader.cancel().catch(() => {})
    }
    try {
      reader.releaseLock()
    } catch {
      // Reader may already be locked by cancel.
    }
  }

  const output = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.byteLength
  }
  return output
}

function raceAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(abortedError())
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(abortedError())
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error) => {
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}

async function readBoundedText(
  response: Response,
  limit: number,
  signal?: AbortSignal,
): Promise<string> {
  return new TextDecoder().decode(await readBoundedBytes(response, limit, false, signal))
}

async function readBoundedBlob(
  response: Response,
  limit: number,
  signal?: AbortSignal,
): Promise<Blob> {
  const bytes = await readBoundedBytes(response, limit, false, signal)
  return new Blob([bytes], {
    type: response.headers.get('content-type')?.split(';')[0]?.trim() ?? '',
  })
}

async function readBlobCandidate(
  candidate: IconCandidate,
  signal?: AbortSignal,
): Promise<BrowserIconDiscoveryResult | null> {
  try {
    const response = await fetchWithTimeout(
      candidate.url,
      'image/svg+xml,image/webp,image/png,image/jpeg,image/gif,image/x-icon,*/*;q=0.5',
      signal,
    )
    if (!response.ok) return null

    const blob = await readBoundedBlob(response, automaticIconLimits.maxIconBytes, signal)
    if (blob.size <= 0) return null

    if (!blob.type.startsWith('image/') && blob.type !== 'application/octet-stream') return null

    return { kind: 'blob', blob, sourceUrl: response.url || candidate.url }
  } catch {
    if (signal?.aborted) throw abortedError()
    return null
  }
}

function probeExternalImage(
  url: string,
  signal?: AbortSignal,
): Promise<BrowserIconDiscoveryResult | null> {
  return new Promise((resolve) => {
    if (signal?.aborted) {
      resolve(null)
      return
    }
    const image = new Image()
    let settled = false

    const finish = (result: BrowserIconDiscoveryResult | null) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      signal?.removeEventListener('abort', onAbort)
      image.onload = null
      image.onerror = null
      resolve(result)
    }

    const onAbort = () => {
      image.src = ''
      finish(null)
    }

    const timer = window.setTimeout(() => finish(null), automaticIconLimits.timeoutMs)
    signal?.addEventListener('abort', onAbort, { once: true })
    image.referrerPolicy = 'no-referrer'
    image.onload = () =>
      finish({
        kind: 'external',
        sourceUrl: url,
        width: image.naturalWidth || undefined,
        height: image.naturalHeight || undefined,
      })
    image.onerror = () => finish(null)
    image.src = url
  })
}

export async function* discoverIconInBrowser(
  sourceUrl: string,
  signal?: AbortSignal,
): AsyncGenerator<BrowserIconDiscoveryResult> {
  throwIfAborted(signal)
  const source = new URL(sourceUrl)
  if (source.protocol !== 'http:' && source.protocol !== 'https:') {
    throw new Error('浏览器图标获取仅支持 HTTP 或 HTTPS 地址')
  }

  let effectiveUrl = source
  const candidates: IconCandidate[] = []

  try {
    const pageResponse = await fetchWithTimeout(
      source.toString(),
      'text/html,application/xhtml+xml,image/*;q=0.8,*/*;q=0.5',
      signal,
    )

    if (pageResponse.ok) {
      effectiveUrl = new URL(pageResponse.url || source.toString())
      const contentType = (pageResponse.headers.get('content-type') ?? '').toLowerCase()

      if (contentType.startsWith('image/')) {
        const blob = await readBoundedBlob(pageResponse, automaticIconLimits.maxIconBytes, signal)
        if (blob.size > 0) {
          yield { kind: 'blob', blob, sourceUrl: effectiveUrl.toString() }
          return
        }
      } else {
        const html = new TextDecoder().decode(
          await readBoundedBytes(pageResponse, automaticIconLimits.maxHtmlBytes, true, signal),
        )
        throwIfAborted(signal)
        const document = new DOMParser().parseFromString(html, 'text/html')
        const declared = declaredCandidates(document, effectiveUrl)
        candidates.push(...declared.candidates)

        for (const manifestUrl of declared.manifestUrls) {
          try {
            const response = await fetchWithTimeout(
              manifestUrl,
              'application/manifest+json,application/json,*/*;q=0.5',
              signal,
            )
            if (!response.ok) continue
            const text = await readBoundedText(
              response,
              automaticIconLimits.maxManifestBytes,
              signal,
            )
            candidates.push(
              ...discoverManifestCandidates(JSON.parse(text), new URL(response.url || manifestUrl)),
            )
          } catch {
            if (signal?.aborted) throw abortedError()
            // Manifest discovery is optional.
          }
        }
      }
    }
  } catch (error) {
    if (signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
      throw abortedError()
    }
    // Browser CORS/PNA/mixed-content failure falls through to conventional image probing only.
  }

  throwIfAborted(signal)
  candidates.push(...conventionalCandidates(effectiveUrl))
  const ranked = rankIconCandidates(candidates)

  const unreadable: IconCandidate[] = []
  for (const candidate of ranked) {
    throwIfAborted(signal)
    const readable = await readBlobCandidate(candidate, signal)
    if (readable) yield readable
    else unreadable.push(candidate)
  }

  for (const candidate of unreadable) {
    throwIfAborted(signal)
    const external = await probeExternalImage(candidate.url, signal)
    throwIfAborted(signal)
    if (external) yield external
  }
}
