# Design

## Slug model

Slug resolution is a pure shared function in `packages/shared` so the Worker and future clients share one deterministic rule. The existing `slugify(value)` remains the ASCII lowercase-hyphen normalizer; the new helpers layer fallback, collision handling, and explicit/automatic resolution on top of it.

### Normalization and fallback

`normalizeSlug(value, kind)` first applies `slugify(value)`. When the result is non-empty it is used as-is. When the result is empty (pure Chinese, pure symbols, or other non-ASCII text), it returns `<kind>-<hash>` where `kind` is `category` or `tag` and `<hash>` is an 8-character lowercase hexadecimal FNV-1a hash of the trimmed input value. The hash is deterministic across runtimes, so the same Chinese name always produces the same fallback slug and different names normally produce different slugs.

### Automatic creation

- With no explicit slug: build the base with `normalizeSlug(name, kind)`, then choose the first free candidate from `base`, `base-2`, `base-3`, and so on against existing slugs of the same table.
- With an explicit slug: normalize it and reject the request if it is already taken. Automatic collisions append a numeric suffix; explicit collisions never do.

### Updates

- With no explicit slug: keep the existing stored slug unchanged, even if the name changes. Only a legacy empty slug falls back to automatic resolution.
- With an explicit slug: normalize it and reject the request if another record in the same table already uses it. Submitting the record's own current slug is allowed.

## Worker behavior

Category and tag create/update services resolve the slug before building the D1 statement. Slug uniqueness remains enforced by the existing `UNIQUE` constraints as the final authority. If an automatically generated slug loses a race and D1 reports a slug unique-constraint error, creation retries with a freshly computed suffix a bounded number of times. A slug unique-constraint error for an explicit slug, or after retries, is converted to `409 slug_conflict`.

The explicit conflict response uses the existing structured error shape with code `slug_conflict`, a clear Chinese message such as `分类 Slug 已存在：media，请换一个。`, and a `fields.slug` entry. The generic `conflict` handling for other unique constraints (for example duplicate tag names) stays unchanged.

## Web presentation

`toChineseError` prefers the server message for `slug_conflict` so category and tag editors show the exact conflict instead of the generic conflict text.

## Compatibility

Existing stored slugs are not modified. Import/export keeps writing and validating its own slugs as before. No schema migration is required.
