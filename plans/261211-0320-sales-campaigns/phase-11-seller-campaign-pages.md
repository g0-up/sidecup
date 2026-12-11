---
phase: 11
title: "Trang quản lý ưu đãi của người bán"
status: completed
priority: P1
effort: "1.5d"
dependencies: [5]
---

# Phase 11: Trang quản lý ưu đãi của người bán

## Tổng quan

Phase này tạo feature web `admin-campaigns`. Người bán xem danh sách ưu đãi (trạng thái, lượt dùng), tạo và sửa ưu đãi bằng form riêng cho từng loại, bật/tắt và xoá. Mỗi loại là một file trong `components/kinds/`, được nạp bằng `import.meta.glob`. Nhờ vậy thêm loại thứ năm chỉ cần thêm một file web (xem phase 12). Form chỉ hiện những loại có ở **cả** server (`GET /api/seller/campaign-kinds`) và web.

Phase này chỉ phụ thuộc phase 5, nên chạy song song được với phase 6–10.

## Ràng buộc

- Theo mẫu `features/admin-sales`:
  - `api.ts` có query key và các hàm gọi API;
  - `routes.ts` khai route lazy;
  - `pages/list.tsx` dùng `useQuery`;
  - form nằm trong dialog (`SaleFormDialog`).
- Dùng lại:
  - `OpenHoursEditor` (`features/admin-partners/components/open-hours-editor.tsx`) cho khung giờ;
  - `productsKey` + hàm list trong `admin-products/api.ts`;
  - `categoriesKey` + hàm list trong `admin-categories/api.ts`;
  - `partnersKey` + hàm list trong `admin-partners/api.ts`.
- Chữ tiếng Việt có dấu. Vùng bấm ≥ 44 px. Không thêm thư viện.
- Chunk người bán không tính vào ngân sách 120 KB; vẫn phải lazy qua `routes.ts`.

## Tasks

### Task 11.1: API, route và mục điều hướng

- **Target files:**
  - mới `apps/web/src/features/admin-campaigns/api.ts`
  - mới `apps/web/src/features/admin-campaigns/routes.ts`
  - `apps/web/src/app/routes/seller.tsx`
  - `apps/web/src/app/seller-layout.tsx` (danh sách nav, dòng 31–38)
- **Steps:**
  1. `api.ts`:
     - kiểu `Campaign` khớp `View` của phase 5: `id`, `name`, `description`, `active`, `kind`, `config_version`, `config: unknown`, `conditions: Condition[]`, `limits: Limit[]`, `starts_at`, `ends_at`, `schedule`, `partner_ids`, `status: "running" | "scheduled" | "expired" | "exhausted" | "off"`, `usage: { total; today }`;
     - kiểu `CampaignInput`;
     - `campaignsKey = ["seller", "campaigns"] as const` và `campaignKindsKey`;
     - các hàm `listCampaigns`, `getCampaign`, `createCampaign`, `updateCampaign`, `deleteCampaign`, `setCampaignActive`, `listCampaignKinds`.
  2. `routes.ts`: `[{ path: "campaigns", lazy: () => import("./pages/list") }]`. Trong `seller.tsx`, thêm `...campaignsRoutes` ngay sau `...salesRoutes`.
  3. Nav, sau mục "Sale": `{ to: "/seller/campaigns", label: "Ưu đãi" }`.
- **Verify:** `cd apps/web && ak host gate -- pnpm typecheck` thoát 0. Trang chưa có sẽ được thêm ở Task 11.3; nếu `typecheck` hỏng chỉ vì import trang chưa tồn tại, tạo `pages/list.tsx` tối thiểu (`export function Component() { return null }`) rồi làm tiếp.

### Task 11.2: Hệ form theo loại

- **Goal:** mỗi loại là một file độc lập, nạp tự động.
- **Target files:**
  - mới `apps/web/src/features/admin-campaigns/kinds/registry.ts`
  - mới các file trong `apps/web/src/features/admin-campaigns/kinds/`:
    - `buy-get.tsx`
    - `item-discount.tsx`
    - `order-discount.tsx`
    - `bundle-price.tsx`
  - mới các file trong `apps/web/src/features/admin-campaigns/components/`:
    - `item-group-field.tsx`
    - `adjustment-field.tsx`
    - `conditions-field.tsx`
    - `limits-field.tsx`
  - mới `apps/web/src/features/admin-campaigns/kinds/registry.test.ts`
