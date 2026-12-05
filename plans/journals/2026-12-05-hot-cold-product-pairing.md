---
title: Hot/cold product pairing
date: 2026-12-05
summary: Pair a cold and a hot product into one customer card; review caught a unique-index ordering 500 and a lock snapshot race
---

# Hot/cold product pairing

## What happened

Implemented plan `plans/261205-1639-hot-cold-product-pairing`:

- **Migration `000009_product_pairs`:** adds a nullable `products.group_id` and a unique index on `(group_id, temperature) WHERE group_id IS NOT NULL`.
- **Seller POST/PUT `/api/seller/products`:** takes a tri-state `paired_product_id`. Omitted keeps the pair, `null` unpairs both, and an id re-pairs. Each validation case returns a field-level 422.
- **Customer menu:** products carry `group_id`. The web shows a pair as one card with a Lạnh/Nóng choice and colours the choice buttons by temperature. A visible toast confirms each add; it is `aria-hidden`, so `role=status` stays the only announcement.
- **Seller form:** a native select labelled "Ghép với món nóng/lạnh". Each product row shows "Ghép với: …".

## Root causes found in review

1. **Changing temperature and unpairing in one request returned 500.**
   - `Update` wrote `temperature` while the product still had its old `group_id`. The partner already had that temperature, so the unique index raised `23505`, which was not mapped to a 422.
   - Fix: `releasePair` clears the old group before `Updates`, and `joinPair` sets the new group afterwards.
2. **The lock query could miss a partner paired by a concurrent transaction.**
   - The query is `SELECT … WHERE id IN ? OR group_id = (SELECT group_id …) FOR UPDATE`. Its uncorrelated subquery is evaluated once on the statement snapshot, and the re-check after waiting for the lock does not run it again.
   - Effect: a concurrent "keep the pair" PUT could silently unpair the products.
   - Fix: when the product has a group but no partner was locked, `lockPair` locks again with a new statement, which gets a fresh snapshot.
3. **The open product sheet held a stale card snapshot.** It now looks up the latest card by key, so `menu.updated` (sold out, price change) shows inside the open sheet.

## Lesson

The MSW mock accepted "change temperature + null", which the real API rejected with a 500. Web tests stayed green, and the unit tests only covered `planPair`. Only the integration suite exercises the order of writes against DB constraints, and it could not run here.

## Environment limits

- Docker/Postgres does not start on this machine, so `make test` (integration) and `make e2e` have not run.
- The web build output's `.vite` cache is owned by another user (EACCES), so the size budget check ran on a build outside the repo: `/t/:token` 113.1 KB and `/o/:id` 104.5 KB, against a 120 KB budget.

## Next steps

- Run `make test` and `make e2e` (including `e2e/pairing.spec.ts`) on a machine with Postgres, then mark phases 1, 2 and 4 completed.
- Split the small out-of-plan UI polish changes (`category-bar`, the cart-sheet footer, the safe-area padding) into their own commit.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
