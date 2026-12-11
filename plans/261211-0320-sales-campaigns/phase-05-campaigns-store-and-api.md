---
phase: 5
title: "Lưu trữ chiến dịch và API người bán"
status: completed
priority: P1
effort: "1d"
dependencies: [4]
---

# Phase 5: Lưu trữ chiến dịch và API người bán

## Tổng quan

Phase này tạo gói `apps/api/internal/features/campaigns`, gồm model, repository, service, handler người bán và hàm `Evaluate` dùng chung. `Evaluate` là hàm duy nhất mà báo giá (phase 8) và đặt đơn (phase 7) gọi để biết chiến dịch áp ra sao. Đặt đơn chỉ khác ở chỗ khoá dòng chiến dịch trước khi gọi.

## Ràng buộc

- `campaigns` không import `menu` hay `orders`. Bảng `orders`, `products` và `categories` chỉ được đọc bằng raw SQL.
- `campaigns` tự khai interface `MenuBroadcaster` theo mẫu `partners/service.go:17`.
- Dùng CRUD của `features/sales` (service, dto, handler, repository) làm mẫu về lỗi `apperr`, `UpsertReq` và `View`.
- Lệnh tích hợp chung như ở phase 1:
  `cd apps/api && ak host gate -- sh -c 'set -a; [ -f .env ] && . ./.env; set +a; test -n "$TEST_DATABASE_URL" || exit 1; go test -race -count=1 -tags integration -run "<REGEX>" <PKG>'`.

## Tasks

### Task 5.1: Model và kiểu jsonb

- **Goal:** struct khớp bảng `campaigns` và `campaign_partners`. jsonb rỗng được ghi đúng.
- **Target files:**
  - mới `apps/api/internal/features/campaigns/model.go`
  - mới `apps/api/internal/features/campaigns/model_test.go`
  - `apps/api/internal/platform/db/db_integration_test.go`, danh sách `models` của `TestModelsMatchSchema`
- **Steps:**
  1. Kiểu jsonb:
     - `type JSONArray json.RawMessage`: `Value` trả chuỗi `"[]"` khi rỗng hoặc `null`, ngược lại trả `string(b)`.
     - `type JSONObject json.RawMessage`: `Value` trả `string(b)`.
     - Cả hai có `Scan` nhận `[]byte` hoặc `string`, và `MarshalJSON` trả nguyên byte (rỗng thì trả `[]` hoặc `{}` tương ứng).
  2. Kiểu khung giờ:
     - `type Schedule partners.OpenHours`.
     - `Value`: `len == 0` thì trả `nil` (NULL); ngược lại gọi `partners.OpenHours(s).Value()`.
     - `Scan(nil)` cho ra rỗng; dữ liệu khác thì gọi `(*partners.OpenHours)(s).Scan`.
     - `func (s Schedule) Promo() promo.Schedule`: trả `nil` khi rỗng, ngược lại trả `partners.OpenHours(s)`. Đây là chỗ duy nhất tạo `promo.Schedule`.
  3. Model:
     ```go
     type Campaign struct {
         ID            uuid.UUID  `gorm:"type:uuid;default:gen_random_uuid()"`
         Name          string
         Description   string
         Active        bool
         Kind          string
         ConfigVersion int
         Config        JSONObject
         Conditions    JSONArray
         Limits        JSONArray
         StartsAt      *time.Time
         EndsAt        *time.Time
         Schedule      Schedule
         DeletedAt     *time.Time
         CreatedAt     time.Time
         UpdatedAt     time.Time
     }
     type CampaignPartner struct{ CampaignID, PartnerID uuid.UUID }
     ```
     Các tag `gorm:"column:…"` theo mẫu `sales/model.go`.
  4. Thêm `&campaigns.Campaign{}, &campaigns.CampaignPartner{}` vào danh sách `models` của `TestModelsMatchSchema`.
  5. Unit test:
     - `Schedule(nil).Value()` trả `nil, nil`;
     - `Schedule(nil).Promo() == nil` (so với `nil` kiểu interface);
     - `JSONArray(nil).Value()` trả `"[]"`.
- **Verify:**
  - `cd apps/api && ak host gate -- go test -race -count=1 ./internal/features/campaigns/` thoát 0.
  - Chạy lệnh tích hợp chung với `<REGEX>`=`TestModelsMatchSchema`, `<PKG>`=`./internal/platform/db/`. Thoát 0.

### Task 5.2: Repository

