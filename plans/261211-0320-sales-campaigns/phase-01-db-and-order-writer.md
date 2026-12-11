---
phase: 1
title: "DB và Writer đơn hàng"
status: completed
priority: P1
effort: "1d"
dependencies: []
---

# Phase 1: DB và Writer đơn hàng

## Tổng quan

Phase này thêm schema chiến dịch và các cột mới trên đơn, rồi dạy `orders.Writer` ghi subtotal, phần giảm, `campaign_id` và snapshot. Writer tự kiểm các bất biến tiền trước khi INSERT. Luồng đặt đơn hiện có vẫn chạy y nguyên: nó ghi `Subtotal = Total` và không có phần giảm.

## Lệnh dùng chung

- Bật DB dev: `make db-up` (ở thư mục gốc repo).
- Chạy một nhóm test tích hợp:
  `cd apps/api && ak host gate -- sh -c 'set -a; [ -f .env ] && . ./.env; set +a; test -n "$TEST_DATABASE_URL" || exit 1; go test -race -count=1 -tags integration -run "<REGEX>" <PKG>'`
  Lệnh phải thoát 0 và in `ok` cho gói đó. Nếu in `no tests to run` hoặc `SKIP` thì coi là FAIL, vì regex sai hoặc thiếu DB.
- Unit test: `cd apps/api && ak host gate -- go test -race -count=1 <PKG>`.

## Ràng buộc

- Không đặt mã plan hay phase trong comment, tên test, tên migration hay commit.
- Comment trong code viết bằng tiếng Việt, theo phong cách các file xung quanh.
- Chỉ `orders/writer.go` được chứa INSERT hoặc UPDATE trên bảng `orders`.
- Không sửa hay xoá CHECK hoặc test có sẵn để qua gate.

## Tasks

### Task 1.1: Migration `000013_campaigns`

- **Goal:** DB có bảng `campaigns`, `campaign_partners` và các cột mới trên `orders`, cùng CHECK có tên.
- **Target files:**
  - mới `apps/api/migrations/000013_campaigns.up.sql`
  - mới `apps/api/migrations/000013_campaigns.down.sql`
- **Steps:**
  1. Mở đầu file up bằng comment tiếng Việt kiểu `000011_sales.up.sql`. Comment nói rõ: một đơn có tối đa một ưu đãi; `config` thuộc về loại (`kind`) và đọc theo `config_version`; `campaign_snapshot` lưu nguyên chiến dịch lúc đặt; tổng sau giảm tối thiểu 10.000đ; không có trigger.
  2. Tạo bảng `campaigns`:
     ```sql
     CREATE TABLE campaigns (
         id             uuid PRIMARY KEY DEFAULT gen_random_uuid(),
         name           text NOT NULL CHECK (length(btrim(name)) > 0 AND length(name) <= 80),
         description    text NOT NULL DEFAULT '' CHECK (length(description) <= 300),
         active         boolean NOT NULL DEFAULT false,
         kind           text NOT NULL CHECK (kind ~ '^[a-z][a-z_]{0,39}$'),
         config_version int NOT NULL CHECK (config_version >= 1),
         config         jsonb NOT NULL CHECK (jsonb_typeof(config) = 'object'),
         conditions     jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(conditions) = 'array'),
         limits         jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(limits) = 'array'),
         starts_at      timestamptz,
         ends_at        timestamptz,
         schedule       jsonb CHECK (schedule IS NULL OR jsonb_typeof(schedule) = 'array'),
         deleted_at     timestamptz,
         created_at     timestamptz NOT NULL DEFAULT now(),
         updated_at     timestamptz NOT NULL DEFAULT now(),
         CONSTRAINT campaigns_window_check CHECK (starts_at IS NULL OR ends_at IS NULL OR starts_at < ends_at)
     );
     CREATE TABLE campaign_partners (
         campaign_id uuid NOT NULL REFERENCES campaigns (id),
         partner_id  uuid NOT NULL REFERENCES partners (id),
         PRIMARY KEY (campaign_id, partner_id)
     );
     CREATE INDEX campaign_partners_partner_id_idx ON campaign_partners (partner_id);
     ```
  3. Thay đổi `orders`, theo đúng thứ tự sau:
     ```sql
     ALTER TABLE orders ADD COLUMN subtotal bigint;
     UPDATE orders SET subtotal = total;
     ALTER TABLE orders
         ALTER COLUMN subtotal SET NOT NULL,
         ADD COLUMN campaign_id uuid REFERENCES campaigns (id),
         ADD COLUMN campaign_snapshot jsonb,
         ADD CONSTRAINT orders_discount_check CHECK (
             discount_total >= 0 AND discount_total <= subtotal AND total = subtotal - discount_total),
         ADD CONSTRAINT orders_campaign_snapshot_check CHECK (
             (campaign_id IS NULL) = (campaign_snapshot IS NULL)
             AND (campaign_snapshot IS NULL OR jsonb_typeof(campaign_snapshot) = 'object')),
         ADD CONSTRAINT orders_campaign_discount_check CHECK ((campaign_id IS NULL) = (discount_total = 0)),
         ADD CONSTRAINT orders_min_payable_check CHECK (campaign_id IS NULL OR total >= 10000);
     CREATE INDEX orders_campaign_created_idx ON orders (campaign_id, created_at) WHERE campaign_id IS NOT NULL;
     ```
  4. Viết file down. Mở đầu bằng comment "Mất dữ liệu…" giống `000011_sales.down.sql`, kèm câu "khôi phục bản sao lưu, không chạy file này". Sau đó:
     - `DROP INDEX orders_campaign_created_idx;`
     - `ALTER TABLE orders` bỏ bốn constraint vừa thêm và ba cột `campaign_snapshot`, `campaign_id`, `subtotal`;
     - `DROP TABLE campaign_partners; DROP TABLE campaigns;`
  5. Mở `apps/api/internal/platform/db/testdb/testdb.go`. Trong `appTables`, thêm `"campaign_partners", "campaigns"` ngay sau `"orders"`.
