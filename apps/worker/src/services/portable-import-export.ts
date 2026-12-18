import {
  automaticIconLimits,
  managedExportLimits,
  estimateJsonByteLength,
  summarizeImportDocument,
  validateImportLimits,
  dockmarkAssetExportSchemaVersion,
  issuesFromMessages,
  managedIconExtensionForMimeType,
  parseManagedIconKey,
  validatePortableDockmarkExportDocument,
  type DockmarkExportDocument,
  type DockmarkImportMode,
  type DockmarkPortableExportDocument,
  type ImportPreviewResponse,
  type ImportSummary,
  type ManagedExportIconAsset,
} from '@dockmark/shared'

import {
  buildExportDocument,
  getCurrentImportSummary,
  importDocument,
  previewImport,
} from './import-export'
import { apiError } from '../lib/errors'
import { detectManagedIconMimeType } from './service-icons'
import { requireIconBucket, type IconBindings, type IconBucket } from '../lib/icon-storage'

type PortableStore = IconBindings & {
  DB: D1Database
}

type VerifiedAsset = {
  asset: ManagedExportIconAsset
  bytes: Uint8Array<ArrayBuffer>
}

const emptySummary: ImportSummary = { categories: 0, tags: 0, items: 0, endpoints: 0 }

function bytesToBase64(bytes: Uint8Array): string {
  let binary = ''
  const chunkSize = 0x8000

  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + chunkSize))
  }

  return btoa(binary)
}

function base64ToBytes(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value)
  const bytes = new Uint8Array(binary.length)

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }

  return bytes
}

function bytesToHex(bytes: ArrayBuffer): string {
  return [...new Uint8Array(bytes)].map((value) => value.toString(16).padStart(2, '0')).join('')
}

async function sha256Hex(bytes: Uint8Array): Promise<string> {
  return bytesToHex(await crypto.subtle.digest('SHA-256', Uint8Array.from(bytes)))
}

async function exportManagedAsset(
  bucket: IconBucket,
  key: string,
  budget: { remaining: number },
): Promise<ManagedExportIconAsset> {
  const parsedKey = parseManagedIconKey(key)
  if (!parsedKey) {
    throw apiError(400, 'validation_failed', `Managed icon key is invalid: ${key}`)
  }

  const object = await bucket.get(key)
  if (!object) {
    throw apiError(400, 'validation_failed', `Managed icon asset is missing: ${key}`)
  }

  if (object.size <= 0 || object.size > automaticIconLimits.maxIconBytes) {
    throw apiError(400, 'validation_failed', `Managed icon asset has an invalid size: ${key}`)
  }

  budget.remaining -= object.size
  if (budget.remaining < 0) {
    await object.body?.cancel()
    throw apiError(400, 'validation_failed', '托管图标总量超过 20 MiB，请减少图标后再导出')
  }
  const bytes = new Uint8Array(await object.arrayBuffer())
  const mimeType = detectManagedIconMimeType(bytes)
  if (!mimeType) {
    throw apiError(
      400,
      'validation_failed',
      `Managed icon asset has an unsupported media type: ${key}`,
    )
  }

  if (managedIconExtensionForMimeType(mimeType) !== parsedKey.extension) {
    throw apiError(
      400,
      'validation_failed',
      `Managed icon media type does not match its key: ${key}`,
    )
  }

  const hash = await sha256Hex(bytes)
  if (hash !== parsedKey.hash) {
    throw apiError(
      400,
      'validation_failed',
      `Managed icon asset hash does not match its key: ${key}`,
    )
  }

  return {
    key,
    hash,
    mimeType,
    byteLength: bytes.byteLength,
    dataBase64: bytesToBase64(bytes),
  }
}

function requirePortableExportLimits<
  T extends DockmarkPortableExportDocument | DockmarkExportDocument,
>(document: T): T {
  const validation = validatePortableDockmarkExportDocument(document)
  if (!validation.ok) {
    throw apiError(
      400,
      'validation_failed',
      `Export document is not portable: ${validation.errors.join('; ')}`,
    )
  }

  return document
}

export type PortableExportOptions = {
  includeAssets?: boolean
}

function stripManagedIconReferences(document: DockmarkExportDocument): DockmarkExportDocument {
  return {
    ...document,
    items: document.items.map((item) =>
      item.iconType === 'r2' ? { ...item, icon: null, iconType: 'favicon' as const } : item,
    ),
  }
}

function buildRecordsOnlyExport(records: DockmarkExportDocument): DockmarkExportDocument {
  const stripped = stripManagedIconReferences(records)
  const limitErrors = validateImportLimits({
    byteLength: estimateJsonByteLength(stripped),
    summary: summarizeImportDocument(stripped),
  })

  if (limitErrors.length > 0) {
    throw apiError(
      400,
      'validation_failed',
      `纯记录导出超过导入限制：${limitErrors.join('; ')}。未截断任何记录，请减少记录后再导出`,
    )
  }

  return requirePortableExportLimits(stripped)
}

