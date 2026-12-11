---
phase: 10
title: "Ưu đãi trong giỏ hàng của khách và trên đơn"
status: completed
priority: P1
effort: "1d"
dependencies: [8, 9]
---

# Phase 10: Ưu đãi trong giỏ hàng của khách và trên đơn

## Tổng quan

Trong giỏ hàng, khách thấy danh sách ưu đãi của quán. Mỗi ưu đãi hiện số tiền được giảm, hoặc câu gợi ý nếu chưa áp được. Khách chọn tối đa một ưu đãi, và tổng tiền đổi theo. Web gọi báo giá (phase 8) mỗi khi giỏ đổi, debounce 300 ms, và huỷ request cũ bằng `AbortController`. Trang đơn của khách và thẻ đơn của người bán hiện phần giảm.

Web không tự tính tiền giảm. Mọi số đến từ báo giá.

## Ràng buộc

- Không thêm thư viện. Route khách giữ ngân sách 120 KB gzip (`pnpm size`).
- `customer-menu`, `customer-order` và `seller-orders` không chứa tên loại ưu đãi. Gate: `grep -rnE 'buy_get|item_discount|order_discount|bundle_price' apps/web/src/features/customer-menu apps/web/src/features/customer-order apps/web/src/features/seller-orders apps/web/src/shared` không in gì.
- Không gọi báo giá khi `menu.campaigns` rỗng hoặc giỏ rỗng.
- Vùng bấm tối thiểu 44 px. Chữ tiếng Việt có dấu. Dấu trừ tiền dùng `−` (U+2212).
- Lệnh web chạy trong `apps/web`, qua `ak host gate --`.

## Tasks

### Task 10.1: Kiểu và API

- **Target files:**
  - `apps/web/src/features/customer-menu/api.ts`
  - `apps/web/src/shared/api/orders.ts`
- **Steps:**
  1. Trong `customer-menu/api.ts`:
     - thêm `export type CampaignSummary = { id: string; name: string; description: string }`;
     - thêm `campaigns: CampaignSummary[]` vào `Menu`, và `campaigns?: CampaignSummary[]` vào `MenuUpdate`;
     - thêm `campaign_id?: string; expected_total?: number` vào `CreateOrderBody`;
     - thêm các kiểu `QuoteOffer` và `Quote` khớp JSON của phase 8 (`subtotal`, `offers[]` gồm `id`, `name`, `description`, `eligible`, `reason?`, `hint?`, `discount`, `total`, `lines[{index, discount}]`);
     - thêm `export function getQuote(token: string, items: CreateOrderLine[], signal: AbortSignal): Promise<Quote>`, gọi `POST /api/t/${token}/quote` bằng hàm HTTP mà `createOrder` đang dùng, có truyền `signal`. Nếu hàm HTTP đó chưa nhận `signal`, thêm tham số tuỳ chọn vào `shared/api/http.ts` mà không đổi hành vi hiện có.
  2. Trong `shared/api/orders.ts`:
     - `OrderItem` thêm `discount?: number`;
     - `OrderBase` thêm `subtotal: number; discount_total: number; campaign_name: string | null`.
  3. Trong `hooks/use-menu.ts`, ở chỗ gộp `menu.updated` (dòng 77): thêm `campaigns: upd.campaigns ?? s.menu.campaigns`.
- **Verify:** `cd apps/web && ak host gate -- pnpm typecheck` thoát 0. Nếu mock hoặc test cũ thiếu trường mới, sửa ở Task 10.4.

### Task 10.2: Logic thuần về lựa chọn ưu đãi

- **Goal:** mọi quyết định nằm trong hàm thuần có test. Component chỉ hiển thị.
- **Target files:**
  - mới `apps/web/src/features/customer-menu/offers.ts`
  - mới `apps/web/src/features/customer-menu/offers.test.ts`
