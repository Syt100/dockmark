import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'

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
