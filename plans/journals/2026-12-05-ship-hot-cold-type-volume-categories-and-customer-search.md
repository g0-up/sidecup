---
title: "Ship hot/cold type, volume, categories and customer search"
date: 2026-12-05
summary: "Implemented migration 000008, category CRUD, order line snapshot of type and volume, and a grouped searchable customer menu; review fixes added the badge to cart lines and the menu price screen"
---

# Ship hot/cold type, volume, categories and customer search

# Ship hot/cold type, volume, categories and customer search

## What happened
Executed all four phases of `plans/261205-2217-product-temperature-categories/`:

- Migration 000008 added `products.temperature` and `products.volume_ml`, plus the `categories` and `product_categories` tables.
- The API gained category CRUD. Every category change pushes `menu.updated`.
- Products now have type, volume and category fields. A hot product forces `has_ice=false`.
- Order lines snapshot the product's type and volume, so the Zalo summary reads "2 Cacao bạc hà (nóng, 360ml, ít ngọt)".
- The web app gained a Danh mục screen and new fields on the product form.
- The customer menu has a sticky category bar, sections with a trailing "Khác" group, and diacritic-insensitive search.

API integration tests, the web unit suite (213 tests), typecheck, lint, the bundle budget (menu route 111.8 KB / 120 KB) and the Chromium e2e suite all pass.

## Review findings worth remembering
- **The badge was missing from two places that show a line:** cart lines, and the seller's menu price screen. Two products can share a name, so without the badge they look identical. The cart now derives the badge from the current menu by `productId`, which needs no new field in the sessionStorage cart. The menu screen exposes the badge through `aria-describedby`, so existing accessible names and selectors still work.
- **The 50-character limit on category names counted untrimmed input.** The DTO tag checked the length before trimming, so a padded name could be rejected. The rune-count check now lives only in the service, after trim.

## Gotchas
- On this host, dev postgres needs AppArmor unconfined to start; a scratch compose override handles this without changing the repo.
- E2E: do not set `E2E_DATABASE_URL` unless `psql` is installed on the host. Without it, the fixture runs SQL through `docker compose exec postgres psql`.
- Cold products now show "Lạnh" everywhere, and the Zalo summary includes "(lạnh)". The plan intended this, but it is a visible change for existing sellers.

## Open questions
- Does postgres `lower()` fold Vietnamese correctly under the production `lc_ctype`, for case-insensitive category uniqueness?
- Should the database enforce hot → no ice with a CHECK constraint? The API alone enforces it today.
- PUT on a product replaces every field, so a client that omits `temperature` resets the product to cold. This is documented in `docs/api.md`.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
