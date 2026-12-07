---
title: "Customer menu as category sections, softer corners, calmer look"
description: "The customer menu becomes one long page: each category is a large heading with its products below, as in Grab. A sticky drop-down names the section in view and jumps to another category. Corner radius goes up across the whole app. Product rows get larger photos and clearer type for busy doctors. No new features."
status: completed
priority: P2
effort: 1.5d
branch: master
tags: [frontend, design]
blockedBy: []
blocks: []
created: 2026-12-07
---

# Category sections, softer corners and a calmer menu

Status: completed, deployed to tiendouong, not committed · Branch: master · Mode: auto (frontend only, no API or schema change) · Scope: HOLD

Inputs:
- The owner's Grab screenshot: category headings such as "Trà 350ml/500ml" with products below, and a "Bánh Mì Que…▾" drop-down in a sticky bar.
- The brainstorm of 2026-12-07 in this session.
- The visual spec is the mockup [`mockups/menu-d-category-sections.html`](../../mockups/menu-d-category-sections.html). Get it approved before phase 2.

This plan replaces the category grid from [`261206-0124-drink-variants-category-steppers`](../261206-0124-drink-variants-category-steppers/plan.md), which had tiles, a filtered list, chips and scoped search. Variants, steppers and the cart stay as they are.

## Contract

- **Outcome:**
  - **One page of sections.** With two or more groups, the menu is one scrolling page:
    - Each category is an `h2` heading (about 20 px, bold), with its products underneath.
    - Sections follow the seller's order, and "Khác" (products with no category) comes last.
    - A product in several categories appears in each of those sections.
    - With one group, the page shows the plain list with no heading and no drop-down. This is today's flat case.
  - **Sticky drop-down.** One sticky row holds a drop-down button on the left and the search box on the right.
    - The button shows the name of the section under the bar (`Danh mục: Cacao`), with a chevron, and updates as the customer scrolls.
    - Tapping it opens a bottom sheet titled "Danh mục". Each category is a row with its product count, and the current one is ticked.
    - Choosing a row closes the sheet, scrolls that heading to just under the sticky row, and moves focus to the heading.
  - **Search** works as now: accent-insensitive, across every product, and also matching "lạnh", "nóng" and ml.
    - While there is text in the box, the sections are replaced by "N món phù hợp", one card per product. The drop-down hides and the box takes the full row.
    - Clearing the text brings the sections back.
    - The search scoped to one category ("Tìm trong {danh mục}…", "Có N món ở danh mục khác", "Tìm trong tất cả") is removed, because there is no category view to scope to.
  - **Calmer, easier to read**, for doctors ordering between shifts:
    - Product photos grow from 48 px to 96 px, with rounded corners.
    - Product names are 16 px semibold, at most 2 lines.
    - Prices are bold.
    - Rows have more breathing room, and the dividers are inset instead of full width.
    - The navy palette, the `--temp-*` colours and the gradient CTA stay.
  - **Softer corners across the app.** The radius tokens rise from 2–3 px to 4–24 px:
    - Cards, photos, inputs, variant rows and tables are rounded.
    - Sheets have 24 px top corners.
    - Buttons stay pill-shaped.
    - Seller screens change too, but their layout does not.
- **User decisions (2026-12-07):**
  - Jump to a category with a drop-down like Grab, not chips.
  - Round the corners across the whole app, not only the customer screens.
  - Visuals only. No new features such as reorder, descriptions or filters.
  - A static HTML mockup comes after the plan, before code.
- **Defaults chosen while planning (flagged in the handoff):**
  - The search box stays visible next to the drop-down instead of hiding behind an icon as in Grab, so search is still one tap. This keeps the current search behaviour.
  - Section headings show only the name, with no count; the count appears in the drop-down sheet.
  - The scroll-spy uses one passive scroll listener plus `getBoundingClientRect` on the headings, not `IntersectionObserver`. It is simpler, works in jsdom, and there are only a handful of headings.
- **Constraints:**
  - React/TS, Tailwind v4 tokens in `apps/web/src/index.css`, and the `<dialog>`-based `BottomSheet`. No Radix and no new library on the customer route. The 120 KB gzip JS budget applies (`make size`; the menu chunk is 114.4 KB today).
  - Every control is at least 44 × 44 px, contrast stays at AA, and reduced motion is respected: no smooth scroll when the customer asks for less motion.
  - IME safety: the search `<input>` stays at the same position in the JSX tree whether or not the drop-down shows, so typing Vietnamese is never interrupted by a remount.
  - Vietnamese copy. No plan or phase numbers in code, tests or commits.
- **Non-goals:**
  - API, schema, payload or `menu.updated` changes.
  - Product descriptions, dietary filters, promo bars, reorder.
  - Seller screen layout, palette and brand.
  - Creating categories for tiendouong. The seller does this in Danh mục; see the open questions.