- **Steps:**
  1. Viết:
     ```ts
     export type QuoteState =
       | { status: "idle" }
       | { status: "loading"; cartKey: string }
       | { status: "ready"; cartKey: string; quote: Quote }
       | { status: "error"; cartKey: string };

     // cartKey: chuỗi ổn định của các dòng gửi báo giá; đổi khi giỏ đổi.
     export function cartKey(items: CreateOrderLine[]): string; // JSON.stringify(items)

     // Báo giá hiện tại có khớp giỏ không; không khớp thì chưa được đặt đơn kèm ưu đãi.
     export function isFresh(q: QuoteState, key: string): q is Extract<QuoteState, { status: "ready" }>;

     // Ưu đãi để hiện: lấy từ báo giá nếu khớp giỏ, ngược lại lấy danh sách menu, chưa có số.
     export function offerRows(campaigns: CampaignSummary[], q: QuoteState, key: string): OfferRow[];
     // OfferRow = { id, name, description, state: "pending" | "eligible" | "ineligible", discount?, hint? }

     // Chọn được khi eligible; ưu đãi đã chọn mà hết áp được thì tự bỏ chọn.
     export function reconcileSelection(selected: string | null, rows: OfferRow[]): string | null;

     // Tổng hiển thị và dữ liệu gửi kèm đơn.
     export function checkout(subtotal: number, selected: string | null, q: QuoteState, key: string):
       | { kind: "plain"; total: number }
       | { kind: "campaign"; total: number; discount: number; campaign_id: string; expected_total: number }
       | { kind: "waiting" }; // đã chọn ưu đãi nhưng báo giá chưa khớp giỏ
     ```
  2. Quy tắc `reconcileSelection`:
     - nếu `selected` không còn trong `rows`, trả `null`;
     - nếu hàng tương ứng có `state === "ineligible"`, trả `null`;
     - `pending` giữ nguyên.
  3. Test bảng, tối thiểu:
     1. Chưa có báo giá: mọi hàng là `pending`; `checkout` khi chưa chọn trả `plain`.
     2. Báo giá khớp giỏ, chọn ưu đãi eligible: `campaign` với `expected_total === offer.total`.
     3. Giỏ đổi sau báo giá (`key` khác): `checkout` khi đã chọn trả `waiting`.
     4. Ưu đãi đã chọn bị gỡ khỏi `menu.campaigns`: `reconcileSelection` trả `null`.
     5. Ưu đãi đã chọn thành `ineligible` sau báo giá mới: trả `null`.
     6. Báo giá lỗi (`status: "error"`): mọi hàng `pending`; `checkout` khi đã chọn trả `waiting`. Task 10.3 sẽ bỏ chọn khi lỗi.
- **Verify:** `cd apps/web && ak host gate -- pnpm vitest run src/features/customer-menu/offers.test.ts` thoát 0.

### Task 10.3: Hook báo giá, danh sách ưu đãi và nối vào giỏ

- **Target files:**
  - mới `apps/web/src/features/customer-menu/hooks/use-quote.ts`
  - mới `apps/web/src/features/customer-menu/components/offer-list.tsx`
  - `apps/web/src/features/customer-menu/components/cart-sheet.tsx`
  - `apps/web/src/features/customer-menu/page.tsx`
