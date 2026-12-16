package products

import (
	"context"
	"errors"
	"strings"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"

	"sidecup/api/internal/platform/apperr"
	"sidecup/api/internal/platform/db"
	"sidecup/api/internal/platform/httpx"
)

// MenuBroadcaster: món, loại hoặc menu của món đổi thì mọi trang menu đang mở cần biết.
type MenuBroadcaster interface {
	BroadcastAll(ctx context.Context)
}

var (
	errNotFound        = apperr.NotFound("PRODUCT_NOT_FOUND", "Không tìm thấy món")
	errVariantNotFound = apperr.NotFound("VARIANT_NOT_FOUND", "Món chưa có loại này")
	errKindLocked      = apperr.Field("kind", "Bỏ hết loại trước khi đổi Đồ uống/Đồ ăn")
	errFoodVariant     = apperr.Field("temperature", "Đồ ăn chỉ có một giá")
	errDrinkVariant    = apperr.Field("temperature", "Đồ uống chỉ có loại lạnh hoặc nóng")
)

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
	if err := s.db.WithContext(ctx).Where("archived_at IS NULL").Order("sort, name").Find(&ps).Error; err != nil {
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
	tops, err := toppingsByProduct(ctx, s.db)
	if err != nil {
		return nil, err
	}
	variants, err := variantsByProduct(ctx, s.db)
	if err != nil {
		return nil, err
	}
	out := make([]View, len(ps))
	for i, p := range ps {
		out[i] = ToView(p, menus[p.ID], cats[p.ID], tops[p.ID], variants[p.ID])
	}
	return out, nil
}

// Create tạo món chưa có loại nào; khách chỉ thấy món sau khi thêm ít nhất một loại.
func (s *Service) Create(ctx context.Context, req UpsertReq) (View, error) {
	p := Product{Kind: KindDrink}
	if err := apply(&p, req); err != nil {
		return View{}, err
	}
	var view View
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		if err := tx.WithContext(ctx).Create(&p).Error; err != nil {
			return err
		}
		if err := s.syncLinks(ctx, tx, p.ID, req); err != nil {
			return err
		}
		var err error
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
		p, err := s.get(ctx, tx, id)
		if err != nil {
			return err
		}
		if req.Kind != nil && *req.Kind != p.Kind {
			var n int64
			if err := tx.WithContext(ctx).Model(&Variant{}).Where("product_id = ?", id).Count(&n).Error; err != nil {
				return err
			}
			if n > 0 {
				return errKindLocked
			}
		}
		if err := apply(&p, req); err != nil {
			return err
		}
		err = tx.WithContext(ctx).Model(&p).Updates(map[string]any{
			"name": p.Name, "kind": p.Kind, "image_url": p.ImageURL, "has_sweet": p.HasSweet, "sort": p.Sort,
		}).Error
		if err != nil {
			return err
		}
		if err := s.syncLinks(ctx, tx, p.ID, req); err != nil {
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

// PutVariant thêm (created = true) hoặc sửa một loại của món.
func (s *Service) PutVariant(ctx context.Context, id uuid.UUID, temperature string, req VariantReq) (View, bool, error) {
	if err := checkTemperature(temperature); err != nil {
		return View{}, false, err
	}
	none := temperature == TemperatureNone
	if !none && (req.VolumeML == nil || *req.VolumeML < minVolumeML || *req.VolumeML > maxVolumeML) {
		return View{}, false, apperr.Field("volume_ml", "Dung tích từ 1 đến 5000 ml")
	}
	var (
		view    View
		created bool
	)
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		p, err := s.get(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := checkKindVariant(p.Kind, temperature); err != nil {
			return err
		}
		// Loại nóng và loại "none" không có đá, loại "none" không có dung tích: ép thay vì báo lỗi,
		// form web không hiện các ô này.
		v := Variant{ProductID: id, Temperature: temperature, VolumeML: req.VolumeML, Price: req.Price,
			HasIce: req.HasIce && temperature == TemperatureCold}
		if none {
			v.VolumeML = nil
		}
		if created, err = upsertVariant(ctx, tx, v, req.Available); err != nil {
			return err
		}
		// Loại vừa thêm (lại) bắt đầu từ giá Bảng giá: bỏ giá riêng còn sót, ví dụ do một tab menu cũ lưu lại
		// sau khi loại đã bị bỏ.
		if created {
			if err := clearMenuPrices(ctx, tx, id, temperature); err != nil {
				return err
			}
		}
		view, err = s.view(ctx, tx, p)
		return err
	})
	if err != nil {
		return View{}, false, err
	}
	s.menu.BroadcastAll(ctx)
	return view, created, nil
}

// SetVariantAvailability là thao tác nóng giờ trưa: một cột của một loại, không đụng phần còn lại.
func (s *Service) SetVariantAvailability(ctx context.Context, id uuid.UUID, temperature string, available bool) (View, error) {
	return s.changeVariant(ctx, id, temperature, func(tx *gorm.DB) (int64, error) {
		res := tx.WithContext(ctx).Model(&Variant{}).Where("product_id = ? AND temperature = ?", id, temperature).
			Update("available", available)
		return res.RowsAffected, res.Error
	})
}

// DeleteVariant bỏ một loại và giá riêng của loại đó ở mọi menu.
func (s *Service) DeleteVariant(ctx context.Context, id uuid.UUID, temperature string) (View, error) {
	return s.changeVariant(ctx, id, temperature, func(tx *gorm.DB) (int64, error) {
		res := tx.WithContext(ctx).Where("product_id = ? AND temperature = ?", id, temperature).Delete(&Variant{})
		if res.Error != nil || res.RowsAffected == 0 {
			return res.RowsAffected, res.Error
		}
		return res.RowsAffected, clearMenuPrices(ctx, tx, id, temperature)
	})
}

// Archive xoá món khỏi Bảng giá: bỏ món khỏi mọi menu rồi ghi archived_at. Dòng món, các loại, danh mục và
// liên kết topping được giữ lại; đơn cũ không đổi vì tên và giá đã ghi cứng trong đơn.
func (s *Service) Archive(ctx context.Context, id uuid.UUID) error {
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		p, err := s.get(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := syncMenus(ctx, tx, id, nil); err != nil {
			return err
		}
		return tx.WithContext(ctx).Model(&p).Update("archived_at", gorm.Expr("now()")).Error
	})
	if err != nil {
		return err
	}
	s.menu.BroadcastAll(ctx)
	return nil
}