- **Acceptance criteria:**
  1. With two or more groups:
     - every section heading renders in the seller's order, with "Khác" last;
     - the drop-down names the first section at the top of the page and changes after scrolling past the next heading;
     - choosing a category in the sheet puts that heading under the sticky row and focuses it.
  2. With one group, there is no heading, no drop-down and no sheet.
  3. Search:
     - typing hides the sections and the drop-down and shows "N món phù hợp";
     - the input keeps focus and its value while you type;
     - clearing it brings the sections back.
  4. Photos are 96 px; names are 16 px and cut to 2 lines; the steppers, toast, cart and order flow behave exactly as before.
  5. The radius tokens are raised, sheets have 24 px top corners, buttons are still `rounded-full`, and the print view is unchanged.
  6. These all pass:
     - `pnpm test` in `apps/web`;
     - `make lint`;
     - `make build`;
     - the chromium e2e suite;
     - `make size` with the menu chunk at or under 120 KB.
  7. `docs/design.md` describes the section layout and the new corner rule. The old grid and chip rules are removed.

## Phases

| # | Phase | Status | Depends on |
|---|-------|--------|-----------|
| 1 | [Radius tokens across the app](phase-01-radius-tokens.md) | completed | mockup approved |
| 2 | [Category sections and drop-down](phase-02-category-sections.md) | completed | 1 |
| 3 | [Product row polish](phase-03-product-row-polish.md) | completed | 2 |
| 4 | [Tests, docs, size and review](phase-04-tests-docs-verify.md) | completed | 2, 3 |

Phases 2 and 3 both touch `product-card.tsx`, so they run one after the other, not in parallel.

## Results (2026-12-07)

- Web unit tests: 235 of 235 pass. `make lint` passes with 0 issues. `make build` passes.
- Size: the customer menu route is 114.8 KB gzip of 120 KB, and the order status route is 104.5 KB. Both were built into a scratch outDir.
- Chromium e2e: 16 of 16 pass on the local compose stack, with the Postgres AppArmor override. `customer-cancel` and `unconfirmed-prompt` need `psql`, which this machine lacks, so they ran with a shim that calls `docker exec` into the compose Postgres. `categories`, `menus` and `variants` were run again after the review fixes and pass.
- Review: no critical findings. Two fixes were applied. Starting a search while scrolled deep now pulls the top of the results up under the sticky row, and a unit test covers it. The section pin now also clears on `pointerdown`, so dragging the scrollbar updates the button name.
- Not fixed, all minor:
  - If a `menu.updated` event removes the picker while its sheet is open, focus falls to `body`.
  - The jsdom `<dialog>` polyfill does not restore focus, so the unit test cannot prove the focus order. The Chromium e2e does prove it.
  - `useActiveSection` has no dedicated hook test.
  - Each section and its list both carry the category name, so a screen reader reads it twice.
- Docs: `docs/design.md`, `docs/acceptance-p0.md` and `docs/api.md` now describe sections, the drop-down and the corner scale.

### Deployed to tiendouong (2026-12-07 21:30 +07)

- **Revision:** the working tree on `7535d2c`, with the variants change and this change both uncommitted. Deployed with `make homelab-up CUSTOMER=tiendouong`. The API source has not changed since the 20:27 variants deploy and the latest migration is still `000010`, so only the `web` container was recreated. `api` and `postgres` kept running.
- **Checks:**
  - `api` and `postgres` are healthy.
  - `https://tiendouong-api.sidecup.app/api/healthz` returns 200 JSON.
  - `https://tiendouong.sidecup.app/` serves `index-nyvkQwcX.js`.
  - The menu chunk `page-DLGhQmyA.js` contains "Danh mục: " and "món phù hợp", and no longer contains "Lọc danh mục".
  - The CSS has `rounded-xl` at 18px and `rounded-t-2xl` at 24px.
- **Live data (read-only query):** 7 categories, and 10 of the 29 products are assigned. Cà phê has 2, Nước Ép 3, Sữa tươi 2 and Sữa chua 3. Trà nước trái ngâm, Sinh tố and Ca cao have none, so they are hidden. Customers therefore see four sections plus "Khác", which holds the other 19 products.
- **Not checked:** the menu on a phone. Opening a real table link records a page view in the shop's funnel, so this is left to the owner.
- **Rollback:** `docker tag sidecup-tiendouong-web:before-sections sidecup-tiendouong-web`, then run the homelab compose command for tiendouong with `up -d --no-build web`. The API also has a `:before-sections` tag, but it is the same image as the one running now.

## Risks

- **The menu chunk is close to the budget** (114.4 KB of 120 KB). Mitigation:
  - Deleting `category-home`, `category-bar` and `category-list`, plus the scoped-search code, should free more than the new picker and scroll hook add.
  - Check `make size` at the end of phase 2.
- **Focus after the sheet closes.** `BottomSheet` closes the `<dialog>` before unmount, so the browser puts focus back on the drop-down button. The heading focus therefore runs in an effect after the sheet unmounts, which is later than that restore. A unit test covers it.
- **Tiendouong has no categories yet.** After deploy, the menu still looks flat until the seller creates categories and assigns products. Tell the owner.
- **Duplicate controls.** A product in two categories has two "Thêm 1 … lạnh" buttons on the page. Tests must pick within a section or use `.first()`. `addToCart` in the e2e fixtures already uses `.first()`.

## Open questions

- Who creates the tiendouong categories (Cà phê, Cacao, Trà, Nước ép, Sinh tố, Sữa chua, …) and assigns the 29 products? Data entry by us would be a live data change and needs a backup and approval first.
- The variants change is deployed on tiendouong but not committed. It should be committed before this work starts, so the two changes can be reviewed and rolled back separately.
