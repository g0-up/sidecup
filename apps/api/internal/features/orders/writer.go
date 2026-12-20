package orders

import (
	"context"
	"errors"
	"fmt"
	"slices"
	"strings"
	"time"

	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"

	"sidecup/api/internal/platform/ids"
)

// Writer là đường ghi duy nhất vào bảng orders (không có trigger ở DB).
//
// Bất biến đơn `paid` nằm ở đây: không có DELETE, mọi UPDATE kèm `WHERE status = $from`
// và `$from` không bao giờ là `paid`, nên không câu lệnh nào của ứng dụng chạm được đơn đã thu tiền.
// Ngoại lệ là ClearCustomerPhone (xoá SĐT, tên, địa chỉ khách sau 90 ngày), chỉ set đúng ba cột đó. ChoosePayment ghi
// payment_preference nhưng chỉ trên đơn đã nhận và còn mở, nên cũng không chạm đơn `paid`.
// Quy ước review: chỉ file này được chứa `INSERT INTO orders` / `UPDATE orders`.
type Writer struct{}

const maxCodeAttempts = 3

// updatableColumns là các cột chuyển trạng thái được phép đổi. total, items, partner_*, client_id… bất biến sau khi tạo.
// commission_* và sale_* chỉ được set khi chuyển sang `paid`.
var updatableColumns = []string{
	"status", "cancel_reason", "payment_method", "commission_rate", "commission_amount",
	"sale_id", "sale_commission_rate", "sale_commission_amount",
	"accepted_at", "delivering_at", "paid_at", "closed_at", "eta_minutes",
}

type setEntry struct {
	col string
	val any
}

// SetClause gom các cột cần đổi; cột ngoài allowlist bị từ chối khi build câu lệnh.
type SetClause struct{ entries []setEntry }

func Set(col string, val any) SetClause { return SetClause{}.Set(col, val) }

func (s SetClause) Set(col string, val any) SetClause {
	return SetClause{entries: append(slices.Clone(s.entries), setEntry{col: col, val: val})}
}

func (s SetClause) build(id any, from Status) (string, []any, error) {
	if len(s.entries) == 0 {
		return "", nil, errors.New("orders.Writer: SetClause rỗng")
	}
	parts := make([]string, 0, len(s.entries)+1)
	args := make([]any, 0, len(s.entries)+2)
	seen := map[string]bool{}
	for _, e := range s.entries {
		if !slices.Contains(updatableColumns, e.col) {
			return "", nil, fmt.Errorf("orders.Writer: cột %q không được phép cập nhật", e.col)
		}
		if seen[e.col] {
			return "", nil, fmt.Errorf("orders.Writer: cột %q bị set hai lần", e.col)
		}
		seen[e.col] = true
		parts = append(parts, e.col+" = ?")
		args = append(args, e.val)
	}
	parts = append(parts, bumpUpdatedAt)
	args = append(args, id, string(from))
	sql := "UPDATE orders SET " + strings.Join(parts, ", ") + " WHERE id = ? AND status = ? RETURNING *"
	return sql, args, nil
}

