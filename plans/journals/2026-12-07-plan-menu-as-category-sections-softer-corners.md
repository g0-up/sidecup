---
title: "Plan: menu as category sections, softer corners"
date: 2026-12-07
summary: "Planned Grab-style category sections with a sticky drop-down, app-wide radius bump and larger product photos; built an interactive static mockup."
---

# Plan: menu as category sections, softer corners

## What happened
The owner asked for the customer menu to read like Grab: each category as a large heading with its products underneath, softer corners, and a calmer look for doctors ordering between shifts. Decisions: a drop-down jump (not chips), corners across the whole app, visuals only.

Plan `plans/261207-2105-menu-category-sections/` has 4 phases: radius tokens, sections with drop-down and scroll-spy, product row polish, then tests/docs/gates. It replaces the category grid, chips and scoped search from the variants plan.

Mockup `mockups/menu-d-category-sections.html` was checked headlessly: no console errors, scroll-spy switches Cà phê → Trà, the picker focuses the chosen heading, search "500" gives 22 matches.

## Decision
- The search box stays visible beside the drop-down, so search remains one tap.
- The scroll-spy uses one rAF-throttled scroll listener and a pure `activeSectionIndex`, not IntersectionObserver, so jsdom can test it.
- The heading focus runs after the BottomSheet unmounts, because the native dialog returns focus to the opener first.
- The variant label is stacked ("Lạnh" over "500ml"): with 96 px photos, the one-line label broke at 360 px in the mockup.

## Next steps
- Owner reviews the mockup.
- Commit the deployed but uncommitted variants work first.
- Decide who creates the tiendouong categories; until then the live menu stays flat.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
