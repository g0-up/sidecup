package sales

import (
	"time"

	"github.com/google/uuid"
)

// PartnerRef là một quán đang gán cho sale, kèm tỷ lệ của sale tại quán đó.
type PartnerRef struct {
	ID                 uuid.UUID `json:"id"`
	Name               string    `json:"name"`
	Active             bool      `json:"active"`
	SaleCommissionRate float64   `json:"sale_commission_rate"`
}

type View struct {
	ID           uuid.UUID    `json:"id"`
	Name         string       `json:"name"`
	PayoutPeriod string       `json:"payout_period"`
	Active       bool         `json:"active"`
	Partners     []PartnerRef `json:"partners"`
	CreatedAt    time.Time    `json:"created_at"`
	UpdatedAt    time.Time    `json:"updated_at"`
}

func toView(s Sale, ps []PartnerRef) View {
	if ps == nil {
		ps = []PartnerRef{}
	}
	return View{ID: s.ID, Name: s.Name, PayoutPeriod: s.PayoutPeriod, Active: s.Active, Partners: ps,
		CreatedAt: s.CreatedAt, UpdatedAt: s.UpdatedAt}
}

type UpsertReq struct {
	// Độ dài tên kiểm trong service sau khi cắt khoảng trắng, để báo đúng câu cho sale.
	Name         string `json:"name" validate:"required"`
	PayoutPeriod string `json:"payout_period" validate:"required,oneof=week month"`
	Active       *bool  `json:"active"`
}
