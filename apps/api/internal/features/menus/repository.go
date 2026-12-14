package menus

import (
	"context"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

type Repository struct{ db *gorm.DB }

func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

func (r *Repository) List(ctx context.Context) ([]Summary, error) {
	out := []Summary{}
	err := r.db.WithContext(ctx).Table("menus AS m").
		Select(`m.id, m.name, m.created_at, m.updated_at,
			(SELECT count(*) FROM menu_items mi JOIN products p ON p.id = mi.product_id
				WHERE mi.menu_id = m.id AND p.archived_at IS NULL) AS item_count,
			(SELECT count(*) FROM partners pa WHERE pa.menu_id = m.id) AS partner_count`).
		Order("lower(m.name)").Scan(&out).Error
	return out, err
}

// Get đọc menu trong tx của caller. lock là độ khoá dòng ("" không khoá, "UPDATE" khi sửa/xoá,
// "SHARE" khi nhân bản) để các thao tác này không chạy chồng lên nhau hay lên việc gán quán.
func (r *Repository) Get(ctx context.Context, tx *gorm.DB, id uuid.UUID, lock string) (Menu, error) {
	var m Menu
	q := tx.WithContext(ctx)
	if lock != "" {
		q = q.Clauses(clause.Locking{Strength: lock})
	}
	err := q.First(&m, "id = ?", id).Error
	return m, err
}

func (r *Repository) Items(ctx context.Context, tx *gorm.DB, menuID uuid.UUID) ([]ItemView, error) {
	out := []ItemView{}
	err := tx.WithContext(ctx).Table("menu_items AS mi").Select("mi.product_id, mi.cold_price, mi.hot_price, mi.price").
		Joins("JOIN products p ON p.id = mi.product_id").
		Where("mi.menu_id = ? AND p.archived_at IS NULL", menuID).Order("p.sort, p.name").Scan(&out).Error
	return out, err
}

func (r *Repository) Partners(ctx context.Context, tx *gorm.DB, menuID uuid.UUID) ([]PartnerRef, error) {
	out := []PartnerRef{}
	err := tx.WithContext(ctx).Table("partners").Select("id, name").
		Where("menu_id = ?", menuID).Order("name").Scan(&out).Error
	return out, err
}

// ReplaceItems thay toàn bộ món của menu trong tx của caller.
func (r *Repository) ReplaceItems(ctx context.Context, tx *gorm.DB, menuID uuid.UUID, items []Item) error {
	tx = tx.WithContext(ctx)
	if err := tx.Where("menu_id = ?", menuID).Delete(&Item{}).Error; err != nil {
		return err
	}
	if len(items) == 0 {
		return nil
	}
	return tx.Create(&items).Error
}

func (r *Repository) CopyItems(ctx context.Context, tx *gorm.DB, from, to uuid.UUID) error {
	return tx.WithContext(ctx).Exec(`INSERT INTO menu_items (menu_id, product_id, cold_price, hot_price, price)
		SELECT ?, product_id, cold_price, hot_price, price FROM menu_items WHERE menu_id = ?`, to, from).Error
}

// CountProducts đếm các món còn dùng trong ids; món đã lưu trữ không được thêm vào menu.
func (r *Repository) CountProducts(ctx context.Context, tx *gorm.DB, ids []uuid.UUID) (int64, error) {
	var n int64
	err := tx.WithContext(ctx).Table("products").Where("id IN ? AND archived_at IS NULL", ids).Count(&n).Error
	return n, err
}

func (r *Repository) InUse(ctx context.Context, tx *gorm.DB, id uuid.UUID) (bool, error) {
	var n int64
	err := tx.WithContext(ctx).Table("partners").Where("menu_id = ?", id).Count(&n).Error
	return n > 0, err
}
