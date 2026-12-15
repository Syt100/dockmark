# phase-2-import-export Specification

## ADDED Requirements

### Requirement: Import preview integrity

Dockmark SHALL bind every import preview and confirmation to the selected file version and import mode.

#### Scenario: Preview result matches current selection

- **WHEN** an import preview response is displayed
- **THEN** it SHALL belong to the current parsed document, import mode, and file version
- **AND** changing the selected file or mode SHALL clear any displayed preview, confirmation text, and pending preview state.

#### Scenario: Stale preview responses are ignored

- **WHEN** the selected file or mode changes while a preview request is in flight
- **THEN** the older response or error SHALL NOT update the preview or enable import
- **AND** a file read that finishes after another selection SHALL NOT replace the newer selection.

#### Scenario: Import submits the previewed snapshot

- **WHEN** the user confirms an import
- **THEN** the import request SHALL use the exact document and mode that produced the displayed preview
- **AND** changing the selected file, mode, or preview SHALL be disabled while the import request is in progress.

### Requirement: Import file selection reliability

Dockmark SHALL accept import files from both the file picker and drag-and-drop and SHALL allow reselecting the same file.

#### Scenario: User changes the import file

- **WHEN** the user drops a JSON file on the upload area or picks one through the file input
- **THEN** the UI SHALL read and validate the JSON and update the selected file name
- **AND** after a file is read, the native file input SHALL be cleared so picking the same file again triggers a new selection.

#### Scenario: File selection is blocked during import

- **WHEN** an import request is in progress
- **THEN** file selection, drag-and-drop replacement, and mode changes SHALL be disabled.
