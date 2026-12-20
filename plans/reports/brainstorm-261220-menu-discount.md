# Brainstorm: Giảm giá toàn menu (hướng B')

Ngày: 2026-12-20. Trạng thái: thiết kế đã chốt hướng, chờ `/ak-plan`.
Mockup tương tác: https://claude.ai/artifact/DjrZXEEepsiNFcZViTfUzL (riêng tư, chỉ chủ sở hữu xem được).

## Outcome

Người bán tự tạo một đợt "giảm giá toàn menu" (ví dụ "Khai trương −5%") cho các quán đã chọn, trong một khoảng thời gian.
Trong đợt đó, khách ở quán được chọn thấy banner, giá gạch và nhãn −% trên từng món, và một dòng riêng trong giỏ.
Khách vẫn dùng được một ưu đãi (voucher) như hiện nay, tính trên giá đã giảm.
Đơn, trang đơn, thẻ đơn của người bán và tin Zalo đều ghi rõ dòng giảm này.

## Constraints

- Engine ưu đãi (`campaigns/promo`) và schema `campaigns` giữ nguyên. Mỗi đơn vẫn chỉ có một ưu đãi.
- Migration chỉ dùng bảng, CHECK, UNIQUE, FK, DEFAULT, index; không trigger hay function.
- Đơn chỉ được ghi qua `orders.Writer`. Các CHECK hiện có (`orders_discount_check`, `orders_campaign_discount_check`, `orders_min_payable_check`) vẫn đúng.
- API khách chỉ được thêm trường (additive), không đổi nghĩa trường cũ.
- Topping không được giảm, giống engine hiện nay.
- UI theo `docs/design.md`: vùng chạm ≥44px, input 16px, `text-success` cho số tiền giảm, gradient chỉ dùng cho một CTA mỗi màn hình.

## Non-goals

- Giảm theo danh mục hoặc theo món, giảm theo khung giờ, giảm khi đơn đạt mức tối thiểu. Những loại này cần hướng D (ưu đãi tự áp dụng, cộng dồn).
- Nhiều đợt giảm chồng nhau trên cùng một quán.
- Cờ "voucher không áp khi đang giảm toàn menu": người dùng quyết định không làm.
- Tách tiền giảm toàn menu trong báo cáo hoa hồng của sale.

## Thiết kế DB (migration `000018_menu_discounts`)

```sql
CREATE TABLE menu_discounts (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL CHECK (char_length(name) BETWEEN 1 AND 40),
  percent     smallint NOT NULL CHECK (percent BETWEEN 1 AND 99),
  starts_at   timestamptz NOT NULL,
  ends_at     timestamptz NOT NULL,
  active      boolean NOT NULL DEFAULT true,
  deleted_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT menu_discounts_window_check CHECK (starts_at < ends_at)
);

CREATE TABLE menu_discount_partners (
  menu_discount_id uuid NOT NULL REFERENCES menu_discounts(id) ON DELETE CASCADE,
  partner_id       uuid NOT NULL REFERENCES partners(id) ON DELETE CASCADE,
  PRIMARY KEY (menu_discount_id, partner_id)
);
CREATE INDEX menu_discount_partners_partner_idx ON menu_discount_partners(partner_id);

ALTER TABLE orders
  ADD COLUMN menu_discount_total    bigint NOT NULL DEFAULT 0 CHECK (menu_discount_total >= 0),
  ADD COLUMN menu_discount_snapshot jsonb,
  ADD CONSTRAINT orders_menu_discount_check
    CHECK ((menu_discount_snapshot IS NULL) = (menu_discount_total = 0));
```

- Bắt buộc có `ends_at` để đợt tự dừng; không có đợt "vô thời hạn".
- `orders.subtotal` vẫn là tổng theo giá bán (đã giảm), nên các CHECK cũ, hoa hồng và báo cáo không đổi công thức. Giá gốc của đơn = `subtotal + menu_discount_total`.
- `menu_discount_snapshot` = `{id, name, percent}` lúc đặt, giống `campaign_snapshot`. Sửa hoặc xoá đợt sau đó không làm đổi đơn cũ.
- Mỗi món trong JSON `items` thêm `list_price` (omitempty). `unit_price` vẫn là giá khách trả.
- Không trùng thời gian trên cùng một quán: kiểm ở tầng ứng dụng trong transaction. Transaction khoá các dòng `partners` liên quan bằng `FOR UPDATE` rồi tìm đợt đang bật, chưa xoá, có `starts_at < $end AND $start < ends_at`. Exclusion constraint không dùng được vì điều kiện trải trên bảng nối.

## Tính giá

