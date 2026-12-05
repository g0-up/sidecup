---
title: Plan hot/cold type, volume, categories and customer search
date: 2026-12-05
summary: "Planned migration 000008 (product temperature and volume, categories), order line snapshot in JSONB, and a grouped, searchable customer menu"
---

# Plan hot/cold type, volume, categories and customer search

## What happened
Created `plans/261205-2217-product-temperature-categories/`, with four phases: DB, API, web, and e2e/docs. The scope was settled in brainstorm.

## Key decisions
- **Hot and cold stay separate products.** A product has a type (`hot`/`cold`, default `cold`) and an optional `volume_ml` (1–5000). Hot forces `has_ice=false`, so the existing ice validation rejects ice without new rules.
- **The order snapshot needs no migration.** Order lines are JSONB (`orders.items`), so `temperature` and `volume_ml` are added as `omitempty` JSON fields, and old orders render unchanged. This matters because sellers may now give the hot and cold versions the same name.
- **Categories are global and many-to-many** (`categories`, `product_categories`). The customer payload carries only the categories used by that partner's menu, built by one helper shared by GET and `menu.updated`.
- **Search is client-side.** It ignores diacritics and whitespace, and also matches the badge text.

## Next steps
Run `/ak:cook` on the plan. Before deploying, back up each customer DB. After deploying to tiendouong, the seller sets the three hot Cacao products to Nóng and 360ml by hand.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
