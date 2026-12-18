# Design

## Approach

The garbage collector is an operator-invoked Node script under `apps/worker/scripts/`. It does not import Worker runtime code or change runtime behavior. It reuses `apps/worker/wrangler.jsonc` as the source of truth for bindings, the workspace Wrangler CLI for read-only remote D1 queries, and the same Cloudflare REST endpoints used by the existing preview cleanup script for R2 listing and deletion.

Wrangler 4.173.1 exposes `r2 object get/put/delete` but no `r2 object list`, so R2 listing uses `GET /accounts/{account_id}/r2/buckets/{bucket_name}/objects` with `prefix`, `per_page=1000`, and cursor pagination. Deletion reuses the project's existing `DELETE /accounts/{account_id}/r2/buckets/{bucket_name}/objects` JSON key list call, sending exactly one key per request.

## Binding and namespace resolution

The script parses the selected Wrangler JSONC configuration itself (comments and trailing commas are supported) instead of duplicating bucket names in code.

- `--config <path>` selects the config file; the default is `apps/worker/wrangler.jsonc` resolved from the script location.
- `--env <name>` selects a named environment such as `production`; bindings are read from that environment's `d1_databases` and `r2_buckets` entries and must include exactly one `DB` binding and one `ICONS` binding with `database_name` and `bucket_name`.
- Without `--env`, top-level bindings are used, matching the default development configuration.

The storage namespace mirrors `requireIconBucket` in `apps/worker/src/lib/icon-storage.ts`:

- If the selected config section has `vars.PREVIEW_PR_NUMBER`, it must match `^[1-9][0-9]*$` and the physical prefix is `pr-<number>/icons/sha256/`.
- Otherwise the prefix is `icons/sha256/`.
- A config with `PREVIEW_PR_NUMBER` is rejected if its bucket is the same as the configuration's production `ICONS` bucket, and the `production` environment is rejected if it contains `PREVIEW_PR_NUMBER`.
- No CLI option can supply an arbitrary prefix, bucket, or database name.

The physical key is the namespace prefix plus the logical key. D1 stores logical keys (`icons/sha256/<hash>.<ext>`) for both development and preview deployments.

## Managed key validation

Only keys matching `^icons/sha256/[a-f0-9]{64}\.(png|jpg|webp|gif|ico)$` after removing the namespace prefix are in scope. This matches `parseManagedIconKey` in `packages/shared/src/service-icons.ts`. Keys returned inside the requested R2 prefix that do not match this shape are reported as ignored and never become deletion candidates. A key returned outside the requested prefix aborts the run.

## D1 reference proof

References are loaded with paginated read-only SQL through `wrangler d1 execute <DB> --remote --json --command <SELECT> --config <config> [--env <env>]`:

- Items are read in deterministically ordered pages (`ORDER BY id LIMIT <pageSize> OFFSET <offset>`) without filtering on status, so active, hidden, and archived items all protect their icons. Duplicate or malformed ids across pages abort the run. Multiple items referencing the same key are naturally covered by a set.
- Any item with `icon_type = 'r2'` must have a valid managed logical key. A malformed managed reference aborts the run because a safe reference set cannot be proven.
- Category icon values that happen to equal a managed key are included conservatively even though categories normally store text or emoji icons.
- Any query failure, non-zero Wrangler exit, unreadable JSON, failed result entry, unexpected row shape, or page anomaly aborts the run before any deletion.

Before each candidate is deleted, the script runs a single read-only count query against `items` and `categories` for that exact logical key (the key is validated and contains no SQL metacharacters). If the query fails or returns an unexpected shape, the run stops. If the count is non-zero, the object is kept and reported as referenced on recheck.

## Classification and safety guards

For each listed in-scope object:

1. If its logical key is in the D1 reference set, it is protected.
2. Otherwise, if its upload timestamp is missing or invalid, it is skipped.
3. If the timestamp is in the future, it is skipped.
4. If it is younger than the grace period (default 24 hours), it is skipped.
5. Remaining unreferenced objects become deletion candidates.

The grace period protects recently uploaded assets that have not yet been attached to a saved item. `--grace-hours` accepts non-negative finite numbers; zero disables this protection and is discouraged.

R2 pagination stops when `is_truncated` is false. A truncated page without a cursor, a repeated cursor, duplicate keys across pages, or a page exceeding the safety page cap aborts the run. An R2 list, D1, network, or delete failure stops the run immediately; already deleted keys are reported in the error where available, and rerunning preview after the failure is safe because the operation is idempotent.

## Confirmation and modes

Preview is the default and makes only read requests (D1 SELECT and R2 list). Deletion requires both `--delete` and `--confirm <bucket>/<namespacePrefix>icons/sha256/` exactly matching the resolved target, for example `dockmark-icons-production/icons/sha256/` or `dockmark-icons-preview/pr-33/icons/sha256/`. A mismatch fails with a usage error before any D1 or R2 request is made.

In delete mode candidates are processed one at a time: recheck D1, then delete exactly one key through the REST key-list endpoint. Success requires HTTP 2xx and `success: true`.

## Risks and limitations

- R2 deletion is permanent; there is no backup or undo.
- D1 and R2 are not updated transactionally. The recheck narrows the race window but does not eliminate it; operators must stop all writes (mutations, imports, uploads, discovery, deployments) for the entire preview-to-delete period.
- The tool relies on R2 object upload timestamps and on content-addressed immutability; clock skew can affect grace-period decisions.
- The tool does not clear KV or browser caches; cached clients may briefly request deleted assets.
- Live Cloudflare API behavior is not exercised by unit tests; tests use injected fakes and do not perform remote operations.
