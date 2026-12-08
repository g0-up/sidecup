package partners

import (
	"time"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
)

const (
	PayoutWeek  = "week"
	PayoutMonth = "month"
)

type Partner struct {
	ID             uuid.UUID       `gorm:"column:id;type:uuid;primaryKey;default:gen_random_uuid()"`
	Name           string          `gorm:"column:name"`
	CommissionRate decimal.Decimal `gorm:"column:commission_rate;type:numeric(5,4)"`
	PayoutPeriod   string          `gorm:"column:payout_period"`
	OpenHours      OpenHours       `gorm:"column:open_hours;type:jsonb"`
	Active         bool            `gorm:"column:active"`
	MenuID         uuid.UUID       `gorm:"column:menu_id;type:uuid"`
	// Sale phụ trách quán và tỷ lệ của sale tại quán này; cùng NULL hoặc cùng có giá trị.
	SaleID             *uuid.UUID          `gorm:"column:sale_id;type:uuid"`
	SaleCommissionRate decimal.NullDecimal `gorm:"column:sale_commission_rate;type:numeric(5,4)"`
	CreatedAt          time.Time           `gorm:"column:created_at;autoCreateTime"`
	UpdatedAt          time.Time           `gorm:"column:updated_at;autoUpdateTime"`
}

func (Partner) TableName() string { return "partners" }
