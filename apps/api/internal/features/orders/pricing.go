package orders

import (
	"fmt"
	"slices"
	"strconv"
	"strings"

	"github.com/google/uuid"

	"sidecup/api/internal/features/reports"
	"sidecup/api/internal/platform/apperr"
)

const (
	// MaxItemsPerOrder là tổng số món (cộng qty mọi dòng, cả đồ ăn lẫn đồ uống) của một đơn.
	MaxItemsPerOrder = 50
	// MaxToppingQty là số phần tối đa của một topping cho một món. Topping không tính vào MaxItemsPerOrder.
	MaxToppingQty = 10
	DefaultSweet  = "medium"
	DefaultIce    = "normal"
)

// ToppingReq là một topping khách chọn cho dòng; Qty là số phần cho một món của dòng.
type ToppingReq struct {
	ID uuid.UUID `json:"id" validate:"required"`
	// Giới hạn trên phải khớp MaxToppingQty.
	Qty int `json:"qty" validate:"gte=1,lte=10"`
}

// LineReq là một dòng khách gửi lên; giá món và giá topping luôn do server tra.
type LineReq struct {
	ProductID uuid.UUID `json:"product_id" validate:"required"`
	// "cold", "hot" hoặc "none" (đồ ăn). Bỏ trống chỉ được khi món có đúng một loại (đồ ăn, hoặc client cũ
	// trước khi món có hai loại).
	Temperature *string `json:"temperature" validate:"omitempty,oneof=cold hot none"`
	// Tổng qty mọi dòng tối đa MaxItemsPerOrder.
	Qty   int     `json:"qty" validate:"gte=1"`
	Sweet *string `json:"sweet" validate:"omitempty,oneof=less medium sweet"`
	Ice   *string `json:"ice" validate:"omitempty,oneof=none less normal"`
	// Topping của dòng; bỏ trống hoặc [] là không có. Mã trùng trong một dòng được cộng số lượng.
	Toppings []ToppingReq `json:"toppings" validate:"omitempty,max=50,dive"`
}

// PricedTopping là một topping khách chọn được cho món, giá hiện tại.
type PricedTopping struct {
	ID    uuid.UUID
	Name  string
	Price int64
}

// Priced là một loại của món trong menu của quán, giá đã áp giá menu.
type Priced struct {
	ProductID   uuid.UUID
	Name        string
	Temperature string
	VolumeML    *int
	Price       int64
	// ListPrice là giá gốc khi đợt giảm toàn menu làm giá bán thấp hơn; không có đợt thì 0.
	ListPrice int64
	HasSweet  bool
	HasIce    bool
	Available bool
	// Topping đang bật gắn với món, theo thứ tự menu.
	Toppings []PricedTopping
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

// unavailableTopping chỉ ra topping nào của dòng nào không còn chọn được; Temperature như dòng gửi lên.
type unavailableTopping struct {
	ProductID   string  `json:"product_id"`
	Temperature *string `json:"temperature"`
	ToppingID   string  `json:"topping_id"`
}

// MergeLines kiểm loại món và topping, gán tuỳ chọn mặc định, gộp dòng cùng (món, loại, ngọt, đá, bộ topping
// kèm số lượng) và tính tiền: LineTotal = (giá món + tiền topping của một món) × Qty, UnitPrice giữ là giá món.
// Món hoặc loại không có (ẩn, không tồn tại) hoặc hết được gom hết vào một lỗi PRODUCT_UNAVAILABLE; topping
// không chọn được cho món (tắt, lưu trữ, không gắn) gom vào TOPPING_UNAVAILABLE, trả sau PRODUCT_UNAVAILABLE.
// Gộp dòng không đổi tổng số món, nên giới hạn MaxItemsPerOrder kiểm trên các dòng gửi lên; topping không tính.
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
		id                                uuid.UUID
		temperature, sweet, ice, toppings string
	}
	index := map[key]int{}
	var (
		items       OrderItems
		toppingIDs  []string
		badToppings []unavailableTopping
	)
	for i, l := range lines {
		v := resolved[i]
		tops, missing := lineToppings(l.Toppings, v.Toppings, i, fields)
		for _, id := range missing {
			if !slices.Contains(toppingIDs, id.String()) {
				toppingIDs = append(toppingIDs, id.String())
			}
			bad := unavailableTopping{ProductID: l.ProductID.String(), Temperature: l.Temperature, ToppingID: id.String()}
			if !slices.ContainsFunc(badToppings, func(b unavailableTopping) bool {
				return b.ProductID == bad.ProductID && b.ToppingID == bad.ToppingID && deref(b.Temperature) == deref(bad.Temperature)
			}) {
				badToppings = append(badToppings, bad)
			}
		}
		sweet, err := option(v.HasSweet, l.Sweet, DefaultSweet)
		if err != nil {
			fields[fmt.Sprintf("items[%d].sweet", i)] = "Món này không có tuỳ chọn độ ngọt"
		}
		ice, err := option(v.HasIce, l.Ice, DefaultIce)
		if err != nil {
			fields[fmt.Sprintf("items[%d].ice", i)] = "Món này không có tuỳ chọn đá"
		}
		k := key{id: v.ProductID, temperature: v.Temperature, sweet: deref(sweet), ice: deref(ice), toppings: toppingSignature(tops)}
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
			ProductID: v.ProductID, Name: v.Name, UnitPrice: v.Price, ListPrice: v.ListPrice, Qty: l.Qty, Sweet: sweet, Ice: ice,
			Temperature: temperature, VolumeML: copyInt(v.VolumeML), Toppings: tops,
		})
	}
	if len(badToppings) > 0 {
		return nil, 0, apperr.Conflict("TOPPING_UNAVAILABLE", "Có topping vừa hết, vui lòng xem lại giỏ").
			With("topping_ids", toppingIDs).With("items", badToppings)
	}
	if len(fields) > 0 {
		return nil, 0, apperr.Validation(fields)
	}
	var total int64
	for i := range items {
		items[i].LineTotal = (items[i].UnitPrice + items[i].ToppingsPrice()) * int64(items[i].Qty)
		total += items[i].LineTotal
	}
	return items, total, nil
}

