import { Hono } from 'hono'
import {
  automaticIconLimits,
  parseManagedIconKey,
  validateIconFetchRequest,
  type IconDiscoveryResult,
} from '@dockmark/shared'

import { apiError } from '../lib/errors'
import { requireIconBucket } from '../lib/icon-storage'
import type { AppEnv } from '../lib/env'
import { readJson, requireValidation } from '../lib/http'
import { requireAuth } from '../middleware/auth'
import {
  discoverAndStoreIcon,
  IconDiscoveryError,
  IconDiscoveryTimeoutError,
  readBoundedBytes,
  storeManagedIcon,
} from '../services/service-icons'

export const iconsRoute = new Hono<AppEnv>()
export const iconAssetsRoute = new Hono<AppEnv>()

function iconError(error: unknown): never {
  if (error instanceof IconDiscoveryError) {
    throw apiError(400, 'validation_failed', error.message)
  }

  if (error instanceof IconDiscoveryTimeoutError) {
    throw apiError(408, 'validation_failed', error.message)
  }

  if (error instanceof DOMException && error.name === 'TimeoutError') {
    throw apiError(408, 'validation_failed', '图标来源请求超时')
  }

  if (error instanceof DOMException && error.name === 'AbortError') {
    throw apiError(408, 'validation_failed', '图标获取已取消')
  }

  throw error
}

iconsRoute.post('/fetch', requireAuth, async (c) => {
  const input = requireValidation(validateIconFetchRequest(await readJson(c)))

  try {
    const result: IconDiscoveryResult = await discoverAndStoreIcon(
      requireIconBucket(c.env),
      input.url,
      c.env.AUTH_MODE === 'development' && c.env.APP_VERSION?.startsWith('pr-')
        ? (event) => console.info('icon-discovery', event)
        : undefined,
      input.direct,
      { signal: c.req.raw.signal },
    )
    return c.json({ candidate: result })
  } catch (error) {
    return iconError(error)
  }
})

iconsRoute.post('/upload', requireAuth, async (c) => {
  let form: FormData
  try {
    form = await c.req.raw.formData()
  } catch {
    throw apiError(400, 'validation_failed', '上传内容必须使用 multipart/form-data')
  }

  if (
    [...form.keys()].some((key) => key !== 'file' && key !== 'sourceUrl') ||
    form.getAll('file').length !== 1 ||
    form.getAll('sourceUrl').length !== 1
  ) {
    throw apiError(400, 'validation_failed', '只允许一个图标文件和一个来源地址')
  }
  const file = form.get('file')
  const sourceUrl = form.get('sourceUrl')

  if (!(file instanceof File)) {
    throw apiError(400, 'validation_failed', 'file is required')
  }

  const source = requireValidation(validateIconFetchRequest({ url: sourceUrl }))
  if (file.size <= 0 || file.size > automaticIconLimits.maxIconBytes) {
    throw apiError(
      400,
      'validation_failed',
      `file must be between 1 and ${automaticIconLimits.maxIconBytes} bytes`,
    )
  }

  try {
    const bytes = await readBoundedBytes(
      new Response(file.stream(), {
        headers: { 'content-length': String(file.size) },
      }),
      automaticIconLimits.maxIconBytes,
    )
    const result: IconDiscoveryResult = await storeManagedIcon(
      requireIconBucket(c.env),
      bytes,
      source.url,
    )
    return c.json({ candidate: result }, 201)
  } catch (error) {
    if (error instanceof IconDiscoveryError) throw apiError(415, 'validation_failed', error.message)
    return iconError(error)
  }
})

iconAssetsRoute.get('/*', requireAuth, async (c) => {
  const key = c.req.path.slice('/api/icon-assets/'.length)

  if (!parseManagedIconKey(key)) {
    throw apiError(404, 'not_found', 'Icon asset not found')
  }

  const object = await requireIconBucket(c.env).get(key)
  if (!object) {
    throw apiError(404, 'not_found', 'Icon asset not found')
  }

  const headers = new Headers()
  object.writeHttpMetadata(headers)
  headers.set('etag', object.httpEtag)
  headers.set('cache-control', 'private, max-age=31536000, immutable')
  headers.set('x-content-type-options', 'nosniff')
  headers.set('content-disposition', 'inline')

  return new Response(object.body, { headers })
})
