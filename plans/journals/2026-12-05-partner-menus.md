---
title: Ship multiple menus per partner with duplication
date: 2026-12-05
summary: "Implemented named menus with per-menu prices, one menu per partner and menu duplication; replaced partner hidden products via migration 000007"
---

# Ship multiple menus per partner with duplication

## What happened
Implemented `plans/261205-1226-partner-menus/` end to end:

- Migration `000007_menus` adds `menus` and `menu_items`, makes `partners.menu_id` required, converts hidden products, then drops `partner_hidden_products`.
- The API gains a `menus` feature (list, create, get, update, delete, duplicate) under `/api/seller/menus`, a required partner `menu_id` and product `menu_ids`. Customers see and pay the menu price.
- The web app gains a Menu screen, a duplicate dialog, a menu select in the partner form and menu checkboxes in the product form.
- Docs (`api.md`, `acceptance-p0.md`, `prd.md`, `runbook.md`) are updated.

## Review fixes
- Migration naming. Menu names are cut to 80 characters before the "Menu " prefix. A colliding name gets the first 8 characters of a partner id rather than "(2)", which could clash with a real partner called "Cơm tấm (2)".
- Locking:
  - Changing a product's menus locks those menus in id order (no deadlock with a menu save) and bumps their `updated_at`, so an open editor rebuilds.
  - Assigning a menu to a partner or product takes FOR KEY SHARE.
  - Duplicate locks the source menu FOR SHARE, so a concurrent delete makes it return 404 instead of producing an empty copy.
- Web:
  - Saving a menu keeps items that are not in the loaded catalog.
  - Products are refetched after a menu is created, duplicated or deleted.
  - The name and menu-select errors are linked with `aria-describedby`.

## Environment lessons
- Host AppArmor blocks signals between postgres processes. The compose postgres hangs in gosu, and on restart it fails crash recovery with "could not signal for checkpoint: Permission denied". Running e2e with an override setting `user: "70:70"` and `security_opt: apparmor=unconfined` fixed both. The repo compose file is unchanged.
- WebKit is missing system libraries on this host and there is no host `psql`, so e2e ran on chromium only (14/14 passed).

## Deployment
Deployed to `tiendouong` on 2026-12-05 after a `pg_dump` backup. The migration produced "Menu chung" (29 products, two partners) and "Menu Bún Bò Huế Số 5 Hàn Thuyên" (22 products). No partner name needed truncation or an id suffix. The previous images are tagged `:before-menus` for rollback.

## Next steps
Before deploying to other customers, back up each DB (`pg_dump`) and check for partner names that are long or end in "(n)".

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
