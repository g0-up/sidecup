package promo

import (
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"
)

// ItemGroup chọn món: tất cả, theo món, hoặc theo danh mục.
type ItemGroup struct {
	All         bool        `json:"all,omitempty"`
	ProductIDs  []uuid.UUID `json:"product_ids,omitempty"`
	CategoryIDs []uuid.UUID `json:"category_ids,omitempty"`
}

// Match: All, hoặc ProductID thuộc ProductIDs, hoặc danh mục của dòng giao CategoryIDs khác rỗng.
func (g ItemGroup) Match(l Line) bool {
	if g.All || slices.Contains(g.ProductIDs, l.ProductID) {
		return true
	}
	for _, c := range l.CategoryIDs {
		if slices.Contains(g.CategoryIDs, c) {
			return true
		}
	}
	return false
}

// Validate: All=true thì hai danh sách phải rỗng; All=false thì ít nhất một danh sách khác rỗng.
func (g ItemGroup) Validate(field string) error {
	if g.All && (len(g.ProductIDs) > 0 || len(g.CategoryIDs) > 0) {
		return fieldErr(field, "Đã chọn tất cả món thì không chọn thêm món hay danh mục")
	}
	if !g.All && len(g.ProductIDs) == 0 && len(g.CategoryIDs) == 0 {
		return fieldErr(field, "Chọn ít nhất một món hoặc danh mục")
	}
	return nil
}

// Refs là các món và danh mục của nhóm.
func (g ItemGroup) Refs() Refs {
	return Refs{ProductIDs: mergeIDs(g.ProductIDs, nil), CategoryIDs: mergeIDs(g.CategoryIDs, nil)}
}

// Label là tên nhóm cho câu gợi ý: món trước, danh mục sau, theo thứ tự khai báo.
func (g ItemGroup) Label(n Names) string {
	if g.All {
		return "món bất kỳ"
	}
	var parts []string
	for _, id := range g.ProductIDs {
		if s := n.Products[id]; s != "" {
			parts = append(parts, s)
		}
	}
	for _, id := range g.CategoryIDs {
		if s := n.Categories[id]; s != "" {
			parts = append(parts, s)
		}
	}
	if len(parts) == 0 {
		return "món được chọn"
	}
	return strings.Join(parts, ", ")
}

// Adjustment là cách giảm trên một đơn vị món.
type Adjustment struct {
	Type  string `json:"type"` // free | percent | amount | fixed_price
	Value int64  `json:"value,omitempty"`
}

// Validate: free: Value=0; percent: 1..100; amount: >0; fixed_price: >=0.
func (a Adjustment) Validate(field string) error {
	switch a.Type {
	case "free":
		if a.Value != 0 {
			return fieldErr(field+".value", "Miễn phí thì không nhập giá trị")
		}
	case "percent":
		if a.Value < 1 || a.Value > 100 {
			return fieldErr(field+".value", "Phần trăm từ 1 đến 100")
		}
	case "amount":
		if a.Value <= 0 {
			return fieldErr(field+".value", "Số tiền giảm phải lớn hơn 0")
		}
	case "fixed_price":
		if a.Value < 0 {
			return fieldErr(field+".value", "Giá đồng giá không được âm")
		}
	default:
		return fieldErr(field+".type", "Cách giảm không hỗ trợ")
	}
	return nil
}

// Discount là phần giảm trên một đơn vị giá unit, luôn trong [0, unit].
func (a Adjustment) Discount(unit int64) int64 {
	var d int64
	switch a.Type {
	case "free":
		d = unit
	case "percent":
		d = unit * a.Value / 100
	case "amount":
		d = min(a.Value, unit)
	case "fixed_price":
		d = max(0, unit-a.Value)
	}
	return max(0, min(d, unit))
}

// Phrase là cụm từ mô tả cách giảm, dùng chung cho câu gợi ý.
func (a Adjustment) Phrase() string {
	switch a.Type {
	case "free":
		return "miễn phí"
	case "percent":
		return fmt.Sprintf("giảm %d%%", a.Value)
	case "amount":
		return "giảm " + formatVND(a.Value)
	case "fixed_price":
		return "đồng giá " + formatVND(a.Value)
	}
	return ""
}

// formatVND định dạng như reports.FormatVND: 1234567 → "1.234.567đ".
func formatVND(v int64) string {
	sign := ""
	if v < 0 {
		sign, v = "-", -v
	}
	s := fmt.Sprintf("%d", v)
	var b strings.Builder
	for i, r := range s {
		if i > 0 && (len(s)-i)%3 == 0 {
			b.WriteByte('.')
		}
		b.WriteRune(r)
	}
	return sign + b.String() + "đ"
}
