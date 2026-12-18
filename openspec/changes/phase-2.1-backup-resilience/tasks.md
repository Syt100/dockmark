# Tasks

## 1. Worker Records-Only Export

- [x] Add explicit `includeAssets=false` records-only export path that strips managed icon references to `iconType=favicon`, `icon=null` and returns a schema-v1 document.
- [x] Keep the default full export behavior unchanged and reject unsupported `includeAssets` values with a validation error.
- [x] Validate records-only output against existing import limits and portability validation, failing explicitly without truncation when records themselves exceed limits.
- [x] Use a distinct records-only export filename while preserving the default full export filename.

## 2. Web Export Resilience

- [x] Extend the Web export client function with an optional `includeAssets: false` mode while keeping default calls unchanged.
- [x] Show full-backup and records-only capacity limits plus over-limit guidance in the import/export view.
- [x] Add a separate records-only export action that excludes managed icons, shows explicit validation errors, and uses a distinct file name.

## 3. Tests and Validation

- [x] Add Worker tests for default full export, records-only managed icon stripping, records-only restore through existing import preview/import, over-limit record rejection without truncation, and invalid query values.
- [x] Add Web UI tests for capacity limit text, independent records-only export request and download, and explicit over-limit error guidance.
- [x] Run relevant Worker/Web tests, type-check, lint, and OpenSpec validation.