// lineToppings dựng topping ghi cứng của một dòng theo thứ tự menu, cộng số lượng các mã trùng.
// Mã cộng lại vượt MaxToppingQty thì ghi lỗi vào fields ở vị trí đầu tiên của mã đó; mã không có trong
// allowed (topping tắt, lưu trữ hoặc không gắn với món) trả về trong missing, theo thứ tự gửi lên, không trùng.
func lineToppings(reqs []ToppingReq, allowed []PricedTopping, line int, fields map[string]string) (tops []OrderTopping, missing []uuid.UUID) {
	if len(reqs) == 0 {
		return nil, nil
	}
	qty := map[uuid.UUID]int{}
	first := map[uuid.UUID]int{}
	var order []uuid.UUID
	for j, r := range reqs {
		if _, seen := first[r.ID]; !seen {
			first[r.ID] = j
			order = append(order, r.ID)
		}
		qty[r.ID] += r.Qty
	}
	for _, id := range order {
		if !slices.ContainsFunc(allowed, func(t PricedTopping) bool { return t.ID == id }) {
			missing = append(missing, id)
			continue
		}
		if qty[id] > MaxToppingQty {
			fields[fmt.Sprintf("items[%d].toppings[%d].qty", line, first[id])] =
				fmt.Sprintf("Mỗi topping tối đa %d phần cho một món", MaxToppingQty)
		}
	}
	for _, t := range allowed {
		if n := qty[t.ID]; n > 0 {
			tops = append(tops, OrderTopping{ID: t.ID, Name: t.Name, Price: t.Price, Qty: n})
		}
	}
	return tops, missing
}

// toppingSignature là phần topping của khoá gộp dòng: các cặp "<mã>:<số lượng>" sắp theo mã topping (chuỗi
// UUID chữ thường), nối bằng dấu phẩy. Không phụ thuộc thứ tự menu, nên người bán đổi thứ tự topping giữa lúc
// báo giá và lúc đặt không làm lệch khoá. Web phải dùng cùng quy tắc: toppingSignature trong
// apps/web/src/features/customer-menu/cart.ts.
func toppingSignature(tops []OrderTopping) string {
	if len(tops) == 0 {
		return ""
	}
	parts := make([]string, len(tops))
	for i, t := range tops {
		parts[i] = t.ID.String() + ":" + strconv.Itoa(t.Qty)
	}
	// Mỗi mã chỉ xuất hiện một lần và dài bằng nhau, nên sắp cả cặp cũng là sắp theo mã.
	slices.Sort(parts)
	return strings.Join(parts, ",")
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
// Topping đứng trong ngoặc vuông, nối bằng " + " (Summary nối các dòng bằng dấu phẩy), số lượng 1 không ghi:
// "1 Trà sữa (lạnh, 500ml) [Trân châu đen ×2 + Nha đam]". Số lượng topping là cho một món, nên dòng từ 2 món
// ghi "mỗi món:" để bếp không hiểu là tổng cả dòng: "2 Trà sữa (lạnh, 500ml) [mỗi món: Trân châu đen ×2 + Nha đam]".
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
	if len(item.Toppings) > 0 {
		tops := make([]string, len(item.Toppings))
		for i, t := range item.Toppings {
			tops[i] = t.Name
			if t.Qty != 1 {
				tops[i] += fmt.Sprintf(" ×%d", t.Qty)
			}
		}
		each := ""
		if item.Qty >= 2 {
			each = "mỗi món: "
		}
		s += " [" + each + strings.Join(tops, " + ") + "]"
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
