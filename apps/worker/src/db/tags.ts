import {
  createId,
  resolveCreateSlug,
  resolveUpdateSlug,
  type SlugResolution,
  type Tag,
  type TagInput,
} from '@dockmark/shared'

import { isSlugUniqueConstraintError, slugConflictError } from '../lib/errors'
import { mapTag, type TagRow } from './rows'

export async function listTags(db: D1Database): Promise<Tag[]> {
  const result = await db
    .prepare('SELECT * FROM tags ORDER BY name COLLATE NOCASE ASC')
    .all<TagRow>()
  return result.results.map(mapTag)
}

export async function getTag(db: D1Database, id: string): Promise<Tag | null> {
  const row = await db.prepare('SELECT * FROM tags WHERE id = ?').bind(id).first<TagRow>()
  return row ? mapTag(row) : null
}

export async function listTagSlugs(db: D1Database, excludeId?: string): Promise<string[]> {
  const tags = await listTags(db)
  return tags.filter((tag) => tag.id !== excludeId).map((tag) => tag.slug)
}

export async function resolveTagCreateSlug(
  db: D1Database,
  input: TagInput,
): Promise<SlugResolution> {
  return resolveCreateSlug({
    name: input.name,
    slug: input.slug,
    kind: 'tag',
    takenSlugs: await listTagSlugs(db),
  })
}

export async function resolveTagUpdateSlug(
  db: D1Database,
  existing: Tag,
  input: TagInput,
): Promise<SlugResolution> {
  return resolveUpdateSlug({
    name: input.name,
    slug: input.slug,
    kind: 'tag',
    currentSlug: existing.slug,
    otherSlugs: await listTagSlugs(db, existing.id),
  })
}

export async function createTag(db: D1Database, input: TagInput): Promise<Tag> {
  const id = createId('tag')
  const resolution = await resolveTagCreateSlug(db, input)

  if (!resolution.ok) {
    throw slugConflictError('tag', resolution.slug)
  }

  try {
    await db.batch([createTagStatement(db, id, input, resolution.slug)])
  } catch (error) {
    if (isSlugUniqueConstraintError(error, 'tag')) {
      throw slugConflictError('tag', resolution.slug)
    }
    throw error
  }

  const tag = await getTag(db, id)

  if (!tag) {
    throw new Error('Created tag could not be loaded')
  }

  return tag
}

export function createTagStatement(
  db: D1Database,
  id: string,
  input: TagInput,
  slug: string,
): D1PreparedStatement {
  return db.prepare('INSERT INTO tags (id, name, slug) VALUES (?, ?, ?)').bind(id, input.name, slug)
}

export async function updateTag(db: D1Database, id: string, input: TagInput): Promise<Tag | null> {
  const existing = await getTag(db, id)

  if (!existing) {
    return null
  }

  const resolution = await resolveTagUpdateSlug(db, existing, input)

  if (!resolution.ok) {
    throw slugConflictError('tag', resolution.slug)
  }

  try {
    const result = await updateTagStatement(db, id, input, resolution.slug).run()

    if (result.meta.changes === 0) {
      return null
    }
  } catch (error) {
    if (isSlugUniqueConstraintError(error, 'tag')) {
      throw slugConflictError('tag', resolution.slug)
    }
    throw error
  }

  return getTag(db, id)
}

export function updateTagStatement(
  db: D1Database,
  id: string,
  input: TagInput,
  slug: string,
): D1PreparedStatement {
  return db.prepare('UPDATE tags SET name = ?, slug = ? WHERE id = ?').bind(input.name, slug, id)
}

export async function deleteTag(db: D1Database, id: string): Promise<boolean> {
  const result = await deleteTagStatement(db, id).run()
  return result.meta.changes > 0
}

export function deleteTagStatement(db: D1Database, id: string): D1PreparedStatement {
  return db.prepare('DELETE FROM tags WHERE id = ?').bind(id)
}