- **Goal:** mọi câu SQL của chiến dịch nằm một chỗ. Câu khoá, câu đếm và câu đọc là ba câu riêng.
- **Target files:** mới `apps/api/internal/features/campaigns/repository.go`
- **Steps:** viết các hàm sau. Mọi hàm nhận `(ctx, tx *gorm.DB, …)`, và mọi câu đọc lọc `deleted_at IS NULL` trừ khi ghi khác.
  1. `List(ctx, tx) ([]Campaign, error)`: sắp `created_at DESC`.
  2. `Get(ctx, tx, id) (*Campaign, error)`: nil nếu không có.
  3. `GetForUpdate(ctx, tx, id) (*Campaign, error)`: một câu duy nhất `SELECT * FROM campaigns WHERE id = ? AND deleted_at IS NULL FOR UPDATE`. Không JOIN, không COUNT.
  4. `Insert(ctx, tx, *Campaign) error`, `Update(ctx, tx, *Campaign) error` (đặt `updated_at = now()`), `SoftDelete(ctx, tx, id) error`, `SetActive(ctx, tx, id, active bool) error`.
  5. `PartnerIDs(ctx, tx, id) ([]uuid.UUID, error)`.
  6. `ReplacePartners(ctx, tx, id, ids []uuid.UUID) error`: DELETE rồi INSERT.
  7. `HasPartner(ctx, tx, campaignID, partnerID) (bool, error)`.
  8. `ForPartner(ctx, tx, partnerID) ([]Campaign, error)`: chiến dịch `active = true`, chưa xoá, có dòng `campaign_partners` của quán; sắp `created_at`.
  9. `Usage(ctx, tx, id, since *time.Time) (int64, error)`:
     ```sql
     SELECT count(*) FROM orders
     WHERE campaign_id = ? AND status NOT IN ('rejected', 'cancelled', 'failed')
       AND (?::timestamptz IS NULL OR created_at >= ?)
     ```
  10. `UsageSummary(ctx, tx, ids []uuid.UUID, today time.Time) (map[uuid.UUID]UsageCount, error)`: một câu, `count(*)` và `count(*) FILTER (WHERE created_at >= today)`, nhóm theo `campaign_id`. `UsageCount{Total, Today int64}`.
  11. `LoadNames(ctx, tx, refs promo.Refs) (promo.Names, error)`: hai câu, `SELECT id, name FROM products WHERE id IN ?` và tương tự cho `categories`. Danh sách rỗng thì bỏ qua câu đó.
  12. `MissingRefs(ctx, tx, refs promo.Refs, partnerIDs []uuid.UUID) (field string, err error)`: trả tên field đầu tiên có id không tồn tại (`product_ids`, `category_ids` hoặc `partner_ids`), hoặc `""` nếu đủ.
- **Success criteria:** biên dịch được; được kiểm ở Task 5.5.
- **Verify:** `cd apps/api && ak host gate -- go vet -tags integration ./internal/features/campaigns/` thoát 0.

### Task 5.3: `Evaluate` dùng chung

- **Goal:** một hàm cho cả báo giá và đặt đơn. Nó trả kết quả và lý do không áp được.
- **Target files:**
  - mới `apps/api/internal/features/campaigns/evaluate.go`
  - mới `apps/api/internal/features/campaigns/evaluate_test.go`
