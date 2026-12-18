# Design

## Export modes

`GET /api/import-export/export` keeps its default full-backup behavior. The optional query parameter `includeAssets=false` selects records-only export; `includeAssets=true` and an omitted parameter both select the default full export. Any other value is rejected with `400 validation_failed` (`includeAssets must be true or false`).

The default full export continues to produce schema v1 when no service uses managed icons and schema v2 with deduplicated embedded assets when managed icons are referenced. Existing full-export limit and missing-asset errors are unchanged.

## Records-only export

Records-only export builds the same base record document as a full export, then strips managed icon references before validation:

- A service with `iconType=r2` keeps its identity, name, metadata, category, endpoints, tag relationships, timestamps, and ordering.
- Its `icon` becomes `null` and its `iconType` becomes `favicon`. The `favicon` mode derives from the service's primary endpoint after restore, so no instance-local R2 key is restored and no managed icon is silently claimed to be portable.
- Other icon modes (`emoji`, `url`, `favicon`, `simple-icons`) are preserved unchanged.

The resulting document has `schemaVersion: 1`, no `assets` collection, and no `iconType=r2` items. It is validated with the same shared import/portable export validation used by import preview and with the existing import payload and record-count limits before it is returned. Because it contains no schema-v2 managed asset references, the existing import preflight accepts and restores it through the normal additive, skip-conflicts, and replace-all flows, with fallback icons for previously managed-icon services.

Records-only export fails explicitly when the records alone exceed import limits (document size above `importLimits.maxJsonBytes` or category, tag, item, or endpoint counts above their limits). It never truncates or drops records to fit, and never returns a partial document. The API error message names the exceeded limit and explains that records are not truncated.

## Web UI

The import/export view displays the capacity limits derived from the shared limits: full backup encoded JSON size, managed asset count, and total managed asset bytes; records-only JSON size and category, tag, service, and endpoint counts. It states that over-limit exports return an explicit error and never truncate records or silently omit managed icons.

The export card provides two independent actions: the existing default `下载备份` action requests the full export, and a separate `导出纯记录（不含托管图标）` action requests `includeAssets=false` and downloads a distinctly named `dockmark-records-export-<date>.json` file. When an export fails with a validation error, the view shows the server's actionable message; for a full-export failure it also suggests using the records-only export option if managed icons caused the limit. Both actions are disabled while either export request is in progress.
