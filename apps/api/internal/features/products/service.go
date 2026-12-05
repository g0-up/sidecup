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

const (
	minVolumeML = 1
	maxVolumeML = 5000
)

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
	cats, err := categoriesByProduct(ctx, s.db)
	if err != nil {
		return nil, err
	}
	// Món ghép của mỗi món lấy từ danh sách vừa đọc: nhóm → các món trong nhóm.
	groups := map[uuid.UUID][]uuid.UUID{}
	for _, p := range ps {
		if p.GroupID != nil {
			groups[*p.GroupID] = append(groups[*p.GroupID], p.ID)
		}
	}
	out := make([]View, len(ps))
	for i, p := range ps {
		var paired *uuid.UUID
		if p.GroupID != nil {
			for _, id := range groups[*p.GroupID] {
				if id != p.ID {
					paired = &id
				}
			}
		}
		out[i] = ToView(p, menus[p.ID], cats[p.ID], paired)
	}
	return out, nil
}

func (s *Service) Create(ctx context.Context, req UpsertReq) (View, error) {
	// Đặt id trước để kiểm tra ghép món (không ghép với chính nó) trước khi INSERT.
	p := Product{ID: uuid.New(), Available: true}
	if err := apply(&p, req); err != nil {
		return View{}, err
	}
	var view View
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		var plan pairPlan
		if req.PairedProductID.Set && req.PairedProductID.ID != nil {
			rows, err := lockPair(ctx, tx, p.ID, req.PairedProductID)
			if err != nil {
				return err
			}
			if plan, err = planPair(rows, p.ID, p.Temperature, req.PairedProductID); err != nil {
				return err
			}
		}
		if err := tx.WithContext(ctx).Create(&p).Error; err != nil {
			return err
		}
		if err := s.syncLinks(ctx, tx, p.ID, req); err != nil {
			return err
		}
		var err error
		if p.GroupID, err = joinPair(ctx, tx, p.ID, plan); err != nil {
			return err
		}
		view, err = s.view(ctx, tx, p)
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
		// Khoá món, món ghép mới và món đang ghép trước mọi lệnh ghi (xem lockPairRows).
		rows, err := lockPair(ctx, tx, id, req.PairedProductID)
		if err != nil {
			return err
		}
		if _, ok := rows[id]; !ok {
			return errNotFound
		}
		p, err := s.get(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := apply(&p, req); err != nil {
			return err
		}
		plan, err := planPair(rows, p.ID, p.Temperature, req.PairedProductID)
		if err != nil {
			return err
		}
		if err := releasePair(ctx, tx, plan); err != nil {
			return err
		}
		err = tx.WithContext(ctx).Model(&p).Updates(map[string]any{
			"name": p.Name, "price": p.Price, "image_url": p.ImageURL, "has_sweet": p.HasSweet,
			"has_ice": p.HasIce, "available": p.Available, "sort": p.Sort,
			"temperature": p.Temperature, "volume_ml": p.VolumeML,
		}).Error
		if err != nil {
			return err
		}
		if err := s.syncLinks(ctx, tx, p.ID, req); err != nil {
			return err
		}
		if p.GroupID, err = joinPair(ctx, tx, p.ID, plan); err != nil {
			return err
		}
		view, err = s.view(ctx, tx, p)
		return err
	})
	if err != nil {
		return View{}, err
	}
	// Món ghép đổi cùng transaction nên một lần broadcast đủ cho cả hai món.
	s.menu.BroadcastAll(ctx)
	return view, nil
}

// syncLinks đồng bộ menu và danh mục của món theo các trường request có gửi (nil = giữ nguyên).
func (s *Service) syncLinks(ctx context.Context, tx *gorm.DB, productID uuid.UUID, req UpsertReq) error {
	if req.MenuIDs != nil {
		ids := dedupe(*req.MenuIDs)
		if len(ids) > 0 {
			n, err := lockMenus(ctx, tx, ids)
			if err != nil {
				return err
			}
			if n != int64(len(ids)) {
				return apperr.Field("menu_ids", "Có menu không tồn tại")
			}
		}
		if err := syncMenus(ctx, tx, productID, ids); err != nil {
			return err
		}
	}
	if req.CategoryIDs != nil {
		ids := dedupe(*req.CategoryIDs)
		if len(ids) > 0 {
			n, err := lockCategories(ctx, tx, ids)
			if err != nil {
				return err
			}
			if n != int64(len(ids)) {
				return apperr.Field("category_ids", "Có danh mục không tồn tại")
			}
		}
		if err := syncCategories(ctx, tx, productID, ids); err != nil {
			return err
		}
	}
	return nil
}

// view dựng view của một món kèm menu, danh mục và món ghép hiện tại.
func (s *Service) view(ctx context.Context, tx *gorm.DB, p Product) (View, error) {
	menus, err := menusByProduct(ctx, tx, p.ID)
	if err != nil {
		return View{}, err
	}
	cats, err := categoriesByProduct(ctx, tx, p.ID)
	if err != nil {
		return View{}, err
	}
	var paired *uuid.UUID
	if p.GroupID != nil {
		if paired, err = partnerOf(ctx, tx, *p.GroupID, p.ID); err != nil {
			return View{}, err
		}
	}
	return ToView(p, menus[p.ID], cats[p.ID], paired), nil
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
	view, err := s.view(ctx, s.db, p)
	if err != nil {
		return View{}, err
	}
	s.menu.BroadcastAll(ctx)
	return view, nil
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
	temperature := req.Temperature
	if temperature == "" {
		temperature = TemperatureCold
	}
	if temperature != TemperatureHot && temperature != TemperatureCold {
		return apperr.Field("temperature", "Loại món không hợp lệ")
	}
	if req.VolumeML != nil && (*req.VolumeML < minVolumeML || *req.VolumeML > maxVolumeML) {
		return apperr.Field("volume_ml", "Dung tích từ 1 đến 5000 ml")
	}
	p.Name = name
	p.Price = req.Price
	p.ImageURL = image
	p.HasSweet = req.HasSweet
	// Món nóng không có đá: ép thay vì báo lỗi, form web đã khoá ô "Có đá".
	p.HasIce = req.HasIce && temperature != TemperatureHot
	p.Temperature = temperature
	p.VolumeML = req.VolumeML
	p.Sort = req.Sort
	if req.Available != nil {
		p.Available = *req.Available
	}
	return nil
}
