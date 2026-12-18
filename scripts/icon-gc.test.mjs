import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { test } from 'node:test'

import {
  GcRunError,
  UsageError,
  createCloudflareAdapters,
  main,
  normalizeR2ListResponse,
  parseCliArgs,
  parseManagedLogicalKey,
  parseWranglerJsonc,
  resolveGcTarget,
  runIconGc,
  verifyGcTarget,
} from '../apps/worker/scripts/gc-managed-icons.mjs'

const hash = (char) => char.repeat(64)
const logical = (char, ext = 'png') => `icons/sha256/${hash(char)}.${ext}`
const now = new Date('2026-12-18T12:00:00.000Z')
const old = '2026-12-16T00:00:00.000Z'
const fresh = '2026-12-18T11:00:00.000Z'

function baseTarget(overrides = {}) {
  return {
    environment: null,
    databaseName: 'dockmark',
    bucketName: 'dockmark-icons-dev',
    namespacePrefix: '',
    keyPrefix: 'icons/sha256/',
    confirmToken: 'dockmark-icons-dev/icons/sha256/',
    ...overrides,
  }
}

function previewTarget(pr, overrides = {}) {
  return {
    environment: null,
    databaseName: 'dockmark-preview-pr-' + pr,
    bucketName: 'dockmark-icons-preview',
    namespacePrefix: `pr-${pr}/`,
    keyPrefix: `pr-${pr}/icons/sha256/`,
    confirmToken: `dockmark-icons-preview/pr-${pr}/icons/sha256/`,
    ...overrides,
  }
}

function createFakeAdapters({
  itemPages = [[]],
  categoryPages = [[]],
  r2Pages = [[]],
  recheckCounts = {},
  failQuery,
  failDelete,
} = {}) {
  const calls = []
  let listCalls = 0
  const queryCalls = []
  const deletes = []
  const rechecks = []

  const adapters = {
    calls,
    deletes,
    rechecks,
    async queryD1(sql) {
      queryCalls.push(sql)
      calls.push({ type: 'd1', sql })
      if (failQuery) {
        const failure = failQuery(sql, queryCalls)
        if (failure) throw new Error(failure)
      }
      if (sql.includes('AS refs')) {
        const match = /WHERE icon = '([^']+)'/.exec(sql)
        const key = match?.[1]
        rechecks.push(key)
        return [{ refs: recheckCounts[key] ?? 0 }]
      }
      if (sql.includes('FROM items')) {
        const index = /OFFSET (\d+)/.exec(sql)?.[1] ?? '0'
        const page = itemPages[Math.floor(Number(index) / 500)] ?? []
        return page
      }
      if (sql.includes('FROM categories')) {
        const index = /OFFSET (\d+)/.exec(sql)?.[1] ?? '0'
        const page = categoryPages[Math.floor(Number(index) / 500)] ?? []
        return page
      }
      return []
    },
    async listR2Page({ prefix, cursor, perPage }) {
      calls.push({ type: 'list', prefix, cursor, perPage })
      const page = r2Pages[listCalls] ?? []
      listCalls += 1
      return page
    },
    async deleteObject(key) {
      deletes.push(key)
      calls.push({ type: 'delete', key })
      if (failDelete?.(key)) throw new Error('delete boom')
    },
  }

  return adapters
}

test('Wrangler JSONC config parses comments, trailing commas and strings with URL slashes', () => {
  const config = parseWranglerJsonc(`{
    // line comment
    "name": "dockmark", /* block */
    "url": "https://example.test/a//b",
    "d1_databases": [
      { "binding": "DB", "database_name": "dockmark", },
    ],
    "r2_buckets": [
      { "binding": "ICONS", "bucket_name": "dockmark-icons-dev", "preview_bucket_name": "dockmark-icons-preview", },
    ],
  }`)
  assert.equal(config.name, 'dockmark')
  assert.equal(config.url, 'https://example.test/a//b')
  assert.equal(config.d1_databases.length, 1)
  assert.equal(config.r2_buckets[0].preview_bucket_name, 'dockmark-icons-preview')
})

