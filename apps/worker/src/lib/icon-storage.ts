import { apiError } from './errors'

export type IconBindings = {
  ICONS?: R2Bucket
  PREVIEW_PR_NUMBER?: string
}

export function requireIconBucket({ ICONS: bucket, PREVIEW_PR_NUMBER: pr }: IconBindings) {
  if (!bucket) throw apiError(500, 'config_error', 'Managed icon storage is not configured')
  if (pr !== undefined && !/^[1-9][0-9]*$/.test(pr)) {
    throw apiError(500, 'config_error', 'Invalid preview PR number')
  }
  const prefix = pr === undefined ? '' : `pr-${pr}/`
  return {
    head: (key: string) => bucket.head(prefix + key),
    get: (key: string) => bucket.get(prefix + key),
    put: (key: string, bytes: Uint8Array, options: R2PutOptions) =>
      bucket.put(prefix + key, bytes, options),
  }
}

export type IconBucket = ReturnType<typeof requireIconBucket>
