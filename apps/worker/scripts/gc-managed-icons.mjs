#!/usr/bin/env node

// Offline garbage collector for unreferenced managed R2 service icons.
// Preview is the default; deletion requires --delete and an exact target confirmation.
import { execFile } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, isAbsolute, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const managedIconKeyPattern = /^icons\/sha256\/([a-f0-9]{64})\.(png|jpg|webp|gif|ico)$/
const previewPrPattern = /^[1-9][0-9]*$/
const bucketNamePattern = /^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/
const accountIdPattern = /^[a-f0-9]{32}$/i

export const defaults = {
  graceHours: 24,
  r2PageSize: 1000,
  d1PageSize: 500,
  maxR2Pages: 1000,
  maxD1Pages: 200,
}

export class UsageError extends Error {
  constructor(message) {
    super(message)
    this.name = 'UsageError'
  }
}

export class GcRunError extends Error {
  constructor(message, partialReport) {
    super(message)
    this.name = 'GcRunError'
    this.partialReport = partialReport
  }
}

export function parseManagedLogicalKey(value) {
  if (typeof value !== 'string') return null
  const match = managedIconKeyPattern.exec(value)
  return match ? { hash: match[1], extension: match[2] } : null
}

/**
 * Wrangler configuration is JSONC; strip comments and trailing commas before parsing.
 */
export function parseWranglerJsonc(text) {
  let withoutComments = ''
  let inString = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    const next = text[index + 1]

    if (inString) {
      withoutComments += char
      if (char === '\\') {
        index += 1
        withoutComments += text[index] ?? ''
      } else if (char === '"') {
        inString = false
      }
      continue
    }

    if (char === '"') {
      inString = true
      withoutComments += char
      continue
    }

    if (char === '/' && next === '/') {
      while (index < text.length && text[index] !== '\n') index += 1
      withoutComments += '\n'
      continue
    }

    if (char === '/' && next === '*') {
      index += 2
      while (index < text.length && !(text[index] === '*' && text[index + 1] === '/')) {
        if (text[index] === '\n') withoutComments += '\n'
        index += 1
      }
      index += 1
      continue
    }

    withoutComments += char
  }

  let withoutTrailingCommas = ''
  inString = false

  for (let index = 0; index < withoutComments.length; index += 1) {
    const char = withoutComments[index]

    if (inString) {
      withoutTrailingCommas += char
      if (char === '\\') {
        index += 1
        withoutTrailingCommas += withoutComments[index] ?? ''
      } else if (char === '"') {
        inString = false
      }
      continue
    }

    if (char === '"') {
      inString = true
      withoutTrailingCommas += char
      continue
    }

    if (char === ',') {
      let lookahead = index + 1
      while (lookahead < withoutComments.length && /\s/.test(withoutComments[lookahead])) {
        lookahead += 1
      }
      const next = withoutComments[lookahead]
      if (next === '}' || next === ']') continue
    }

    withoutTrailingCommas += char
  }

  let parsed
  try {
    parsed = JSON.parse(withoutTrailingCommas)
  } catch (error) {
    throw new Error(`Wrangler config is not valid JSONC: ${error.message}`)
  }

  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('Wrangler config must be an object')
  }
  return parsed
}

function findBinding(section, field, bindingName, label) {
  const entries = section[field]
  if (!Array.isArray(entries)) {
    throw new Error(`Wrangler config is missing ${field} for ${label}`)
  }
  const matches = entries.filter(
    (entry) =>
      typeof entry === 'object' &&
      entry !== null &&
      !Array.isArray(entry) &&
      entry.binding === bindingName,
  )
  if (matches.length !== 1) {
    throw new Error(
      `Wrangler config must define exactly one ${field} entry with binding ${bindingName} for ${label}`,
    )
  }
  return matches[0]
}

/**
 * Resolve the single DB and ICONS binding plus the namespace prefix for the selected section.
 * No caller-supplied bucket, database, or arbitrary prefix is accepted.
 */
