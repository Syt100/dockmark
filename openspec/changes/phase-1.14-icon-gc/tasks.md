# Tasks

- [x] Document the offline managed-icon garbage collection change, safety boundaries, risks, and stop-writes requirement.
- [x] Add the standalone ops script that resolves `DB` and `ICONS` bindings and the current namespace from Wrangler config without changing business code or workflows.
- [x] Implement preview-by-default reporting and explicit `--delete` plus target-bound `--confirm` gating.
- [x] Implement strict namespace and managed-key filtering, R2 cursor pagination anomaly checks, D1 paged reference loading, shared-reference protection, grace period, and missing-timestamp skipping.
- [x] Implement fail-closed D1 error handling and per-candidate D1 reference recheck before single-key R2 deletion.
- [x] Add unit tests with fake adapters covering configuration, namespace/key validation, pagination, shared references, grace period, D1 failure stop, recheck, confirmation, and delete failures without remote operations.
- [x] Add operator documentation that requires stopping writes and explains residual risks and limitations.
- [x] Validate the OpenSpec change and run the new unit tests plus local formatting/checks for the new files only.
