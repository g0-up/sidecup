package partners

import (
	"context"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type Repository struct{ db *gorm.DB }

func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

func (r *Repository) List(ctx context.Context) ([]Partner, error) {
	var ps []Partner
	err := r.db.WithContext(ctx).Order("active DESC, name").Find(&ps).Error
	return ps, err
}

func (r *Repository) Get(ctx context.Context, tx *gorm.DB, id uuid.UUID) (Partner, error) {
	var p Partner
	err := tx.WithContext(ctx).First(&p, "id = ?", id).Error
	return p, err
}

// MenuExists khoá menu (FOR KEY SHARE) tới hết transaction: menu đang bị xoá thì chờ lệnh xoá xong
// rồi báo không còn, thay vì để khoá ngoại partners.menu_id báo lỗi 500.
func (r *Repository) MenuExists(ctx context.Context, tx *gorm.DB, id uuid.UUID) (bool, error) {
	var found []uuid.UUID
	err := tx.WithContext(ctx).Raw(`SELECT id FROM menus WHERE id = ? FOR KEY SHARE`, id).Scan(&found).Error
	return len(found) > 0, err
}

// SaleRef là tên và trạng thái của sale gán cho quán.
type SaleRef struct {
	ID     uuid.UUID
	Name   string
	Active bool
}

func (r *Repository) Sales(ctx context.Context, tx *gorm.DB, ids []uuid.UUID) (map[uuid.UUID]SaleRef, error) {
	out := map[uuid.UUID]SaleRef{}
	if len(ids) == 0 {
		return out, nil
	}
	var rows []SaleRef
	if err := tx.WithContext(ctx).Table("sales").Select("id, name, active").Where("id IN ?", ids).Scan(&rows).Error; err != nil {
		return nil, err
	}
	for _, row := range rows {
		out[row.ID] = row
	}
	return out, nil
}

// LockSale đọc sale với FOR SHARE tới hết transaction: không ai bật/tắt sale chen giữa lúc kiểm và lúc ghi quán.
func (r *Repository) LockSale(ctx context.Context, tx *gorm.DB, id uuid.UUID) (SaleRef, bool, error) {
	var rows []SaleRef
	err := tx.WithContext(ctx).Raw(`SELECT id, name, active FROM sales WHERE id = ? FOR SHARE`, id).Scan(&rows).Error
	if err != nil || len(rows) == 0 {
		return SaleRef{}, false, err
	}
	return rows[0], true, nil
}