export function resolveGcTarget(config, envName) {
  if (typeof config !== 'object' || config === null || Array.isArray(config)) {
    throw new Error('Wrangler config must be an object')
  }
  if (envName !== undefined && (typeof envName !== 'string' || envName.trim() === '')) {
    throw new Error('Environment name must not be empty')
  }

  let section = config
  if (envName !== undefined) {
    const environments = config.env
    if (typeof environments !== 'object' || environments === null || Array.isArray(environments)) {
      throw new Error(`Wrangler config does not define environment ${envName}`)
    }
    section = environments[envName]
    if (typeof section !== 'object' || section === null || Array.isArray(section)) {
      throw new Error(`Wrangler config does not define environment ${envName}`)
    }
  }

  const databaseBinding = findBinding(section, 'd1_databases', 'DB', 'D1')
  const bucketBinding = findBinding(section, 'r2_buckets', 'ICONS', 'R2')

  const databaseName = databaseBinding.database_name
  const bucketName = bucketBinding.bucket_name
  if (typeof databaseName !== 'string' || databaseName.trim() === '') {
    throw new Error('D1 DB binding must define database_name')
  }
  if (typeof bucketName !== 'string' || !bucketNamePattern.test(bucketName)) {
    throw new Error('R2 ICONS binding must define a valid bucket_name')
  }

  const vars =
    typeof section.vars === 'object' && section.vars !== null && !Array.isArray(section.vars)
      ? section.vars
      : {}
  let namespacePrefix = ''

  if (Object.hasOwn(vars, 'PREVIEW_PR_NUMBER') && vars.PREVIEW_PR_NUMBER !== undefined) {
    if (envName === 'production') {
      throw new Error('Production environment must not define PREVIEW_PR_NUMBER')
    }
    if (
      typeof vars.PREVIEW_PR_NUMBER !== 'string' ||
      !previewPrPattern.test(vars.PREVIEW_PR_NUMBER)
    ) {
      throw new Error('Invalid PREVIEW_PR_NUMBER in selected Wrangler config section')
    }

    const productionBucket = config.env?.production?.r2_buckets?.find?.(
      (entry) => entry && entry.binding === 'ICONS',
    )?.bucket_name
    if (productionBucket === bucketName) {
      throw new Error('Preview configuration must not target the production ICONS bucket')
    }

    if (databaseName !== `dockmark-preview-pr-${vars.PREVIEW_PR_NUMBER}`) {
      throw new Error('Preview D1 database does not match PREVIEW_PR_NUMBER')
    }
    namespacePrefix = `pr-${vars.PREVIEW_PR_NUMBER}/`
  }

  const keyPrefix = `${namespacePrefix}icons/sha256/`
  return {
    environment: envName ?? null,
    databaseName,
    bucketName,
    namespacePrefix,
    keyPrefix,
    confirmToken: `${bucketName}/${keyPrefix}`,
  }
}

export function verifyGcTarget(target, repositoryConfig) {
  const production = resolveGcTarget(repositoryConfig, 'production')
  if (target.namespacePrefix) {
    const previewBucket = findBinding(
      repositoryConfig,
      'r2_buckets',
      'ICONS',
      'R2',
    ).preview_bucket_name
    if (target.bucketName !== previewBucket || target.bucketName === production.bucketName) {
      throw new Error('Preview must use the repository preview bucket')
    }
    return
  }
  const expected = resolveGcTarget(repositoryConfig, target.environment ?? undefined)
  if (target.databaseName !== expected.databaseName || target.bucketName !== expected.bucketName) {
    throw new Error('D1 and R2 must match the repository environment bindings')
  }
}

function parseD1ExecuteJson(parsed) {
  if (!Array.isArray(parsed) || parsed.length !== 1) {
    throw new Error('D1 query returned an unexpected result envelope')
  }
  const [entry] = parsed
  if (
    typeof entry !== 'object' ||
    entry === null ||
    entry.success !== true ||
    !Array.isArray(entry.results)
  ) {
    throw new Error('D1 query was not successful or returned malformed rows')
  }
  return entry.results
}

