import { describe, expect, it } from 'vitest'

import {
  allocateUniqueSlug,
  fallbackSlug,
  normalizeSlug,
  resolveCreateSlug,
  resolveUpdateSlug,
} from './slugs'

describe('category and tag slug resolution', () => {
  it('normalizes ASCII names like slugify', () => {
    expect(normalizeSlug('Media Services', 'category')).toBe('media-services')
    expect(normalizeSlug('  Docker Compose  ', 'tag')).toBe('docker-compose')
  })

  it('falls back deterministically for pure Chinese names', () => {
    const category = normalizeSlug('媒体', 'category')
    const tag = normalizeSlug('媒体', 'tag')

    expect(category).toMatch(/^category-[0-9a-f]{8}$/)
    expect(tag).toMatch(/^tag-[0-9a-f]{8}$/)
    expect(normalizeSlug('媒体', 'category')).toBe(category)
    expect(normalizeSlug(' 媒体 ', 'category')).toBe(category)
    expect(normalizeSlug('开发工具', 'category')).not.toBe(category)
    expect(fallbackSlug('媒体', 'category')).toBe(category)
  })

  it('falls back for symbol-only and empty-normalizing names', () => {
    expect(normalizeSlug('🚀✨', 'tag')).toMatch(/^tag-[0-9a-f]{8}$/)
    expect(normalizeSlug('!!!', 'category')).toMatch(/^category-[0-9a-f]{8}$/)
    expect(normalizeSlug('中文 mixed Name', 'tag')).toBe('mixed-name')
  })

  it('allocates the smallest free numeric suffix', () => {
    expect(allocateUniqueSlug('media', [])).toBe('media')
    expect(allocateUniqueSlug('media', ['media'])).toBe('media-2')
    expect(allocateUniqueSlug('media', ['media', 'media-2'])).toBe('media-3')
    expect(allocateUniqueSlug('media', ['media', 'media-3'])).toBe('media-2')
  })

  it('resolves automatic creation slugs with suffix collision handling', () => {
    const first = resolveCreateSlug({
      name: '媒体',
      kind: 'category',
      takenSlugs: [],
    })
    expect(first).toMatchObject({ ok: true, slug: expect.stringMatching(/^category-[0-9a-f]{8}$/) })

    const base = first.ok ? first.slug : ''
    const second = resolveCreateSlug({
      name: '媒体',
      kind: 'category',
      takenSlugs: [base],
    })
    expect(second).toEqual({ ok: true, slug: `${base}-2` })

    const ascii = resolveCreateSlug({
      name: 'Media',
      kind: 'tag',
      takenSlugs: ['media', 'media-2'],
    })
    expect(ascii).toEqual({ ok: true, slug: 'media-3' })
  })

  it('rejects explicit creation slug conflicts instead of suffixing', () => {
    expect(
      resolveCreateSlug({
        name: 'Media',
        slug: 'Media',
        kind: 'category',
        takenSlugs: ['media'],
      }),
    ).toEqual({ ok: false, slug: 'media', reason: 'conflict' })

    expect(
      resolveCreateSlug({
        name: 'Anything',
        slug: '媒体',
        kind: 'tag',
        takenSlugs: [normalizeSlug('媒体', 'tag')],
      }),
    ).toMatchObject({ ok: false, reason: 'conflict' })
  })

  it('keeps the current slug stable on update when slug is omitted', () => {
    expect(
      resolveUpdateSlug({
        name: '新名称',
        kind: 'category',
        currentSlug: 'media',
        otherSlugs: ['infra'],
      }),
    ).toEqual({ ok: true, slug: 'media' })

    expect(
      resolveUpdateSlug({
        name: '新名称',
        kind: 'category',
        currentSlug: 'media',
        otherSlugs: ['media'],
      }),
    ).toEqual({ ok: true, slug: 'media' })
  })

  it('accepts an explicit update slug when free and its own slug', () => {
    expect(
      resolveUpdateSlug({
        name: '媒体',
        slug: 'media-cn',
        kind: 'tag',
        currentSlug: 'media',
        otherSlugs: ['photos'],
      }),
    ).toEqual({ ok: true, slug: 'media-cn' })

    expect(
      resolveUpdateSlug({
        name: '媒体',
        slug: 'Media',
        kind: 'tag',
        currentSlug: 'media',
        otherSlugs: ['photos'],
      }),
    ).toEqual({ ok: true, slug: 'media' })
  })

  it('rejects explicit update slug conflicts with another record', () => {
    expect(
      resolveUpdateSlug({
        name: '媒体',
        slug: 'infra',
        kind: 'category',
        currentSlug: 'media',
        otherSlugs: ['infra'],
      }),
    ).toEqual({ ok: false, slug: 'infra', reason: 'conflict' })
  })

  it('falls back to automatic resolution for a legacy empty stored slug', () => {
    expect(
      resolveUpdateSlug({
        name: '媒体',
        kind: 'tag',
        currentSlug: '',
        otherSlugs: [],
      }),
    ).toMatchObject({ ok: true, slug: expect.stringMatching(/^tag-[0-9a-f]{8}$/) })
  })
})
