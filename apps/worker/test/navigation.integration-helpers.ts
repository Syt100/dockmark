import { applyD1Migrations, SELF, env } from 'cloudflare:test'
import type { D1Migration } from '@cloudflare/vitest-plugin'

const setupBody = {
  setupToken: 'setup-secret',
  email: 'owner@example.com',
  password: 'correct horse battery staple',
}

export async function resetIntegrationDb(migrations: D1Migration[]): Promise<void> {
  await applyD1Migrations(env.DB, migrations)
  await clearKv()
  await env.DB.batch([
    env.DB.prepare('DELETE FROM item_tags'),
    env.DB.prepare('DELETE FROM endpoints'),
    env.DB.prepare('DELETE FROM items'),
    env.DB.prepare('DELETE FROM tags'),
    env.DB.prepare('DELETE FROM categories'),
    env.DB.prepare('DELETE FROM auth_sessions'),
    env.DB.prepare('DELETE FROM auth_users'),
    env.DB.prepare("DELETE FROM app_metadata WHERE key <> 'schema_version'"),
  ])
}

async function clearKv(): Promise<void> {
  let cursor: string | undefined

  do {
    const result = await env.KV.list(cursor ? { cursor } : undefined)
    await Promise.all(result.keys.map((key) => env.KV.delete(key.name)))
    cursor = result.list_complete ? undefined : result.cursor
  } while (cursor)
}

export async function setupIntegrationSession(): Promise<string> {
  const response = await SELF.fetch('https://dockmark.test/api/auth/setup', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(setupBody),
  })
  const cookie = response.headers.get('set-cookie')?.split(';')[0]

  if (!cookie) {
    throw new Error('Expected setup to issue a session cookie')
  }

  return cookie
}

export async function apiRequest(
  cookie: string | null,
  path: string,
  init: { method?: string; body?: unknown } = {},
): Promise<Response> {
  const headers: Record<string, string> = {}

  if (cookie) {
    headers.cookie = cookie
  }

  if (init.body !== undefined) {
    headers['content-type'] = 'application/json'
  }

  return SELF.fetch(`https://dockmark.test${path}`, {
    method: init.method ?? 'GET',
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  })
}

export async function createCategory(
  cookie: string,
  body: Record<string, unknown>,
): Promise<Response> {
  return apiRequest(cookie, '/api/categories', { method: 'POST', body })
}

export async function createTag(cookie: string, body: Record<string, unknown>): Promise<Response> {
  return apiRequest(cookie, '/api/tags', { method: 'POST', body })
}

export async function readJson<T>(response: Response): Promise<T> {
  return response.json() as Promise<T>
}