export function normalizeR2ListResponse(data) {
  if (
    typeof data !== 'object' ||
    data === null ||
    data.success !== true ||
    !Array.isArray(data.result)
  ) {
    throw new Error('R2 list response is unsuccessful or malformed')
  }
  const info = data.result_info
  if (typeof info !== 'object' || info === null || Array.isArray(info)) {
    throw new Error('R2 list response is missing pagination info')
  }
  let truncated
  if (info.is_truncated === true || info.is_truncated === 'true') truncated = true
  else if (info.is_truncated === false || info.is_truncated === 'false') truncated = false
  else throw new Error('R2 list response has invalid pagination state')

  let cursor = null
  if (typeof info.cursor === 'string' && info.cursor.length > 0) {
    cursor = info.cursor
  } else if (info.cursor !== null && info.cursor !== undefined && info.cursor !== '') {
    throw new Error('R2 list response has invalid cursor')
  }

  if (truncated && cursor === null) {
    throw new Error('R2 list response is truncated without a cursor')
  }

  const objects = data.result.map((object) => {
    if (
      typeof object !== 'object' ||
      object === null ||
      typeof object.key !== 'string' ||
      object.key.length === 0
    ) {
      throw new Error('R2 list response contains an object without a valid key')
    }
    return {
      key: object.key,
      uploaded: object.uploaded ?? object.last_modified ?? null,
    }
  })

  return { objects, truncated, cursor }
}

function parseGraceHours(value) {
  if (value === undefined) return defaults.graceHours
  if (typeof value !== 'number' && typeof value !== 'string') {
    throw new UsageError('--grace-hours must be a non-negative finite number')
  }
  if (typeof value === 'string' && value.trim() === '') {
    throw new UsageError('--grace-hours must be a non-negative finite number')
  }
  const hours = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(hours) || hours < 0) {
    throw new UsageError('--grace-hours must be a non-negative finite number')
  }
  return hours
}

function validateConfirm(target, confirm) {
  if (confirm !== target.confirmToken) {
    throw new UsageError(
      `Deletion requires --confirm ${target.confirmToken} (exact target binding)`,
    )
  }
}

function assertPageShape(page) {
  if (
    typeof page !== 'object' ||
    page === null ||
    !Array.isArray(page.objects) ||
    typeof page.truncated !== 'boolean'
  ) {
    throw new Error('R2 list adapter returned a malformed page')
  }
  if (page.truncated && (typeof page.cursor !== 'string' || page.cursor.length === 0)) {
    throw new Error('R2 listing is truncated without a cursor')
  }
}

async function listAllR2Objects(target, adapters) {
  const seenKeys = new Set()
  const seenCursors = new Set()
  const objects = []
  let cursor = null
  let pages = 0

  while (true) {
    pages += 1
    if (pages > defaults.maxR2Pages) {
      throw new Error(`R2 listing exceeded ${defaults.maxR2Pages} pages`)
    }
    const page = await adapters.listR2Page({
      prefix: target.keyPrefix,
      cursor,
      perPage: defaults.r2PageSize,
    })
    assertPageShape(page)

    for (const object of page.objects) {
      if (typeof object !== 'object' || object === null || typeof object.key !== 'string') {
        throw new Error('R2 list adapter returned an object without a key')
      }
      if (!object.key.startsWith(target.keyPrefix)) {
        throw new Error(`R2 listing returned key outside namespace prefix: ${object.key}`)
      }
      if (seenKeys.has(object.key)) {
        throw new Error(`R2 listing returned duplicate key: ${object.key}`)
      }
      seenKeys.add(object.key)
      objects.push(object)
    }

    if (!page.truncated) break
    if (seenCursors.has(page.cursor) || page.cursor === cursor) {
      throw new Error('R2 listing cursor repeated without progress')
    }
    seenCursors.add(page.cursor)
    cursor = page.cursor
  }

  return objects
}

