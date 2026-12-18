import { describe, expect, it } from 'vitest'

import app from '../src/index'
import { createMockEnv } from './mock-env'

describe('navigation API unit checks', () => {
  it('rejects items without exactly one primary endpoint', async () => {
    const response = await app.request(
      '/api/items',
      {
        method: 'POST',
        body: JSON.stringify({
          name: 'Broken',
          endpoints: [
            {
              label: 'Public',
              url: 'https://broken.example.com',
              kind: 'public',
            },
          ],
        }),
        headers: { 'content-type': 'application/json' },
      },
      createMockEnv(),
    )

    expect(response.status).toBe(400)
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: 'validation_failed',
        message: expect.stringContaining('exactly one endpoint must be primary'),
        fields: {
          body: ['exactly one endpoint must be primary'],
        },
      },
    })
  })

  it('rolls back navigation mutations when cache version invalidation fails', async () => {
    const env = createMockEnv()
    env.__testStore.failNextNavCacheVersionIncrement = true

    const response = await app.request(
      '/api/categories',
      {
        method: 'POST',
        body: JSON.stringify({ name: 'Rollback' }),
        headers: { 'content-type': 'application/json' },
      },
      env,
    )

    expect(response.status).toBe(500)
    await expect(response.json()).resolves.toMatchObject({
      error: {
        code: 'internal_error',
        message: 'Internal Server Error',
      },
    })
    expect(env.__testStore.categories).toHaveLength(0)

    const categories = await app.request('/api/categories', {}, env)
    await expect(categories.json()).resolves.toMatchObject({
      categories: [],
    })
  })

  it('returns structured JSON errors for invalid JSON and missing API routes', async () => {
    const invalidJson = await app.request(
      '/api/tags',
      {
        method: 'POST',
        body: '{',
        headers: { 'content-type': 'application/json' },
      },
      createMockEnv(),
    )

    expect(invalidJson.status).toBe(400)
    await expect(invalidJson.json()).resolves.toMatchObject({
      error: {
        code: 'invalid_json',
        message: 'Request body must be valid JSON',
      },
    })

    const missing = await app.request('/api/missing', {}, createMockEnv())
    expect(missing.status).toBe(404)
    await expect(missing.json()).resolves.toMatchObject({
      error: {
        code: 'not_found',
        message: 'Not found',
      },
    })
  })
})
