import {
  createId,
  resolveCreateSlug,
  resolveUpdateSlug,
  type Category,
  type CategoryInput,
  type SlugResolution,
} from '@dockmark/shared'

import { isSlugUniqueConstraintError, slugConflictError } from '../lib/errors'
import { mapCategory, type CategoryRow } from './rows'

export async function listCategories(db: D1Database): Promise<Category[]> {
  const result = await db
    .prepare('SELECT * FROM categories ORDER BY sort_order ASC, name COLLATE NOCASE ASC')
    .all<CategoryRow>()

  return result.results.map(mapCategory)
}

export async function getCategory(db: D1Database, id: string): Promise<Category | null> {
  const row = await db
    .prepare('SELECT * FROM categories WHERE id = ?')
    .bind(id)
    .first<CategoryRow>()
  return row ? mapCategory(row) : null
}

export async function listCategorySlugs(db: D1Database, excludeId?: string): Promise<string[]> {
  const categories = await listCategories(db)
  return categories.filter((category) => category.id !== excludeId).map((category) => category.slug)
}

export async function resolveCategoryCreateSlug(
  db: D1Database,
  input: CategoryInput,
): Promise<SlugResolution> {
  return resolveCreateSlug({
    name: input.name,
    slug: input.slug,
    kind: 'category',
    takenSlugs: await listCategorySlugs(db),
  })
}

export async function resolveCategoryUpdateSlug(
  db: D1Database,
  existing: Category,
  input: CategoryInput,
): Promise<SlugResolution> {
  return resolveUpdateSlug({
    name: input.name,
    slug: input.slug,
    kind: 'category',
    currentSlug: existing.slug,
    otherSlugs: await listCategorySlugs(db, existing.id),
  })
}

export async function createCategory(db: D1Database, input: CategoryInput): Promise<Category> {
  const id = createId('cat')
  const resolution = await resolveCategoryCreateSlug(db, input)

  if (!resolution.ok) {
    throw slugConflictError('category', resolution.slug)
  }

  try {
    await db.batch([createCategoryStatement(db, id, input, resolution.slug)])
  } catch (error) {
    if (isSlugUniqueConstraintError(error, 'category')) {
      throw slugConflictError('category', resolution.slug)
    }
    throw error
  }

  const category = await getCategory(db, id)

  if (!category) {
    throw new Error('Created category could not be loaded')
  }

  return category
}

export function createCategoryStatement(
  db: D1Database,
  id: string,
  input: CategoryInput,
  slug: string,
): D1PreparedStatement {
  return db
    .prepare(
      `INSERT INTO categories (id, name, slug, icon, color, sort_order)
       VALUES (?, ?, ?, ?, ?, ?)`,
    )
    .bind(id, input.name, slug, input.icon ?? null, input.color ?? null, input.sortOrder ?? 0)
}

export async function updateCategory(
  db: D1Database,
  id: string,
  input: CategoryInput,
): Promise<Category | null> {
  const existing = await getCategory(db, id)

  if (!existing) {
    return null
  }

  const resolution = await resolveCategoryUpdateSlug(db, existing, input)

  if (!resolution.ok) {
    throw slugConflictError('category', resolution.slug)
  }

  try {
    const result = await updateCategoryStatement(db, id, input, resolution.slug).run()

    if (result.meta.changes === 0) {
      return null
    }
  } catch (error) {
    if (isSlugUniqueConstraintError(error, 'category')) {
      throw slugConflictError('category', resolution.slug)
    }
    throw error
  }

  return getCategory(db, id)
}

export function updateCategoryStatement(
  db: D1Database,
  id: string,
  input: CategoryInput,
  slug: string,
): D1PreparedStatement {
  return db
    .prepare(
      `UPDATE categories
       SET name = ?, slug = ?, icon = ?, color = ?, sort_order = ?, updated_at = CURRENT_TIMESTAMP
       WHERE id = ?`,
    )
    .bind(input.name, slug, input.icon ?? null, input.color ?? null, input.sortOrder ?? 0, id)
}

export async function deleteCategory(db: D1Database, id: string): Promise<boolean> {
  const result = await deleteCategoryStatement(db, id).run()
  return result.meta.changes > 0
}

export function deleteCategoryStatement(db: D1Database, id: string): D1PreparedStatement {
  return db.prepare('DELETE FROM categories WHERE id = ?').bind(id)
}