async function loadD1References(adapters, onPage) {
  const referenced = new Set()
  const itemIds = new Set()
  const categoryIds = new Set()
  const counts = { items: 0, categories: 0 }
  let itemOffset = 0
  let itemPages = 0

  while (true) {
    itemPages += 1
    if (itemPages > defaults.maxD1Pages) {
      throw new Error(`D1 item reference query exceeded ${defaults.maxD1Pages} pages`)
    }
    const rows = await adapters.queryD1(
      `SELECT id, icon_type, icon FROM items ORDER BY id ASC LIMIT ${defaults.d1PageSize} OFFSET ${itemOffset}`,
    )
    if (!Array.isArray(rows) || rows.length > defaults.d1PageSize) {
      throw new Error('D1 item reference query returned malformed rows')
    }
    if (rows.length === 0) break

    for (const row of rows) {
      if (
        typeof row !== 'object' ||
        row === null ||
        typeof row.id !== 'string' ||
        typeof row.icon_type !== 'string'
      ) {
        throw new Error('D1 item reference row is malformed')
      }
      if (itemIds.has(row.id)) {
        throw new Error(`D1 item pagination returned duplicate id: ${row.id}`)
      }
      itemIds.add(row.id)
      counts.items += 1

      if (row.icon_type === 'r2') {
        const parsed = parseManagedLogicalKey(row.icon)
        if (!parsed) {
          throw new Error(`D1 item ${row.id} has an invalid managed icon reference`)
        }
        referenced.add(row.icon)
      } else if (row.icon !== null && row.icon !== undefined && typeof row.icon !== 'string') {
        throw new Error(`D1 item ${row.id} has a malformed icon value`)
      } else if (parseManagedLogicalKey(row.icon)) {
        referenced.add(row.icon)
      }
    }

    onPage?.()
    itemOffset += rows.length
    if (rows.length < defaults.d1PageSize) break
  }

  let categoryOffset = 0
  let categoryPages = 0

  while (true) {
    categoryPages += 1
    if (categoryPages > defaults.maxD1Pages) {
      throw new Error(`D1 category reference query exceeded ${defaults.maxD1Pages} pages`)
    }
    const rows = await adapters.queryD1(
      `SELECT id, icon FROM categories ORDER BY id ASC LIMIT ${defaults.d1PageSize} OFFSET ${categoryOffset}`,
    )
    if (!Array.isArray(rows) || rows.length > defaults.d1PageSize) {
      throw new Error('D1 category reference query returned malformed rows')
    }
    if (rows.length === 0) break

    for (const row of rows) {
      if (typeof row !== 'object' || row === null || typeof row.id !== 'string') {
        throw new Error('D1 category reference row is malformed')
      }
      if (categoryIds.has(row.id)) {
        throw new Error(`D1 category pagination returned duplicate id: ${row.id}`)
      }
      categoryIds.add(row.id)
      counts.categories += 1

      if (row.icon !== null && row.icon !== undefined && typeof row.icon !== 'string') {
        throw new Error(`D1 category ${row.id} has a malformed icon value`)
      }
      if (parseManagedLogicalKey(row.icon)) {
        referenced.add(row.icon)
      }
    }

    onPage?.()
    categoryOffset += rows.length
    if (rows.length < defaults.d1PageSize) break
  }

  return { referenced, counts }
}

function classifyTimestamp(uploaded, nowMs, graceMs) {
  if (
    typeof uploaded !== 'string' ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(uploaded)
  )
    return 'missing_timestamp'
  const parsed = Date.parse(uploaded)
  if (!Number.isFinite(parsed)) return 'missing_timestamp'
  if (parsed > nowMs) return 'future_timestamp'
  if (nowMs - parsed < graceMs) return 'within_grace_period'
  return null
}

async function countReferencesFor(adapters, logicalKey) {
  const parsed = parseManagedLogicalKey(logicalKey)
  if (!parsed) throw new Error('Refusing to build D1 recheck for an invalid managed key')
  const sql =
    `SELECT (SELECT COUNT(*) FROM items WHERE icon = '${logicalKey}') + ` +
    `(SELECT COUNT(*) FROM categories WHERE icon = '${logicalKey}') AS refs`
  const rows = await adapters.queryD1(sql)
  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new Error('D1 reference recheck returned an unexpected row count')
  }
  const refs = rows[0]?.refs
  if (typeof refs !== 'number' || !Number.isInteger(refs) || refs < 0) {
    throw new Error('D1 reference recheck returned an invalid count')
  }
  return refs
}

