# Proposal

## Why

Dockmark currently renders the shared service catalog as category-grouped cards or a dense management list. For everyday Homelab launching, a compact app-launcher-style grid of icons and names reduces scrolling and visual noise. Because category section headings fragment such a small grid, icon view needs its own category navigation instead of reusing the card-view sections.

## What Changes

- Add a third service presentation selected with `view=icons`; card view remains the default and `view=list` keeps its current behavior.
- Render icon view as one continuous responsive grid ordered by category and service order.
- Show a category chip bar above the icon grid with "全部", categories that contain services, and "未分类" when needed.
- In icon view, use the category chips as the category control and hide the duplicate category select in the collapsible filter panel while keeping search, status, and tag filters.
- Show only the service icon and name in each icon tile; open the primary endpoint from the tile and keep the existing edit route available.
- Dim hidden and archived services, keep endpoint-less services non-openable, and offer a way to return to all categories when the selected category has no filtered matches.
- Preserve `view=icons` across service create/edit round trips and provide an icon-view loading skeleton.

## Non-Goals

- Changing Worker APIs, shared data models, or category semantics.
- Changing card-view category sections or list-view grouping.
- Adding drag-and-drop sorting, category management shortcuts, or new filtering semantics.
- Adding a backend preference for the selected view mode.
