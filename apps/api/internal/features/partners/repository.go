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