// Insert tạo đơn mới ở trạng thái `sent`. Trùng idempotency_key thì không ghi gì và trả inserted=false;
// caller tự SELECT lại đơn đã có. Mã đơn trùng (hiếm) thì sinh mã khác, tối đa 3 lần, trong savepoint
// để không làm hỏng transaction bao ngoài.
func (Writer) Insert(ctx context.Context, tx *gorm.DB, o *Order) (*Order, bool, error) {
	if err := checkMoney(o); err != nil {
		return nil, false, err
	}
	tx = tx.WithContext(ctx)
	const sql = `INSERT INTO orders (
		code, qr_token, partner_id, partner_name, table_label, items, note, total,
		subtotal, campaign_id, campaign_snapshot, discount_total, menu_discount_total, menu_discount_snapshot,
		status, customer_phone, customer_name, customer_address, client_id, idempotency_key, created_at, updated_at
	) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'sent', ?, ?, ?, ?, ?, ?, ?)
	ON CONFLICT (idempotency_key) DO NOTHING
	RETURNING *`

	for attempt := 1; ; attempt++ {
		code := ids.NewOrderCode()
		if err := tx.SavePoint("order_insert").Error; err != nil {
			return nil, false, err
		}
		var out Order
		res := tx.Raw(sql, code, o.QRToken, o.PartnerID, o.PartnerName, o.TableLabel, o.Items, o.Note, o.Total,
			o.Subtotal, o.CampaignID, o.CampaignSnapshot, o.DiscountTotal, o.MenuDiscountTotal, o.MenuDiscountSnapshot, o.CustomerPhone, o.CustomerName, o.CustomerAddress, o.ClientID, o.IdempotencyKey, o.CreatedAt, o.CreatedAt).Scan(&out)
		if res.Error != nil {
			if isUniqueViolation(res.Error, "orders_code_key") && attempt < maxCodeAttempts {
				if err := tx.RollbackTo("order_insert").Error; err != nil {
					return nil, false, err
				}
				continue
			}
			return nil, false, res.Error
		}
		if res.RowsAffected == 0 {
			return nil, false, nil
		}
		return &out, true, nil
	}
}

// checkMoney chặn đơn lệch tiền trước khi chạm DB; các điều kiện cấp đơn khớp CHECK của bảng orders.
// Cấp dòng: thành tiền đúng công thức (giá món + tiền topping) × số lượng, và phần giảm không vượt tiền món.
// Mức trả tối thiểu của đơn có ưu đãi tính trên tiền món (chặt hơn CHECK của DB, vốn tính trên total gồm topping):
// tổng giảm, kể cả phần giảm cấp đơn, vì thế không bao giờ lấn sang tiền topping dù đơn được dựng ở đâu.
func checkMoney(o *Order) error {
	var sum, product, lineDiscount int64
	for i, it := range o.Items {
		for _, t := range it.Toppings {
			if t.Price < 0 || t.Qty < 1 || t.Qty > MaxToppingQty {
				return fmt.Errorf("orders.Writer: dòng %d topping %q giá %d, số lượng %d không hợp lệ", i, t.Name, t.Price, t.Qty)
			}
		}
		if want := (it.UnitPrice + it.ToppingsPrice()) * int64(it.Qty); it.LineTotal != want {
			return fmt.Errorf("orders.Writer: dòng %d thành tiền %d khác (giá món + topping) × số lượng = %d", i, it.LineTotal, want)
		}
		if it.ListPrice != 0 && it.ListPrice <= it.UnitPrice {
			return fmt.Errorf("orders.Writer: dòng %d giá gốc %d không lớn hơn giá bán %d", i, it.ListPrice, it.UnitPrice)
		}
		own := it.UnitPrice * int64(it.Qty)
		if it.Discount < 0 || it.Discount > own {
			return fmt.Errorf("orders.Writer: dòng %d giảm %d ngoài [0, %d] (tiền món)", i, it.Discount, own)
		}
		sum += it.LineTotal
		product += own
		lineDiscount += it.Discount
	}
	switch {
	case o.Subtotal != sum:
		return fmt.Errorf("orders.Writer: subtotal %d khác tổng các dòng %d", o.Subtotal, sum)
	case o.OrderDiscount < 0:
		return fmt.Errorf("orders.Writer: phần giảm cấp đơn âm %d", o.OrderDiscount)
	case o.DiscountTotal != lineDiscount+o.OrderDiscount:
		return fmt.Errorf("orders.Writer: discount_total %d khác giảm dòng %d + giảm đơn %d",
			o.DiscountTotal, lineDiscount, o.OrderDiscount)
	case o.Total != o.Subtotal-o.DiscountTotal:
		return fmt.Errorf("orders.Writer: total %d khác subtotal %d - discount_total %d", o.Total, o.Subtotal, o.DiscountTotal)
	case o.MenuDiscountTotal != MenuDiscountOf(o.Items):
		return fmt.Errorf("orders.Writer: menu_discount_total %d khác tổng giảm toàn menu của các dòng %d",
			o.MenuDiscountTotal, MenuDiscountOf(o.Items))
	case (o.MenuDiscountSnapshot == nil) != (o.MenuDiscountTotal == 0):
		return errors.New("orders.Writer: menu_discount_snapshot và menu_discount_total phải cùng có hoặc cùng không")
	case (o.CampaignID == nil) != (o.CampaignSnapshot == nil):
		return errors.New("orders.Writer: campaign_id và campaign_snapshot phải cùng có hoặc cùng không")
	case (o.CampaignID == nil) != (o.DiscountTotal == 0):
		return errors.New("orders.Writer: chỉ đơn có ưu đãi mới có phần giảm, và đơn có ưu đãi phải được giảm")
	case o.CampaignID != nil && product-o.DiscountTotal < MinPayableWithCampaign:
		return fmt.Errorf("orders.Writer: đơn có ưu đãi phải trả tối thiểu %d tiền món, đang là %d",
			MinPayableWithCampaign, product-o.DiscountTotal)
	}
	return nil
}

