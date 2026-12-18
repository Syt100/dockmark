import { applyD1Migrations, env } from 'cloudflare:test'
import type { D1Migration } from '@cloudflare/vitest-plugin'
import { expect, inject, it } from 'vitest'
import {
  createTagWithNavInvalidation,
  updateTagWithNavInvalidation,
} from '../src/services/navigation'

const migrations = inject('migrations') as D1Migration[]

it('resolves concurrent slug collisions in D1 and preserves resubmitted legacy slugs', async () => {
  await applyD1Migrations(env.DB, migrations)
  const tags = await Promise.all(
    ['AI 工具', 'AI 服务'].map((name) => createTagWithNavInvalidation(env, { name })),
  )
  expect(tags.map((tag) => tag.slug).sort()).toEqual(['ai', 'ai-2'])
  const legacy = 'My_Tag'
  await env.DB.prepare('UPDATE tags SET slug = ? WHERE id = ?').bind(legacy, tags[0].id).run()
  const edited = await updateTagWithNavInvalidation(env, tags[0].id, { name: '改名', slug: legacy })
  expect(edited?.slug).toBe(legacy)
})
