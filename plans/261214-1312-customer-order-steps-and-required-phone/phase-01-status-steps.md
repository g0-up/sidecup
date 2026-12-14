---
phase: 1
title: "Thanh bước tích đúng nhịp"
status: completed
priority: P1
effort: "1h"
dependencies: []
---

# Phase 1: Thanh bước tích đúng nhịp

## Mục tiêu

Bước nào trạng thái đơn đã đạt tới thì có tích xanh ngay; bước kế tiếp là bước đang chờ.

## Bối cảnh

`StatusSteps` trong `apps/web/src/features/customer-order/components/status-steps.tsx` hiện tính:

```ts
const done = i < current || status === "paid";
const active = i === current && status !== "paid";
```

`current` là chỉ số của bước khớp với `status`. Vì vậy bước của chính trạng thái hiện tại bị vẽ thành vòng nhấp nháy thay vì tích xanh, nên khách luôn thấy chậm một bước. Component chỉ được dùng ở `customer-order/page.tsx:111`, và chỉ render khi đơn còn mở hoặc đã `paid`.

## Hành vi đích

| Trạng thái | Đã gửi | Quán nhận | Mang ra | Đã nhận nước |
|---|---|---|---|---|
| `sent` | ✓ | đang chờ | chưa | chưa |
| `accepted` | ✓ | ✓ | đang chờ | chưa |
| `delivering` | ✓ | ✓ | ✓ | đang chờ |
| `paid` | ✓ | ✓ | ✓ | ✓ |

"Đang chờ" giữ nguyên kiểu hiện có: viền `primary`, `motion-safe:animate-pulse`, nhãn đậm, `aria-current="step"`. "Chưa" giữ kiểu viền mờ, hiện số thứ tự.

## File

- Sửa: `apps/web/src/features/customer-order/components/status-steps.tsx`
- Tạo: `apps/web/src/features/customer-order/components/status-steps.test.tsx`

## Các bước

1. Đổi cách tính trong `StatusSteps`:
   ```ts
   const done = i <= current;
   const active = i === current + 1;
   ```
   Với `paid`, `current = 3`, nên cả bốn bước đều `done` và không bước nào `active`. Không cần nhánh riêng cho `paid` nữa.
2. Viết `status-steps.test.tsx` (Vitest và Testing Library, theo mẫu test khác trong `features/customer-order`). Mỗi trạng thái `sent`, `accepted`, `delivering`, `paid` là một case, kiểm:
   - số bước có tích (đếm phần tử `li` không hiện số thứ tự, hoặc dựa vào class `bg-success`; ưu tiên kiểm qua nội dung: bước đã xong không hiện chữ số);
   - phần tử có `aria-current="step"` mang đúng nhãn bước đang chờ, và với `paid` thì không có phần tử nào mang `aria-current`.
3. Chạy lại `customer-order/page.test.tsx` để chắc không test nào đang dựa vào kiểu cũ.

## Kiểm tra

- `cd apps/web && ak host gate -- pnpm vitest run src/features/customer-order`
- `cd apps/web && pnpm typecheck && pnpm lint`

## Tiêu chí xong

- Test mới xanh cho đủ bốn trạng thái theo bảng trên.
- Không test nào trong `customer-order` bị đỏ.

## Rủi ro và quay lui

Chỉ đổi hai dòng tính toán trong một component hiển thị. Quay lui bằng cách revert commit.