test('target resolution reads top-level and production bindings from Wrangler config', () => {
  const config = {
    d1_databases: [{ binding: 'DB', database_name: 'dockmark' }],
    r2_buckets: [{ binding: 'ICONS', bucket_name: 'dockmark-icons-dev' }],
    env: {
      production: {
        d1_databases: [{ binding: 'DB', database_name: 'dockmark-production' }],
        r2_buckets: [{ binding: 'ICONS', bucket_name: 'dockmark-icons-production' }],
      },
    },
  }

  assert.deepEqual(resolveGcTarget(config), baseTarget())
  assert.deepEqual(
    resolveGcTarget(config, 'production'),
    baseTarget({
      environment: 'production',
      databaseName: 'dockmark-production',
      bucketName: 'dockmark-icons-production',
      confirmToken: 'dockmark-icons-production/icons/sha256/',
    }),
  )
})

test('preview namespace is derived only from a validated PREVIEW_PR_NUMBER', () => {
  const config = {
    d1_databases: [{ binding: 'DB', database_name: 'dockmark-preview-pr-33' }],
    r2_buckets: [{ binding: 'ICONS', bucket_name: 'dockmark-icons-preview' }],
    vars: { PREVIEW_PR_NUMBER: '33' },
    env: {
      production: {
        d1_databases: [{ binding: 'DB', database_name: 'dockmark-production' }],
        r2_buckets: [{ binding: 'ICONS', bucket_name: 'dockmark-icons-production' }],
      },
    },
  }
  assert.deepEqual(resolveGcTarget(config), previewTarget('33'))
  assert.throws(
    () => resolveGcTarget({ ...config, vars: { PREVIEW_PR_NUMBER: '34' } }),
    /Preview D1/,
  )

  for (const bad of ['', '0', '033', '33/', '../33', 33]) {
    assert.throws(
      () => resolveGcTarget({ ...config, vars: { PREVIEW_PR_NUMBER: bad } }),
      /PREVIEW_PR_NUMBER/,
    )
  }
})

test('preview config cannot target the production bucket and production cannot define preview vars', () => {
  const config = {
    d1_databases: [{ binding: 'DB', database_name: 'dockmark' }],
    r2_buckets: [{ binding: 'ICONS', bucket_name: 'dockmark-icons-production' }],
    vars: { PREVIEW_PR_NUMBER: '33' },
    env: {
      production: {
        vars: { PREVIEW_PR_NUMBER: '33' },
        d1_databases: [{ binding: 'DB', database_name: 'dockmark-production' }],
        r2_buckets: [{ binding: 'ICONS', bucket_name: 'dockmark-icons-production' }],
      },
    },
  }
  assert.throws(() => resolveGcTarget(config), /production ICONS bucket/)
  assert.throws(() => resolveGcTarget(config, 'production'), /Production environment/)
})

test('target resolution fails closed for missing or duplicate bindings', () => {
  assert.throws(() => resolveGcTarget({}), /missing d1_databases/)
  assert.throws(
    () => resolveGcTarget({ d1_databases: [{ binding: 'DB', database_name: 'x' }] }),
    /missing r2_buckets/,
  )
  assert.throws(
    () =>
      resolveGcTarget({
        d1_databases: [
          { binding: 'DB', database_name: 'a' },
          { binding: 'DB', database_name: 'b' },
        ],
        r2_buckets: [{ binding: 'ICONS', bucket_name: 'dockmark-icons-dev' }],
      }),
    /exactly one/,
  )
  assert.throws(
    () =>
      resolveGcTarget({
        d1_databases: [{ binding: 'DB', database_name: 'x' }],
        r2_buckets: [{ binding: 'ICONS', bucket_name: 'INVALID_BUCKET' }],
      }),
    /valid bucket_name/,
  )
})

