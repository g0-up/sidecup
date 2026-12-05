package menu

import (
	"context"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"sidecup/api/internal/features/products"
	"sidecup/api/internal/platform/clock"
)

type ProductView struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	Price     int64     `json:"price"`
	ImageURL  *string   `json:"image_url"`
	HasSweet  bool      `json:"has_sweet"`
	HasIce    bool      `json:"has_ice"`
	Available bool      `json:"available"`
	// "hot" hoặc "cold"; volume_ml null = không ghi dung tích.
	Temperature string `json:"temperature"`
	VolumeML    *int   `json:"volume_ml"`
	// Danh mục của món theo thứ tự danh mục; luôn là mảng.
	CategoryIDs []uuid.UUID `json:"category_ids"`
	// Hai món cùng group_id là một cặp nóng–lạnh, web hiện thành một thẻ có chọn Lạnh/Nóng;
	// null = không ghép. Món còn lại của cặp có thể không nằm trong menu này.
	GroupID *uuid.UUID `json:"group_id"`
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
	TableLabel string         `json:"table_label"`
	EtaMinutes int            `json:"eta_minutes"`
	Ordering   Ordering       `json:"ordering"`
	Products   []ProductView  `json:"products"`
	Categories []CategoryView `json:"categories"`
	MyOrders   []myOrder      `json:"my_orders"`
	ServerTime time.Time      `json:"server_time"`
}

// UpdatePayload là data của message menu.updated: đủ để trang menu vẽ lại mà không gọi REST.
type UpdatePayload struct {
	Products   []ProductView  `json:"products"`
	Categories []CategoryView `json:"categories"`
	Ordering   Ordering       `json:"ordering"`
}

// catalogViews dựng món kèm danh mục và danh sách danh mục có ít nhất một món trong ps (theo sort, tên).
// GET menu và menu.updated dùng chung để hai đường không lệch nhau.
func catalogViews(ctx context.Context, tx *gorm.DB, ps []products.Product) ([]ProductView, []CategoryView, error) {
	out := make([]ProductView, len(ps))
	cats := []CategoryView{}
	if len(ps) == 0 {
		return out, cats, nil
	}
	ids := make([]uuid.UUID, len(ps))
	for i, p := range ps {
		ids[i] = p.ID
	}
	links, err := categoryLinks(ctx, tx, ids)
	if err != nil {
		return nil, nil, err
	}
	byProduct := map[uuid.UUID][]uuid.UUID{}
	seen := map[uuid.UUID]bool{}
	for _, l := range links {
		byProduct[l.ProductID] = append(byProduct[l.ProductID], l.CategoryID)
		if !seen[l.CategoryID] {
			seen[l.CategoryID] = true
			cats = append(cats, CategoryView{ID: l.CategoryID, Name: l.Name})
		}
	}
	for i, p := range ps {
		catIDs := byProduct[p.ID]
		if catIDs == nil {
			catIDs = []uuid.UUID{}
		}
		out[i] = ProductView{
			ID: p.ID, Name: p.Name, Price: p.Price, ImageURL: p.ImageURL, HasSweet: p.HasSweet, HasIce: p.HasIce,
			Available: p.Available, Temperature: p.Temperature, VolumeML: p.VolumeML, CategoryIDs: catIDs,
			GroupID: p.GroupID,
		}
	}
	return out, cats, nil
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

	ps, cats, err := catalogViews(ctx, s.db, t.Products)
	if err != nil {
		return View{}, err
	}
	v := View{
		TableLabel: qr.TableLabel,
		EtaMinutes: t.Settings.EtaMinutes,
		Ordering:   OrderingGate(t.Partner, t.Settings, now, s.clock.Location()),
		Products:   ps,
		Categories: cats,
		MyOrders:   mine,
		ServerTime: now,
	}
	v.Partner.Name = t.Partner.Name
	return v, nil
}
