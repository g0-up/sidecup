package menu

import (
	"cmp"
	"context"
	"log/slog"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"sidecup/api/internal/features/campaigns"
	"sidecup/api/internal/features/menudiscounts"
	"sidecup/api/internal/features/products"
	"sidecup/api/internal/features/toppings"
	"sidecup/api/internal/platform/clock"
)

type ProductView struct {
	ID       uuid.UUID `json:"id"`
	Name     string    `json:"name"`
	ImageURL *string   `json:"image_url"`
	HasSweet bool      `json:"has_sweet"`
	// Danh mục của món theo thứ tự danh mục; luôn là mảng.
	CategoryIDs []uuid.UUID `json:"category_ids"`
	// Topping khách chọn được cho món (đang bật), theo thứ tự topping; luôn là mảng. Chi tiết nằm ở toppings gốc.
	ToppingIDs []uuid.UUID `json:"topping_ids"`
	// Các loại của món, lạnh trước nóng, giá đã áp giá menu và đợt giảm toàn menu; luôn có ít nhất một loại.
	Variants []VariantView `json:"variants"`
}

// VariantView là một loại món trên trang khách: price là giá bán; list_price là giá gốc, chỉ có khi
// đợt giảm toàn menu làm giá bán thấp hơn giá gốc.
type VariantView struct {
	products.VariantView
	ListPrice int64 `json:"list_price,omitempty"`
}

// ToppingView là một topping đang bật của ít nhất một món trên menu.
type ToppingView struct {
	ID       uuid.UUID `json:"id"`
	Name     string    `json:"name"`
	Price    int64     `json:"price"`
	ImageURL *string   `json:"image_url"`
}

// CategoryView là danh mục hiện trên thanh danh mục của trang khách.
type CategoryView struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}

type View struct {
	Partner struct {
		Name string `json:"name"`
	} `json:"partner"`
	TableLabel string              `json:"table_label"`
	EtaMinutes int                 `json:"eta_minutes"`
	Ordering   Ordering            `json:"ordering"`
	Products   []ProductView       `json:"products"`
	Categories []CategoryView      `json:"categories"`
	Toppings   []ToppingView       `json:"toppings"`
	Campaigns  []campaigns.Summary `json:"campaigns"`
	MyOrders   []myOrder           `json:"my_orders"`
	ServerTime time.Time           `json:"server_time"`
	Pricing
}

// UpdatePayload là data của message menu.updated: đủ để trang menu vẽ lại mà không gọi REST.
type UpdatePayload struct {
	Products   []ProductView       `json:"products"`
	Categories []CategoryView      `json:"categories"`
	Toppings   []ToppingView       `json:"toppings"`
	Campaigns  []campaigns.Summary `json:"campaigns"`
	Ordering   Ordering            `json:"ordering"`
	Pricing
}

// Pricing là phần giá theo giờ của menu: đợt giảm toàn menu đang chạy (null khi không có) và mốc sớm nhất
// giá menu đổi (đợt hết hoặc đợt mới bắt đầu), để trang khách tự tải lại đúng lúc.
type Pricing struct {
	MenuDiscount   *menudiscounts.Active `json:"menu_discount"`
	PriceChangesAt *time.Time            `json:"price_changes_at"`
}

func loadPricing(ctx context.Context, tx *gorm.DB, partnerID uuid.UUID, now time.Time) (Pricing, error) {
	md, err := menudiscounts.ActiveForPartner(ctx, tx, partnerID, now)
	if err != nil {
		return Pricing{}, err
	}
	at, err := menudiscounts.NextChange(ctx, tx, partnerID, now)
	return Pricing{MenuDiscount: md, PriceChangesAt: at}, err
}

// Catalog là phần menu.GET và menu.updated dùng chung; cả ba mảng luôn khác nil.
type Catalog struct {
	Products   []ProductView
	Categories []CategoryView
	Toppings   []ToppingView
}