/**
 * Run preview or confirmed deletion using injected read/delete adapters.
 * Adapters are the only I/O boundary so unit tests never touch remote services.
 */
export async function runIconGc(options, adapters) {
  const target = options.target
  const isDelete = Boolean(options.delete)
  if (isDelete) validateConfirm(target, options.confirm)

  const graceHours = parseGraceHours(options.graceHours)
  if (options.now !== undefined && !(options.now instanceof Date)) {
    throw new UsageError('now must be a Date')
  }
  const now = options.now ?? new Date()
  if (Number.isNaN(now.getTime())) throw new UsageError('Invalid current time')
  const nowMs = now.getTime()
  const graceMs = graceHours * 60 * 60 * 1000

  if (
    !adapters ||
    typeof adapters.listR2Page !== 'function' ||
    typeof adapters.queryD1 !== 'function' ||
    typeof adapters.deleteObject !== 'function'
  ) {
    throw new Error('GC adapters are incomplete')
  }

  const { referenced, counts } = await loadD1References(adapters)

  const objects = await listAllR2Objects(target, adapters)
  const report = {
    mode: isDelete ? 'delete' : 'preview',
    target,
    now: now.toISOString(),
    graceHours,
    summary: {
      listedObjects: objects.length,
      inScope: 0,
      referenced: 0,
      ignoredKeys: 0,
      skipped: {
        missing_timestamp: 0,
        future_timestamp: 0,
        within_grace_period: 0,
      },
      candidates: 0,
      deleted: 0,
      keptOnRecheck: 0,
    },
    references: {
      items: counts.items,
      categories: counts.categories,
      managedKeys: referenced.size,
    },
    candidates: [],
    deleted: [],
    keptOnRecheck: [],
    skipped: [],
    ignored: [],
  }

  const candidates = []

  for (const object of objects) {
    if (!object.key.startsWith(target.keyPrefix)) {
      throw new Error(`R2 listing returned key outside namespace prefix: ${object.key}`)
    }
    const logicalKey = object.key.slice(target.namespacePrefix.length)
    if (!parseManagedLogicalKey(logicalKey)) {
      report.ignored.push({ key: object.key, reason: 'invalid_managed_key' })
      continue
    }

    report.summary.inScope += 1

    if (referenced.has(logicalKey)) {
      report.summary.referenced += 1
      continue
    }

    const timestampIssue = classifyTimestamp(object.uploaded, nowMs, graceMs)
    if (timestampIssue) {
      report.skipped.push({
        key: object.key,
        reason: timestampIssue,
        uploaded: typeof object.uploaded === 'string' ? object.uploaded : null,
      })
      continue
    }

    candidates.push({ physicalKey: object.key, logicalKey })
  }

  report.skipped = report.skipped.sort((left, right) => left.key.localeCompare(right.key))
  report.ignored = report.ignored.sort((left, right) => left.key.localeCompare(right.key))
  report.summary.ignoredKeys = report.ignored.length
  for (const entry of report.skipped) {
    report.summary.skipped[entry.reason] += 1
  }

  candidates.sort((left, right) => left.physicalKey.localeCompare(right.physicalKey))
  report.candidates = candidates.map((candidate) => candidate.physicalKey)
  report.summary.candidates = candidates.length

  if (!isDelete) {
    return report
  }

  for (const candidate of candidates) {
    let refs
    try {
      refs = await countReferencesFor(adapters, candidate.logicalKey)
    } catch (error) {
      throw new GcRunError(
        `D1 recheck failed for ${candidate.physicalKey}: ${error.message}`,
        report,
      )
    }
    if (refs > 0) {
      report.keptOnRecheck.push(candidate.physicalKey)
      report.summary.keptOnRecheck += 1
      continue
    }
    try {
      await adapters.deleteObject(candidate.physicalKey)
    } catch (error) {
      throw new GcRunError(
        `R2 delete failed for ${candidate.physicalKey}: ${error.message}`,
        report,
      )
    }
    report.deleted.push(candidate.physicalKey)
    report.summary.deleted += 1
  }

  return report
}

