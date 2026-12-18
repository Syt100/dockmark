# phase-2-import-export Specification

## ADDED Requirements

### Requirement: Records-only backup export

Dockmark SHALL provide an explicit records-only export mode in addition to the default full backup export so users can back up navigation records when managed icon assets cannot be exported.

#### Scenario: Default export remains the full backup

- **WHEN** the user requests an export without an explicit records-only option or with `includeAssets=true`
- **THEN** the API SHALL keep the default full export behavior
- **AND** it SHALL include referenced managed icon assets when services use managed icons
- **AND** it SHALL return an actionable validation error when managed assets cannot fit, without silently omitting managed icons or truncating records.

#### Scenario: A default export without managed icons exceeds import limits

- **WHEN** the default schema-v1 export exceeds the record count or byte limits
- **THEN** the API SHALL preserve all data with a dockmark-raw filename and an X-Dockmark-Export-Warning header
- **AND** the UI SHALL warn that the file cannot be restored in a single import.

#### Scenario: User requests records-only export

- **WHEN** the user requests export with `includeAssets=false`
- **THEN** the API SHALL return a schema-v1 Dockmark JSON document containing all categories, tags, items, endpoints, and tag relationships
- **AND** the document SHALL NOT include an `assets` collection or embedded managed icon bytes
- **AND** the document SHALL NOT contain any `iconType=r2` managed icon references.

#### Scenario: Records-only export strips managed icon references

- **WHEN** a service uses a managed icon (`iconType=r2`) and is included in a records-only export
- **THEN** the exported item SHALL retain its identity, metadata, endpoints, tag relationships, ordering, and timestamps
- **AND** the exported item SHALL replace the managed icon reference with `iconType=favicon` and `icon=null`
- **AND** services using other icon modes SHALL keep their icon values unchanged.

#### Scenario: Records-only export passes existing import preview

- **WHEN** a records-only export document is submitted to the existing import preview API
- **THEN** the preview SHALL validate it as a supported schema-v1 document
- **AND** it SHALL NOT reject it because managed icon assets are missing
- **AND** the existing import execution flows SHALL restore the exported records, with previously managed-icon services using their fallback icon mode.

#### Scenario: Records-only export exceeds import limits

- **WHEN** the exported records alone exceed supported import payload size or record count limits
- **THEN** the API SHALL reject the records-only export with an actionable validation error that names the exceeded limit
- **AND** it SHALL NOT truncate or drop categories, tags, services, endpoints, or relationships to fit the limits
- **AND** it SHALL NOT return a partial export document.

#### Scenario: Unsupported export option value

- **WHEN** an export request provides an `includeAssets` value other than `true` or `false`
- **THEN** the API SHALL reject the request with a validation error explaining the allowed values.

### Requirement: Backup capacity guidance in the import/export view

Dockmark's import/export view SHALL explain backup capacity limits and provide a separate records-only export action that excludes managed icons.

#### Scenario: User views export options and limits

- **WHEN** the user opens the import/export view
- **THEN** the view SHALL show the capacity limits for full backups, including managed icon count, total managed icon bytes, and encoded document size
- **AND** it SHALL show the payload size and record count limits for records-only backups
- **AND** it SHALL explain the raw download exception and that exports are never truncated or silently stripped of managed icons
- **AND** it SHALL offer a separate records-only export action clearly labeled as not including managed icons alongside the default backup download action.

#### Scenario: User triggers records-only export

- **WHEN** the user triggers the records-only export action
- **THEN** the UI SHALL request the export with `includeAssets=false`
- **AND** it SHALL download the returned document with a filename distinct from the default full backup
- **AND** it SHALL show feedback that managed icons are not included
- **AND** the default full export action SHALL remain independent and unchanged.

#### Scenario: Export fails validation because of limits

- **WHEN** a full or records-only export fails validation because of capacity limits or managed icon constraints
- **THEN** the UI SHALL show the server's actionable error message and SHALL NOT download a file
- **AND** for a failed full backup export, the UI SHALL suggest the records-only export option as a way to back up records without managed icons.
