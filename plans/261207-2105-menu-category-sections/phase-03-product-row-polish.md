---
phase: 3
title: "Product row polish"
status: completed
priority: P2
effort: "2h"
dependencies: [2]
---

# Phase 3: Product row polish

## Goal
Product rows are quick to scan and calm to look at: larger photos, clearer names and prices, and more room between rows. Behaviour does not change.

## Files to Create / Modify
- Modify: `apps/web/src/features/customer-menu/components/product-card.tsx`.
- Modify: `apps/web/src/features/customer-menu/components/variant-row.tsx`. Classes only.
- Modify: `apps/web/src/features/customer-menu/components/menu-header.tsx`, only for spacing that matches the mockup.
- Check: `page.tsx` skeleton. Make its blocks look like the new rows (96 px photo + text) so the page does not jump when the menu loads.

## Tasks & Steps
1. `ProductCard`:
   - `li` uses `flex gap-3.5 px-4 py-4` with an inset divider (`after:` pseudo-element, or `border-b` on an inner wrapper with `mx-4`), so the dividers no longer run edge to edge.
   - Photo: `size-24 rounded-xl object-cover bg-muted`, with `width/height=96`, `loading="lazy"`, and `grayscale` when every type is sold out.
   - The letter tile is the same size, with `text-2xl`.
   - The rule that hides the photo column when no product has a photo stays.
   - Name: `text-base font-semibold leading-snug line-clamp-2`, plus the sold-out colour rule.
2. `VariantRow`:
   - `rounded-xl` instead of `rounded-md`.
   - The price is `text-[15px] font-bold`.
   - The label sits on two lines: "❄️ Lạnh" on the first and "500ml" smaller on the second (`flex flex-col leading-tight whitespace-nowrap`). With a 96 px photo, the one-line "Nóng · 360ml" broke mid-label on a 360 px phone in the mockup. The accessible names of the +/− buttons stay the same.
   - Keep `min-h-13`, the 44 px buttons, the tone colours and the sold-out style.
3. Header: keep the content (brand, table, ETA, payment). Only adjust spacing to the mockup, with no new copy.
4. Check the contrast of any colour pairs this phase changes; it should change none.

## Verification
- `pnpm test`. The tests that query by role and name must pass unchanged.
- Manual check at 375 px and 320 px:
  - a long name wraps to 2 lines and is then cut;
  - a row with two types still fits without horizontal scroll at 320 px.

## Risk / Rollback
- The change is cosmetic. To roll back, revert the files.