export async function buildPortableExportDocument(
  store: PortableStore,
  appVersion = '0.1.0',
  options: PortableExportOptions = {},
): Promise<DockmarkPortableExportDocument> {
  const records = await buildExportDocument(store.DB, appVersion)
  if (options.includeAssets === false) {
    return buildRecordsOnlyExport(records)
  }

  if (records.items.some((item) => item.iconType === 'r2' && !item.icon)) {
    throw apiError(400, 'validation_failed', '存在缺少托管图标的服务，请重新选择图标后导出')
  }
  const managedKeys = [
    ...new Set(
      records.items
        .filter((item) => item.iconType === 'r2' && item.icon)
        .map((item) => item.icon as string),
    ),
  ]

  if (managedKeys.length === 0) {
    return records
  }

  const bucket = requireIconBucket(store)
  const limits = validateImportLimits({
    byteLength: estimateJsonByteLength(records),
    summary: summarizeImportDocument(records),
  })
  if (limits.length || managedKeys.length > managedExportLimits.maxAssets) {
    throw apiError(
      400,
      'validation_failed',
      limits.join('; ') || '托管图标数量超过限制，请减少后再导出',
    )
  }
  const assets: ManagedExportIconAsset[] = []
  const budget = { remaining: managedExportLimits.maxTotalAssetBytes }
  const concurrency = 4
  for (let offset = 0; offset < managedKeys.length; offset += concurrency) {
    const batch = managedKeys.slice(offset, offset + concurrency)
    assets.push(...(await Promise.all(batch.map((key) => exportManagedAsset(bucket, key, budget)))))
  }

  return requirePortableExportLimits({
    ...records,
    schemaVersion: dockmarkAssetExportSchemaVersion,
    assets,
  })
}

function v1ManagedIconErrors(
  schemaVersion: number,
  document: { items: Array<{ name: string; iconType: string }> },
): string[] {
  if (schemaVersion !== 1) return []

  return document.items
    .filter((item) => item.iconType === 'r2')
    .map((item) => `schema v1 cannot restore managed icon assets for service: ${item.name}`)
}

export async function previewPortableImport(
  db: D1Database,
  mode: DockmarkImportMode,
  input: unknown,
): Promise<ImportPreviewResponse> {
  const validation = validatePortableDockmarkExportDocument(input)

  if (!validation.ok) {
    return {
      ok: false,
      mode,
      summary: emptySummary,
      ...(mode === 'replaceAll' ? { currentSummary: await getCurrentImportSummary(db) } : {}),
      issues: issuesFromMessages(validation.errors, 'validation'),
      errors: validation.errors,
    }
  }

  const portabilityErrors = v1ManagedIconErrors(
    validation.value.schemaVersion,
    validation.value.document,
  )
  if (portabilityErrors.length > 0) {
    return {
      ok: false,
      mode,
      summary: emptySummary,
      ...(mode === 'replaceAll' ? { currentSummary: await getCurrentImportSummary(db) } : {}),
      issues: issuesFromMessages(portabilityErrors, 'validation'),
      errors: portabilityErrors,
    }
  }

  const { document: _document, ...preview } = await previewImport(
    db,
    mode,
    validation.value.document,
  )
  return preview
}

async function verifyAsset(asset: ManagedExportIconAsset): Promise<VerifiedAsset> {
  const bytes = base64ToBytes(asset.dataBase64)

  if (bytes.byteLength !== asset.byteLength) {
    throw apiError(
      400,
      'validation_failed',
      `Managed icon asset byte length does not match: ${asset.key}`,
    )
  }

  const mimeType = detectManagedIconMimeType(bytes)
  if (mimeType !== asset.mimeType) {
    throw apiError(
      400,
      'validation_failed',
      `Managed icon asset media type does not match its bytes: ${asset.key}`,
    )
  }

  const hash = await sha256Hex(bytes)
  if (hash !== asset.hash) {
    throw apiError(
      400,
      'validation_failed',
      `Managed icon asset SHA-256 does not match: ${asset.key}`,
    )
  }

  const parsedKey = parseManagedIconKey(asset.key)
  if (!parsedKey || parsedKey.hash !== hash) {
    throw apiError(
      400,
      'validation_failed',
      `Managed icon asset key does not match its bytes: ${asset.key}`,
    )
  }

  if (managedIconExtensionForMimeType(asset.mimeType) !== parsedKey.extension) {
    throw apiError(
      400,
      'validation_failed',
      `Managed icon asset key extension does not match its media type: ${asset.key}`,
    )
  }

  return { asset, bytes }
}

async function restoreManagedAssets(store: IconBindings, assets: ManagedExportIconAsset[]) {
  if (assets.length === 0) return

  const target = requireIconBucket(store)
  const verified = await Promise.all(assets.map(verifyAsset))

  for (const { asset, bytes } of verified) {
    if (await target.head(asset.key)) continue

    await target.put(asset.key, bytes, {
      httpMetadata: { contentType: asset.mimeType },
      customMetadata: { source: 'dockmark-import' },
    })
  }
}

export async function importPortableDocument(
  store: PortableStore,
  mode: DockmarkImportMode,
  input: unknown,
) {
  const validation = validatePortableDockmarkExportDocument(input)
  if (!validation.ok) {
    throw apiError(
      400,
      'validation_failed',
      validation.errors.join('; ') || 'Import document is invalid',
    )
  }

  const portabilityErrors = v1ManagedIconErrors(
    validation.value.schemaVersion,
    validation.value.document,
  )
  if (portabilityErrors.length > 0) {
    throw apiError(400, 'validation_failed', portabilityErrors.join('; '))
  }

  return importDocument(store, mode, validation.value.document, async (planned) => {
    const required = new Set(
      planned.items.filter((item) => item.iconType === 'r2').map((item) => item.icon),
    )
    await restoreManagedAssets(
      store,
      validation.value.assets.filter((asset) => required.has(asset.key)),
    )
  })
}