- **Success criteria:** migrate up rồi down rồi up chạy được. Đơn cũ có `subtotal = total`.
- **Verify:** chạy lệnh tích hợp chung với `<REGEX>`=`TestMigrateRoundTrip|TestSchemaHasNoTriggersOrFunctions`, `<PKG>`=`./internal/platform/db/`. Thoát 0 và in `ok`. Test chạy trên DB test riêng, không chạm DB dev. Phần backfill được kiểm ở Task 1.4.

### Task 1.2: Model `Order`, `OrderItem` và `CampaignSnapshot`

- **Goal:** struct Go khớp schema mới; snapshot nằm trong gói `orders`.
- **Target files:**
  - `apps/api/internal/features/orders/model.go`
  - mới `apps/api/internal/features/orders/campaign_snapshot.go`
- **Steps:**
  1. Trong `OrderItem` (`model.go`, sau `LineTotal`), thêm:
     `Discount int64 \`json:"discount,omitempty"\`` kèm comment "phần giảm của dòng; đơn cũ không có = 0".
  2. Trong `Order`, ngay trước `DiscountTotal` (khoảng dòng 108), thêm:
     - `Subtotal int64 \`gorm:"column:subtotal"\``
     - `CampaignID *uuid.UUID \`gorm:"column:campaign_id"\``
     - `CampaignSnapshot *CampaignSnapshot \`gorm:"column:campaign_snapshot"\``
     - `OrderDiscount int64 \`gorm:"-"\``, kèm comment: "phần giảm cấp đơn, chỉ dùng khi ghi; đơn đọc từ DB luôn = 0, view tính bằng `DiscountTotal − Σ Items[i].Discount`".
  3. Tạo `campaign_snapshot.go`:
     ```go
     // CampaignSnapshot là bản sao chiến dịch lúc đặt đơn; đổi hay xoá chiến dịch không đổi đơn cũ.
     type CampaignSnapshot struct {
         ID            uuid.UUID       `json:"id"`
         Name          string          `json:"name"`
         Kind          string          `json:"kind"`
         ConfigVersion int             `json:"config_version"`
         Config        json.RawMessage `json:"config"`
         Conditions    json.RawMessage `json:"conditions"`
         Limits        json.RawMessage `json:"limits"`
     }
     // MinPayableWithCampaign: đơn có ưu đãi phải trả tối thiểu chừng này sau giảm (khớp orders_min_payable_check).
     const MinPayableWithCampaign int64 = 10000
     ```
     Thêm `Value() (driver.Value, error)`, dùng `json.Marshal` và trả `string`. Thêm `Scan(src any) error`, nhận `[]byte` hoặc `string`. Theo mẫu `Value`/`Scan` của `OrderItems` trong `model.go`.
