---
title: Plan multiple menus per partner with duplication
date: 2026-12-05
summary: "Planned named menus with per-menu prices, one menu per partner, and menu duplication, replacing per-partner hidden products"
---

# Plan multiple menus per partner with duplication

## What happened
Planned `plans/261205-1226-partner-menus/`. Today every partner shares one product catalog with one price; each partner can only hide products through `partner_hidden_products`, picked in the partner form.

## Decision
- New `menus` and `menu_items` tables. A menu item has an optional price that overrides the catalog price; empty means the catalog price.
- Each partner has exactly one menu (`partners.menu_id NOT NULL`); several partners may share one.
- Remove the hidden-products mechanism. Migration `000007` reproduces each partner's current product set: "Menu chung" for partners with no hidden products, one menu per distinct hidden set, name collisions suffixed.
- `menu.VisibleProducts` keeps its signature and returns the effective price, so order pricing and the broadcaster need no structural change.
- New products join no menu; the product form has menu checkboxes. "Hết món" stays global.
- Duplicate via `POST /api/seller/menus/:id/duplicate` with a name dialog prefilled "(bản sao)"; copies items and price overrides, not partners. Seller routes live under `/api/seller`, not `/api/admin` as first drafted.
- Menu names are unique case-insensitive; a menu in use cannot be deleted.

## Next steps
Run `/ak:cook plans/261205-1226-partner-menus/plan.md`: DB migration and fixtures, then the API, then the web screens (against MSW), then e2e and docs. Back up each customer DB before deploying.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
