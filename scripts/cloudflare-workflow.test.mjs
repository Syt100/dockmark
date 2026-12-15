import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { cleanupPreviewIcons } from '../apps/worker/scripts/cleanup-preview-icons.mjs'

const workflow = readFileSync(
  new URL('../.github/workflows/cloudflare.yml', import.meta.url),
  'utf8',
)

for (const job of ['preview', 'cleanup-preview']) {
  test(`${job} excludes Dependabot PRs even when a maintainer triggers the event`, () => {
    const block = workflow.split(`  ${job}:`)[1]?.split(/\n  \S/)[0]
    const condition = block?.match(/^    if: >-\r?\n((?:      .+\r?\n)+)/m)?.[1]
    assert.ok(condition, `Missing ${job} condition`)
    const guards = condition.trim().split(/\s*&&\s*/)
    assert.ok(guards.includes("github.event.pull_request.user.login != 'dependabot[bot]'"))
    assert.ok(guards.includes('github.event.pull_request.head.repo.full_name == github.repository'))
    assert.doesNotMatch(condition, /\|\|/)
  })
}

const env = {
  PREVIEW_PR_NUMBER: '33',
  CLOUDFLARE_ACCOUNT_ID: 'a'.repeat(32),
  CLOUDFLARE_API_TOKEN: 'test',
}

test('closed PRs run trusted cleanup with the event PR number', () => {
  const cleanup = workflow.split('  cleanup-preview:')[1].split('  deploy:')[0]
  assert.ok(cleanup.includes("github.event.action == 'closed'"))
  assert.ok(cleanup.includes('ref: ${{ github.event.pull_request.base.ref }}'))
  assert.ok(cleanup.includes('PREVIEW_PR_NUMBER: ${{ github.event.pull_request.number }}'))
  assert.ok(cleanup.includes('node apps/worker/scripts/cleanup-preview-icons.mjs'))
  assert.ok(cleanup.includes('wrangler d1 delete'))
  assert.doesNotMatch(cleanup, /wrangler kv|r2 bucket delete/)
})

test('R2 cleanup drains multiple batches, preserves adjacent prefixes and is repeatable', async () => {
  const untouched = ['pr-330/icons/a', 'pr-3/icons/b', 'icons/c']
  const objects = new Set([
    ...untouched,
    ...Array.from({ length: 1001 }, (_, i) => 'pr-33/icons/' + i),
  ])
  const batches = []
  const request = async (url, options) => {
    const { pathname, searchParams, search } = new URL(url)
    assert.equal(
      pathname,
      '/client/v4/accounts/' +
        env.CLOUDFLARE_ACCOUNT_ID +
        '/r2/buckets/dockmark-icons-preview/objects',
    )
    if (options.method === 'GET') {
      const prefix = searchParams.get('prefix')
      assert.equal(prefix, 'pr-33/')
      const keys = [...objects]
        .filter((k) => k.startsWith(prefix))
        .slice(0, Number(searchParams.get('per_page')))
      return Response.json({ success: true, result: keys.map((key) => ({ key })) })
    }
    assert.equal(options.method, 'DELETE')
    assert.equal(search, '')
    const keys = JSON.parse(options.body)
    batches.push(keys.length)
    for (const key of keys) assert.ok(objects.delete(key))
    return Response.json({ success: true, result: [] })
  }
  assert.equal(await cleanupPreviewIcons(env, request), 1001)
  assert.equal(await cleanupPreviewIcons(env, request), 0)
  assert.deepEqual(batches, [1000, 1])
  assert.deepEqual([...objects], untouched)
})

test('R2 cleanup fails closed for unsafe prefixes or unexpected list results', async () => {
  for (const pr of [undefined, '', '0', '33/', '../', '033']) {
    await assert.rejects(
      cleanupPreviewIcons({ ...env, PREVIEW_PR_NUMBER: pr }, () => assert.fail()),
      /Invalid PR/,
    )
  }
  await assert.rejects(
    cleanupPreviewIcons(env, async (_, options) => {
      assert.equal(options.method, 'GET')
      return Response.json({
        success: true,
        result: [{ key: 'pr-33/icons/a' }, { key: 'pr-330/icons/b' }],
      })
    }),
    /outside preview prefix/,
  )
})

test('R2 cleanup reports partial failure even with HTTP 200 and stops stalled retries', async () => {
  const list = () => Response.json({ success: true, result: [{ key: 'pr-33/icons/a' }] })
  await assert.rejects(
    cleanupPreviewIcons(env, async (_, options) =>
      options.method === 'GET'
        ? list()
        : Response.json({ success: false, errors: [{ code: 123 }] }),
    ),
    /DELETE failed.*123/,
  )
  await assert.rejects(cleanupPreviewIcons(env, list), /no progress/)
})