// catalogViews dựng món kèm danh mục và topping, danh sách danh mục có ít nhất một món trong ps (theo sort, tên)
// và danh sách topping đang bật của các món đó (mỗi topping một lần, theo thứ tự topping).
// GET menu và menu.updated dùng chung để hai đường không lệch nhau.
func catalogViews(ctx context.Context, tx *gorm.DB, ps []MenuProduct, md *menudiscounts.Active) (Catalog, error) {
	out := Catalog{Products: make([]ProductView, len(ps)), Categories: []CategoryView{}, Toppings: []ToppingView{}}
	if len(ps) == 0 {
		return out, nil
	}
	ids := make([]uuid.UUID, len(ps))
	for i, p := range ps {
		ids[i] = p.ID
	}
	links, err := categoryLinks(ctx, tx, ids)
	if err != nil {
		return Catalog{}, err
	}
	byProduct := map[uuid.UUID][]uuid.UUID{}
	seen := map[uuid.UUID]bool{}
	for _, l := range links {
		byProduct[l.ProductID] = append(byProduct[l.ProductID], l.CategoryID)
		if !seen[l.CategoryID] {
			seen[l.CategoryID] = true
			out.Categories = append(out.Categories, CategoryView{ID: l.CategoryID, Name: l.Name})
		}
	}
	var tops []toppings.Topping
	seenTopping := map[uuid.UUID]bool{}
	for i, p := range ps {
		catIDs := byProduct[p.ID]
		if catIDs == nil {
			catIDs = []uuid.UUID{}
		}
		topIDs := make([]uuid.UUID, len(p.Toppings))
		for j, t := range p.Toppings {
			topIDs[j] = t.ID
			if !seenTopping[t.ID] {
				seenTopping[t.ID] = true
				tops = append(tops, t)
			}
		}
		variants := make([]VariantView, len(p.Variants))
		for j, v := range p.Variants {
			variants[j] = VariantView{VariantView: products.ToVariantView(v)}
			variants[j].Price, variants[j].ListPrice = md.Price(v.Price)
		}
		out.Products[i] = ProductView{
			ID: p.ID, Name: p.Name, ImageURL: p.ImageURL, HasSweet: p.HasSweet,
			CategoryIDs: catIDs, ToppingIDs: topIDs, Variants: variants,
		}
	}
	// Gom theo món làm lẫn thứ tự; sắp lại như truy vấn (sort, tên không phân hoa thường, id).
	slices.SortFunc(tops, func(a, b toppings.Topping) int {
		return cmp.Or(
			cmp.Compare(a.Sort, b.Sort),
			cmp.Compare(strings.ToLower(a.Name), strings.ToLower(b.Name)),
			cmp.Compare(a.ID.String(), b.ID.String()),
		)
	})
	for _, t := range tops {
		out.Toppings = append(out.Toppings, ToppingView{ID: t.ID, Name: t.Name, Price: t.Price, ImageURL: t.ImageURL})
	}
	return out, nil
}

type Service struct {
	db    *gorm.DB
	clock clock.Clock
}

func NewService(db *gorm.DB, clk clock.Clock) *Service { return &Service{db: db, clock: clk} }

func (s *Service) Get(ctx context.Context, token, clientID string) (View, error) {
	qr, err := LoadQR(ctx, s.db, token)
	if err != nil {
		return View{}, err
	}
	if !qr.Active {
		return View{}, errQRRevokedGone
	}
	t, err := LoadTable(ctx, s.db, qr)
	if err != nil {
		return View{}, err
	}
	now := s.clock.Now()
	today := clock.TodayIn(now, s.clock.Location())
	mine, err := myOrders(ctx, s.db, token, clientID, today)
	if err != nil {
		return View{}, err
	}
	// Page view là số liệu phễu, không được làm hỏng trang menu nếu ghi lỗi.
	if err := recordPageView(ctx, s.db, token, clientID, today, now); err != nil {
		slog.WarnContext(ctx, "record page view", "err", err)
	}

	pricing, err := loadPricing(ctx, s.db, t.Partner.ID, now)
	if err != nil {
		return View{}, err
	}
	cat, err := catalogViews(ctx, s.db, t.Products, pricing.MenuDiscount)
	if err != nil {
		return View{}, err
	}
	camps, err := campaigns.ActiveForPartner(ctx, s.db, t.Partner.ID, now, s.clock.Location())
	if err != nil {
		return View{}, err
	}
	v := View{
		TableLabel: qr.TableLabel,
		EtaMinutes: t.Settings.EtaMinutes,
		Ordering:   OrderingGate(t.Partner, t.Settings, now, s.clock.Location()),
		Products:   cat.Products,
		Categories: cat.Categories,
		Toppings:   cat.Toppings,
		Campaigns:  camps,
		MyOrders:   mine,
		ServerTime: now,
		Pricing:    pricing,
	}
	v.Partner.Name = t.Partner.Name
	return v, nil
}