- **Steps:**
  1. Viết:
     ```go
     const (
         ReasonInactive     = "inactive"
         ReasonNotEligible  = "not_eligible"
         ReasonLimitReached = "limit_reached"
     )
     type Result struct {
         Outcome promo.Outcome
         Reason  string // "" khi Eligible
     }
     // Engine dùng chung; MinPayable do orders truyền vào lúc khởi tạo app (orders.MinPayableWithCampaign).
     type Evaluator struct {
         Engine promo.Engine
     }
     func (e Evaluator) Evaluate(ctx context.Context, tx *gorm.DB, c Campaign, cart promo.Cart, now time.Time, loc *time.Location) (Result, error)
     ```
  2. Thân hàm, đúng thứ tự:
     1. `rule, err := promo.DecodeRule(c.Kind, c.ConfigVersion, json.RawMessage(c.Config))`. `conds` và `limits` decode tương tự. Lỗi decode thì trả lỗi; đây là dữ liệu hỏng và sẽ thành 500.
     2. Dựng `pc := promo.Campaign{ID, Name, Active, StartsAt, EndsAt, Schedule: c.Schedule.Promo(), Rule: rule, Conditions: conds}`.
     3. `out := e.Engine.Evaluate(pc, cart, promo.Names{}, now, loc)`.
     4. Nếu `!out.Eligible && out.Hint == promo.HintInactive`: trả `Result{Outcome: out, Reason: ReasonInactive}`. Nhánh này không chạm DB.
     5. Nếu `!out.Eligible`: nạp `names := LoadNames(ctx, tx, rule.Refs().Merge(refs của conds))`, chạy lại `out = e.Engine.Evaluate(pc, cart, names, now, loc)` để có câu gợi ý có tên món, rồi trả `Result{Outcome: out, Reason: ReasonNotEligible}`. `Names` chỉ đổi `Hint`, không đổi tiền.
     6. Với từng limit: `n, err := Usage(ctx, tx, c.ID, l.Since(now, loc))`. Nếu `n >= l.Max()`: trả `Result{Outcome: promo.Outcome{Hint: l.Hint()}, Reason: ReasonLimitReached}`.
     7. Trả `Result{Outcome: out}`.
  3. Không đặt logic giá trong `campaigns`. Mọi tính toán tiền nằm trong `promo`.
  4. Unit test `TestEvaluateInactiveSkipsDB`: `Evaluator{Engine: promo.Engine{MinPayable: 10000}}.Evaluate(ctx, nil, c, cart, now, loc)` với `c.Active = false` và config `order_discount` hợp lệ. Kỳ vọng `Reason == ReasonInactive`, không lỗi và không panic. Tích hợp đầy đủ được kiểm ở phase 7 và phase 8.
- **Verify:** `cd apps/api && ak host gate -- go test -race -count=1 -run TestEvaluate ./internal/features/campaigns/` thoát 0.

### Task 5.4: Service, DTO, handler người bán, nối router

- **Goal:** người bán tạo, sửa, bật/tắt và xoá mềm chiến dịch qua API. Mọi ghi đều phát `menu.updated` cho các quán bị ảnh hưởng.
- **Target files:**
  - mới `apps/api/internal/features/campaigns/{service.go,dto.go,handler.go}`
  - `apps/api/internal/app/router.go`
- **Steps:**
  1. DTO:
     ```go
     type UpsertReq struct {
         Name        string          `json:"name"`
         Description string          `json:"description"`
         Active      bool            `json:"active"`
         Kind        string          `json:"kind"`
         Config      json.RawMessage `json:"config"`
         Conditions  json.RawMessage `json:"conditions"`
         Limits      json.RawMessage `json:"limits"`
         StartsAt    *time.Time      `json:"starts_at"`
         EndsAt      *time.Time      `json:"ends_at"`
         Schedule    partners.OpenHours `json:"schedule"`
         PartnerIDs  []uuid.UUID     `json:"partner_ids"`
     }
     type View struct {
         ID, Name, Description, Kind, Status …; Active bool; ConfigVersion int
         Config, Conditions, Limits json.RawMessage
         StartsAt, EndsAt *time.Time; Schedule partners.OpenHours
         PartnerIDs []uuid.UUID
         Usage UsageCount `json:"usage"` // {"total","today"}
         CreatedAt, UpdatedAt time.Time
     }
     ```
     JSON tag dùng snake_case. `Schedule` rỗng thì trả `[]`.
  2. `Service.validate(ctx, tx, req, existing *Campaign) (*Campaign, []uuid.UUID, error)`. Lỗi trả `apperr.Field(field, message)` với message tiếng Việt. Thứ tự kiểm:
     1. `name` từ 1 đến 80 ký tự sau `TrimSpace`; `description` tối đa 300 ký tự.
     2. `kind`: `promo.CurrentVersion(kind)` phải có. Khi sửa, `kind` phải bằng `existing.Kind`; nếu không thì lỗi field `kind`, message `Không đổi được loại ưu đãi`.
     3. `rule := promo.DecodeRule(kind, version, req.Config)`. Lỗi `*promo.Error` chuyển thành `apperr.Field(e.Field, e.Message)`.
     4. Decode `conditions` và `limits`, rồi gọi `promo.ValidateLimits`.
     5. `schedule`: nếu khác rỗng thì gọi `Validate()` và lưu bản `Normalize()`.
     6. `starts_at < ends_at` khi có cả hai.
     7. `partner_ids` không rỗng; message `Chọn ít nhất một quán`.
     8. `MissingRefs` cho `rule.Refs()`, refs của conds và `partner_ids`. Nếu thiếu, lỗi tại field đó với message `Có mục không còn tồn tại`.
     9. Lưu `Config = json.Marshal(rule)` từ bản đã decode, **không** lưu `req.Config` thô. `Conditions` và `Limits` cũng vậy.
  3. `Create` và `Update` trong `db.WithTx`. Thứ tự bắt buộc:
     1. `Insert` hoặc `Update` dòng `campaigns` trước;
     2. sau đó mới `ReplacePartners`.

     Sau commit, gọi `BroadcastPartner` cho mỗi quán trong (quán cũ ∪ quán mới). `SetActive` và `SoftDelete` cũng cập nhật dòng trước rồi broadcast các quán hiện có.
  4. Trạng thái trong `View.Status`, tính bằng hàm thuần `status(c Campaign, usage UsageCount, limits []promo.Limit, now time.Time) string`, theo thứ tự:
     1. `off` khi `!Active`;
     2. `expired` khi `EndsAt <= now`;
     3. `scheduled` khi `StartsAt > now`;
     4. `exhausted` khi một limit đã đầy: `total` so với `usage.Total`, `daily` so với `usage.Today`;
     5. còn lại là `running`.

     Thêm unit test bảng cho năm trạng thái.
  5. Handler, theo mẫu `sales/handler.go`:
     - `GET /campaigns`
     - `POST /campaigns`
     - `GET /campaigns/:id`
     - `PUT /campaigns/:id`
     - `DELETE /campaigns/:id`
     - `PUT /campaigns/:id/active`, body `{"active": bool}`
     - `GET /campaign-kinds`, trả `[{"kind": "...", "version": n}]` theo `promo.RuleKinds()`

     Không đặt `/campaigns/kinds`, vì đường đó đụng với `:id`. Không tìm thấy thì trả `apperr.NotFound("CAMPAIGN_NOT_FOUND", "Không tìm thấy ưu đãi")`.
  6. `router.go`:
     - sau dòng `salesH := …`, thêm `campaignsH := campaigns.NewHandler(campaigns.NewService(d.DB, d.Clock, menuCast))`;
     - sau `salesH.RegisterSeller(seller)`, thêm `campaignsH.RegisterSeller(seller)`;
     - import blank `_ "sidecup/api/internal/features/campaigns/promo"` là không cần, vì `campaigns` đã import `promo` và các `init()` chạy theo.
