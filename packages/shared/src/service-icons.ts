import type { IconType, ValidationResult } from './navigation'

export const automaticIconLimits = {
  maxHtmlBytes: 512 * 1024,
  maxManifestBytes: 512 * 1024,
  maxIconBytes: 1024 * 1024,
  maxCandidates: 8,
  maxRedirects: 3,
  timeoutMs: 5000,
  overallTimeoutMs: 12_000,
  iconFetchConcurrency: 2,
  maxSourceUrlLength: 2048,
} as const

export const managedIconMimeTypes = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'image/x-icon',
  'image/vnd.microsoft.icon',
] as const

export const conventionalIconPaths = [
  '/favicon.ico',
  '/favicon.png',
  '/favicon.svg',
  '/apple-touch-icon.png',
] as const

export type ManagedIconMimeType = (typeof managedIconMimeTypes)[number]
export const iconCandidateSources = [
  'html-icon',
  'apple-touch-icon',
  'manifest',
  'conventional',
] as const
export type IconCandidateSource = (typeof iconCandidateSources)[number]

export type IconCandidate = {
  url: string
  source: IconCandidateSource
  mimeType?: string
  size?: number
}

export type IconFetchRequest = {
  url: string
  direct?: boolean
}

export type ManagedIconDiscoveryResult = {
  kind: 'managed'
  iconType: Extract<IconType, 'r2'>
  icon: string
  assetUrl: string
  sourceUrl: string
  mimeType: ManagedIconMimeType
  byteLength: number
  width?: number
  height?: number
}

export type ExternalIconDiscoveryResult = {
  kind: 'external'
  iconType: Extract<IconType, 'url'>
  icon: string
  sourceUrl: string
  mimeType?: string
  width?: number
  height?: number
}

export type IconDiscoveryResult = ManagedIconDiscoveryResult | ExternalIconDiscoveryResult

export type ManagedIconUploadMetadata = {
  sourceUrl: string
}

const managedIconExtensions: Record<ManagedIconMimeType, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/x-icon': 'ico',
  'image/vnd.microsoft.icon': 'ico',
}

const sourcePriority: Record<IconCandidateSource, number> = {
  'html-icon': 4,
  'apple-touch-icon': 3,
  manifest: 2,
  conventional: 1,
}

export function isManagedIconMimeType(value: string): value is ManagedIconMimeType {
  return managedIconMimeTypes.includes(value.toLowerCase() as ManagedIconMimeType)
}

export function managedIconExtensionForMimeType(mimeType: ManagedIconMimeType): string {
  return managedIconExtensions[mimeType]
}

export function managedIconKey(hash: string, mimeType: ManagedIconMimeType): string {
  return `icons/sha256/${hash}.${managedIconExtensionForMimeType(mimeType)}`
}

export function parseManagedIconKey(value: string): { hash: string; extension: string } | null {
  const match = /^icons\/sha256\/([a-f0-9]{64})\.(png|jpg|webp|gif|ico)$/.exec(value)

  if (!match) {
    return null
  }

  return { hash: match[1] ?? '', extension: match[2] ?? '' }
}

export function rankIconCandidates(candidates: IconCandidate[]): IconCandidate[] {
  const unique = new Map<string, IconCandidate>()

  for (const candidate of candidates) {
    if (!unique.has(candidate.url)) {
      unique.set(candidate.url, candidate)
    }
  }

  return [...unique.values()]
    .sort(
      (left, right) =>
        candidateScore(right) - candidateScore(left) || left.url.localeCompare(right.url),
    )
    .slice(0, automaticIconLimits.maxCandidates)
}

function candidateScore(candidate: IconCandidate): number {
  const normalizedMime = candidate.mimeType?.toLowerCase() ?? ''
  const vectorBonus =
    normalizedMime === 'image/svg+xml' || candidate.url.toLowerCase().endsWith('.svg') ? 500 : 0
  const size = Math.max(0, Math.min(candidate.size ?? 0, 512))
  return sourcePriority[candidate.source] * 10_000 + vectorBonus + size
}

export function validateIconFetchRequest(input: unknown): ValidationResult<IconFetchRequest> {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return { ok: false, errors: ['body must be an object'] }
  }

  if (Object.keys(input).some((key) => key !== 'url' && key !== 'direct'))
    return { ok: false, errors: ['unexpected icon request fields'] }
  const url = (input as Record<string, unknown>).url

  if (typeof url !== 'string' || url.trim().length === 0) {
    return { ok: false, errors: ['url is required'] }
  }

  const normalized = url.trim()

  if (normalized.length > automaticIconLimits.maxSourceUrlLength) {
    return {
      ok: false,
      errors: [`url must be at most ${automaticIconLimits.maxSourceUrlLength} characters`],
    }
  }

  try {
    const parsed = new URL(normalized)
    if (parsed.username || parsed.password)
      return { ok: false, errors: ['图标地址不能包含用户名或密码'] }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, errors: ['url must use http or https'] }
    }
  } catch {
    return { ok: false, errors: ['url must be a valid URL'] }
  }

  const direct = (input as Record<string, unknown>).direct
  if (direct !== undefined && typeof direct !== 'boolean') {
    return { ok: false, errors: ['direct must be a boolean'] }
  }
  return { ok: true, value: { url: normalized, ...(direct ? { direct } : {}) } }
}

export type IconDiscoveryResponse = { candidate: IconDiscoveryResult }

export function largestDeclaredSize(value: string | undefined): number | undefined {
  if (!value) return undefined

  let largest = 0
  for (const token of value.toLowerCase().split(/\s+/)) {
    const match = /^(\d+)x(\d+)$/.exec(token)
    if (!match) continue
    largest = Math.max(largest, Number(match[1]), Number(match[2]))
  }

  return largest || undefined
}

export function discoverManifestCandidates(manifest: unknown, manifestUrl: URL): IconCandidate[] {
  if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest)) {
    return []
  }

  const icons = (manifest as Record<string, unknown>).icons
  if (!Array.isArray(icons)) return []

  const candidates: IconCandidate[] = []
  for (const icon of icons) {
    if (typeof icon !== 'object' || icon === null || Array.isArray(icon)) continue
    const record = icon as Record<string, unknown>
    if (typeof record.src !== 'string' || !record.src.trim()) continue

    try {
      candidates.push({
        url: new URL(record.src, manifestUrl).toString(),
        source: 'manifest',
        mimeType: typeof record.type === 'string' ? record.type : undefined,
        size: largestDeclaredSize(typeof record.sizes === 'string' ? record.sizes : undefined),
      })
    } catch {
      // Ignore malformed manifest candidates.
    }
  }

  return candidates
}

export function conventionalCandidates(pageUrl: URL): IconCandidate[] {
  return conventionalIconPaths.map((path) => ({
    url: new URL(path, pageUrl.origin).toString(),
    source: 'conventional' as const,
  }))
}