test('managed logical key validation matches the shared managed icon format only', () => {
  assert.deepEqual(parseManagedLogicalKey(logical('a')), { hash: hash('a'), extension: 'png' })
  assert.deepEqual(parseManagedLogicalKey(logical('b', 'ico')), {
    hash: hash('b'),
    extension: 'ico',
  })
  for (const key of [
    null,
    undefined,
    '',
    'icons/sha256/' + 'A'.repeat(64) + '.png',
    'icons/sha256/' + 'a'.repeat(63) + '.png',
    'icons/sha256/' + 'a'.repeat(64) + '.svg',
    'icons/sha256/' + 'a'.repeat(64) + '.png/extra',
    'pr-33/' + logical('a'),
    'icons/other/' + 'a'.repeat(64) + '.png',
  ]) {
    assert.equal(parseManagedLogicalKey(key), null, String(key))
  }
})

test('preview reports candidates, shared references, ignored keys, and skipped objects without deleting', async () => {
  const target = baseTarget()
  const shared = logical('1')
  const referenced = logical('2')
  const orphan = logical('3', 'webp')
  const freshOrphan = logical('4')
  const noTimestamp = logical('5')
  const future = logical('6', 'jpg')
  const invalidManaged = 'icons/sha256/not-a-hash.png'

  const adapters = createFakeAdapters({
    itemPages: [
      [
        { id: 'item_a', icon_type: 'r2', icon: shared },
        { id: 'item_b', icon_type: 'r2', icon: shared },
        { id: 'item_hidden', icon_type: 'r2', icon: referenced },
      ],
    ],
    r2Pages: [
      {
        objects: [
          { key: shared, uploaded: old },
          { key: referenced, uploaded: old },
          { key: 'icons/sha256/' + orphan.slice('icons/sha256/'.length), uploaded: old },
          { key: freshOrphan, uploaded: fresh },
          { key: noTimestamp, uploaded: null },
          { key: future, uploaded: '2026-12-19T00:00:00.000Z' },
          { key: invalidManaged, uploaded: old },
        ],
        truncated: false,
        cursor: null,
      },
    ],
  })

  const report = await runIconGc({ target, graceHours: 24, now }, adapters)

  assert.equal(report.mode, 'preview')
  assert.deepEqual(report.candidates, [orphan])
  assert.deepEqual(report.deleted, [])
  assert.equal(report.summary.inScope, 6)
  assert.equal(report.summary.referenced, 2)
  assert.equal(report.summary.ignoredKeys, 1)
  assert.equal(report.summary.candidates, 1)
  assert.equal(report.summary.skipped.within_grace_period, 1)
  assert.equal(report.summary.skipped.missing_timestamp, 1)
  assert.equal(report.summary.skipped.future_timestamp, 1)
  assert.deepEqual(report.ignored, [{ key: invalidManaged, reason: 'invalid_managed_key' }])
  assert.equal(report.references.items, 3)
  assert.equal(report.references.managedKeys, 2)
  assert.equal(adapters.deletes.length, 0)
  assert.equal(
    adapters.calls.some((call) => call.type === 'delete'),
    false,
  )
})

test('delete mode requires an exact confirmation token before any adapter call', async () => {
  const adapters = createFakeAdapters()
  for (const confirm of [
    undefined,
    '',
    'dockmark-icons-dev/icons/sha256',
    'dockmark-icons-production/icons/sha256/',
  ]) {
    await assert.rejects(
      runIconGc({ target: baseTarget(), delete: true, confirm, now }, adapters),
      UsageError,
    )
  }
  assert.equal(adapters.calls.length, 0)
})

