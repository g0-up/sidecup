package orders

import (
	"fmt"
	"slices"
	"strings"

	"github.com/google/uuid"

	"sidecup/api/internal/features/reports"
	"sidecup/api/internal/platform/apperr"
)

const (
	// MaxItemsPerOrder là tổng số món (cộng qty mọi dòng, cả đồ ăn lẫn đồ uống) của một đơn.
	MaxItemsPerOrder = 50
	DefaultSweet     = "medium"
	DefaultIce       = "normal"
)

// LineReq là một dòng khách gửi lên; giá luôn do server tra.
type LineReq struct {
	ProductID uuid.UUID `json:"product_id" validate:"required"`
	// "cold", "hot" hoặc "none" (đồ ăn). Bỏ trống chỉ được khi món có đúng một loại (đồ ăn, hoặc client cũ
	// trước khi món có hai loại).
	Temperature *string `json:"temperature" validate:"omitempty,oneof=cold hot none"`
	// Tổng qty mọi dòng tối đa MaxItemsPerOrder.
	Qty   int     `json:"qty" validate:"gte=1"`
	Sweet *string `json:"sweet" validate:"omitempty,oneof=less medium sweet"`
	Ice   *string `json:"ice" validate:"omitempty,oneof=none less normal"`
}

// Priced là một loại của món trong menu của quán, giá đã áp giá menu.
type Priced struct {
	ProductID   uuid.UUID
	Name        string
	Temperature string
	VolumeML    *int
	Price       int64
	HasSweet    bool
	HasIce      bool
	Available   bool
}

// Catalog là các loại món khách đặt được, theo món; đồ uống có một hoặc hai loại, đồ ăn có loại "none".
type Catalog map[uuid.UUID]map[string]Priced

// Add thêm một loại vào catalog.
func (c Catalog) Add(p Priced) {
	if c[p.ProductID] == nil {
		c[p.ProductID] = map[string]Priced{}
	}
	c[p.ProductID][p.Temperature] = p
}

type unavailableItem struct {
	ProductID   string  `json:"product_id"`
	Temperature *string `json:"temperature"`
}

// MergeLines kiểm loại món, gán tuỳ chọn mặc định, gộp dòng cùng (món, loại, ngọt, đá) và tính tiền.
// Món hoặc loại không có (ẩn, không tồn tại) hoặc hết được gom hết vào một lỗi PRODUCT_UNAVAILABLE.
// Gộp dòng không đổi tổng số món, nên giới hạn MaxItemsPerOrder kiểm trên các dòng gửi lên.
func MergeLines(lines []LineReq, catalog Catalog) (OrderItems, int64, error) {
	// Cộng bằng int64 và dừng ngay khi vượt, để qty cực lớn không tràn số.
	var count int64
	for _, l := range lines {
		if count += int64(l.Qty); count > MaxItemsPerOrder {
			return nil, 0, apperr.Field("items", fmt.Sprintf("Tối đa %d món mỗi đơn", MaxItemsPerOrder))
		}
	}
	fields := map[string]string{}
	var (
		unavailableIDs []string
		unavailable    []unavailableItem
	)
	resolved := make([]Priced, len(lines))
	for i, l := range lines {
		variants, ok := catalog[l.ProductID]
		var (
			v     Priced
			found bool
		)
		switch {
		case !ok:
		case l.Temperature != nil:
			v, found = variants[*l.Temperature]
		case len(variants) == 1:
			for _, only := range variants {
				v, found = only, true
			}
		default:
			fields[fmt.Sprintf("items[%d].temperature", i)] = "Chọn loại lạnh hoặc nóng"
			continue
		}
		if !found || !v.Available {
			if !slices.Contains(unavailableIDs, l.ProductID.String()) {
				unavailableIDs = append(unavailableIDs, l.ProductID.String())
			}
			unavailable = append(unavailable, unavailableItem{ProductID: l.ProductID.String(), Temperature: l.Temperature})
			continue
		}
		resolved[i] = v
	}
	if len(unavailable) > 0 {
		return nil, 0, apperr.Conflict("PRODUCT_UNAVAILABLE", "Có món vừa hết, vui lòng bỏ khỏi giỏ").
			With("product_ids", unavailableIDs).With("items", unavailable)
	}
	if len(fields) > 0 {
		return nil, 0, apperr.Validation(fields)
	}

	type key struct {
		id                      uuid.UUID
		temperature, sweet, ice string
	}
	index := map[key]int{}
	var items OrderItems
	for i, l := range lines {
		v := resolved[i]
		sweet, err := option(v.HasSweet, l.Sweet, DefaultSweet)
		if err != nil {
			fields[fmt.Sprintf("items[%d].sweet", i)] = "Món này không có tuỳ chọn độ ngọt"
		}
		ice, err := option(v.HasIce, l.Ice, DefaultIce)
		if err != nil {
			fields[fmt.Sprintf("items[%d].ice", i)] = "Món này không có tuỳ chọn đá"
		}
		k := key{id: v.ProductID, temperature: v.Temperature, sweet: deref(sweet), ice: deref(ice)}
		if at, ok := index[k]; ok {
			items[at].Qty += l.Qty
			continue
		}
		index[k] = len(items)
		// Dòng đồ ăn không ghi loại (không có nhiệt độ hay dung tích), nên JSON dòng đơn giữ dạng cũ.
		var temperature *string
		if v.Temperature != noneTemperature {
			t := v.Temperature
			temperature = &t
		}
		items = append(items, OrderItem{
			ProductID: v.ProductID, Name: v.Name, UnitPrice: v.Price, Qty: l.Qty, Sweet: sweet, Ice: ice,
			Temperature: temperature, VolumeML: copyInt(v.VolumeML),
		})
	}
	if len(fields) > 0 {
		return nil, 0, apperr.Validation(fields)
	}
	var total int64
	for i := range items {
		items[i].LineTotal = items[i].UnitPrice * int64(items[i].Qty)
		total += items[i].LineTotal
	}
	return items, total, nil
}