// changeVariant chạy một thay đổi trên loại có sẵn; không có dòng nào đổi thì báo không tìm thấy loại.
func (s *Service) changeVariant(ctx context.Context, id uuid.UUID, temperature string,
	change func(tx *gorm.DB) (int64, error)) (View, error) {
	if err := checkTemperature(temperature); err != nil {
		return View{}, err
	}
	var view View
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		p, err := s.get(ctx, tx, id)
		if err != nil {
			return err
		}
		n, err := change(tx)
		if err != nil {
			return err
		}
		if n == 0 {
			return errVariantNotFound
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

func checkTemperature(t string) error {
	if t != TemperatureCold && t != TemperatureHot && t != TemperatureNone {
		return errVariantNotFound
	}
	return nil
}

// checkKindVariant: đồ ăn chỉ có loại "none", đồ uống chỉ có loại lạnh/nóng.
func checkKindVariant(kind, temperature string) error {
	food := kind == KindFood
	if food && temperature != TemperatureNone {
		return errFoodVariant
	}
	if !food && temperature == TemperatureNone {
		return errDrinkVariant
	}
	return nil
}

// syncLinks đồng bộ menu, danh mục và topping của món theo các trường request có gửi (nil = giữ nguyên).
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
	if req.ToppingIDs != nil {
		ids := dedupe(*req.ToppingIDs)
		if len(ids) > 0 {
			n, err := lockToppings(ctx, tx, ids)
			if err != nil {
				return err
			}
			if n != int64(len(ids)) {
				return apperr.Field("topping_ids", "Có topping không tồn tại")
			}
		}
		if err := syncToppings(ctx, tx, productID, ids); err != nil {
			return err
		}
	}
	return nil
}

// view dựng view của một món kèm menu, danh mục, topping và các loại hiện tại.
func (s *Service) view(ctx context.Context, tx *gorm.DB, p Product) (View, error) {
	menus, err := menusByProduct(ctx, tx, p.ID)
	if err != nil {
		return View{}, err
	}
	cats, err := categoriesByProduct(ctx, tx, p.ID)
	if err != nil {
		return View{}, err
	}
	tops, err := toppingsByProduct(ctx, tx, p.ID)
	if err != nil {
		return View{}, err
	}
	variants, err := variantsByProduct(ctx, tx, p.ID)
	if err != nil {
		return View{}, err
	}
	return ToView(p, menus[p.ID], cats[p.ID], tops[p.ID], variants[p.ID]), nil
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

// get khoá dòng món tới hết transaction: đổi kind (cần món chưa có loại) và thêm loại (cần đúng kind)
// chạy tuần tự, nên không thể ra đồ ăn mang loại lạnh/nóng. Món đã lưu trữ coi như không tồn tại.
func (s *Service) get(ctx context.Context, tx *gorm.DB, id uuid.UUID) (Product, error) {
	var p Product
	err := tx.WithContext(ctx).Clauses(clause.Locking{Strength: "UPDATE"}).First(&p, "id = ? AND archived_at IS NULL", id).Error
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
	image, err := httpx.ImageURL(req.ImageURL)
	if err != nil {
		return err
	}
	p.Name = name
	if req.Kind != nil {
		p.Kind = *req.Kind
	}
	p.ImageURL = image
	// Đồ ăn không có độ ngọt.
	p.HasSweet = req.HasSweet && p.Kind != KindFood
	p.Sort = req.Sort
	return nil
}
