package reports

import (
	"time"

	"github.com/google/uuid"
)

type CommissionLine struct {
	PartnerID      uuid.UUID `json:"partner_id"`
	PartnerName    string    `json:"partner_name"`
	CommissionRate float64   `json:"commission_rate"`
	PayoutPeriod   string    `json:"payout_period"`
	From           string    `json:"from"`
	To             string    `json:"to"`
	PaidCount      int64     `json:"paid_count"`
	Revenue        int64     `json:"revenue"`
	// Tổng giảm toàn menu của các đơn đã thu (đã nằm sẵn trong doanh thu) và số đơn được giảm.
	MenuDiscountTotal int64 `json:"menu_discount_total"`
	MenuDiscountCount int64 `json:"menu_discount_count"`
	FailedCount       int64 `json:"failed_count"`
	Commission        int64 `json:"commission"`
	AdjustmentsTotal  int64 `json:"adjustments_total"`
	AdjustmentsCount  int64 `json:"adjustments_count"`
	Net               int64 `json:"net"`
}

type CommissionTotal struct {
	PaidCount         int64 `json:"paid_count"`
	Revenue           int64 `json:"revenue"`
	MenuDiscountTotal int64 `json:"menu_discount_total"`
	MenuDiscountCount int64 `json:"menu_discount_count"`
	FailedCount       int64 `json:"failed_count"`
	Commission        int64 `json:"commission"`
	AdjustmentsTotal  int64 `json:"adjustments_total"`
	Net               int64 `json:"net"`
}

type CommissionReport struct {
	Rows  []CommissionLine `json:"rows"`
	Total CommissionTotal  `json:"total"`
}

// SalePartnerLine là phần của một quán trong hoa hồng của sale. CurrentRate chỉ có khi quán còn gán cho sale này;
// quán đã chuyển sang sale khác (hoặc bỏ sale) có Assigned=false.
type SalePartnerLine struct {
	PartnerID   uuid.UUID `json:"partner_id"`
	PartnerName string    `json:"partner_name"`
	CurrentRate *float64  `json:"current_rate"`
	Assigned    bool      `json:"assigned"`
	PaidCount   int64     `json:"paid_count"`
	Revenue     int64     `json:"revenue"`
	Commission  int64     `json:"commission"`
}

// SaleCommissionLine: Revenue là tổng tiền các đơn có ghi hoa hồng sale, tức là gốc tính hoa hồng của sale.
type SaleCommissionLine struct {
	SaleID           uuid.UUID         `json:"sale_id"`
	SaleName         string            `json:"sale_name"`
	PayoutPeriod     string            `json:"payout_period"`
	Active           bool              `json:"active"`
	From             string            `json:"from"`
	To               string            `json:"to"`
	PaidCount        int64             `json:"paid_count"`
	Revenue          int64             `json:"revenue"`
	Commission       int64             `json:"commission"`
	AdjustmentsTotal int64             `json:"adjustments_total"`
	AdjustmentsCount int64             `json:"adjustments_count"`
	Net              int64             `json:"net"`
	Partners         []SalePartnerLine `json:"partners"`
}

type SaleCommissionTotal struct {
	PaidCount        int64 `json:"paid_count"`
	Revenue          int64 `json:"revenue"`
	Commission       int64 `json:"commission"`
	AdjustmentsTotal int64 `json:"adjustments_total"`
	Net              int64 `json:"net"`
}

type SaleCommissionReport struct {
	Rows  []SaleCommissionLine `json:"rows"`
	Total SaleCommissionTotal  `json:"total"`
}

type FunnelLine struct {
	PartnerID   uuid.UUID `json:"partner_id"`
	PartnerName string    `json:"partner_name"`
	Day         string    `json:"day"`
	Views       int64     `json:"views"`
	Orders      int64     `json:"orders"`
	Paid        int64     `json:"paid"`
}

type FunnelReport struct {
	From string       `json:"from"`
	To   string       `json:"to"`
	Rows []FunnelLine `json:"rows"`
}

// AdjustmentView thuộc đúng một quán hoặc một sale; phía còn lại null.
type AdjustmentView struct {
	ID          uuid.UUID  `json:"id"`
	PartnerID   *uuid.UUID `json:"partner_id"`
	PartnerName *string    `json:"partner_name"`
	SaleID      *uuid.UUID `json:"sale_id"`
	SaleName    *string    `json:"sale_name"`
	OrderID     *uuid.UUID `json:"order_id"`
	OrderCode   *string    `json:"order_code"`
	Amount      int64      `json:"amount"`
	Reason      string     `json:"reason"`
	CreatedBy   string     `json:"created_by"`
	CreatedAt   time.Time  `json:"created_at"`
}

// CreateAdjustmentReq: chọn đúng một trong partner_id và sale_id.
type CreateAdjustmentReq struct {
	PartnerID *uuid.UUID `json:"partner_id"`
	SaleID    *uuid.UUID `json:"sale_id"`
	Amount    int64      `json:"amount" validate:"ne=0,gte=-100000000,lte=100000000"`
	Reason    string     `json:"reason" validate:"required,max=200"`
	OrderCode string     `json:"order_code" validate:"omitempty,max=12"`
}

// Query là bộ lọc chung: partner_id hoặc sale_id tuỳ chọn; period=current|previous hoặc from/to.
type Query struct {
	PartnerID *uuid.UUID
	SaleID    *uuid.UUID
	Period    string
	From, To  string
}
