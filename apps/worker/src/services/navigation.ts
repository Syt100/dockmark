import type { CategoryInput, ServiceItemInput, TagInput } from '@dockmark/shared'
import { createId } from '@dockmark/shared'

import {
  createCategoryStatement,
  deleteCategoryStatement,
  getCategory,
  resolveCategoryCreateSlug,
  resolveCategoryUpdateSlug,
  updateCategoryStatement,
} from '../db/categories'
import {
  createItemStatements,
  deleteItemStatement,
  getItem,
  updateItemStatements,
} from '../db/items'
import {
  createTagStatement,
  deleteTagStatement,
  getTag,
  resolveTagCreateSlug,
  resolveTagUpdateSlug,
  updateTagStatement,
} from '../db/tags'
import { navCacheVersionIncrementStatement } from '../lib/cache'
import { apiError, isSlugUniqueConstraintError, slugConflictError } from '../lib/errors'
import { requireIconBucket, type IconBindings } from '../lib/icon-storage'

const automaticSlugAttempts = 3

type Store = IconBindings & {
  DB: D1Database
}

async function ensureIconExists(store: Store, input: ServiceItemInput) {
  if (input.iconType !== 'r2') return
  if (!input.icon || !(await requireIconBucket(store).head(input.icon))) {
    throw apiError(400, 'validation_failed', '托管图标不存在，请重新获取图标')
  }
}

export async function createCategoryWithNavInvalidation(store: Store, input: CategoryInput) {
  const id = createId('cat')
  const attempts = input.slug === undefined ? automaticSlugAttempts : 1

  for (let attempt = 1; ; attempt += 1) {
    const resolution = await resolveCategoryCreateSlug(store.DB, input)

    if (!resolution.ok) {
      throw slugConflictError('category', resolution.slug)
    }

    try {
      await store.DB.batch([
        createCategoryStatement(store.DB, id, input, resolution.slug),
        navCacheVersionIncrementStatement(store.DB),
      ])
      break
    } catch (error) {
      if (!isSlugUniqueConstraintError(error, 'category')) {
        throw error
      }

      if (attempt >= attempts) {
        throw slugConflictError('category', resolution.slug)
      }
    }
  }

  const category = await getCategory(store.DB, id)

  if (!category) {
    throw new Error('Created category could not be loaded')
  }

  return category
}

export async function updateCategoryWithNavInvalidation(
  store: Store,
  id: string,
  input: CategoryInput,
) {
  const existing = await getCategory(store.DB, id)

  if (!existing) {
    return null
  }

  const resolution = await resolveCategoryUpdateSlug(store.DB, existing, input)

  if (!resolution.ok) {
    throw slugConflictError('category', resolution.slug)
  }

  try {
    await store.DB.batch([
      updateCategoryStatement(store.DB, id, input, resolution.slug),
      navCacheVersionIncrementStatement(store.DB),
    ])
  } catch (error) {
    if (isSlugUniqueConstraintError(error, 'category')) {
      throw slugConflictError('category', resolution.slug)
    }
    throw error
  }

  return getCategory(store.DB, id)
}

export async function deleteCategoryWithNavInvalidation(
  store: Store,
  id: string,
): Promise<boolean> {
  const existing = await getCategory(store.DB, id)

  if (!existing) {
    return false
  }

  await store.DB.batch([
    deleteCategoryStatement(store.DB, id),
    navCacheVersionIncrementStatement(store.DB),
  ])

  return true
}

export async function createTagWithNavInvalidation(store: Store, input: TagInput) {
  const id = createId('tag')
  const attempts = input.slug === undefined ? automaticSlugAttempts : 1

  for (let attempt = 1; ; attempt += 1) {
    const resolution = await resolveTagCreateSlug(store.DB, input)

    if (!resolution.ok) {
      throw slugConflictError('tag', resolution.slug)
    }

    try {
      await store.DB.batch([
        createTagStatement(store.DB, id, input, resolution.slug),
        navCacheVersionIncrementStatement(store.DB),
      ])
      break
    } catch (error) {
      if (!isSlugUniqueConstraintError(error, 'tag')) {
        throw error
      }

      if (attempt >= attempts) {
        throw slugConflictError('tag', resolution.slug)
      }
    }
  }

  const tag = await getTag(store.DB, id)

  if (!tag) {
    throw new Error('Created tag could not be loaded')
  }

  return tag
}

export async function updateTagWithNavInvalidation(store: Store, id: string, input: TagInput) {
  const existing = await getTag(store.DB, id)

  if (!existing) {
    return null
  }

  const resolution = await resolveTagUpdateSlug(store.DB, existing, input)

  if (!resolution.ok) {
    throw slugConflictError('tag', resolution.slug)
  }

  try {
    await store.DB.batch([
      updateTagStatement(store.DB, id, input, resolution.slug),
      navCacheVersionIncrementStatement(store.DB),
    ])
  } catch (error) {
    if (isSlugUniqueConstraintError(error, 'tag')) {
      throw slugConflictError('tag', resolution.slug)
    }
    throw error
  }

  return getTag(store.DB, id)
}

export async function deleteTagWithNavInvalidation(store: Store, id: string): Promise<boolean> {
  const existing = await getTag(store.DB, id)

  if (!existing) {
    return false
  }

  await store.DB.batch([
    deleteTagStatement(store.DB, id),
    navCacheVersionIncrementStatement(store.DB),
  ])

  return true
}

export async function createItemWithNavInvalidation(store: Store, input: ServiceItemInput) {
  await ensureIconExists(store, input)
  const id = createId('item')
  await store.DB.batch([
    ...createItemStatements(store.DB, id, input),
    navCacheVersionIncrementStatement(store.DB),
  ])
  const item = await getItem(store.DB, id)

  if (!item) {
    throw new Error('Created item could not be loaded')
  }

  return item
}

export async function updateItemWithNavInvalidation(
  store: Store,
  id: string,
  input: ServiceItemInput,
) {
  const existing = await getItem(store.DB, id)

  if (!existing) {
    return null
  }

  if (existing.iconType !== input.iconType || existing.icon !== input.icon)
    await ensureIconExists(store, input)
  await store.DB.batch([
    ...updateItemStatements(store.DB, id, input),
    navCacheVersionIncrementStatement(store.DB),
  ])

  return getItem(store.DB, id)
}

export async function deleteItemWithNavInvalidation(store: Store, id: string): Promise<boolean> {
  const existing = await getItem(store.DB, id)

  if (!existing) {
    return false
  }

  await store.DB.batch([
    deleteItemStatement(store.DB, id),
    navCacheVersionIncrementStatement(store.DB),
  ])

  return true
}
