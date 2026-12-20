package orders

import (
	"database/sql/driver"
	"encoding/json"
	"errors"
	"fmt"
	"time"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

type Status string

const (
	StatusSent       Status = "sent"
	StatusAccepted   Status = "accepted"
	StatusDelivering Status = "delivering"
	StatusPaid       Status = "paid"
	StatusRejected   Status = "rejected"
	StatusCancelled  Status = "cancelled"
	StatusFailed     Status = "failed"
)

func (s Status) Valid() bool {
	switch s {
	case StatusSent, StatusAccepted, StatusDelivering, StatusPaid, StatusRejected, StatusCancelled, StatusFailed:
		return true
	}
	return false
}

// Open là các trạng thái còn hiện trên bảng đơn của người bán.
func (s Status) Open() bool {
	return s == StatusSent || s == StatusAccepted || s == StatusDelivering
}

type Actor string

const (
	ActorCustomer Actor = "customer"
	ActorSeller   Actor = "seller"
	ActorSystem   Actor = "system"
)

const (
	PaymentCash     = "cash"
	PaymentTransfer = "transfer"

	// Cách trả khách chọn trên trang đơn sau khi quán nhận; PaymentMethod lúc `paid` suy ra từ đây.
	PreferenceCOD      = "cod"
	PreferenceTransfer = "transfer"

	ReasonCustomer        = "customer"
	ReasonTimeout         = "timeout"
	ReasonRejected        = "seller_rejected"
	ReasonCustomerMissing = "customer_not_found"
)

var (
	ErrPaidImmutable  = errors.New("paid order is immutable")
	ErrUseOrderWriter = errors.New("orders are written only through orders.Writer")
	ErrNotFound       = errors.New("order not found or status changed")
)

// OrderTopping là một topping của dòng đơn, tên và giá ghi cứng lúc đặt. Qty là số phần cho MỘT món của dòng.
type OrderTopping struct {
	ID    uuid.UUID `json:"id"`
	Name  string    `json:"name"`
	Price int64     `json:"price"`
	Qty   int       `json:"qty"`
}

// OrderItem là một dòng đã gộp, giá ghi cứng lúc đặt. UnitPrice luôn là giá món (ưu đãi chỉ tính trên giá này);
// tiền topping chỉ nằm trong LineTotal = (UnitPrice + tiền topping của một món) × Qty.
type OrderItem struct {
	ProductID uuid.UUID `json:"product_id"`
	Name      string    `json:"name"`
	UnitPrice int64     `json:"unit_price"`
	// ListPrice là giá gốc của món khi đơn được giảm toàn menu (UnitPrice là giá bán); đơn khác không có khoá này.
	ListPrice int64   `json:"list_price,omitempty"`
	Qty       int     `json:"qty"`
	Sweet     *string `json:"sweet"`
	Ice       *string `json:"ice"`
	// Loại món và dung tích lúc đặt; đơn cũ không có khoá này (nil).
	Temperature *string `json:"temperature,omitempty"`
	VolumeML    *int    `json:"volume_ml,omitempty"`
	// Topping của dòng theo thứ tự hiển thị; dòng không có topping (và đơn cũ) không có khoá này.
	Toppings  []OrderTopping `json:"toppings,omitempty"`
	LineTotal int64          `json:"line_total"`
	// Discount là phần giảm của dòng, không vượt UnitPrice × Qty; đơn cũ không có = 0.
	Discount int64 `json:"discount,omitempty"`
}

// ToppingsPrice là tiền topping của một món trong dòng.
func (item OrderItem) ToppingsPrice() int64 {
	var sum int64
	for _, t := range item.Toppings {
		sum += t.Price * int64(t.Qty)
	}
	return sum
}

type OrderItems []OrderItem

func (it OrderItems) Value() (driver.Value, error) {
	if it == nil {
		it = OrderItems{}
	}
	b, err := json.Marshal(it)
	return string(b), err
}

func (it *OrderItems) Scan(src any) error {
	switch v := src.(type) {
	case []byte:
		return json.Unmarshal(v, it)
	case string:
		return json.Unmarshal([]byte(v), it)
	default:
		return fmt.Errorf("OrderItems: kiểu không hỗ trợ %T", src)
	}
}

type Order struct {
	ID          uuid.UUID  `gorm:"column:id;type:uuid;primaryKey"`
	Code        string     `gorm:"column:code"`
	QRToken     string     `gorm:"column:qr_token"`
	PartnerID   uuid.UUID  `gorm:"column:partner_id;type:uuid"`
	PartnerName string     `gorm:"column:partner_name"`
	TableLabel  string     `gorm:"column:table_label"`
	Items       OrderItems `gorm:"column:items;type:jsonb"`
	Note        *string    `gorm:"column:note"`
	Total       int64      `gorm:"column:total"`
	// Subtotal là tổng trước giảm; Total = Subtotal - DiscountTotal.
	Subtotal         int64             `gorm:"column:subtotal"`
	CampaignID       *uuid.UUID        `gorm:"column:campaign_id;type:uuid"`
	CampaignSnapshot *CampaignSnapshot `gorm:"column:campaign_snapshot;type:jsonb"`
	// OrderDiscount là phần giảm cấp đơn, chỉ dùng khi ghi; đơn đọc từ DB luôn = 0,
	// view tính bằng DiscountTotal − Σ Items[i].Discount.
	OrderDiscount int64 `gorm:"-"`
	DiscountTotal int64 `gorm:"column:discount_total"`
	// MenuDiscountTotal là tiền giảm toàn menu (đã trừ sẵn vào giá bán của từng dòng, nên không trừ thêm khỏi
	// Subtotal); snapshot chỉ có khi tổng > 0. Đơn cũ: 0 và NULL.
	MenuDiscountTotal    int64                 `gorm:"column:menu_discount_total"`
	MenuDiscountSnapshot *MenuDiscountSnapshot `gorm:"column:menu_discount_snapshot;type:jsonb"`
	Status               Status                `gorm:"column:status"`
	CancelReason         *string               `gorm:"column:cancel_reason"`
	PaymentMethod        *string               `gorm:"column:payment_method"`
	// PaymentPreference là cách trả khách chọn (cod/transfer), NULL khi chưa chọn; chỉ Writer.ChoosePayment ghi.
	PaymentPreference *string             `gorm:"column:payment_preference"`
	CommissionRate    decimal.NullDecimal `gorm:"column:commission_rate;type:numeric(5,4)"`
	CommissionAmount  *int64              `gorm:"column:commission_amount"`
	// Hoa hồng sale ghi cứng lúc `paid`; NULL khi quán không có sale hoặc sale đang tắt.
	SaleID               *uuid.UUID          `gorm:"column:sale_id;type:uuid"`
	SaleCommissionRate   decimal.NullDecimal `gorm:"column:sale_commission_rate;type:numeric(5,4)"`
	SaleCommissionAmount *int64              `gorm:"column:sale_commission_amount"`
	CustomerPhone        *string             `gorm:"column:customer_phone"`
	// Tên và địa chỉ khách tự nhập, không bắt buộc; chỉ người bán thấy.
	CustomerName    *string `gorm:"column:customer_name"`
	CustomerAddress *string `gorm:"column:customer_address"`
	// EtaMinutes là số phút người bán hẹn lúc nhận đơn; NULL khi chưa nhận hoặc đơn cũ.
	EtaMinutes     *int       `gorm:"column:eta_minutes"`
	ClientID       string     `gorm:"column:client_id"`
	IdempotencyKey string     `gorm:"column:idempotency_key"`
	CreatedAt      time.Time  `gorm:"column:created_at"`
	AcceptedAt     *time.Time `gorm:"column:accepted_at"`
	DeliveringAt   *time.Time `gorm:"column:delivering_at"`
	PaidAt         *time.Time `gorm:"column:paid_at"`
	ClosedAt       *time.Time `gorm:"column:closed_at"`
	UpdatedAt      time.Time  `gorm:"column:updated_at;autoUpdateTime"`
}

func (Order) TableName() string { return "orders" }

// Hook chặn mọi đường ghi ORM (Create/Save/Updates/Delete) vào orders; chỉ Writer (raw SQL) được ghi.
// Đọc bằng Find/First không đi qua các hook này.
func (Order) BeforeCreate(*gorm.DB) error { return ErrUseOrderWriter }
func (Order) BeforeUpdate(*gorm.DB) error { return ErrUseOrderWriter }
func (Order) BeforeSave(*gorm.DB) error   { return ErrUseOrderWriter }
func (Order) BeforeDelete(*gorm.DB) error { return ErrUseOrderWriter }

type Event struct {
	ID         int64     `gorm:"column:id;primaryKey"`
	OrderID    uuid.UUID `gorm:"column:order_id;type:uuid"`
	FromStatus *Status   `gorm:"column:from_status"`
	ToStatus   Status    `gorm:"column:to_status"`
	Actor      Actor     `gorm:"column:actor"`
	Reason     *string   `gorm:"column:reason"`
	At         time.Time `gorm:"column:at"`
}

func (Event) TableName() string { return "order_events" }
