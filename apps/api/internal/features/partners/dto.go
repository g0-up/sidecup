package partners

import (
	"time"

	"github.com/google/uuid"
)

type View struct {
	ID             uuid.UUID `json:"id"`
	Name           string    `json:"name"`
	CommissionRate float64   `json:"commission_rate"`
	PayoutPeriod   string    `json:"payout_period"`
	OpenHours      OpenHours `json:"open_hours"`
	Active         bool      `json:"active"`
	MenuID         uuid.UUID `json:"menu_id"`
	// Sale phụ trách quán; tên và trạng thái sale để danh sách và form khỏi gọi thêm API.
	SaleID             *uuid.UUID `json:"sale_id"`
	SaleCommissionRate *float64   `json:"sale_commission_rate"`
	SaleName           *string    `json:"sale_name"`
	SaleActive         *bool      `json:"sale_active"`
	CreatedAt          time.Time  `json:"created_at"`
	UpdatedAt          time.Time  `json:"updated_at"`
}

// ToView không đọc DB nên để trống sale_name/sale_active; service điền qua withSales.
func ToView(p Partner) View {
	rate, _ := p.CommissionRate.Float64()
	v := View{
		ID: p.ID, Name: p.Name, CommissionRate: rate, PayoutPeriod: p.PayoutPeriod, OpenHours: p.OpenHours,
		Active: p.Active, MenuID: p.MenuID, SaleID: p.SaleID, CreatedAt: p.CreatedAt, UpdatedAt: p.UpdatedAt,
	}
	if p.SaleCommissionRate.Valid {
		r, _ := p.SaleCommissionRate.Decimal.Float64()
		v.SaleCommissionRate = &r
	}
	return v
}

type UpsertReq struct {
	Name           string    `json:"name" validate:"required,max=100"`
	CommissionRate *float64  `json:"commission_rate" validate:"required,gte=0,lte=1"`
	PayoutPeriod   string    `json:"payout_period" validate:"required,oneof=week month"`
	OpenHours      OpenHours `json:"open_hours" validate:"required"`
	Active         *bool     `json:"active"`
	// Menu quán dùng; bắt buộc (kiểm trong service để báo lỗi theo trường).
	MenuID uuid.UUID `json:"menu_id"`
	// Sale và % cho sale đi cùng nhau; cả hai null = quán không có sale. Thiếu field coi như null.
	SaleID             *uuid.UUID `json:"sale_id"`
	SaleCommissionRate *float64   `json:"sale_commission_rate" validate:"omitempty,gte=0,lte=1"`
}