test('delete mode rechecks D1 immediately before each single-key deletion', async () => {
  const target = baseTarget()
  const first = logical('a')
  const second = logical('b', 'gif')
  const becameReferenced = logical('c', 'ico')

  const adapters = createFakeAdapters({
    r2Pages: [
      {
        objects: [
          { key: first, uploaded: old },
          { key: second, uploaded: old },
          { key: becameReferenced, uploaded: old },
        ],
        truncated: false,
        cursor: null,
      },
    ],
    recheckCounts: { [becameReferenced]: 1 },
  })

  const report = await runIconGc(
    {
      target,
      delete: true,
      confirm: target.confirmToken,
      graceHours: 24,
      now,
    },
    adapters,
  )

  assert.equal(report.mode, 'delete')
  assert.deepEqual(report.deleted, [first, second])
  assert.deepEqual(report.keptOnRecheck, [becameReferenced])
  assert.deepEqual(adapters.deletes, [first, second])
  assert.deepEqual(adapters.rechecks, [first, second, becameReferenced])
  assert.equal(report.summary.deleted, 2)
  assert.equal(report.summary.keptOnRecheck, 1)

  const recheckIndexes = adapters.calls
    .map((call, index) => (call.type === 'd1' && call.sql.includes('AS refs') ? index : -1))
    .filter((index) => index >= 0)
  const deleteIndexes = adapters.calls
    .map((call, index) => (call.type === 'delete' ? index : -1))
    .filter((index) => index >= 0)
  assert.equal(recheckIndexes.length, 3)
  assert.ok(recheckIndexes[0] < deleteIndexes[0])
  assert.ok(deleteIndexes[0] < recheckIndexes[1])
})

test('D1 reference query failure stops the run before any R2 listing or deletion occurs', async () => {
  const adapters = createFakeAdapters({
    failQuery: (sql) => (sql.includes('FROM items') ? 'D1 unavailable' : null),
  })
  await assert.rejects(
    runIconGc(
      {
        target: baseTarget(),
        delete: true,
        confirm: baseTarget().confirmToken,
        now,
      },
      adapters,
    ),
    /D1 unavailable/,
  )
  assert.equal(adapters.deletes.length, 0)
  assert.equal(
    adapters.calls.some((call) => call.type === 'list'),
    false,
  )
})

test('malformed managed references in D1 stop the run and block deletion', async () => {
  const adapters = createFakeAdapters({
    itemPages: [[{ id: 'item_bad', icon_type: 'r2', icon: 'icons/sha256/bad.png' }]],
    r2Pages: [{ objects: [{ key: logical('a'), uploaded: old }], truncated: false, cursor: null }],
  })
  await assert.rejects(
    runIconGc(
      {
        target: baseTarget(),
        delete: true,
        confirm: baseTarget().confirmToken,
        now,
      },
      adapters,
    ),
    /invalid managed icon reference/,
  )
  assert.equal(adapters.deletes.length, 0)
})

test('category icon values that equal managed keys conservatively protect objects', async () => {
  const target = baseTarget()
  const protectedByCategory = logical('d')
  const orphan = logical('e')
  const adapters = createFakeAdapters({
    categoryPages: [[{ id: 'cat_a', icon: protectedByCategory }]],
    r2Pages: [
      {
        objects: [
          { key: protectedByCategory, uploaded: old },
          { key: orphan, uploaded: old },
        ],
        truncated: false,
        cursor: null,
      },
    ],
  })
  const report = await runIconGc({ target, graceHours: 24, now }, adapters)
  assert.deepEqual(report.candidates, [orphan])
  assert.equal(report.summary.referenced, 1)
})