- **Steps:**
  1. `useQuote(token, items, enabled): QuoteState`:
     - khi `!enabled` (không có ưu đãi hoặc giỏ rỗng), trả `idle` và không gọi mạng;
     - đổi `cartKey` thì chuyển sang `loading`, đợi 300 ms (`setTimeout`), rồi gọi `getQuote` với `AbortController` mới;
     - cleanup huỷ timer và `abort()`;
     - lỗi `AbortError` thì bỏ qua; mọi lỗi khác, kể cả 429, chuyển sang `error`;
     - nhận `menu.campaigns` đổi (đổi theo danh sách id) thì cũng báo giá lại.
  2. `OfferList`, hiển thị trong `cart-sheet.tsx` ngay trên dòng "Tổng" (khoảng dòng 250). Chỉ hiện khi `rows.length > 0`.
     - Tiêu đề `Ưu đãi`. Mỗi hàng là một nút radio (`role="radio"`, nằm trong `role="radiogroup"`), cao tối thiểu 44 px, gồm tên, mô tả, và một trong ba nội dung phụ:
       - `pending`: `Đang tính…`;
       - `eligible`: `−15.000đ` (dùng `formatVND`);
       - `ineligible`: câu `hint`.
     - Hàng `ineligible` có `aria-disabled` và không chọn được. Bấm lại hàng đang chọn thì bỏ chọn.
     - Khi `QuoteState` là `error`: hiện một dòng `Chưa tính được ưu đãi lúc này` và gọi `onSelect(null)`.
  3. Dòng tiền trong `cart-sheet.tsx`, lấy từ `checkout(...)`:
     - `plain`: như hiện tại;
     - `campaign`: ba dòng `Tạm tính`, `Ưu đãi <tên>` với `−X`, và `Tổng`;
     - `waiting`: dòng `Tổng` hiện `Đang tính…`.
     - Nút đặt bị `disabled` khi `waiting`, với nhãn `Đang tính ưu đãi…`. Giữ nguyên `blockedReason` cũ.
  4. Trong `page.tsx`:
     - state `selectedCampaign: string | null`;
     - gọi `useQuote` và áp `reconcileSelection` trong `useEffect` khi `rows` đổi;
     - trong `placeOrder`, nếu `checkout` là `campaign` thì thêm `campaign_id` và `expected_total` vào body.
  5. Xử lý 409 `CAMPAIGN_UNAVAILABLE` khi đặt. Đọc `reason` và `hint` từ lỗi API; xem `shared/api/errors.ts` để biết cách lấy `details`.
     - Hiện `hint` (hoặc `Ưu đãi không còn áp dụng, vui lòng xem lại giỏ hàng`) ở chỗ lỗi submit hiện có.
     - Nếu `reason !== "total_changed"` thì bỏ chọn ưu đãi.
     - Buộc báo giá lại. Có thể thêm `refresh()` vào kết quả của `useQuote`, hoặc tăng một bộ đếm nằm trong dependency.
     - Không xoá idempotency key; 409 không tạo đơn, nên lần gửi sau dùng lại key là an toàn.
- **Verify:**
  - `cd apps/web && ak host gate -- pnpm typecheck && ak host gate -- pnpm lint` thoát 0.
  - Chạy lệnh grep ở phần Ràng buộc: không in gì.

### Task 10.4: Phần giảm trên trang đơn của khách và thẻ đơn người bán; mock và test

- **Target files:**
  - `apps/web/src/features/customer-order/components/order-items.tsx` (dòng 19 và 27)
  - `apps/web/src/features/seller-orders/components/order-card.tsx` (dòng 79)
  - trang chi tiết đơn người bán `apps/web/src/features/seller-orders/pages/order-detail.tsx`, nếu trang này hiện tổng riêng
  - `apps/web/src/mocks/customer-handlers.ts`
  - `apps/web/src/features/customer-menu/page.test.tsx`
