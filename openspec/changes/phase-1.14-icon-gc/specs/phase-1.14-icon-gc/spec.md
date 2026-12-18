# phase-1.14-icon-gc Specification

## ADDED Requirements

### Requirement: Offline managed-icon garbage collection is preview by default

Dockmark SHALL provide an operator-invoked offline script that identifies unreferenced managed icon objects in R2 and SHALL make no R2 deletions unless deletion is explicitly requested and confirmed.

#### Scenario: Operator runs the script without deletion flags

- **WHEN** an operator runs the script without `--delete`
- **THEN** the script SHALL perform only read operations against D1 and R2
- **AND** it SHALL report the resolved target, references, skipped objects, and objects eligible for deletion
- **AND** it SHALL NOT issue any R2 delete request.

#### Scenario: Generated preview configuration refers to a mismatched database or bucket

- **WHEN** a PR configuration selects a different PR's D1 database or a bucket other than the repository preview bucket
- **THEN** the tool SHALL reject the configuration before accessing either remote service.

#### Scenario: Deletion is requested without an exact confirmation

- **WHEN** an operator passes `--delete` without `--confirm` or with a confirmation value that does not exactly match `<bucket>/<namespacePrefix>icons/sha256/`
- **THEN** the script SHALL fail with a usage error before making any D1 or R2 request
- **AND** no object SHALL be deleted.

#### Scenario: Deletion is requested with an exact confirmation

- **WHEN** an operator passes `--delete` with the exact target confirmation token
- **THEN** the script SHALL delete only eligible candidates one object at a time after rechecking D1
- **AND** the result SHALL report deleted, kept-on-recheck, and previously skipped objects.

### Requirement: Cleanup is restricted to the resolved namespace and valid managed keys

The script SHALL resolve D1 `DB` and R2 `ICONS` bindings from the project Wrangler configuration and SHALL only consider physical keys that belong to the resolved namespace and have a valid content-addressed managed icon key.

#### Scenario: Production or development configuration is resolved

- **WHEN** the selected configuration section does not define `vars.PREVIEW_PR_NUMBER`
- **THEN** the namespace prefix SHALL be empty
- **AND** only keys matching `icons/sha256/<64 lowercase hex>.(png|jpg|webp|gif|ico)` SHALL be in scope.

#### Scenario: Preview configuration is resolved

- **WHEN** the selected configuration section defines a valid `vars.PREVIEW_PR_NUMBER`
- **THEN** the physical namespace prefix SHALL be `pr-<number>/icons/sha256/`
- **AND** a preview configuration whose bucket equals the configuration's production `ICONS` bucket SHALL be rejected
- **AND** the production environment SHALL be rejected if it defines `PREVIEW_PR_NUMBER`
- **AND** an invalid preview number SHALL be rejected.

#### Scenario: Keys are outside scope or malformed

- **WHEN** an R2 list response includes a key outside the requested namespace prefix
- **THEN** the script SHALL abort without deleting anything
- **WHEN** an in-prefix key does not match the managed key format
- **THEN** the script SHALL ignore it and SHALL NOT delete it.

### Requirement: D1 references are proven before any deletion

The script SHALL treat D1 as the source of truth for managed icon references, protect shared references, and stop when reference queries fail or are malformed.

#### Scenario: Multiple items share one managed icon

- **WHEN** more than one D1 item, including hidden or archived items, references the same logical managed key
- **THEN** the corresponding R2 object SHALL be protected from deletion.

#### Scenario: D1 query fails or data is malformed

- **WHEN** any D1 reference query fails or returns an unreadable or unexpected response
- **THEN** the script SHALL stop
- **AND** it SHALL NOT delete any R2 object
- **WHEN** an item with `icon_type = 'r2'` contains an invalid managed key
- **THEN** the script SHALL stop without deleting anything.

#### Scenario: Reference appears before deletion

- **WHEN** a candidate object is about to be deleted
- **THEN** the script SHALL re-query D1 for that logical key immediately before deleting it
- **AND** if the key is referenced or the recheck query fails
- **THEN** the script SHALL NOT delete that object and, on query failure, SHALL stop the run.

### Requirement: Pagination and grace period are handled safely

The script SHALL read all relevant R2 pages and D1 pages and SHALL apply a grace period before considering objects deletable.

#### Scenario: R2 listing spans multiple pages

- **WHEN** R2 listing reports truncation with a cursor
- **THEN** the script SHALL fetch subsequent pages until truncation is false
- **AND** a missing cursor, repeated cursor, duplicate key, or page cap overflow SHALL abort the run.

#### Scenario: Object is inside the grace period or lacks a timestamp

- **WHEN** an unreferenced object was uploaded less than the configured grace period ago (default 24 hours), has a missing or invalid timestamp, or has a future timestamp
- **THEN** the script SHALL skip it and report why
- **AND** it SHALL NOT delete it.

### Requirement: Operator documentation and offline regression tests

Dockmark SHALL document the cleanup procedure, required stop-writes period, and risks, and SHALL cover the safety behavior with unit tests that do not perform remote operations.

#### Scenario: Operator reads the runbook

- **WHEN** an operator opens the managed icon garbage collection documentation
- **THEN** it SHALL require stopping all writes during preview and deletion
- **AND** it SHALL describe irreversible deletion, D1/R2 race risk, namespace and confirmation rules, and commands for preview and confirmed deletion.

#### Scenario: Unit tests run

- **WHEN** the new unit tests run
- **THEN** they SHALL use injected fake D1 R2 adapters
- **AND** they SHALL NOT contact Cloudflare, Wrangler remote services, or perform remote operations.
