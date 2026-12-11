// Package promo là engine ưu đãi thuần: không biết DB, HTTP hay đơn hàng. Mọi tiền là int64 đồng.
package promo

import (
	"time"

	"github.com/google/uuid"
)

// Line là một dòng giỏ đã gộp. Index là vị trí trong đơn; LineDiscount trỏ về Index.
type Line struct {
	Index       int
	ProductID   uuid.UUID
	CategoryIDs []uuid.UUID
	UnitPrice   int64
	Qty         int
}

// Cart là giỏ đã gộp, theo đúng thứ tự dòng của đơn.
type Cart struct{ Lines []Line }

// Subtotal là tổng tiền trước giảm.
func (c Cart) Subtotal() int64 {
	var s int64
	for _, l := range c.Lines {
		s += l.UnitPrice * int64(l.Qty)
	}
	return s
}

// Items là tổng số món trong giỏ.
func (c Cart) Items() int {
	n := 0
	for _, l := range c.Lines {
		n += l.Qty
	}
	return n
}

// Names cho câu gợi ý: tên món, tên danh mục mà quy tắc tham chiếu.
type Names struct {
	Products   map[uuid.UUID]string
	Categories map[uuid.UUID]string
}

// Refs là các món và danh mục mà một quy tắc hay điều kiện tham chiếu.
type Refs struct{ ProductIDs, CategoryIDs []uuid.UUID }

// Merge nối hai Refs, bỏ trùng, giữ thứ tự xuất hiện đầu.
func (r Refs) Merge(o Refs) Refs {
	return Refs{ProductIDs: mergeIDs(r.ProductIDs, o.ProductIDs), CategoryIDs: mergeIDs(r.CategoryIDs, o.CategoryIDs)}
}

func mergeIDs(a, b []uuid.UUID) []uuid.UUID {
	var out []uuid.UUID
	seen := make(map[uuid.UUID]bool, len(a)+len(b))
	for _, list := range [][]uuid.UUID{a, b} {
		for _, id := range list {
			if !seen[id] {
				seen[id] = true
				out = append(out, id)
			}
		}
	}
	return out
}

// LineDiscount là phần giảm trên dòng có vị trí Index.
type LineDiscount struct {
	Index  int
	Amount int64
}

// Outcome là kết quả áp một ưu đãi lên giỏ.
type Outcome struct {
	Eligible      bool
	Lines         []LineDiscount // sắp theo Index tăng dần, không có Amount = 0
	OrderDiscount int64
	Hint          string // câu tiếng Việt cho khách khi chưa đủ điều kiện
}

// Discount là tổng phần giảm: giảm theo dòng cộng giảm cấp đơn.
func (o Outcome) Discount() int64 {
	d := o.OrderDiscount
	for _, l := range o.Lines {
		d += l.Amount
	}
	return d
}

// Rule là cấu hình đã decode của một loại ưu đãi.
type Rule interface {
	Validate() error
	Refs() Refs
	Apply(cart Cart, names Names) Outcome
}

// Condition là điều kiện giỏ phải thoả trước khi áp quy tắc.
type Condition interface {
	Validate() error
	Refs() Refs
	Check(cart Cart) (ok bool, hint string)
}

// Limit chỉ mô tả giới hạn; việc đếm lượt nằm ở gói campaigns.
type Limit interface {
	Kind() string
	Validate() error
	Max() int64
	// Since trả mốc bắt đầu đếm; nil nghĩa là đếm từ trước tới nay.
	Since(now time.Time, loc *time.Location) *time.Time
	Hint() string
}
