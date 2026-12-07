---
phase: 4
title: "Tests, docs, size and review"
status: completed
priority: P1
effort: "4h"
dependencies: [2, 3]
---

# Phase 4: Tests, docs, size and review

## Goal
The tests cover the section layout, the docs describe it, and every quality gate passes.

## Files to Create / Modify
- Modify: `apps/web/src/features/customer-menu/page.test.tsx`, the `describe("danh mục, tìm món và nút +/−")` block.
- Modify: `apps/web/src/features/customer-menu/search.test.ts`: add `activeSectionIndex`, and drop `ALL_GROUP_ID` if it was removed.
- Modify: `apps/web/e2e/categories.spec.ts` and `apps/web/e2e/fixtures.ts`. In `addToCart`, drop the "Tất cả món" fallback; the plus button is always on the page now.
- Modify: `docs/design.md`:
  - in "Màu và hình khối", replace the corner rule;
  - in "Thẻ món và danh mục", replace the grid, chip and scoped-search bullets with the section and drop-down rule, and the 96 px photo rule.
- Modify: `docs/acceptance-p0.md`, only if a row there names the category grid.

## Tasks & Steps
1. **Unit tests** in `page.test.tsx`. Replace the grid tests with:
   - "mỗi danh mục một tiêu đề, theo thứ tự người bán, Khác ở cuối; món nhiều danh mục có ở mỗi mục":
     - the `h2` names are `["Bán chạy", "Cà phê", "Trà", "Khác"]`;
     - the lists inside each section are correct.
   - "Danh mục mở sheet; chọn mục cuộn tới và focus tiêu đề":
     - stub `Element.prototype.scrollIntoView`;
     - click "Danh mục: Bán chạy", then "Trà" in the dialog;
     - the dialog is gone, `scrollIntoView` was called on the Trà heading, and the Trà heading has focus.
   - "tìm thì ẩn danh mục, ra kết quả không trùng; xoá chữ hiện lại các mục; ô tìm không bị dựng lại":
     - keep a reference to the input element and assert it is the same node after typing.
   - Keep "chưa có danh mục nào thì hiện thẳng danh sách…", and also assert that it has no "Danh mục:" button.
   - Delete the scoped-search test ("tìm trong danh mục không ra…").
   - Update the first test, "hiện bàn, ETA, ô danh mục…", to section headings.
2. **e2e** `categories.spec.ts`:
   - The flow up to creating the categories and assigning tea stays.
   - Then on the open customer page, wait (≤ 20 s for WebSocket or polling) until the headings read `[newCat, teaCat, "Khác"]`.
   - Open the drop-down, choose `teaCat`, and assert that the heading is in the viewport and has focus.
   - Search "nong" and get only the tea; clear the search.
   - Add the hot tea from its section, then order. The order has the hot type.
   - The rest stays as today: delete the categories in `finally`.
   - Rename the test to describe the new flow.
3. Run all gates:
   - `cd apps/web && pnpm test`;
   - `make lint`;
   - `make build`;
   - the size check: build into the scratch outDir and run the size script, as in the last plan, because the `.vite` folder in the web build output is owned by root;
   - chromium e2e on the local stack: start Postgres with the AppArmor override, then `pnpm exec playwright test --project=chromium`. Stop the stack afterwards.
4. **Docs:** update `docs/design.md` as listed above, and check its links.
5. **Review:** run a code-reviewer pass on the diff, focused on focus management, IME stability, the scroll listener cleanup and a11y names. Fix the findings, then rerun the affected tests.
6. **Plan:** set the phase statuses, and record the size number and the gate results in `plan.md`.

## Verification
- All gates above are green, and the menu chunk is ≤ 120 KB, with the number recorded.
- `docs/design.md` no longer mentions "lưới ô danh mục", "Lọc danh mục" or "Góc gần vuông".

## Deploy (not part of this plan's authorisation)
Deploying to tiendouong needs the owner's go-ahead (`/ak-deploy tiendouong`). This change has no migration, so a deploy is `make homelab-up CUSTOMER=tiendouong` followed by checks of health, the served chunks and the menu on a phone. Rollback is re-tagging the previous web image. Tell the owner the sections appear only after categories are created.