const usage = `Usage: node apps/worker/scripts/gc-managed-icons.mjs [options]

Maintenance tool for unreferenced managed R2 service icons. Requires Cloudflare access.
Preview is the default. No deletion happens without --delete and an exact --confirm token.

Options:
  --config <path>        Wrangler JSONC config (default: apps/worker/wrangler.jsonc)
  --env <name>           Wrangler environment, e.g. production
  --delete               Enable deletion mode (requires --confirm)
  --confirm <token>      Must equal <bucket>/<namespacePrefix>icons/sha256/
  --grace-hours <hours>  Minimum object age before eligibility (default: 24)
  -h, --help             Show this help

Stop all Dockmark writes before preview and keep writes stopped until deletion finishes.
`

export function parseCliArgs(argv) {
  const options = {
    configPath: undefined,
    env: undefined,
    delete: false,
    confirm: undefined,
    graceHours: defaults.graceHours,
    help: false,
  }

  const readValue = (name, inline, index) => {
    if (inline !== undefined) return { value: inline, nextIndex: index }
    const value = argv[index + 1]
    if (value === undefined || value.startsWith('--')) {
      throw new UsageError(`${name} requires a value`)
    }
    return { value, nextIndex: index + 1 }
  }

  for (let index = 0; index < argv.length; index += 1) {
    const raw = argv[index]
    const eq = raw.indexOf('=')
    const name = eq > 0 ? raw.slice(0, eq) : raw
    const inline = eq > 0 ? raw.slice(eq + 1) : undefined

    switch (name) {
      case '-h':
      case '--help':
        if (inline !== undefined) throw new UsageError(`${name} does not take a value`)
        options.help = true
        break
      case '--delete':
        if (inline !== undefined) throw new UsageError('--delete does not take a value')
        options.delete = true
        break
      case '--config': {
        const result = readValue('--config', inline, index)
        options.configPath = result.value
        index = result.nextIndex
        break
      }
      case '--env': {
        const result = readValue('--env', inline, index)
        options.env = result.value
        index = result.nextIndex
        break
      }
      case '--confirm': {
        const result = readValue('--confirm', inline, index)
        options.confirm = result.value
        index = result.nextIndex
        break
      }
      case '--grace-hours': {
        const result = readValue('--grace-hours', inline, index)
        options.graceHours = parseGraceHours(result.value)
        index = result.nextIndex
        break
      }
      default:
        throw new UsageError(`Unknown argument: ${raw}`)
    }
  }

  return options
}

function callD1(wranglerPath, target, sql, env) {
  return new Promise((resolvePromise, rejectPromise) => {
    const args = [
      wranglerPath,
      'd1',
      'execute',
      target.databaseName,
      '--remote',
      '--json',
      '--command',
      sql,
      '--config',
      defaultConfigPath(),
    ]
    if (target.environment) args.push('--env', target.environment)

    execFile(
      process.execPath,
      args,
      { env, maxBuffer: 32 * 1024 * 1024, timeout: 120000 },
      (error, stdout, stderr) => {
        if (error) {
          const detail = stderr.trim() || error.message
          rejectPromise(new Error(`D1 query failed: ${detail}`))
          return
        }
        let parsed
        try {
          parsed = JSON.parse(stdout)
        } catch {
          rejectPromise(new Error('D1 query returned unreadable JSON'))
          return
        }
        try {
          resolvePromise(parseD1ExecuteJson(parsed))
        } catch (parseError) {
          rejectPromise(parseError)
        }
      },
    )
  })
}

/**
 * Build adapters backed by the installed Wrangler CLI for D1 reads and Cloudflare REST for R2.
 */
