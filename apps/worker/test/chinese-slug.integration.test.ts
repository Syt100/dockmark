import type { D1Migration } from '@cloudflare/vitest-plugin'
import { beforeEach, describe, expect, inject, it } from 'vitest'

import {
  apiRequest,
  createCategory,
  createTag,
  readJson,
  resetIntegrationDb,
  setupIntegrationSession,
} from './navigation.integration-helpers'

const migrations = inject('migrations') as D1Migration[]

describe('Chinese category and tag slugs on real D1', () => {
  let cookie: string

  beforeEach(async () => {
    await resetIntegrationDb(migrations)
    cookie = await setupIntegrationSession()
  })

  it('generates deterministic fallback slugs for pure Chinese category and tag names', async () => {
    const firstCategory = await createCategory(cookie, { name: '媒体' })
    expect(firstCategory.status).toBe(201)
    const firstCategoryBody = await readJson<{ category: { slug: string } }>(firstCategory)
    expect(firstCategoryBody.category.slug).toMatch(/^category-[0-9a-f]{8}$/)

    const secondCategory = await createCategory(cookie, { name: '媒体' })
    expect(secondCategory.status).toBe(201)
    const secondCategoryBody = await readJson<{ category: { slug: string } }>(secondCategory)
    expect(secondCategoryBody.category.slug).toBe(`${firstCategoryBody.category.slug}-2`)

    const thirdCategory = await createCategory(cookie, { name: '媒体' })
    expect(thirdCategory.status).toBe(201)
    const thirdCategoryBody = await readJson<{ category: { slug: string } }>(thirdCategory)
    expect(thirdCategoryBody.category.slug).toBe(`${firstCategoryBody.category.slug}-3`)

    const firstTag = await createTag(cookie, { name: '开发工具' })
    expect(firstTag.status).toBe(201)
    const firstTagBody = await readJson<{ tag: { slug: string } }>(firstTag)
    expect(firstTagBody.tag.slug).toMatch(/^tag-[0-9a-f]{8}$/)

    const otherChineseTag = await createTag(cookie, { name: '网络服务' })
    expect(otherChineseTag.status).toBe(201)
    const otherChineseTagBody = await readJson<{ tag: { slug: string } }>(otherChineseTag)
    expect(otherChineseTagBody.tag.slug).toMatch(/^tag-[0-9a-f]{8}$/)
    expect(otherChineseTagBody.tag.slug).not.toBe(firstTagBody.tag.slug)

    const collidingTag = await createTag(cookie, { name: '开发工具!' })
    expect(collidingTag.status).toBe(201)
    const collidingTagBody = await readJson<{ tag: { slug: string } }>(collidingTag)
    expect(collidingTagBody.tag.slug).toMatch(/^tag-[0-9a-f]{8}$/)
  })

  it('appends unique suffixes for automatic tag slug collisions', async () => {
    const first = await createTag(cookie, { name: 'Media' })
    const second = await createTag(cookie, { name: 'media' })
    const third = await createTag(cookie, { name: 'Media!' })
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(third.status).toBe(201)
    expect((await readJson<{ tag: { slug: string } }>(first)).tag.slug).toBe('media')
    expect((await readJson<{ tag: { slug: string } }>(second)).tag.slug).toBe('media-2')
    expect((await readJson<{ tag: { slug: string } }>(third)).tag.slug).toBe('media-3')
  })

  it('falls back for symbol-only names and appends unique suffixes for automatic collisions', async () => {
    const symbolCategory = await createCategory(cookie, { name: '🚀✨' })
    expect(symbolCategory.status).toBe(201)
    const symbolCategoryBody = await readJson<{ category: { slug: string } }>(symbolCategory)
    expect(symbolCategoryBody.category.slug).toMatch(/^category-[0-9a-f]{8}$/)

    const first = await createCategory(cookie, { name: 'Media' })
    const second = await createCategory(cookie, { name: 'media' })
    const third = await createCategory(cookie, { name: 'Media!' })
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(third.status).toBe(201)
    expect((await readJson<{ category: { slug: string } }>(first)).category.slug).toBe('media')
    expect((await readJson<{ category: { slug: string } }>(second)).category.slug).toBe('media-2')
    expect((await readJson<{ category: { slug: string } }>(third)).category.slug).toBe('media-3')
  })

  it('keeps existing slugs stable when editing names without an explicit slug', async () => {
    const categoryResponse = await createCategory(cookie, { name: '媒体' })
    const category = (await readJson<{ category: { id: string; slug: string } }>(categoryResponse))
      .category
    const updatedCategory = await apiRequest(cookie, `/api/categories/${category.id}`, {
      method: 'PATCH',
      body: { name: '开发分类', icon: '🛠️' },
    })
    expect(updatedCategory.status).toBe(200)
    const updatedCategoryBody = await readJson<{ category: { name: string; slug: string } }>(
      updatedCategory,
    )
    expect(updatedCategoryBody.category.name).toBe('开发分类')
    expect(updatedCategoryBody.category.slug).toBe(category.slug)

    const tagResponse = await createTag(cookie, { name: '公网' })
    const tag = (await readJson<{ tag: { id: string; slug: string } }>(tagResponse)).tag
    const updatedTag = await apiRequest(cookie, `/api/tags/${tag.id}`, {
      method: 'PATCH',
      body: { name: '外网' },
    })
    expect(updatedTag.status).toBe(200)
    const updatedTagBody = await readJson<{ tag: { name: string; slug: string } }>(updatedTag)
    expect(updatedTagBody.tag.name).toBe('外网')
    expect(updatedTagBody.tag.slug).toBe(tag.slug)
  })

  it('allows an explicit slug update when free or unchanged', async () => {
    const tagResponse = await createTag(cookie, { name: '公网', slug: 'public' })
    const tag = (await readJson<{ tag: { id: string; slug: string } }>(tagResponse)).tag

    const sameSlug = await apiRequest(cookie, `/api/tags/${tag.id}`, {
      method: 'PATCH',
      body: { name: '公网访问', slug: 'public' },
    })
    expect(sameSlug.status).toBe(200)

    const renamed = await apiRequest(cookie, `/api/tags/${tag.id}`, {
      method: 'PATCH',
      body: { name: '公网访问', slug: 'Public Web' },
    })
    expect(renamed.status).toBe(200)
    const renamedBody = await readJson<{ tag: { slug: string } }>(renamed)
    expect(renamedBody.tag.slug).toBe('public-web')
  })

  it('reports explicit category slug conflicts clearly without changing data', async () => {
    const first = await createCategory(cookie, { name: '媒体', slug: 'media' })
    expect(first.status).toBe(201)
    const firstCategory = (await readJson<{ category: { id: string } }>(first)).category

    const conflictCreate = await createCategory(cookie, { name: '另一分类', slug: 'Media' })
    expect(conflictCreate.status).toBe(409)
    await expect(conflictCreate.json()).resolves.toMatchObject({
      error: {
        code: 'slug_conflict',
        message: '分类 Slug 已存在：media，请换一个。',
        fields: {
          slug: ['分类 Slug 已存在：media，请换一个。'],
        },
      },
    })

    const second = await createCategory(cookie, { name: '基础设施', slug: 'infra' })
    expect(second.status).toBe(201)
    const secondCategory = (await readJson<{ category: { id: string } }>(second)).category

    const conflictUpdate = await apiRequest(cookie, `/api/categories/${secondCategory.id}`, {
      method: 'PATCH',
      body: { name: '基础设施', slug: 'media' },
    })
    expect(conflictUpdate.status).toBe(409)
    await expect(conflictUpdate.json()).resolves.toMatchObject({
      error: {
        code: 'slug_conflict',
        message: '分类 Slug 已存在：media，请换一个。',
      },
    })

    const categories = await apiRequest(cookie, '/api/categories')
    await expect(categories.json()).resolves.toMatchObject({
      categories: [
        { id: secondCategory.id, slug: 'infra' },
        { id: firstCategory.id, slug: 'media' },
      ],
    })
  })

  it('reports explicit tag slug conflicts clearly without changing data', async () => {
    const first = await createTag(cookie, { name: '媒体', slug: 'media' })
    expect(first.status).toBe(201)

    const conflictCreate = await createTag(cookie, { name: '媒体二', slug: 'media' })
    expect(conflictCreate.status).toBe(409)
    await expect(conflictCreate.json()).resolves.toMatchObject({
      error: {
        code: 'slug_conflict',
        message: '标签 Slug 已存在：media，请换一个。',
        fields: {
          slug: ['标签 Slug 已存在：media，请换一个。'],
        },
      },
    })

    const second = await createTag(cookie, { name: '照片', slug: 'photos' })
    const secondTag = (await readJson<{ tag: { id: string } }>(second)).tag
    const conflictUpdate = await apiRequest(cookie, `/api/tags/${secondTag.id}`, {
      method: 'PATCH',
      body: { name: '照片', slug: 'media' },
    })
    expect(conflictUpdate.status).toBe(409)
    await expect(conflictUpdate.json()).resolves.toMatchObject({
      error: {
        code: 'slug_conflict',
        message: '标签 Slug 已存在：media，请换一个。',
      },
    })

    const tags = await apiRequest(cookie, '/api/tags')
    await expect(tags.json()).resolves.toMatchObject({
      tags: [
        { name: '媒体', slug: 'media' },
        { name: '照片', slug: 'photos' },
      ],
    })
  })
})