- **Steps:**
  1. `order-items.tsx`:
     - dòng có `discount > 0` hiện thêm dòng nhỏ `−X` dưới thành tiền;
     - nếu `discount_total > 0`, trước `Tổng` hiện `Tạm tính <subtotal>` và `Ưu đãi <campaign_name>: −<discount_total>`.
  2. `order-card.tsx`: nếu `discount_total > 0`, hiện nhãn nhỏ `Ưu đãi −X` cạnh tổng. Tổng vẫn là `total`, tức số khách phải trả.
  3. Mock:
     - `GET /api/t/:token` trả thêm `campaigns: []`;
     - thêm `http.post("/api/t/:token/quote", …)` trả `{ subtotal, offers: [] }`;
     - mock đơn trả `subtotal = total`, `discount_total: 0`, `campaign_name: null`.

     Sửa dữ liệu mock và test cũ chỉ ở mức thêm trường. Không nới assertion cũ.
  4. Test trong `page.test.tsx`, dùng `server.use(...)` của msw như các test hiện có:
     1. Menu có một ưu đãi, báo giá trả offer eligible giảm 15.000đ: sau khi thêm món, chọn ưu đãi thì thấy `−15.000đ` và tổng mới. Bấm đặt: body gửi đi có `campaign_id` và `expected_total` đúng.
     2. Menu `campaigns: []`: không có request báo giá nào (đếm bằng biến trong handler).
     3. Đặt đơn nhận 409 `CAMPAIGN_UNAVAILABLE` với `reason: "limit_reached"` và `hint`: hiện `hint` và ưu đãi bị bỏ chọn.

     Dùng fake timer của vitest hoặc `waitFor` cho debounce 300 ms, theo cách test hiện có xử lý thời gian.
- **Verify:**
  - `cd apps/web && ak host gate -- pnpm test` thoát 0.
  - `cd apps/web && ak host gate -- pnpm build && ak host gate -- pnpm size` thoát 0, route `/t/:token` vẫn ≤ 120 KB.

## Điều chỉnh theo mockup B

Giao diện theo `mockups/campaigns-b-guided-cards.html` thay cho mô tả kiểu A ở trên:

- Trên menu có dải "Ưu đãi hôm nay · chọn trong giỏ", cuộn ngang. Khi không có ưu đãi thì dải ẩn.
- Thanh giỏ mời "Có ưu đãi −X · mở giỏ để áp dụng" khi chưa chọn ưu đãi mà có ưu đãi đủ điều kiện. Tổng trên thanh là tổng sau ưu đãi.
- Trong giỏ, ưu đãi là các thẻ dạng radio, chọn tối đa 1, bấm lại thì bỏ chọn:
  - nhãn "Tiết kiệm nhất" khi có từ 2 ưu đãi đủ điều kiện;
  - thẻ chưa đủ điều kiện có viền đứt và câu gợi ý;
  - banner "Đã áp dụng … · tiết kiệm −X".
- Dòng giỏ có phần giảm thì gạch giá gốc. Phần tiền ghi Tạm tính, "Ưu đãi <tên>" và Tổng.
- `cartKey(items, campaignIds)` có cả id ưu đãi, để menu đổi ưu đãi thì báo giá lại.
- `lineDiscounts` chia phần giảm của dòng đã gộp phía server về các dòng giỏ, theo thứ tự xuất hiện.

## Đánh giá rủi ro

| Rủi ro | Ảnh hưởng | Chặn bằng |
|---|---|---|
| Đặt đơn bằng báo giá cũ | Server trả 409 `total_changed` | Trạng thái `waiting` khoá nút; server vẫn là chốt chặn cuối |
| 429 khi khách sửa giỏ liên tục | Không thấy số giảm | Debounce 300 ms; lỗi thì bỏ chọn và đặt đơn thường vẫn được |
| Vượt 120 KB | `make size` hỏng | Không thêm thư viện; component nhỏ, không lazy |
| Ưu đãi tắt khi giỏ đang mở | Hàng biến mất | `menu.updated` cập nhật `campaigns`, và `reconcileSelection` bỏ chọn |

## Failure Protocol
If any Verify step does not meet its stated pass condition, STOP this phase.
Do not improvise a fix, retry blindly, or reason around the failure.
Spawn the `kongming` subagent for next-step counsel and pass:
- the phase and task id,
- what you attempted (the steps you ran),
- the exact command and its full output,
- the pass condition it failed to meet.
Apply kongming's guidance, then re-run the Verify step.
If `kongming` cannot be spawned in this environment, STOP and report the same
failure evidence to the user. Never continue by self-reasoning.
