// Only the base branch's trusted workflow runs this with Cloudflare credentials.
export async function cleanupPreviewIcons(env, request = fetch) {
  const { PREVIEW_PR_NUMBER: pr, CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = env
  if (!/^[1-9][0-9]*$/.test(pr) || !/^[a-f0-9]{32}$/i.test(account) || !token) {
    throw new Error('Invalid PR number or missing Cloudflare configuration')
  }
  const prefix = `pr-${pr}/`
  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${account}/r2/buckets/dockmark-icons-preview/objects`

  async function call(url, method, keys) {
    const response = await request(url, {
      method,
      redirect: 'error',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(keys),
      signal: AbortSignal.timeout(30000),
    })
    const data = await response.json()
    if (!response.ok || data.success !== true) {
      throw new Error(
        `Preview R2 ${method} failed (HTTP ${response.status}, code ${data.errors?.[0]?.code ?? 'unknown'})`,
      )
    }
    return data.result
  }

  // Always reread the first page after deletion. No cursor survives a mutation.
  let removed = 0
  let previous
  while (true) {
    const objects = await call(
      endpoint + '?' + new URLSearchParams({ prefix, per_page: '1000' }),
      'GET',
    )
    if (!Array.isArray(objects) || objects.some((obj) => !obj?.key?.startsWith(prefix))) {
      throw new Error('Unexpected object outside preview prefix')
    }
    if (!objects.length) return removed
    const keys = objects.map((obj) => obj.key)
    if (keys[0] === previous) throw new Error('Preview cleanup made no progress')
    previous = keys[0]
    await call(endpoint, 'DELETE', keys)
    removed += keys.length
  }
}

if (import.meta.main) {
  console.log('Deleted preview R2 objects:', await cleanupPreviewIcons(process.env))
}
