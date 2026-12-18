import { Hono } from 'hono'
import {
  estimateJsonByteLength,
  summarizeImportDocument,
  validateImportLimits,
  validateImportMode,
  type ImportResultResponse,
} from '@dockmark/shared'

import { apiError } from '../lib/errors'
import type { AppEnv } from '../lib/env'
import { readJson, requireValidation } from '../lib/http'
import { requireAuth } from '../middleware/auth'
import {
  buildPortableExportDocument,
  importPortableDocument,
  previewPortableImport,
} from '../services/portable-import-export'

export const importExportRoute = new Hono<AppEnv>()

function readImportRequest(input: unknown) {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw apiError(400, 'validation_failed', 'body must be an object', {
      body: ['body must be an object'],
    })
  }

  const record = input as Record<string, unknown>
  const mode = requireValidation(validateImportMode(record.mode))

  if (!('document' in record)) {
    throw apiError(400, 'validation_failed', 'document is required', {
      body: ['document is required'],
    })
  }

  return { mode, document: record.document }
}

function readIncludeAssets(value: string | undefined): boolean {
  if (value === undefined || value === 'true') return true
  if (value === 'false') return false

  throw apiError(400, 'validation_failed', 'includeAssets must be true or false')
}

importExportRoute.get('/export', requireAuth, async (c) => {
  const includeAssets = readIncludeAssets(c.req.query('includeAssets'))
  const document = await buildPortableExportDocument(c.env, c.env.APP_VERSION, { includeAssets })
  const rawOnly =
    document.schemaVersion === 1 &&
    validateImportLimits({
      byteLength: estimateJsonByteLength(document),
      summary: summarizeImportDocument(document),
    }).length > 0
  const prefix = rawOnly
    ? 'dockmark-raw'
    : includeAssets
      ? 'dockmark-export'
      : 'dockmark-records-export'
  if (rawOnly) c.header('X-Dockmark-Export-Warning', 'exceeds-import-limits')

  return c.json(document, 200, {
    'content-disposition': `attachment; filename="${prefix}-${document.generatedAt.slice(0, 10)}.json"`,
  })
})

importExportRoute.post('/preview', requireAuth, async (c) => {
  const request = readImportRequest(await readJson(c))
  const preview = await previewPortableImport(c.env.DB, request.mode, request.document)

  return c.json(preview)
})

importExportRoute.post('/import', requireAuth, async (c) => {
  const request = readImportRequest(await readJson(c))

  const body: ImportResultResponse = await importPortableDocument(
    c.env,
    request.mode,
    request.document,
  )
  return c.json(body)
})