- **Success criteria:** `go build ./...` qua. `TestModelsMatchSchema` qua sau Task 1.1.
- **Verify:**
  - `cd apps/api && ak host gate -- go build ./...` thoát 0.
  - Chạy lệnh tích hợp chung với `<REGEX>`=`TestModelsMatchSchema`, `<PKG>`=`./internal/platform/db/`. Thoát 0 và in `ok`.

### Task 1.3: `Writer.Insert` ghi cột mới và tự kiểm bất biến

- **Goal:** Writer ghi `subtotal`, `discount_total`, `campaign_id` và `campaign_snapshot`. Nó từ chối mọi đơn có tiền lệch mà không chạm DB.
- **Target files:**
  - `apps/api/internal/features/orders/writer.go` (`Insert`, hàm mới `checkMoney`)
  - `apps/api/internal/features/orders/writer_test.go`
- **Steps:**
  1. Thêm hàm không export `checkMoney(o *Order) error`. Nó trả `fmt.Errorf("orders.Writer: …")` khi bất kỳ điều sau sai:
     1. `o.Subtotal == Σ o.Items[i].LineTotal`.
     2. Với mọi dòng: `0 <= Discount <= LineTotal`.
     3. `o.OrderDiscount >= 0`.
     4. `o.DiscountTotal == Σ Items[i].Discount + o.OrderDiscount`.
     5. `o.Total == o.Subtotal - o.DiscountTotal`.
     6. `(o.CampaignID == nil) == (o.CampaignSnapshot == nil)`.
     7. `(o.CampaignID == nil) == (o.DiscountTotal == 0)`.
     8. Nếu `o.CampaignID != nil` thì `o.Total >= MinPayableWithCampaign`.
  2. Đầu `Insert`, gọi `checkMoney(o)`. Nếu lỗi thì return luôn, trước SavePoint.
  3. Sửa SQL ở `writer.go:78-81`:
     - cột: thêm `subtotal, campaign_id, campaign_snapshot` sau `total`;
     - đổi giá trị cứng `0` của `discount_total` thành `?`;
     - truyền `o.Subtotal, o.DiscountTotal, o.CampaignID, o.CampaignSnapshot` theo đúng thứ tự cột.
  4. Trong `orders/service.go` `Create`, khi dựng `&Order{…}` (khoảng dòng 143), thêm `Subtotal: total`.
  5. Trong `writer_test.go`, thêm `TestCheckMoneyRejectsInconsistentTotals`, kiểu bảng, một ca cho mỗi điều kiện 1–8, cộng một ca hợp lệ. Ca hợp lệ: hai dòng `LineTotal` 30000 và 20000, `Discount` 0 và 5000, `OrderDiscount` 0, `DiscountTotal` 5000, `Subtotal` 50000, `Total` 45000, có campaign và snapshot. Kỳ vọng `nil`.
- **Success criteria:** mọi đơn lệch tiền bị chặn trong Go. Đơn hợp lệ ghi được và đọc lại đúng.
- **Verify:**
  - `cd apps/api && ak host gate -- go test -race -count=1 -run TestCheckMoney ./internal/features/orders/` thoát 0 và in `ok`.
  - Chạy lệnh tích hợp chung với `<REGEX>`=`TestWriter|TestPaidOrder|TestClearCustomer|TestConcurrentTransition`, `<PKG>`=`./internal/features/orders/`. Thoát 0.

### Task 1.4: Test tích hợp cho snapshot và CHECK

- **Goal:** chứng minh DB tự chặn đơn sai, độc lập với Go.
- **Target files:**
  - `apps/api/internal/features/orders/writer_integration_test.go`
  - `apps/api/internal/platform/db/db_integration_test.go`