- Đợt đang chạy của một quán: `active AND deleted_at IS NULL AND starts_at <= now < ends_at` và có dòng trong `menu_discount_partners`. Nhờ luật không trùng, có tối đa một đợt.
- Giá bán = `min(giá gốc, ceil(giá gốc × (100 − percent) / 100 / 500) × 500)`, tức là làm tròn lên bội số 500đ (đã chốt). Ví dụ 25.000đ −5% = 23.750đ → 24.000đ. `min` giữ cho giá bán không vượt giá gốc khi giá gốc không phải bội số 500đ. Nhãn vẫn ghi đúng % người bán nhập, dù tiền giảm thực tế có thể ít hơn một chút vì làm tròn.
- Giá gốc ở đây là giá menu (đã xử lý ghi đè `menu_items` → `product_variants.price`).
- Áp dụng một chỗ: `catalogOf(table)` trong `orders/service.go` gán `Price` = giá bán và thêm `ListPrice`. `MergeLines`, engine ưu đãi và mức tối thiểu 10.000đ tự nhận giá đã giảm, không cần sửa.
- Điều kiện voucher (đơn tối thiểu, số lượng) tính trên giá đã giảm. Shopify và WooCommerce cũng làm như vậy.

## API

### Người bán (`/api/seller/menu-discounts`)

| Method | Path | Ghi chú |
|---|---|---|
| GET | `/api/seller/menu-discounts` | Danh sách chưa xoá, kèm `status` |
| POST | `/api/seller/menu-discounts` | Tạo |
| GET | `/api/seller/menu-discounts/{id}` | Chi tiết |
| PUT | `/api/seller/menu-discounts/{id}` | Sửa toàn bộ |
| PUT | `/api/seller/menu-discounts/{id}/active` | `{active}`; khi bật lại vẫn kiểm trùng |
| DELETE | `/api/seller/menu-discounts/{id}` | Xoá mềm |

- Body: `{name, percent, starts_at, ends_at, active, partner_ids}`.
- View: body + `id`, `status` ∈ `running | scheduled | off | expired`, `created_at`, `updated_at`.
- Lỗi: 422 theo trường (`fields.name`, `fields.percent`, `fields.ends_at`, `fields.partner_ids`). Khi trùng: `fields.partner_ids` = "Quán X đã có đợt 'Y' (…–…) trùng thời gian". Không tìm thấy: 404 `MENU_DISCOUNT_NOT_FOUND`.
- Mỗi lần tạo, sửa, bật/tắt hoặc xoá đều gửi `menu.updated` cho các quán bị ảnh hưởng (gồm cả quán vừa bị bỏ khỏi đợt).

### Khách

- `GET /api/t/{token}` thêm:
  - `menu_discount: {name, percent, ends_at} | null`;
  - `products[].variants[].price` là giá bán, thêm `list_price` khi đang có đợt;
  - `price_changes_at`: mốc gần nhất mà giá đổi (đợt hiện tại kết thúc hoặc đợt kế tiếp bắt đầu), hoặc null. Web hẹn giờ tải lại menu vào mốc này, vì server không gửi sự kiện ở ranh giới thời gian.
- `POST /api/t/{token}/quote` thêm `menu_discount: {name, percent, amount} | null`. `subtotal` vẫn là tổng theo giá bán, thêm `list_subtotal`.
- `POST /api/t/{token}/orders`: kiểm `expected_total` bất cứ khi nào có (trước đây chỉ khi có `campaign_id`), và web luôn gửi. Nếu đợt bắt đầu hoặc kết thúc giữa chừng, server trả 409 `CAMPAIGN_UNAVAILABLE` với reason `total_changed`. Web hiện thông báo và tải lại giỏ.
- Màn đơn (public và seller) thêm `items[].list_price` và `menu_discount: {name, percent, amount} | null`.
- Tin Zalo: thêm dòng `"{name} −{percent}%: −{amount}"` trước dòng ưu đãi hiện có (`notifications/message.go:48`).

## Web UI

- **Người bán, trang "Ưu đãi":** thêm mục "Giảm giá toàn menu" phía trên danh sách ưu đãi.
  - Thẻ mỗi đợt: tên, −%, trạng thái, quán, thời gian, công tắc bật/tắt.
  - Form: tên hiển thị (≤40 ký tự, xem trước nhãn khách sẽ thấy), mức giảm (chip 5/10/15/20 và ô "Khác" để người bán tự nhập 1–99), chọn quán, bắt đầu/kết thúc, bảng xem trước giá, lỗi trùng hiện ngay dưới phần chọn quán.