- **Steps:**
  1. `registry.ts`:
     ```ts
     export interface KindForm<C = any> {
       kind: string;            // khớp tên kind phía server
       label: string;           // "Mua X tặng Y"
       description: string;     // một câu giải thích cho người bán
       defaults: () => C;       // config mặc định hợp lệ
       Form: (p: { value: C; onChange: (c: C) => void; errors: Record<string, string> }) => JSX.Element;
     }
     const mods = import.meta.glob<{ default: KindForm }>("./*.tsx", { eager: true });
     export const kindForms: KindForm[] = Object.values(mods).map((m) => m.default);
     // Loại hiển thị: có ở cả server và web, giữ thứ tự của server.
     export function availableKinds(server: { kind: string }[]): KindForm[];
     ```
  2. Các field dùng chung. Mỗi field là component có kiểu `value`/`onChange`, khớp JSON của phase 2–3:
     - `ItemGroupField`: ba lựa chọn `Mọi món` (`{all: true}`), `Chọn món` (`product_ids`) và `Chọn danh mục` (`category_ids`); danh sách tick lấy từ query sản phẩm hoặc danh mục.
     - `AdjustmentField`: `Miễn phí` / `Giảm %` / `Giảm tiền` / `Đồng giá`, kèm ô số tương ứng.
     - `ConditionsField`: hai ô tuỳ chọn, `Đơn tối thiểu (đ)` (`min_subtotal`) và `Số món tối thiểu` (`min_items`). Ô để trống thì không gửi điều kiện đó.
     - `LimitsField`: `Tổng số lượt` (`total`) và `Số lượt mỗi ngày` (`daily`), cùng quy tắc để trống.
  3. Bốn file loại, mỗi file `export default { kind, label, description, defaults, Form } satisfies KindForm<…>`:
     - `buy-get.tsx`, `kind: "buy_get"`, nhãn `Mua X tặng Y`: `buy` (nhóm + số lượng), `get` (nhóm + số lượng), `adjustment`, ô tick `Lặp lại cho mỗi bộ` (`repeat`).
     - `item-discount.tsx`, `"item_discount"`, `Giảm giá món`: nhóm, `adjustment` (không có `Miễn phí` nếu server không cho; xem validate của kind ở phase 4), `max_qty` tuỳ chọn.
     - `order-discount.tsx`, `"order_discount"`, `Giảm giá cả đơn`: `percent` hoặc `amount`, `max_amount` tuỳ chọn khi chọn `percent`.
     - `bundle-price.tsx`, `"bundle_price"`, `Combo đồng giá`: 2 đến 5 ô (nhóm + số lượng), `price`, `repeat`.

     Tên trường JSON phải khớp đúng struct Go của phase 4. Mở `apps/api/internal/features/campaigns/promo/kind_*.go` để đối chiếu tag `json`.
  4. `registry.test.ts`:
     - `kindForms` có đủ bốn kind (kiểm "chứa", không kiểm "đúng bằng 4");
     - mỗi `defaults()` serialize được qua JSON;
     - `availableKinds([{kind:"order_discount"},{kind:"nope"}])` chỉ trả `order_discount`.
- **Verify:** `cd apps/web && ak host gate -- pnpm vitest run src/features/admin-campaigns` thoát 0.

### Task 11.3: Trang danh sách và form dialog

- **Target files:**
  - mới `apps/web/src/features/admin-campaigns/pages/list.tsx`
  - mới `apps/web/src/features/admin-campaigns/components/campaign-form.tsx`
  - mới `apps/web/src/features/admin-campaigns/components/campaign-form.test.tsx`
  - `apps/web/src/mocks/admin-handlers.ts`
