package products

import (
	"context"
	"errors"
	"net/url"
	"strings"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"sidecup/api/internal/platform/apperr"
	"sidecup/api/internal/platform/db"
)

// MenuBroadcaster: món hoặc menu của món đổi thì mọi trang menu đang mở cần biết.
type MenuBroadcaster interface {
	BroadcastAll(ctx context.Context)
}

var errNotFound = apperr.NotFound("PRODUCT_NOT_FOUND", "Không tìm thấy món")

type Service struct {
	db   *gorm.DB
	menu MenuBroadcaster
}

func NewService(db *gorm.DB, menu MenuBroadcaster) *Service {
	return &Service{db: db, menu: menu}
}

func (s *Service) List(ctx context.Context) ([]View, error) {
	var ps []Product
	if err := s.db.WithContext(ctx).Order("sort, name").Find(&ps).Error; err != nil {
		return nil, err
	}
	menus, err := menusByProduct(ctx, s.db)
	if err != nil {
		return nil, err
	}
	out := make([]View, len(ps))
	for i, p := range ps {
		out[i] = ToView(p, menus[p.ID])
	}
	return out, nil
}

func (s *Service) Create(ctx context.Context, req UpsertReq) (View, error) {
	p := Product{Available: true}
	if err := apply(&p, req); err != nil {
		return View{}, err
	}
	var view View
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		if err := tx.WithContext(ctx).Create(&p).Error; err != nil {
			return err
		}
		var err error
		view, err = s.withMenus(ctx, tx, p, req.MenuIDs)
		return err
	})
	if err != nil {
		return View{}, err
	}
	s.menu.BroadcastAll(ctx)
	return view, nil
}

func (s *Service) Update(ctx context.Context, id uuid.UUID, req UpsertReq) (View, error) {
	var view View
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		p, err := s.get(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := apply(&p, req); err != nil {
			return err
		}
		err = tx.WithContext(ctx).Model(&p).Updates(map[string]any{
			"name": p.Name, "price": p.Price, "image_url": p.ImageURL, "has_sweet": p.HasSweet,
			"has_ice": p.HasIce, "available": p.Available, "sort": p.Sort,
		}).Error
		if err != nil {
			return err
		}
		view, err = s.withMenus(ctx, tx, p, req.MenuIDs)
		return err
	})
	if err != nil {
		return View{}, err
	}
	s.menu.BroadcastAll(ctx)
	return view, nil
}

// withMenus đồng bộ menu của món khi request có menu_ids, rồi dựng view kèm danh sách menu hiện tại.
func (s *Service) withMenus(ctx context.Context, tx *gorm.DB, p Product, menuIDs *[]uuid.UUID) (View, error) {
	if menuIDs != nil {
		ids := dedupe(*menuIDs)
		if len(ids) > 0 {
			n, err := lockMenus(ctx, tx, ids)
			if err != nil {
				return View{}, err
			}
			if n != int64(len(ids)) {
				return View{}, apperr.Field("menu_ids", "Có menu không tồn tại")
			}
		}
		if err := syncMenus(ctx, tx, p.ID, ids); err != nil {
			return View{}, err
		}
	}
	menus, err := menusByProduct(ctx, tx, p.ID)
	if err != nil {
		return View{}, err
	}
	return ToView(p, menus[p.ID]), nil
}

func dedupe(ids []uuid.UUID) []uuid.UUID {
	seen := make(map[uuid.UUID]bool, len(ids))
	out := make([]uuid.UUID, 0, len(ids))
	for _, id := range ids {
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out
}

// SetAvailability là thao tác nóng giờ trưa: một cột, không đụng phần còn lại.
func (s *Service) SetAvailability(ctx context.Context, id uuid.UUID, available bool) (View, error) {
	p, err := s.get(ctx, s.db, id)
	if err != nil {
		return View{}, err
	}
	if err := s.db.WithContext(ctx).Model(&p).Update("available", available).Error; err != nil {
		return View{}, err
	}
	p.Available = available
	menus, err := menusByProduct(ctx, s.db, p.ID)
	if err != nil {
		return View{}, err
	}
	s.menu.BroadcastAll(ctx)
	return ToView(p, menus[p.ID]), nil
}

func (s *Service) get(ctx context.Context, tx *gorm.DB, id uuid.UUID) (Product, error) {
	var p Product
	err := tx.WithContext(ctx).First(&p, "id = ?", id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return p, errNotFound
	}
	return p, err
}

func apply(p *Product, req UpsertReq) error {
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return apperr.Field("name", "Không được để trống")
	}
	var image *string
	if req.ImageURL != nil {
		if v := strings.TrimSpace(*req.ImageURL); v != "" {
			u, err := url.Parse(v)
			// Chỉ https: trang chạy trên https nên ảnh http bị trình duyệt chặn (mixed content, CSP).
			if err != nil || u.Scheme != "https" || u.Host == "" {
				return apperr.Field("image_url", "Đường dẫn ảnh phải bắt đầu bằng https://")
			}
			image = &v
		}
	}
	p.Name = name
	p.Price = req.Price
	p.ImageURL = image
	p.HasSweet = req.HasSweet
	p.HasIce = req.HasIce
	p.Sort = req.Sort
	if req.Available != nil {
		p.Available = *req.Available
	}
	return nil
}
