# Design

## View selection

`/services?view=icons` selects the compact icon presentation. The existing card default and `view=list` behavior stay unchanged. Switching views reuses the loaded catalog, the current filters, and the existing service edit routes; editor links carry `view=icons` so returning after create/edit keeps the chosen presentation.

## Category navigation

Icon view renders one flat grid, not category sections. A chip bar above the grid contains "全部", every category that currently has at least one service, and "未分类" only when uncategorized services exist. The chip bar uses the same `selectedCategoryId` filter state as the existing category select. In icon view the category select is hidden from the collapsible filter panel so there is one visible category control; search, status, and tag filters continue to work together with it.

When the selected category has no matches but another category does under the other active filters, the empty state offers switching back to all categories without clearing the other filters.

## Grid and tile behavior

The grid is continuous across all entries shown by the active filters, ordered by category order and then service order. Each tile contains only the existing `ServiceIcon` and the service name (clamped to two lines). A primary endpoint makes the tile an external link; a service without an endpoint renders as a non-openable tile. Edit remains available through an icon button that is always reachable on touch and revealed on hover or keyboard focus on larger pointer layouts. Hidden and archived services are dimmed and expose their status to assistive technology, and the loading skeleton mirrors the icon layout.
