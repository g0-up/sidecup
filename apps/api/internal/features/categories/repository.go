package categories

import (
	"context"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type Repository struct{ db *gorm.DB }

func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

const viewSelect = `c.id, c.name, c.sort, c.created_at, c.updated_at,
	(SELECT count(*) FROM product_categories pc JOIN products p ON p.id = pc.product_id
		WHERE pc.category_id = c.id AND p.archived_at IS NULL) AS product_count`

func (r *Repository) List(ctx context.Context) ([]View, error) {
	out := []View{}
	err := r.db.WithContext(ctx).Table("categories AS c").Select(viewSelect).
		Order("c.sort, lower(c.name)").Scan(&out).Error
	return out, err
}

// View đọc một danh mục kèm số món trong tx của caller.
func (r *Repository) View(ctx context.Context, tx *gorm.DB, id uuid.UUID) (View, error) {
	var out View
	res := tx.WithContext(ctx).Table("categories AS c").Select(viewSelect).Where("c.id = ?", id).Scan(&out)
	if res.Error == nil && res.RowsAffected == 0 {
		return out, gorm.ErrRecordNotFound
	}
	return out, res.Error
}
