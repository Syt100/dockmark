# Proposal

## Why

Dockmark allows Chinese category and tag names, but the current slug generation only keeps `[a-z0-9]` characters. A pure Chinese or symbol-only name therefore produces an empty slug, so the first such record is stored with a blank slug and the next one fails on the unique constraint. Automatic slug collisions also produce a generic `Resource already exists` error, while editing a record without touching its slug recalculates the slug from the new name and silently changes an existing identifier.

## What Changes

- Add shared pure helpers that normalize slug values, resolve automatic creation slugs, and resolve update slugs.
- Fall back to a deterministic `category-<hash>` or `tag-<hash>` slug when a name contains no ASCII letters or digits (for example pure Chinese or symbol-only names).
- Append a unique numeric suffix (`-2`, `-3`, and so on, skipping occupied suffixes) when an automatically generated slug collides with an existing record.
- Keep an existing category or tag slug stable on update when no explicit slug is submitted, even when the name changes.
- Normalize an explicitly submitted slug and reject it with a clear `409 slug_conflict` error when it conflicts with another record instead of appending an automatic suffix.
- Surface the explicit slug conflict message clearly in the Web error localization.
- Add shared and Worker regression tests for Chinese/symbol fallback, collision suffixes, stable edit slugs, and explicit conflict reporting.

## Non-Goals

- Pinyin transliteration, translation, or third-party slug libraries.
- Rewriting or migrating already stored category/tag slugs.
- Changing import/export schema, conflict detection, or the uniqueness rules of the `categories` and `tags` tables.
- Changing how categories or tags are displayed, searched, or routed in the Web UI.
