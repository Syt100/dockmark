import { slugify } from './navigation'

export const slugKinds = ['category', 'tag'] as const

export type SlugKind = (typeof slugKinds)[number]

export type SlugResolution =
  { ok: true; slug: string } | { ok: false; slug: string; reason: 'conflict' }

export type CreateSlugInput = {
  name: string
  slug?: string
  kind: SlugKind
  takenSlugs: Iterable<string>
}

export type UpdateSlugInput = {
  name: string
  slug?: string
  kind: SlugKind
  currentSlug: string
  otherSlugs: Iterable<string>
}

function fnv1aHash(value: string): string {
  let hash = 0x811c9dc5
  const bytes = new TextEncoder().encode(value)

  for (const byte of bytes) {
    hash ^= byte
    hash = Math.imul(hash, 0x01000193) >>> 0
  }

  return hash.toString(16).padStart(8, '0')
}

export function fallbackSlug(value: string, kind: SlugKind): string {
  return `${kind}-${fnv1aHash(value.trim())}`
}

export function normalizeSlug(value: string, kind: SlugKind): string {
  return slugify(value) || fallbackSlug(value, kind)
}

export function allocateUniqueSlug(base: string, takenSlugs: Iterable<string>): string {
  const taken = new Set(takenSlugs)

  if (!taken.has(base)) {
    return base
  }

  for (let suffix = 2; ; suffix += 1) {
    const candidate = `${base}-${suffix}`

    if (!taken.has(candidate)) {
      return candidate
    }
  }
}

export function resolveCreateSlug(input: CreateSlugInput): SlugResolution {
  if (input.slug !== undefined) {
    const slug = normalizeSlug(input.slug, input.kind)

    if (new Set(input.takenSlugs).has(slug)) {
      return { ok: false, slug, reason: 'conflict' }
    }

    return { ok: true, slug }
  }

  const base = normalizeSlug(input.name, input.kind)
  return { ok: true, slug: allocateUniqueSlug(base, input.takenSlugs) }
}

export function resolveUpdateSlug(input: UpdateSlugInput): SlugResolution {
  // Editors resubmit the stored value, including legacy mixed-case and Unicode slugs.
  if (input.currentSlug && input.slug === input.currentSlug) {
    return { ok: true, slug: input.currentSlug }
  }

  if (input.slug !== undefined) {
    const slug = normalizeSlug(input.slug, input.kind)

    if (new Set(input.otherSlugs).has(slug)) {
      return { ok: false, slug, reason: 'conflict' }
    }

    return { ok: true, slug }
  }

  if (input.currentSlug.trim() !== '') {
    return { ok: true, slug: input.currentSlug }
  }

  const base = normalizeSlug(input.name, input.kind)
  return { ok: true, slug: allocateUniqueSlug(base, input.otherSlugs) }
}
