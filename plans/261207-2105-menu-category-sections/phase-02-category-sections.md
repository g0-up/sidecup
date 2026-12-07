---
phase: 2
title: "Category sections and drop-down"
status: completed
priority: P1
effort: "6h"
dependencies: [1]
---

# Phase 2: Category sections and drop-down

## Goal
With two or more groups, the customer menu is one page of category sections. A sticky drop-down shows the section in view and jumps to another. Search works over every product, as today.

## Files to Create / Modify
- Rewrite: `apps/web/src/features/customer-menu/components/menu-browser.tsx`. Remove the `View` state, the "‹ Danh mục" back button, the chips and the scoped search.
- Create: `apps/web/src/features/customer-menu/components/category-sections.tsx`. It renders `<section aria-labelledby>` with an `h2` (`tabIndex=-1`, `scroll-mt-*` equal to the sticky row height) and then `ProductCards`.
- Create: `apps/web/src/features/customer-menu/components/category-picker.tsx`. It holds the drop-down button and the `BottomSheet` list.
- Create: `apps/web/src/features/customer-menu/hooks/use-active-section.ts`. It is the scroll-spy.
- Modify: `apps/web/src/features/customer-menu/search.ts`.
  - Add a pure function `activeSectionIndex(tops: number[], offset: number): number`.
  - Drop `ALL_GROUP_ID` if nothing else uses it.
- Delete: `components/category-home.tsx`, `components/category-bar.tsx` and `components/category-list.tsx`.

## Tasks & Steps
1. **Layout of the sticky row** (`sticky top-0 z-30 border-b bg-background/95 backdrop-blur`, `px-4 py-2`, `flex gap-2`):
   - When grouped and not searching:
     - `CategoryPicker` button: `h-11 flex-[1.2] min-w-0 rounded-full border`, truncated name and a `ChevronDown`. Its accessible name is "Danh mục: {name}".
     - Then the search box (`flex-1`).
   - When searching or flat: the search box only, full width.
   - Keep the `<Input>` at the same position in the tree in every state. Render the picker as a conditional sibling *before* it (`{showPicker && <CategoryPicker/>}`), so React never remounts the input while the customer types with IME.
   - The placeholder is always "Tìm món…".
2. **Sections:** `groupByCategory` as today. Each section:
   - `h2` with `id="sec-{group.id}"`, `text-xl font-bold px-4 pt-6 pb-1`;
   - then `ProductCards products={g.products} label={g.name}`.

   With one group (`flat`), render `ProductCards` directly with no heading, label "Tất cả món".
3. **Scroll-spy** (`useActiveSection(ids, stickyRef)`):
   - Use one passive `scroll` listener, throttled with `requestAnimationFrame`.
   - Read each heading's `getBoundingClientRect().top`.
   - `activeSectionIndex` returns the last index whose top is ≤ the sticky row's bottom + 8 px, and 0 when none is.
   - Recompute when `ids` change. If the active group was removed by `menu.updated`, the index clamps back into range.
   - Clean up the listener and any pending frame.
4. **Picker sheet:**
   - `BottomSheet` with `title="Danh mục"`.
   - A `<ul>` of buttons, each `min-h-12 w-full flex justify-between rounded-lg px-3`, showing the name and "{n} món".
   - The active row has `aria-current="true"` and a `Check` icon, and is navy on `bg-secondary`.
   - Choosing a row stores the target id in a ref and calls `onOpenChange(false)`.
   - In an effect that runs once the sheet has closed (`open === false && target`):
     - call `heading.scrollIntoView({ block: "start", behavior: reduced ? "auto" : "smooth" })`;
     - call `heading.focus({ preventScroll: true })`;
     - clear the target.

   Because `BottomSheet` closes the dialog before unmount, the browser restores focus to the picker button first, and the heading focus then overrides it.
5. **Search:** reuse the existing `found` list and the "N món phù hợp" heading, plus the empty state "Không tìm thấy món phù hợp.". Keep the `role="status"` live count. Remove `elsewhere` and `onSearchAll`.
6. When the search clears, do not scroll. The sections reappear at the current scroll position, which is acceptable.
7. Run `make size` once the phase is done. Removing the grid, chip and scoped-search code should keep the menu chunk ≤ 114.4 KB; record the number.

## Verification
- `pnpm test` in `apps/web`. Phase 4 rewrites the category tests, but run the cart and steppers tests now; they must still pass.
- Add a unit test for `activeSectionIndex` covering: all headings below the bar → 0; the second heading at the bar → 1; the last heading scrolled past → the last index.
- Manual check at 375 px in the dev server, against the mockup.

## Risk / Rollback
- Focus timing with the native dialog is the main risk; a test covers it in phase 4.
- To roll back, revert the files in this phase. Nothing else depends on them.