test('R2 cursor pagination collects every page and rejects pagination anomalies', async () => {
  const target = baseTarget()
  const first = logical('a')
  const second = logical('b')
  const third = logical('c')

  const paginated = createFakeAdapters({
    r2Pages: [
      { objects: [{ key: first, uploaded: old }], truncated: true, cursor: 'cursor-1' },
      { objects: [{ key: second, uploaded: old }], truncated: true, cursor: 'cursor-2' },
      { objects: [{ key: third, uploaded: old }], truncated: false, cursor: null },
    ],
  })
  const report = await runIconGc({ target, graceHours: 24, now }, paginated)
  assert.deepEqual(report.candidates, [first, second, third])
  assert.deepEqual(
    paginated.calls.filter((call) => call.type === 'list').map((call) => call.cursor),
    [null, 'cursor-1', 'cursor-2'],
  )

  const noCursor = createFakeAdapters({
    r2Pages: [{ objects: [{ key: first, uploaded: old }], truncated: true, cursor: null }],
  })
  await assert.rejects(
    runIconGc({ target, now }, noCursor),
    /truncated without a cursor|malformed page/,
  )

  const repeated = createFakeAdapters({
    r2Pages: [
      { objects: [{ key: first, uploaded: old }], truncated: true, cursor: 'same' },
      { objects: [{ key: second, uploaded: old }], truncated: true, cursor: 'same' },
    ],
  })
  await assert.rejects(runIconGc({ target, now }, repeated), /cursor repeated/)

  const duplicate = createFakeAdapters({
    r2Pages: [
      { objects: [{ key: first, uploaded: old }], truncated: true, cursor: 'c1' },
      { objects: [{ key: first, uploaded: old }], truncated: false, cursor: null },
    ],
  })
  await assert.rejects(runIconGc({ target, now }, duplicate), /duplicate key/)

  const outside = createFakeAdapters({
    r2Pages: [
      {
        objects: [{ key: 'icons/sha256/' + hash('f') + '.png', uploaded: old }],
        truncated: false,
        cursor: null,
      },
    ],
  })
  await assert.rejects(
    runIconGc({ target: previewTarget('33'), graceHours: 24, now }, outside),
    /outside namespace prefix/,
  )

  const missingCursorPage = createFakeAdapters({
    r2Pages: [{ objects: [{ key: first, uploaded: old }], truncated: true }],
  })
  await assert.rejects(runIconGc({ target, now }, missingCursorPage), /truncated without a cursor/)
})

test('R2 list normalization validates success, pagination state and object keys', () => {
  assert.deepEqual(
    normalizeR2ListResponse({
      success: true,
      result: [{ key: 'icons/sha256/a', uploaded: old, last_modified: old }],
      result_info: { is_truncated: 'false', cursor: null },
    }),
    { objects: [{ key: 'icons/sha256/a', uploaded: old }], truncated: false, cursor: null },
  )
  assert.deepEqual(
    normalizeR2ListResponse({
      success: true,
      result: [{ key: 'icons/sha256/a' }],
      result_info: { is_truncated: 'true', cursor: 'next' },
    }),
    { objects: [{ key: 'icons/sha256/a', uploaded: null }], truncated: true, cursor: 'next' },
  )
  for (const bad of [
    null,
    [],
    { success: false, result: [] },
    { success: true, result: 'nope', result_info: {} },
    { success: true, result: [], result_info: { is_truncated: 'maybe' } },
    { success: true, result: [], result_info: { is_truncated: 'true', cursor: '' } },
    { success: true, result: [{}], result_info: { is_truncated: 'false' } },
  ]) {
    assert.throws(() => normalizeR2ListResponse(bad))
  }
})

test('preview configuration only considers keys inside the pr namespace', async () => {
  const target = previewTarget('33')
  const inScope = `pr-33/${logical('a')}`
  const otherPr = `pr-330/${logical('b')}`
  const unprefixed = logical('c')
  const adapters = createFakeAdapters({
    r2Pages: [
      {
        objects: [
          { key: inScope, uploaded: old },
          { key: otherPr, uploaded: old },
          { key: unprefixed, uploaded: old },
        ],
        truncated: false,
        cursor: null,
      },
    ],
  })
  await assert.rejects(runIconGc({ target, now }, adapters), /outside namespace prefix/)

  const clean = createFakeAdapters({
    r2Pages: [{ objects: [{ key: inScope, uploaded: old }], truncated: false, cursor: null }],
  })
  const report = await runIconGc({ target, now }, clean)
  assert.deepEqual(report.candidates, [inScope])
  assert.equal(clean.calls.find((call) => call.type === 'list').prefix, 'pr-33/icons/sha256/')
})