- **Khách, menu:** banner "{name} · giảm {p}% mọi món · đến {giờ ngày}". Mỗi dòng biến thể: giá gốc gạch, giá bán, nhãn −p%.
- **Khách, giỏ:** Giá gốc / {name} −p% / Ưu đãi {voucher} / Tổng / "Bạn tiết kiệm …". Danh sách voucher giữ nguyên ("dùng 1 ưu đãi mỗi đơn").
- **Trang đơn, thẻ đơn người bán, tin Zalo:** cùng các dòng như trên.
- **Báo cáo người bán (`admin-reports`):** bảng hoa hồng theo quán thêm cột "Giảm toàn menu".

## Báo cáo chủ quán

- `CommissionLine` và `CommissionTotal` (`reports/dto.go`) thêm `menu_discount_total` và `menu_discount_count`. Giá trị là `sum(menu_discount_total)` và số đơn có `menu_discount_total > 0`, lấy trên cùng tập đơn đã thu tiền đang dùng để tính `revenue` (`reports/repository.go`).
- `ExportText` (`reports/export.go`) thêm dòng `Giảm giá toàn menu: −{tổng} ({n} đơn)` ngay sau dòng doanh thu, và chỉ in khi tổng > 0.
- Doanh thu và hoa hồng giữ nguyên công thức: tính trên số khách thực trả (`orders.total`). Người dùng đã xác nhận giữ cách này.

## Acceptance criteria

1. Người bán tạo, sửa, bật/tắt, xoá được đợt giảm. API trả 422 đúng trường khi % ngoài 1–99, kết thúc không sau bắt đầu, không chọn quán, hoặc trùng thời gian với đợt khác cùng quán.
2. Khách ở quán được chọn, trong thời gian đợt, thấy banner, giá gạch và −% trên mọi biến thể. Quán khác hoặc ngoài thời gian thì không.
3. Giỏ hiển thị đủ bốn dòng. Voucher tính trên giá đã giảm, và tổng vẫn ≥10.000đ.
4. Đơn lưu `list_price`, `menu_discount_total`, `menu_discount_snapshot`. Sửa hoặc xoá đợt sau đó không đổi đơn cũ.
5. Nếu đợt bắt đầu hoặc kết thúc giữa lúc xem và lúc đặt, khách nhận 409 `total_changed` và giỏ được tính lại.
6. Topping giữ nguyên giá. Giá bán làm tròn lên bội số 500đ và không vượt giá gốc.
7. Báo cáo hoa hồng theo quán và bản gửi Zalo cho chủ quán có dòng "Giảm giá toàn menu" riêng khi kỳ đó có tiền giảm.
8. Test hiện có của campaigns, orders và reports vẫn qua. Có thêm test Go cho tính giá, kiểm trùng và snapshot đơn, và một kịch bản Playwright: người bán cấu hình rồi khách thấy giá giảm và đặt đơn.

## Trade-offs

- **B' (chọn):** dựa trên giả định rằng một mức % cho cả menu ở mỗi quán là đủ cho các đợt đặc biệt. Hướng này hỏng đầu tiên khi người bán cần giảm theo danh mục hoặc khung giờ.
- **D (ưu đãi tự áp dụng, cộng dồn với voucher):** linh hoạt nhất, nhưng phải đổi engine và ràng buộc "một ưu đãi mỗi đơn". Hướng này hỏng đầu tiên ở luật kết hợp và mức tối thiểu 10.000đ khi nhiều ưu đãi chồng nhau.
- **A (sửa giá tay):** không cần code, nhưng khách không thấy mình được giảm, và người bán phải nhớ sửa lại giá. Người dùng đã loại hướng này.

Better approaches: không có. Hướng được chọn chính là hướng người dùng yêu cầu, và Shopify, WooCommerce, GrabFood đều tách giảm giá sản phẩm khỏi voucher theo cách tương tự.

## Unverified

- **Khách nhận ra mình đang được giảm nhờ banner, giá gạch và dòng riêng trong giỏ.** Chưa có người dùng thật nào xem thử. Cách kiểm rẻ nhất: cho 3–5 khách hoặc chủ quán bấm thử mockup và hỏi họ đã trả bao nhiêu, được giảm những gì.

## Quyết định của người dùng (2026-12-20)

1. Làm tròn giá bán lên bội số 500đ.
2. Không làm cờ "voucher không áp dụng khi đang giảm toàn menu".
3. Mức giảm do người bán tự nhập (1–99%). Chip gợi ý 5/10/15/20 và các mốc khác giữ như mockup.
4. Hoa hồng giữ nguyên, tính trên số khách thực trả.
5. Báo cáo gửi chủ quán tách riêng tiền giảm toàn menu.

## Câu hỏi mở

Không còn.
