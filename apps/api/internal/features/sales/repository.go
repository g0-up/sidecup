package sales

import (
	"context"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

type Repository struct{ db *gorm.DB }

func NewRepository(db *gorm.DB) *Repository { return &Repository{db: db} }

func (r *Repository) List(ctx context.Context) ([]Sale, error) {
	var out []Sale
	err := r.db.WithContext(ctx).Order("active DESC, lower(name)").Find(&out).Error
	return out, err
}

func (r *Repository) Get(ctx context.Context, tx *gorm.DB, id uuid.UUID) (Sale, error) {
	var s Sale
	err := tx.WithContext(ctx).First(&s, "id = ?", id).Error
	return s, err
}

type partnerRow struct {
	SaleID             uuid.UUID
	ID                 uuid.UUID
	Name               string
	Active             bool
	SaleCommissionRate decimal.Decimal
}

// Partners trả các quán đang gán cho từng sale trong ids, theo tên quán.
func (r *Repository) Partners(ctx context.Context, tx *gorm.DB, ids []uuid.UUID) (map[uuid.UUID][]PartnerRef, error) {
	out := map[uuid.UUID][]PartnerRef{}
	if len(ids) == 0 {
		return out, nil
	}
	var rows []partnerRow
	err := tx.WithContext(ctx).Table("partners").Select("sale_id, id, name, active, sale_commission_rate").
		Where("sale_id IN ?", ids).Order("name").Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	for _, row := range rows {
		rate, _ := row.SaleCommissionRate.Float64()
		out[row.SaleID] = append(out[row.SaleID], PartnerRef{ID: row.ID, Name: row.Name, Active: row.Active, SaleCommissionRate: rate})
	}
	return out, nil
}