test('delete failure stops the run and exposes the partial report with prior deletions', async () => {
  const target = baseTarget()
  const first = logical('a')
  const second = logical('b')
  const adapters = createFakeAdapters({
    r2Pages: [
      {
        objects: [
          { key: first, uploaded: old },
          { key: second, uploaded: old },
        ],
        truncated: false,
        cursor: null,
      },
    ],
    failDelete: (key) => key === second,
  })

  let caught
  try {
    await runIconGc(
      {
        target,
        delete: true,
        confirm: target.confirmToken,
        graceHours: 24,
        now,
      },
      adapters,
    )
  } catch (error) {
    caught = error
  }
  assert.ok(caught instanceof GcRunError)
  assert.match(caught.message, /R2 delete failed/)
  assert.deepEqual(caught.partialReport.deleted, [first])
  assert.deepEqual(adapters.deletes, [first, second])
})

test('recheck failure stops deletion and never deletes the candidate', async () => {
  const target = baseTarget()
  const candidate = logical('a')
  const adapters = createFakeAdapters({
    r2Pages: [{ objects: [{ key: candidate, uploaded: old }], truncated: false, cursor: null }],
    failQuery: (sql) => (sql.includes('AS refs') ? 'recheck failed' : null),
  })
  await assert.rejects(
    runIconGc(
      {
        target,
        delete: true,
        confirm: target.confirmToken,
        graceHours: 24,
        now,
      },
      adapters,
    ),
    /D1 recheck failed/,
  )
  assert.deepEqual(adapters.deletes, [])
})

test('CLI arguments parse preview default, explicit delete confirmation, and reject bad values', () => {
  assert.deepEqual(parseCliArgs([]), {
    configPath: undefined,
    env: undefined,
    delete: false,
    confirm: undefined,
    graceHours: 24,
    help: false,
  })
  assert.deepEqual(
    parseCliArgs([
      '--config',
      'wrangler.jsonc',
      '--env=production',
      '--delete',
      '--confirm',
      'dockmark-icons-production/icons/sha256/',
      '--grace-hours',
      '0',
    ]),
    {
      configPath: 'wrangler.jsonc',
      env: 'production',
      delete: true,
      confirm: 'dockmark-icons-production/icons/sha256/',
      graceHours: 0,
      help: false,
    },
  )
  assert.throws(() => parseCliArgs(['--unknown']), UsageError)
  assert.throws(() => parseCliArgs(['--grace-hours', '-1']), UsageError)
  assert.throws(() => parseCliArgs(['--grace-hours', 'abc']), UsageError)
  assert.throws(() => parseCliArgs(['--grace-hours', '']), UsageError)
  assert.throws(() => parseCliArgs(['--delete=true']), UsageError)
  assert.throws(() => parseCliArgs(['--confirm']), UsageError)
})

test('repository Wrangler config resolves actual dev and production bindings', async () => {
  const text = await readFile(new URL('../apps/worker/wrangler.jsonc', import.meta.url), 'utf8')
  const config = parseWranglerJsonc(text)

  assert.deepEqual(resolveGcTarget(config), {
    environment: null,
    databaseName: 'dockmark',
    bucketName: 'dockmark-icons-dev',
    namespacePrefix: '',
    keyPrefix: 'icons/sha256/',
    confirmToken: 'dockmark-icons-dev/icons/sha256/',
  })
  assert.deepEqual(resolveGcTarget(config, 'production'), {
    environment: 'production',
    databaseName: 'dockmark-production',
    bucketName: 'dockmark-icons-production',
    namespacePrefix: '',
    keyPrefix: 'icons/sha256/',
    confirmToken: 'dockmark-icons-production/icons/sha256/',
  })
})

