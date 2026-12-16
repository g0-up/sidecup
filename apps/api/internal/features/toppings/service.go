package toppings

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

// MenuBroadcaster: topping đổi thì mọi trang menu đang mở cần biết (giá, bật/tắt, lưu trữ).
type MenuBroadcaster interface {
	BroadcastAll(ctx context.Context)
}

var ErrNotFound = apperr.NotFound("TOPPING_NOT_FOUND", "Không tìm thấy topping")

type Service struct {
	db   *gorm.DB
	menu MenuBroadcaster
}

func NewService(gdb *gorm.DB, menu MenuBroadcaster) *Service {
	return &Service{db: gdb, menu: menu}
}

// product_count bỏ qua món đã lưu trữ: món đó giữ dòng nối nhưng không còn ở Bảng giá hay menu nào.
const viewSelect = `t.id, t.name, t.price, t.image_url, t.active, t.sort,
	(SELECT count(*) FROM product_toppings pt JOIN products p ON p.id = pt.product_id AND p.archived_at IS NULL
		WHERE pt.topping_id = t.id) AS product_count`

// List trả các topping chưa lưu trữ, kể cả topping đang tắt.
func (s *Service) List(ctx context.Context) ([]View, error) {
	out := []View{}
	err := s.db.WithContext(ctx).Table("toppings AS t").Select(viewSelect).
		Where("t.archived_at IS NULL").Order("t.sort, lower(t.name), t.id").Scan(&out).Error
	return out, err
}

// Create tạo topping đang bật; khách chỉ thấy topping sau khi người bán gắn nó vào món.
func (s *Service) Create(ctx context.Context, req UpsertReq) (View, error) {
	t := Topping{Active: true}
	if err := apply(&t, req); err != nil {
		return View{}, err
	}
	var out View
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		if err := tx.WithContext(ctx).Create(&t).Error; err != nil {
			return err
		}
		var err error
		out, err = view(ctx, tx, t.ID)
		return err
	})
	if err != nil {
		return View{}, err
	}
	s.menu.BroadcastAll(ctx)
	return out, nil
}

func (s *Service) Update(ctx context.Context, id uuid.UUID, req UpsertReq) (View, error) {
	return s.change(ctx, id, func(tx *gorm.DB, t *Topping) error {
		if err := apply(t, req); err != nil {
			return err
		}
		return tx.Model(t).Updates(map[string]any{
			"name": t.Name, "price": t.Price, "image_url": t.ImageURL, "sort": t.Sort,
		}).Error
	})
}

// SetActive bật hoặc tắt topping ở mọi món đang gắn; liên kết với món giữ nguyên.
func (s *Service) SetActive(ctx context.Context, id uuid.UUID, active bool) (View, error) {
	return s.change(ctx, id, func(tx *gorm.DB, t *Topping) error {
		return tx.Model(t).Update("active", active).Error
	})
}

// Archive lưu trữ topping: gỡ khỏi mọi món rồi ghi archived_at. Dòng topping được giữ lại; đơn cũ không đổi
// vì tên và giá topping đã ghi cứng trong đơn.
func (s *Service) Archive(ctx context.Context, id uuid.UUID) error {
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		t, err := get(ctx, tx, id)
		if err != nil {
			return err
		}
		tx = tx.WithContext(ctx)
		if err := tx.Where("topping_id = ?", id).Delete(&ProductTopping{}).Error; err != nil {
			return err
		}
		return tx.Model(&t).Update("archived_at", gorm.Expr("now()")).Error
	})
	if err != nil {
		return err
	}
	s.menu.BroadcastAll(ctx)
	return nil
}

// change khoá topping, chạy một thay đổi trên nó rồi trả view mới và báo cho các trang menu đang mở.
func (s *Service) change(ctx context.Context, id uuid.UUID, change func(tx *gorm.DB, t *Topping) error) (View, error) {
	var out View
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		t, err := get(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := change(tx.WithContext(ctx), &t); err != nil {
			return err
		}
		out, err = view(ctx, tx, id)
		return err
	})
	if err != nil {
		return View{}, err
	}
	s.menu.BroadcastAll(ctx)
	return out, nil
}

// get khoá dòng topping tới hết transaction: lưu trữ và gắn topping vào món (khoá FOR KEY SHARE ở package
// products) chạy tuần tự, nên không thể còn dòng nối trỏ tới topping đã lưu trữ.
// Topping đã lưu trữ coi như không tồn tại.
func get(ctx context.Context, tx *gorm.DB, id uuid.UUID) (Topping, error) {
	var t Topping
	err := tx.WithContext(ctx).Clauses(clause.Locking{Strength: "UPDATE"}).First(&t, "id = ? AND archived_at IS NULL", id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return t, ErrNotFound
	}
	return t, err
}

// view đọc một topping chưa lưu trữ kèm số món trong tx của caller.
func view(ctx context.Context, tx *gorm.DB, id uuid.UUID) (View, error) {
	var out View
	res := tx.WithContext(ctx).Table("toppings AS t").Select(viewSelect).
		Where("t.id = ? AND t.archived_at IS NULL", id).Scan(&out)
	if res.Error == nil && res.RowsAffected == 0 {
		return out, ErrNotFound
	}
	return out, res.Error
}

func apply(t *Topping, req UpsertReq) error {
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return apperr.Field("name", "Không được để trống")
	}
	image, err := httpx.ImageURL(req.ImageURL)
	if err != nil {
		return err
	}
	t.Name = name
	t.Price = req.Price
	t.ImageURL = image
	t.Sort = req.Sort
	return nil
}