func option(supported bool, v *string, def string) (*string, error) {
	if !supported {
		if v != nil {
			return nil, fmt.Errorf("unsupported")
		}
		return nil, nil
	}
	if v == nil {
		return &def, nil
	}
	return v, nil
}

func copyInt(v *int) *int {
	if v == nil {
		return nil
	}
	c := *v
	return &c
}

func deref(s *string) string {
	if s == nil {
		return ""
	}
	return *s
}

// noneTemperature là loại của đồ ăn (products.TemperatureNone); orders không import products.
const noneTemperature = "none"

var tempLabels = map[string]string{"hot": "nóng", "cold": "lạnh"}
var sweetLabels = map[string]string{"less": "ít ngọt", "medium": "", "sweet": "ngọt"}
var iceLabels = map[string]string{"none": "không đá", "less": "ít đá", "normal": ""}

// Label là nhãn một dòng: "2 Cacao (nóng, 360ml, ít ngọt)", đồ ăn "1 Bánh mì".
// Loại món và dung tích đứng đầu để bếp phân biệt hai món cùng tên; đơn cũ không có thì in như trước.
func (item OrderItem) Label() string {
	var opts []string
	if l := tempLabels[deref(item.Temperature)]; l != "" {
		opts = append(opts, l)
	}
	if item.VolumeML != nil {
		opts = append(opts, fmt.Sprintf("%dml", *item.VolumeML))
	}
	if l := sweetLabels[deref(item.Sweet)]; l != "" {
		opts = append(opts, l)
	}
	if l := iceLabels[deref(item.Ice)]; l != "" {
		opts = append(opts, l)
	}
	s := fmt.Sprintf("%d %s", item.Qty, item.Name)
	if len(opts) > 0 {
		s += " (" + strings.Join(opts, ", ") + ")"
	}
	return s
}

// Summary là một dòng ngắn cho tin Zalo: "2 Cacao (nóng, 360ml, ít ngọt), 1 Trà đá (lạnh, không đá)".
func (it OrderItems) Summary() string {
	parts := make([]string, 0, len(it))
	for _, item := range it {
		parts = append(parts, item.Label())
	}
	return strings.Join(parts, ", ")
}

// Lines là từng dòng kèm thành tiền cho tin Zalo gửi khách: "1 Bánh mì: 30.000đ".
func (it OrderItems) Lines() []string {
	out := make([]string, 0, len(it))
	for _, item := range it {
		out = append(out, item.Label()+": "+reports.FormatVND(item.LineTotal))
	}
	return out
}
