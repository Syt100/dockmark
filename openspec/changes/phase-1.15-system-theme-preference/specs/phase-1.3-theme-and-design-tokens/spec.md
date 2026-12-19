## MODIFIED Requirements

### Requirement: Theme Mode

The frontend SHALL support light mode, dark mode, and system preference for all Phase 1 pages.

#### Scenario: User toggles theme

- **WHEN** the user activates the theme control in the application shell and chooses light or dark
- **THEN** the visible page switches between light and dark styling without navigating away
- **AND** the selected preference is persisted for future visits

#### Scenario: System preference is used by default

- **WHEN** the user has not selected an explicit theme preference
- **THEN** the frontend uses the browser or operating system color scheme preference

## ADDED Requirements

### Requirement: System theme preference mode

Dockmark SHALL offer three theme preferences: follow system, light, and dark, with follow system as the default when no explicit preference is stored.

#### Scenario: Default follows the system preference

- **WHEN** no valid theme preference is stored under `dockmark-theme`
- **THEN** the frontend resolves the theme from the browser or operating system color scheme preference
- **AND** initialization SHALL NOT persist an explicit preference

#### Scenario: Explicit preference overrides the system

- **WHEN** the user explicitly selects light or dark, including a stored value left by an earlier version
- **THEN** the selected theme is applied and persisted
- **AND** it continues to override later system color scheme changes and reloads

#### Scenario: Returning to follow system

- **WHEN** the user explicitly selects follow system
- **THEN** the frontend immediately resolves the theme from the current system preference, persists the selection, and resumes following later system changes

### Requirement: Live system theme changes

Dockmark SHALL observe system color scheme changes while the follow-system preference is active.

#### Scenario: System color scheme changes while following system

- **WHEN** the system color scheme changes between light and dark and the preference is follow system
- **THEN** the visible theme updates without reloading the page
- **AND** no explicit preference is written to storage

#### Scenario: System color scheme changes with explicit preference

- **WHEN** the system color scheme changes and the user has an explicit light or dark preference
- **THEN** the visible theme stays on the explicit preference
- **AND** switching back to follow system afterwards uses the latest system color scheme

### Requirement: Theme first paint

Dockmark SHALL apply the resolved theme before the application bundle renders so the first paint matches the resolved preference.

#### Scenario: Dark system first paint without stored preference

- **WHEN** the page loads with no stored preference and a dark system color scheme
- **THEN** the document root has the dark theme applied before the application module executes
- **AND** storage is not modified

#### Scenario: Stored preference controls first paint

- **WHEN** the page loads with an explicit light or dark preference stored
- **THEN** the first paint uses that preference regardless of the system color scheme

### Requirement: Theme control labels and entry points

Dockmark SHALL present the theme control consistently at every header entry point with Chinese labels that reflect the current preference.

#### Scenario: User opens the theme control

- **WHEN** the user activates the theme control
- **THEN** a menu offers follow system, light, and dark options with the active preference marked
- **AND** the trigger label states the current preference
- **AND** all header entry points share the same theme state