// UpdateWhereStatus là conditional UPDATE: chỉ ghi khi đơn vẫn ở trạng thái `from`.
// 0 dòng (đơn không tồn tại hoặc đã bị người khác đổi) → ErrNotFound.
func (Writer) UpdateWhereStatus(ctx context.Context, tx *gorm.DB, id any, from Status, set SetClause) (*Order, error) {
	if from == StatusPaid {
		return nil, ErrPaidImmutable
	}
	sql, args, err := set.build(id, from)
	if err != nil {
		return nil, err
	}
	var out Order
	res := tx.WithContext(ctx).Raw(sql, args...).Scan(&out)
	if res.Error != nil {
		return nil, res.Error
	}
	if res.RowsAffected == 0 {
		return nil, ErrNotFound
	}
	return &out, nil
}

// bumpUpdatedAt luôn đẩy updated_at lên. now() là giờ bắt đầu transaction: khi khách chọn cách trả và
// người bán chuyển trạng thái cùng lúc trên một đơn, transaction bắt đầu trước có thể ghi sau và làm
// updated_at lùi lại, nên màn người bán (gộp theo updated_at) sẽ bỏ qua bản mới nhất.
const bumpUpdatedAt = "updated_at = GREATEST(now(), updated_at + interval '1 microsecond')"

// ChoosePayment ghi cách trả khách chọn, đúng một lần và chỉ khi quán đã nhận đơn mà đơn còn mở.
// 0 dòng (không có đơn, đã chọn rồi, quán chưa nhận hoặc đơn đã đóng) → ErrNotFound; service đọc lại để báo lỗi đúng.
func (Writer) ChoosePayment(ctx context.Context, tx *gorm.DB, id any, pref string) (*Order, error) {
	var out Order
	res := tx.WithContext(ctx).Raw(`UPDATE orders SET payment_preference = ?, `+bumpUpdatedAt+`
		WHERE id = ? AND status IN ('accepted', 'delivering') AND payment_preference IS NULL
		RETURNING *`, pref, id).Scan(&out)
	if res.Error != nil {
		return nil, res.Error
	}
	if res.RowsAffected == 0 {
		return nil, ErrNotFound
	}
	return &out, nil
}

// ClearCustomerPhone xoá SĐT, tên và địa chỉ khách của đơn đã đóng (hoặc tạo) trước mốc closedBefore, kể cả đơn `paid`.
func (Writer) ClearCustomerPhone(ctx context.Context, tx *gorm.DB, closedBefore time.Time) (int64, error) {
	res := tx.WithContext(ctx).Exec(`UPDATE orders SET customer_phone = NULL, customer_name = NULL, customer_address = NULL, updated_at = now()
		WHERE (customer_phone IS NOT NULL OR customer_name IS NOT NULL OR customer_address IS NOT NULL)
			AND COALESCE(closed_at, created_at) < ?`, closedBefore)
	return res.RowsAffected, res.Error
}

func isUniqueViolation(err error, constraint string) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == constraint
}
