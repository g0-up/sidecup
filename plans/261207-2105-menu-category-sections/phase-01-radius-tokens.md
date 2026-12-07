---
phase: 1
title: "Radius tokens across the app"
status: completed
priority: P2
effort: "2h"
dependencies: []
---

# Phase 1: Radius tokens across the app

## Goal
Every card, photo, input, sheet and table across the customer and seller screens gets soft, rounded corners from one token change. Buttons stay pill-shaped.

## Files to Create / Modify
- Modify: `apps/web/src/index.css`: change the `--radius-*` values in `@theme inline` and update the comment above them.
- Modify: `apps/web/src/shared/ui/bottom-sheet.tsx`: `rounded-t-md` → `rounded-t-2xl`.
- Check, and modify only if they look wrong:
  - the 7 bare `rounded` uses, which Tailwind v4 maps to a fixed 0.25 rem, not to a token;
  - `rounded-none`;
  - `rounded-xs`;
  - `apps/web/src/print.css`, which must keep `border-radius: 0`.

## Tasks & Steps
1. Set the tokens:
   - `--radius-xs: 4px`
   - `--radius-sm: 6px`
   - `--radius-md: 10px`
   - `--radius-lg: 14px`
   - `--radius-xl: 18px`
   - `--radius-2xl: 24px`

   Rewrite the comment to say: soft corners; only buttons are pills (`rounded-full`).
2. Bottom sheet: give it 24 px top corners.
3. List the bare `rounded` uses with `grep -rn "rounded\b" apps/web/src` and decide case by case.
   - Skeleton bars and small badges can stay 4 px.
   - Anything that is a card or field moves to a token class.
4. Open the seller screens in a dev server and check that nothing clips at the larger radius: Bảng giá cells, tables, menus, categories, the order board and the reports. Look in particular at a table header row inside a rounded border, and at an image inside a rounded box (it needs `overflow-hidden`).
5. Check that the print view (`print.css`) still prints square.

## Verification
- `cd apps/web && pnpm test` passes. No test asserts on radius classes. If one does, update it to the new class.
- `make lint` passes.
- Visual check at 375 px on `/t/:token` and on `/seller/products`, `/seller/orders`, `/seller/menus/:id`.

## Risk / Rollback
- The change is cosmetic and touches only one file of tokens. To roll back, restore the token values.