export function createCloudflareAdapters({ target, env = process.env, fetchImpl = fetch }) {
  const account = env.CLOUDFLARE_ACCOUNT_ID
  const token = env.CLOUDFLARE_API_TOKEN
  if (typeof account !== 'string' || !accountIdPattern.test(account)) {
    throw new Error('CLOUDFLARE_ACCOUNT_ID is missing or invalid')
  }
  if (typeof token !== 'string' || token.length === 0) {
    throw new Error('CLOUDFLARE_API_TOKEN is required for remote operations')
  }

  const require = createRequire(import.meta.url)
  const wranglerPackagePath = require.resolve('wrangler/package.json')
  // Reading the manifest avoids executing the Wrangler CLI entrypoint at import time.
  const wranglerPackage = JSON.parse(readFileSync(wranglerPackagePath, 'utf8'))
  const wranglerBin = wranglerPackage.bin?.wrangler ?? wranglerPackage.bin
  if (typeof wranglerBin !== 'string')
    throw new Error('Installed Wrangler package has no CLI binary')
  const wranglerPath = resolve(dirname(wranglerPackagePath), wranglerBin)

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/${target.bucketName}/objects`

  async function callR2(method, url, body) {
    const response = await fetchImpl(url, {
      method,
      redirect: 'error',
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body }),
      signal: AbortSignal.timeout(30000),
    })
    let data
    try {
      data = await response.json()
    } catch {
      throw new Error(`R2 ${method} returned unreadable JSON (HTTP ${response.status})`)
    }
    if (!response.ok || data?.success !== true) {
      throw new Error(
        `R2 ${method} failed (HTTP ${response.status}, code ${data?.errors?.[0]?.code ?? 'unknown'})`,
      )
    }
    return data
  }

  return {
    queryD1: (sql) => callD1(wranglerPath, target, sql, env),
    async listR2Page({ prefix, cursor, perPage }) {
      const params = new URLSearchParams({ prefix, per_page: String(perPage) })
      if (cursor) params.set('cursor', cursor)
      const data = await callR2('GET', `${endpoint}?${params.toString()}`)
      return normalizeR2ListResponse(data)
    },
    async deleteObject(physicalKey) {
      if (typeof physicalKey !== 'string' || !physicalKey.startsWith(target.keyPrefix)) {
        throw new Error('Refusing to delete key outside the resolved namespace')
      }
      if (!parseManagedLogicalKey(physicalKey.slice(target.namespacePrefix.length))) {
        throw new Error('Refusing to delete an invalid managed icon key')
      }
      await callR2('DELETE', endpoint, JSON.stringify([physicalKey]))
    },
  }
}

export function defaultConfigPath() {
  return resolve(dirname(fileURLToPath(import.meta.url)), '..', 'wrangler.jsonc')
}

export async function main(argv = process.argv.slice(2), env = process.env) {
  try {
    const options = parseCliArgs(argv)
    if (options.help) {
      process.stdout.write(usage)
      return 0
    }

    const configPath = options.configPath
      ? isAbsolute(options.configPath)
        ? options.configPath
        : resolve(process.cwd(), options.configPath)
      : defaultConfigPath()
    const config = parseWranglerJsonc(await readFile(configPath, 'utf8'))
    const target = resolveGcTarget(config, options.env)
    verifyGcTarget(target, parseWranglerJsonc(await readFile(defaultConfigPath(), 'utf8')))

    if (options.delete) validateConfirm(target, options.confirm)

    const adapters = createCloudflareAdapters({
      target,
      env,
    })
    const report = await runIconGc(
      {
        target,
        delete: options.delete,
        confirm: options.confirm,
        graceHours: options.graceHours,
      },
      adapters,
    )
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
    return 0
  } catch (error) {
    process.stderr.write(
      `Managed icon GC failed: ${error instanceof Error ? error.message : String(error)}\n`,
    )
    if (error instanceof GcRunError && error.partialReport) {
      process.stderr.write(`${JSON.stringify(error.partialReport, null, 2)}\n`)
    }
    if (error instanceof UsageError) {
      process.stderr.write('\n')
      process.stderr.write(usage)
      return 2
    }
    return 1
  }
}

if (import.meta.main) {
  process.exitCode = await main()
}