- **Steps:**
  1. `list.tsx`, theo `admin-sales/pages/list.tsx`:
     - nút `Tạo ưu đãi`;
     - bảng hoặc thẻ gồm tên, loại (`label`), trạng thái, lượt dùng, quán và nút bật/tắt (switch, gọi `setCampaignActive` rồi invalidate `campaignsKey`);
     - nút `Sửa` và nút `Xoá`. `Xoá` mở dialog xác nhận của UI có sẵn, không dùng `window.confirm`.
     - Nhãn trạng thái:
       - `running`: `Đang chạy`
       - `scheduled`: `Sắp chạy`
       - `expired`: `Đã hết hạn`
       - `exhausted`: `Hết lượt`
       - `off`: `Đang tắt`
     - Lượt dùng: `Đã dùng X · hôm nay Y`.
     - Trạng thái rỗng: `Chưa có ưu đãi nào`.
  2. `campaign-form.tsx` (dialog):
     - Trường chung: tên, mô tả, ô tick `Bật ngay`, chọn loại (chỉ khi tạo mới; khi sửa thì hiện loại dạng chữ, không đổi được), form của loại, điều kiện, giới hạn, ngày bắt đầu/kết thúc (`datetime-local`, gửi ISO có múi giờ), `OpenHoursEditor` cho khung giờ (tuỳ chọn; để trống nghĩa là cả ngày) và chọn quán (ít nhất một).
     - Đổi loại khi tạo mới thì đặt lại config bằng `defaults()`.
     - Gửi bằng `createCampaign` hoặc `updateCampaign`. Lỗi 400 có `fields` thì gắn vào ô tương ứng theo tên field server trả; field không khớp ô nào thì hiện ở đầu form. Đọc `shared/api/errors.ts` để lấy `fields`.
  3. Mock: thêm handler `GET/POST /api/seller/campaigns`, `GET/PUT/DELETE /api/seller/campaigns/:id`, `PUT /api/seller/campaigns/:id/active` và `GET /api/seller/campaign-kinds`, lưu vào `state` như phần sales (khoảng dòng 598).
  4. `campaign-form.test.tsx`:
     1. Tạo `Giảm giá cả đơn` 10%: body POST có `kind: "order_discount"`, `config.type: "percent"`, `config.value: 10`, `partner_ids` khác rỗng.
     2. Mở form sửa: không có ô chọn loại.
     3. Server trả 400 `fields: { name: "…" }`: thông báo hiện dưới ô tên.
- **Verify:** `cd apps/web && ak host gate -- pnpm test && ak host gate -- pnpm typecheck && ak host gate -- pnpm lint` thoát 0.

## Điều chỉnh theo mockup B

Giao diện theo `mockups/campaigns-b-guided-cards.html` thay cho mô tả kiểu A ở trên:

- Tạo/sửa là trang riêng (`/seller/campaigns/new`, `/seller/campaigns/:id`), không dùng dialog. Trang mới chưa có kiểu thì hiện thẻ chọn kiểu; "Đổi kiểu" đưa về bước này. Trang sửa không đổi được kiểu.
- Form chia 5 bước (Quy tắc, Tên hiện cho khách, Khi nào chạy, Điều kiện và giới hạn, Quán áp dụng), có khung "Tóm tắt" dính bên phải và thanh lưu dính đáy. Lưu xong thì về danh sách và báo toast.
- Danh sách là lưới thẻ: nhãn trạng thái, nhãn kiểu, câu quy tắc, thời gian, quán, thanh lượt dùng, công tắc bật/tắt, Sửa, Xoá (có hộp xác nhận). Có bộ lọc theo trạng thái kèm số lượng.
- `KindForm` có thêm `description`, `example` và `suggestName` cho thẻ chọn kiểu và nút "Gợi ý:" tên. Định nghĩa nằm ở `kinds/define.ts`. Registry chỉ glob, để tránh import vòng giữa registry và các file loại.
- Thẻ chọn kiểu theo thứ tự server trả về. Kiểu web chưa biết vẫn hiện trên danh sách, bật/tắt và xoá được, nhưng không sửa được.
- Lỗi kiểm tra của API là 422. `mapServerErrors` đổi `conditions[i]`/`limits[i]` về khoá theo loại; lỗi không có ô riêng hiện ở đầu form.
- `buy_get` không có trường "cùng nhóm" trên JSON. Form tự suy ra từ hai nhóm giống nhau và giữ một ô tick riêng.
- Không kiểm tra tên trùng: server không bắt tên duy nhất.

## Đánh giá rủi ro

| Rủi ro | Ảnh hưởng | Chặn bằng |
|---|---|---|
| Tên field JSON web lệch Go | Server trả 400 trường lạ | Bước 11.2.3 đối chiếu file Go; e2e ở phase 12 tạo ưu đãi thật |
| Loại có ở web nhưng chưa có ở server (hoặc ngược lại) | Người bán chọn loại không lưu được | `availableKinds` lấy giao |
| Giờ địa phương và UTC lệch khi nhập ngày | Ưu đãi chạy lệch giờ | Gửi ISO có offset; e2e kiểm trạng thái `Đang chạy` |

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