- **Steps:**
  1. Trong `writer_integration_test.go`, thêm `TestWriterInsertStoresDiscountAndSnapshot`:
     - INSERT một chiến dịch thật bằng raw SQL: `INSERT INTO campaigns (name, kind, config_version, config) VALUES ('Test', 'order_discount', 1, '{}') RETURNING id`. Đây là dữ liệu test, không phải code `orders`.
     - Gọi `Writer.Insert` với đơn hợp lệ của Task 1.3.
     - Đọc lại và khẳng định `Subtotal`, `DiscountTotal`, `Items[1].Discount == 5000`, `CampaignSnapshot.Name == "Test"`.
  2. Trong `apps/api/internal/platform/db/db_integration_test.go`, sau `TestSalesConstraints` (khoảng dòng 406), thêm `TestCampaignConstraints`, theo đúng mẫu và hàm `check` của `TestSalesConstraints`. Mỗi INSERT thô sau phải lỗi đúng tên constraint:
     - `total <> subtotal - discount_total`: lỗi `orders_discount_check`.
     - `campaign_id` có mà snapshot NULL: lỗi `orders_campaign_snapshot_check`.
     - `discount_total = 1000` mà không có campaign: lỗi `orders_campaign_discount_check`.
     - Có campaign, `subtotal = 12000`, `discount_total = 3000`, `total = 9000`: lỗi `orders_min_payable_check`.
     - `campaigns` với `starts_at = ends_at`: lỗi `campaigns_window_check`.
  3. Thêm `TestCampaignsMigrationBackfillsSubtotal`, theo mẫu `TestFoodProductsMigration` (khoảng dòng 348):
     - migrate xuống phiên bản 12;
     - INSERT một đơn với `total = 45000`;
     - migrate lên;
     - khẳng định `subtotal = 45000` và `discount_total = 0`.
- **Success criteria:** năm CHECK bắt đúng tên; backfill đúng.
- **Verify:** chạy lệnh tích hợp chung hai lần:
  - `<REGEX>`=`TestWriterInsertStoresDiscountAndSnapshot`, `<PKG>`=`./internal/features/orders/`;
  - `<REGEX>`=`TestCampaignConstraints|TestCampaignsMigrationBackfillsSubtotal`, `<PKG>`=`./internal/platform/db/`.
  Cả hai lần đều thoát 0 và in `ok`.

### Task 1.5: Gate của phase

- **Goal:** không hỏng gì đang có.
- **Steps:** chạy toàn bộ test API.
- **Verify:** `cd apps/api && ak host gate -- make test-integration` thoát 0. Nếu in `Cần TEST_DATABASE_URL` thì coi là FAIL.

## Đánh giá rủi ro

| Rủi ro | Ảnh hưởng | Chặn bằng |
|---|---|---|
| Đơn đang đặt dở lúc deploy dùng bản cũ, INSERT thiếu `subtotal` | INSERT lỗi trong lúc chuyển phiên bản | Chỉ một instance API; migrate lúc khởi động; ghi vào runbook ở phase 12 |
| Backfill `UPDATE orders` khoá bảng | Bảng nhỏ, chạy vài giây | Chấp nhận; deploy ngoài giờ đông |
| `discount_total` của đơn cũ khác 0 | `orders_campaign_discount_check` lỗi khi migrate | Code hiện tại luôn ghi 0 (`writer.go:80`); nếu migrate lỗi thì STOP và báo, không nới CHECK |

## Rollback

Khôi phục bản sao lưu DB. File down chỉ dùng cho dev.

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

## Ghi chú thực thi

- `TestMigrateRoundTrip` (`apps/api/internal/platform/db/db_integration_test.go`) kỳ vọng phiên bản cuối là 13; file này ngoài danh sách target của Task 1.1 nhưng phải sửa vì số phiên bản được ghi cứng có chủ đích.
- Trên máy dev, Postgres chỉ chạy được khi tắt AppArmor cho riêng container (`security_opt: apparmor=unconfined`, qua file override ngoài repo, người dùng đã cho phép). Gate `make test-integration` thoát 0.
