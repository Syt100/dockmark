# phase-1-service-navigation Specification

## ADDED Requirements

### Requirement: Compact icon service view

Dockmark SHALL offer a compact icon presentation as a third view of the existing service catalog, selected with `view=icons`, without loading a separate service page.

#### Scenario: User selects icon view

- **WHEN** an authenticated user selects the icon presentation on `/services`
- **THEN** Dockmark SHALL reuse the already loaded service data and current search, status, and tag filters
- **AND** the URL SHALL contain `view=icons`
- **AND** card view SHALL remain the default when no view query is present
- **AND** `view=list` SHALL continue to select list view.

#### Scenario: Icon view presents a continuous grid with category chips

- **WHEN** the icon presentation is active
- **THEN** Dockmark SHALL show a category chip bar containing "全部", categories that contain services, and "未分类" only when uncategorized services exist
- **AND** the category select inside the collapsible filter panel SHALL be hidden while its shared filter state remains available through the chips
- **AND** services SHALL render in one continuous responsive grid ordered by category order and then service order
- **AND** each entry SHALL show only its service icon and service name.

#### Scenario: User opens an entry in icon view

- **WHEN** a service with a primary endpoint is activated in icon view
- **THEN** Dockmark SHALL open its primary endpoint in a new tab
- **AND** an edit action SHALL remain available and open the existing `/services/:id/edit` route
- **AND** create and edit navigation SHALL preserve `view=icons` when returning to the service page.

#### Scenario: Icon entry has no endpoint

- **WHEN** a service shown in icon view has no endpoint
- **THEN** its tile SHALL NOT be an open link
- **AND** its edit action SHALL remain available.

#### Scenario: Non-active services remain identifiable

- **WHEN** a hidden or archived service is shown in icon view
- **THEN** its tile SHALL remain dimmed
- **AND** its status SHALL be exposed through accessible text.

#### Scenario: Selected category has no filtered matches

- **WHEN** the selected category has no services matching the other active filters
- **AND** another category does have matching services
- **THEN** the empty state SHALL offer switching back to all categories without clearing the other filters.
