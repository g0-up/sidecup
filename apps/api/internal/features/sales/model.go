// Package sales quản lý sale: người giới thiệu quán, nhận hoa hồng trên đơn đã thu tiền của các quán họ phụ trách.
// Sale không có tài khoản. Liên kết quán–sale và tỷ lệ của sale tại quán nằm trên partners (sale_id, sale_commission_rate).
package sales

import (
	"time"

	"github.com/google/uuid"
)

type Sale struct {
	ID           uuid.UUID `gorm:"column:id;type:uuid;primaryKey;default:gen_random_uuid()"`
	Name         string    `gorm:"column:name"`
	PayoutPeriod string    `gorm:"column:payout_period"`
	Active       bool      `gorm:"column:active"`
	CreatedAt    time.Time `gorm:"column:created_at;autoCreateTime"`
	UpdatedAt    time.Time `gorm:"column:updated_at;autoUpdateTime"`
}

func (Sale) TableName() string { return "sales" }
