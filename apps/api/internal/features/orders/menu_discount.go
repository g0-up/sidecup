package orders

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"

	"github.com/google/uuid"

	"sidecup/api/internal/features/menudiscounts"
)

// MenuDiscountSnapshot là đợt giảm toàn menu đơn ghi lại lúc đặt; đổi tên hay xoá đợt sau đó không đổi đơn cũ.
type MenuDiscountSnapshot struct {
	ID      uuid.UUID `json:"id"`
	Name    string    `json:"name"`
	Percent int       `json:"percent"`
}

func snapshotOfMenuDiscount(a *menudiscounts.Active) *MenuDiscountSnapshot {
	s := a.Snapshot()
	return &MenuDiscountSnapshot{ID: s.ID, Name: s.Name, Percent: s.Percent}
}

func (m MenuDiscountSnapshot) Value() (driver.Value, error) {
	b, err := json.Marshal(m)
	return string(b), err
}

func (m *MenuDiscountSnapshot) Scan(src any) error {
	switch v := src.(type) {
	case []byte:
		return json.Unmarshal(v, m)
	case string:
		return json.Unmarshal([]byte(v), m)
	default:
		return fmt.Errorf("MenuDiscountSnapshot: kiểu không hỗ trợ %T", src)
	}
}

// MenuDiscountView là dòng giảm toàn menu khách và người bán thấy: tên đợt, mức giảm và số tiền đã giảm.
type MenuDiscountView struct {
	Name    string `json:"name"`
	Percent int    `json:"percent"`
	Amount  int64  `json:"amount"`
}

// MenuDiscountOf là tổng tiền giảm toàn menu của các dòng: Σ (giá gốc − giá bán) × số lượng,
// chỉ tính dòng có giá gốc. Topping không giảm nên không nằm trong tổng.
func MenuDiscountOf(items []OrderItem) int64 {
	var sum int64
	for _, it := range items {
		if it.ListPrice > 0 {
			sum += (it.ListPrice - it.UnitPrice) * int64(it.Qty)
		}
	}
	return sum
}

// menuDiscountView dựng dòng giảm của đơn; đơn không có giảm toàn menu (kể cả đơn cũ) trả nil.
func menuDiscountView(snap *MenuDiscountSnapshot, amount int64) *MenuDiscountView {
	if snap == nil || amount <= 0 {
		return nil
	}
	return &MenuDiscountView{Name: snap.Name, Percent: snap.Percent, Amount: amount}
}
