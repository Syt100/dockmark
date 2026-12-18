# Proposal

## Why

Managed service icons are stored in private R2 under content-addressed keys shared by one or more services. Replacing an icon, deleting a service, importing data, or abandoning an upload can leave objects in R2 that no D1 record references. Phase 1.9 deliberately deferred garbage collection; removing unreferenced objects safely requires proving that an object is in the current namespace, has a valid managed key, is outside a grace period, and is still unreferenced in D1 immediately before deletion.

Operators need a manual offline tool for that cleanup instead of an automatic workflow or runtime delete path. The tool must default to a read-only preview, fail closed when D1 or R2 reads are unreliable, and require explicit confirmation tied to the exact bucket and namespace before deleting anything.

## What Changes

- Add an independent Worker ops script that inspects managed icon objects in R2 and compares them with D1 service and category icon references.
- Default to preview mode: listing, classification, and reporting never delete R2 objects.
- Require both an explicit `--delete` flag and a confirmation token matching the resolved bucket and namespace prefix before any deletion.
- Resolve the D1 and R2 bindings from the actual Wrangler configuration, including the production environment and preview configuration with `PREVIEW_PR_NUMBER`.
- Restrict consideration to the current namespace (`icons/sha256/` or `pr-<number>/icons/sha256/`) and valid managed keys matching `icons/sha256/<64 lowercase hex hash>.(png|jpg|webp|gif|ico)`.
- Keep every object referenced by any D1 item, including hidden and archived items and shared references, and conservatively protect category icon values that equal managed keys.
- Stop on D1 query failures or malformed managed references; never delete when references cannot be loaded reliably.
- Handle R2 cursor pagination and paged D1 reads, and abort on pagination anomalies such as a missing or repeated cursor, duplicate keys, or keys outside the namespace prefix.
- Apply a configurable grace period (default 24 hours) and skip objects with missing or future upload timestamps.
- Re-query D1 for each candidate key immediately before deleting that single object, and skip it if a reference appeared.
- Add unit tests using fake D1/R2 adapters that never perform remote operations.
- Add operations documentation that requires stopping writes during cleanup and explains the remaining risks.

## Non-Goals

- No runtime or API changes, no changes to Worker routes, shared contracts, D1 schema, or Wrangler bindings.
- No workflow or scheduled automation; the tool is run manually by an operator.
- No eager deletion when an icon is replaced or a service is deleted.
- No cleanup of KV navigation caches, browser caches, preview PR prefixes outside the resolved preview namespace, or legacy non-managed R2 objects.
- No preview deployment cleanup changes; the existing preview close workflow stays unchanged.
- No remote Cloudflare operations in tests or during implementation.
- No backup, undelete, or transactional guarantee across D1 and R2; safe use depends on stopping writes as documented.

## Impacted Phases

- Phase 1.9 automatic service icons: fulfills the deferred proof-before-delete cleanup need without changing its storage semantics.
- Phase 0.4 PR preview deployments: reuses the preview namespace convention but does not change preview lifecycle behavior.