test('generated configurations cannot redirect GC to a different bucket or database', async () => {
  const config = parseWranglerJsonc(
    await readFile(new URL('../apps/worker/wrangler.jsonc', import.meta.url), 'utf8'),
  )
  verifyGcTarget(previewTarget('33'), config)
  verifyGcTarget(resolveGcTarget(config, 'production'), config)
  assert.throws(
    () => verifyGcTarget(previewTarget('33', { bucketName: 'dockmark-icons-production' }), config),
    /preview bucket/,
  )
  assert.throws(
    () => verifyGcTarget(baseTarget({ databaseName: 'dockmark-production' }), config),
    /environment bindings/,
  )
})

test('delete CLI rejects a mismatched confirmation without requiring Cloudflare credentials', async () => {
  const code = await main(['--delete', '--confirm', 'dockmark-icons-production/icons/sha256/'], {})
  assert.equal(code, 2)
  const help = await main(['--help'], {})
  assert.equal(help, 0)
})

test('R2 adapter follows the REST listing format and deletes only one in-scope key', async () => {
  const target = previewTarget('33')
  const key = target.namespacePrefix + logical('f')
  const calls = []
  const adapters = createCloudflareAdapters({
    target,
    env: { CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32), CLOUDFLARE_API_TOKEN: 'test-only' },
    fetchImpl: async (url, init) => {
      calls.push({ url: new URL(url), init })
      return Response.json({
        success: true,
        result: [{ key, last_modified: old }],
        result_info: { is_truncated: false },
      })
    },
  })
  const page = await adapters.listR2Page({
    prefix: target.keyPrefix,
    cursor: 'next+page',
    perPage: 1000,
  })
  assert.deepEqual(page.objects, [{ key, uploaded: old }])
  assert.equal(calls[0].url.searchParams.get('prefix'), target.keyPrefix)
  assert.equal(calls[0].url.searchParams.get('cursor'), 'next+page')
  await assert.rejects(adapters.deleteObject(logical('f')), /namespace/)
  await adapters.deleteObject(key)
  assert.equal(calls.length, 2)
  assert.equal(calls[1].init.method, 'DELETE')
  assert.deepEqual(JSON.parse(calls[1].init.body), [key])
})

test('Cloudflare adapters refuse to start without account credentials', () => {
  const target = baseTarget()
  const fetchImpl = () => assert.fail('no remote request expected')
  assert.throws(
    () => createCloudflareAdapters({ configPath: 'x', target, env: {}, fetchImpl }),
    /CLOUDFLARE_ACCOUNT_ID/,
  )
  assert.throws(
    () =>
      createCloudflareAdapters({
        configPath: 'x',
        target,
        env: { CLOUDFLARE_ACCOUNT_ID: 'bad' },
        fetchImpl,
      }),
    /CLOUDFLARE_ACCOUNT_ID/,
  )
  assert.throws(
    () =>
      createCloudflareAdapters({
        configPath: 'x',
        target,
        env: { CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32) },
        fetchImpl,
      }),
    /CLOUDFLARE_API_TOKEN/,
  )
})

test('D1 paged references cover multiple pages and reject duplicate ids', async () => {
  const target = baseTarget()
  const lastReferenced = logical('9')
  const firstPage = Array.from({ length: 500 }, (_, index) => ({
    id: `item_${String(index).padStart(3, '0')}`,
    icon_type: 'emoji',
    icon: 'x',
  }))
  const orphan = logical('a')
  const adapters = createFakeAdapters({
    itemPages: [firstPage, [{ id: 'item_500', icon_type: 'r2', icon: lastReferenced }]],
    r2Pages: [
      {
        objects: [
          { key: lastReferenced, uploaded: old },
          { key: orphan, uploaded: old },
        ],
        truncated: false,
        cursor: null,
      },
    ],
  })
  const report = await runIconGc({ target, graceHours: 24, now }, adapters)
  assert.equal(report.references.items, 501)
  assert.deepEqual(report.candidates, [orphan])

  const duplicate = createFakeAdapters({
    itemPages: [firstPage, [{ id: 'item_000', icon_type: 'emoji', icon: 'x' }]],
  })
  await assert.rejects(runIconGc({ target, now }, duplicate), /duplicate id/)
})
