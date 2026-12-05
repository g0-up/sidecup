---
title: Align product sheet choices with hot/cold mockup
date: 2026-12-05
summary: "Sweet/ice back to navy, selected Loại 2px bold, cart paired badge fully coloured"
---

# Align product sheet choices with hot/cold mockup

## What happened
The user asked for the customer product sheet to match `mockup-hot-cold-choice.html`. The shipped version coloured Độ ngọt and Đá by temperature; the mockup keeps them navy. That earlier choice came from the plan's validation log.

## Decision
Follow the mockup, since this is the user's newer request:
- Độ ngọt and Đá use `bg-primary` when selected.
- The selected Loại choice has a 2px temperature-colour border and bold text.
- The cart colours the whole "Nóng · 360ml" badge.

`docs/design.md` and the plan are updated.

## Verification
- typecheck, lint and vitest pass (35 files, 233 tests).
- Playwright screenshots of the cold sheet, hot sheet and cart were compared with the mockup.
- The running mock dev server lacks `public/mockServiceWorker.js`. The screenshot script served the worker from the msw package instead.

## Next steps
Not committed or deployed yet.

> Historical work record — not durable authority. Prefer docs/specs/ADRs for current decisions.
