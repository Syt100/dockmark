import { describe, expect, it } from 'vitest'

import app from '../src/index'
import { createMockEnv } from './mock-env'

const headers = { 'content-type': 'application/json' }

async function json<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>
}

async function createCategory(
  env: ReturnType<typeof createMockEnv>,
  body: Record<string, unknown>,
): Promise<Response> {
  return app.request(
    '/api/categories',
    { method: 'POST', body: JSON.stringify(body), headers },
    env,
  )
}

async function createTag(
  env: ReturnType<typeof createMockEnv>,
  body: Record<string, unknown>,
): Promise<Response> {
  return app.request('/api/tags', { method: 'POST', body: JSON.stringify(body), headers }, env)
}

describe('Chinese category and tag slugs', () => {
  it('generates deterministic fallback slugs for pure Chinese category and tag names', async () => {
    const env = createMockEnv()

    const firstCategory = await createCategory(env, { name: '媒体' })
    expect(firstCategory.status).toBe(201)
    const firstCategoryBody = await json<{ category: { slug: string } }>(firstCategory)
    expect(firstCategoryBody.category.slug).toMatch(/^category-[0-9a-f]{8}$/)

    const secondCategory = await createCategory(env, { name: '媒体' })
    expect(secondCategory.status).toBe(201)
    const secondCategoryBody = await json<{ category: { slug: string } }>(secondCategory)
    expect(secondCategoryBody.category.slug).toBe(`${firstCategoryBody.category.slug}-2`)

    const thirdCategory = await createCategory(env, { name: '媒体' })
    expect(thirdCategory.status).toBe(201)
    const thirdCategoryBody = await json<{ category: { slug: string } }>(thirdCategory)
    expect(thirdCategoryBody.category.slug).toBe(`${firstCategoryBody.category.slug}-3`)

    const firstTag = await createTag(env, { name: '开发工具' })
    expect(firstTag.status).toBe(201)
    const firstTagBody = await json<{ tag: { slug: string } }>(firstTag)
    expect(firstTagBody.tag.slug).toMatch(/^tag-[0-9a-f]{8}$/)

    const otherChineseTag = await createTag(env, { name: '网络服务' })
    expect(otherChineseTag.status).toBe(201)
    const otherChineseTagBody = await json<{ tag: { slug: string } }>(otherChineseTag)
    expect(otherChineseTagBody.tag.slug).toMatch(/^tag-[0-9a-f]{8}$/)
    expect(otherChineseTagBody.tag.slug).not.toBe(firstTagBody.tag.slug)

    const collidingTag = await createTag(env, { name: '开发工具!' })
    expect(collidingTag.status).toBe(201)
    const collidingTagBody = await json<{ tag: { slug: string } }>(collidingTag)
    expect(collidingTagBody.tag.slug).toMatch(/^tag-[0-9a-f]{8}$/)
  })

  it('appends unique suffixes for automatic tag slug collisions', async () => {
    const env = createMockEnv()

    const first = await createTag(env, { name: 'Media' })
    const second = await createTag(env, { name: 'media' })
    const third = await createTag(env, { name: 'Media!' })
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(third.status).toBe(201)
    expect((await json<{ tag: { slug: string } }>(first)).tag.slug).toBe('media')
    expect((await json<{ tag: { slug: string } }>(second)).tag.slug).toBe('media-2')
    expect((await json<{ tag: { slug: string } }>(third)).tag.slug).toBe('media-3')
  })

  it('falls back for symbol-only names and appends unique suffixes for automatic collisions', async () => {
    const env = createMockEnv()

    const symbolCategory = await createCategory(env, { name: '🚀✨' })
    expect(symbolCategory.status).toBe(201)
    const symbolCategoryBody = await json<{ category: { slug: string } }>(symbolCategory)
    expect(symbolCategoryBody.category.slug).toMatch(/^category-[0-9a-f]{8}$/)

    const first = await createCategory(env, { name: 'Media' })
    const second = await createCategory(env, { name: 'media' })
    const third = await createCategory(env, { name: 'Media!' })
    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(third.status).toBe(201)
    expect((await json<{ category: { slug: string } }>(first)).category.slug).toBe('media')
    expect((await json<{ category: { slug: string } }>(second)).category.slug).toBe('media-2')
    expect((await json<{ category: { slug: string } }>(third)).category.slug).toBe('media-3')
  })

  it('keeps existing slugs stable when editing names without an explicit slug', async () => {
    const env = createMockEnv()

    const categoryResponse = await createCategory(env, { name: '媒体' })
    const category = (await json<{ category: { id: string; slug: string } }>(categoryResponse))
      .category
    const updatedCategory = await app.request(
      `/api/categories/${category.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name: '开发分类', icon: '🛠️' }),
        headers,
      },
      env,
    )
    expect(updatedCategory.status).toBe(200)
    const updatedCategoryBody = await json<{ category: { name: string; slug: string } }>(
      updatedCategory,
    )
    expect(updatedCategoryBody.category.name).toBe('开发分类')
    expect(updatedCategoryBody.category.slug).toBe(category.slug)

    const tagResponse = await createTag(env, { name: '公网' })
    const tag = (await json<{ tag: { id: string; slug: string } }>(tagResponse)).tag
    const updatedTag = await app.request(
      `/api/tags/${tag.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name: '外网' }),
        headers,
      },
      env,
    )
    expect(updatedTag.status).toBe(200)
    const updatedTagBody = await json<{ tag: { name: string; slug: string } }>(updatedTag)
    expect(updatedTagBody.tag.name).toBe('外网')
    expect(updatedTagBody.tag.slug).toBe(tag.slug)
  })

  it('allows an explicit slug update when free or unchanged', async () => {
    const env = createMockEnv()

    const tagResponse = await createTag(env, { name: '公网', slug: 'public' })
    const tag = (await json<{ tag: { id: string; slug: string } }>(tagResponse)).tag

    const sameSlug = await app.request(
      `/api/tags/${tag.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name: '公网访问', slug: 'public' }),
        headers,
      },
      env,
    )
    expect(sameSlug.status).toBe(200)

    const renamed = await app.request(
      `/api/tags/${tag.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name: '公网访问', slug: 'Public Web' }),
        headers,
      },
      env,
    )
    expect(renamed.status).toBe(200)
    const renamedBody = await json<{ tag: { slug: string } }>(renamed)
    expect(renamedBody.tag.slug).toBe('public-web')
  })

  it('reports explicit category slug conflicts clearly without changing data', async () => {
    const env = createMockEnv()

    const first = await createCategory(env, { name: '媒体', slug: 'media' })
    expect(first.status).toBe(201)
    const firstCategory = (await json<{ category: { id: string } }>(first)).category

    const conflictCreate = await createCategory(env, { name: '另一分类', slug: 'Media' })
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

    const second = await createCategory(env, { name: '基础设施', slug: 'infra' })
    expect(second.status).toBe(201)
    const secondCategory = (await json<{ category: { id: string } }>(second)).category

    const conflictUpdate = await app.request(
      `/api/categories/${secondCategory.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name: '基础设施', slug: 'media' }),
        headers,
      },
      env,
    )
    expect(conflictUpdate.status).toBe(409)
    await expect(conflictUpdate.json()).resolves.toMatchObject({
      error: {
        code: 'slug_conflict',
        message: '分类 Slug 已存在：media，请换一个。',
      },
    })

    const categories = await app.request('/api/categories', {}, env)
    await expect(categories.json()).resolves.toMatchObject({
      categories: [
        { id: secondCategory.id, slug: 'infra' },
        { id: firstCategory.id, slug: 'media' },
      ],
    })
  })

  it('reports explicit tag slug conflicts clearly without changing data', async () => {
    const env = createMockEnv()

    const first = await createTag(env, { name: '媒体', slug: 'media' })
    expect(first.status).toBe(201)

    const conflictCreate = await createTag(env, { name: '媒体二', slug: 'media' })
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

    const second = await createTag(env, { name: '照片', slug: 'photos' })
    const secondTag = (await json<{ tag: { id: string } }>(second)).tag
    const conflictUpdate = await app.request(
      `/api/tags/${secondTag.id}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ name: '照片', slug: 'media' }),
        headers,
      },
      env,
    )
    expect(conflictUpdate.status).toBe(409)
    await expect(conflictUpdate.json()).resolves.toMatchObject({
      error: {
        code: 'slug_conflict',
        message: '标签 Slug 已存在：media，请换一个。',
      },
    })

    const tags = await app.request('/api/tags', {}, env)
    await expect(tags.json()).resolves.toMatchObject({
      tags: [
        { name: '媒体', slug: 'media' },
        { name: '照片', slug: 'photos' },
      ],
    })
  })
})