- **Verify:** `cd apps/api && ak host gate -- go build ./... && ak host gate -- go test -race -count=1 ./internal/features/campaigns/...` thoát 0.

### Task 5.5: Test tích hợp CRUD

- **Goal:** chứng minh API người bán qua HTTP thật.
- **Target files:** mới `apps/api/internal/app/campaigns_integration_test.go`, với build tag `integration` và `package app_test` như `sales_integration_test.go`.
- **Steps:** viết `TestCampaignsCRUD`. Dùng `newHarness`, `h.seller()` và các hàm seed có sẵn; đọc `sales_integration_test.go` để biết cách seed quán và món. Các bước:
  1. POST một `order_discount` `{"type":"percent","value":10,"max_amount":30000}` với `conditions [{"kind":"min_subtotal","amount":200000}]` và `limits [{"kind":"daily","max":1}]`. Kỳ vọng 201 hoặc 200 (theo mẫu sales) và `status` là `running`.
  2. POST với `kind: "nope"`: 422, có lỗi field `kind`.
  3. POST với config có trường lạ: 422.
  4. POST với `product_ids` không tồn tại trong `item_discount`: 422, field `product_ids`.
  5. PUT đổi `kind`: 422, field `kind`.
  6. PUT `active: false`: GET trả `status` `off`.
  7. DELETE rồi GET list: không còn chiến dịch; `SELECT deleted_at IS NOT NULL` trong DB là true.
  8. `GET /api/seller/campaign-kinds` chứa đủ bốn kind.
- **Verify:** chạy lệnh tích hợp chung với `<REGEX>`=`TestCampaignsCRUD`, `<PKG>`=`./internal/app/`. Thoát 0 và in `ok`.

## Đánh giá rủi ro

| Rủi ro | Ảnh hưởng | Chặn bằng |
|---|---|---|
| Lưu config thô của client | Trường lạ hoặc kiểu lệch nằm trong DB, làm hỏng đơn sau này | Bước 2.9: lưu bản đã decode |
| Gỡ quán trước khi UPDATE campaigns | Đơn đang khoá chiến dịch vẫn thấy quán cũ | Thứ tự trong bước 3 |
| `OpenHours` rỗng bị ghi `[]` | Chiến dịch không bao giờ chạy | Kiểu `Schedule` riêng, có test |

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
