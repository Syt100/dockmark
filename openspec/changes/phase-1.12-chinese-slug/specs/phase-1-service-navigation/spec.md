# phase-1-service-navigation Specification

## ADDED Requirements

### Requirement: Category and tag slug resolution

Dockmark SHALL generate valid, stable, unique slugs for categories and tags, including names written in Chinese or consisting only of symbols, and SHALL report explicit slug conflicts clearly.

#### Scenario: Automatic slug uses ASCII name normalization

- **WHEN** an authenticated user creates a category or tag with no explicit slug and a name containing ASCII letters or digits
- **THEN** the stored slug SHALL be the lowercase hyphen-separated ASCII form of the name
- **AND** it SHALL equal the existing `slugify` result when that result is non-empty.

#### Scenario: Pure Chinese or symbol-only name uses a deterministic fallback

- **WHEN** an authenticated user creates a category or tag with no explicit slug and a name that normalizes to an empty ASCII slug, such as a pure Chinese name or a symbol-only name
- **THEN** the stored slug SHALL be `category-<hash>` for a category or `tag-<hash>` for a tag, where `<hash>` is a deterministic lowercase hexadecimal hash of the trimmed name
- **AND** the slug SHALL NOT be empty
- **AND** the same name SHALL produce the same fallback slug on repeated requests.

#### Scenario: Automatic collision appends a unique suffix

- **WHEN** an authenticated user creates a category or tag without an explicit slug and the generated base slug already exists in the same table
- **THEN** the Worker SHALL append the smallest available numeric suffix starting from `-2` (for example `media-2`, `media-3`)
- **AND** the creation SHALL succeed with a unique slug instead of returning a conflict.

#### Scenario: Editing keeps the existing slug stable

- **WHEN** an authenticated user updates a category or tag without submitting an explicit slug
- **THEN** the existing stored slug SHALL remain unchanged even when the name changes.

#### Scenario: Explicit slug can be updated

- **WHEN** an authenticated user updates a category or tag with an explicit slug that is unused by other records in the same table
- **THEN** the Worker SHALL preserve a resubmitted current slug verbatim and normalize a changed slug before storing it
- **AND** submitting the record's own current slug SHALL be accepted.

#### Scenario: Explicit slug conflict is clearly reported

- **WHEN** an authenticated user creates or updates a category or tag with an explicit slug that conflicts with another record in the same table
- **THEN** the Worker SHALL reject the request with status `409` and error code `slug_conflict`
- **AND** the error message SHALL identify whether the conflict is a category or tag slug and include the conflicting slug
- **AND** the Worker SHALL NOT append an automatic numeric suffix
- **AND** existing records SHALL remain unchanged
- **AND** the Web error localization SHALL show the specific conflict message for `slug_conflict`.
