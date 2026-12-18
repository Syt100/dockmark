# Proposal

## Why

Dockmark's default full backup embeds every referenced managed icon in a schema-v2 JSON document. When managed icons exceed the export capacity limits (too many assets, too many total icon bytes, too large an encoded document, or a missing managed icon), the user cannot download any backup of their service navigation records. Users need an explicit, recoverable fallback that exports navigation records without managed icons, while keeping the default full backup behavior unchanged.

## What Changes

- Keep the default `GET /api/import-export/export` full export behavior unchanged, including schema-v2 managed icon assets and explicit validation errors when managed icons exceed limits.
- Add an explicit records-only export mode through `GET /api/import-export/export?includeAssets=false` that returns all navigation records, endpoints, tags, and tag relationships without managed icon assets.
- Strip managed icon references from records-only exports: services with `iconType=r2` fall back to `iconType=favicon` with no stored icon value, so the export passes existing import preflight and restore without broken managed icon references.
- Reject records-only exports with an actionable validation error when the records themselves exceed import payload or record-count limits. Never truncate records, endpoints, tags, or relationships to fit.
- Reject unsupported `includeAssets` query values with a validation error.
- Show capacity limits and over-limit guidance in the Web import/export view, and add a separate records-only export action clearly labeled as excluding managed icons.
- Add Worker recovery tests and Web UI tests covering the default full export, records-only export and restore, over-limit errors, and the export UI.

## Non-Goals

- Changing the import API, import preview validation rules, or supported import schema versions.
- Automatic selection between full and records-only exports, or silently omitting managed icons from the default full export.
- Adding R2, scheduled backups, backup retention, encryption, or incremental backups.
- Changing managed icon storage, content-addressed keys, or asset delivery.
- Importing browser `bookmarks.html` or implementing browser extension sync.
