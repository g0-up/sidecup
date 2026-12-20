package orders

import (
	"net/url"
	"strings"
	"time"

	"github.com/google/uuid"

	"sidecup/api/internal/features/settings"
	"sidecup/api/internal/platform/apperr"
)

var errBadCursor = apperr.Field("cursor", "Trang tiếp không hợp lệ, tải lại danh sách")

// OrderView là phần đơn mà cả khách lẫn người bán đều thấy: không SĐT, không client_id.
type OrderView struct {
	ID     uuid.UUID  `json:"id"`
	Code   string     `json:"code"`
	Status Status     `json:"status"`
	Items  OrderItems `json:"items"`
	Note   *string    `json:"note"`
	Total  int64      `json:"total"`
	// Subtotal là tổng trước giảm; DiscountTotal và CampaignName chỉ khác 0/null khi đơn dùng ưu đãi.
	Subtotal      int64   `json:"subtotal"`
	DiscountTotal int64   `json:"discount_total"`
	CampaignName  *string `json:"campaign_name"`
	// MenuDiscount là dòng giảm toàn menu, đã nằm sẵn trong giá các dòng; null khi đơn không được giảm.
	MenuDiscount  *MenuDiscountView `json:"menu_discount"`
	PartnerName   string            `json:"partner_name"`
	TableLabel    string            `json:"table_label"`
	CancelReason  *string           `json:"cancel_reason"`
	PaymentMethod *string           `json:"payment_method"`
	// PaymentPreference là cách trả khách chọn trên trang đơn: cod, transfer hoặc null khi chưa chọn.
	PaymentPreference *string    `json:"payment_preference"`
	CreatedAt         time.Time  `json:"created_at"`
	AcceptedAt        *time.Time `json:"accepted_at"`
	DeliveringAt      *time.Time `json:"delivering_at"`
	PaidAt            *time.Time `json:"paid_at"`
	ClosedAt          *time.Time `json:"closed_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
	// MenuPath là đường tương đối về menu của bàn, để trang đơn có nút gọi thêm; origin web tự ghép.
	MenuPath string `json:"menu_path"`
}

// PublicView là thứ khách (và ai có UUID đơn) thấy: đơn kèm số phút người bán hẹn, việc khách
// có nhận tin Zalo hay không và quán đã cài tài khoản nhận chuyển khoản chưa. Không bao giờ có SĐT,
// tên hay địa chỉ khách.
type PublicView struct {
	OrderView
	EtaMinutes        int  `json:"eta_minutes"`
	NotifyZalo        bool `json:"notify_zalo"`
	TransferAvailable bool `json:"transfer_available"`
}

// SellerView thêm SĐT, tên, địa chỉ khách và dữ liệu hoa hồng; chỉ trả sau khi người bán đăng nhập.
type SellerView struct {
	OrderView
	PartnerID        uuid.UUID `json:"partner_id"`
	QRToken          string    `json:"qr_token"`
	CustomerPhone    *string   `json:"customer_phone"`
	CustomerName     *string   `json:"customer_name"`
	CustomerAddress  *string   `json:"customer_address"`
	CommissionRate   *float64  `json:"commission_rate"`
	CommissionAmount *int64    `json:"commission_amount"`
}

func toView(o Order) OrderView {
	items := o.Items
	if items == nil {
		items = OrderItems{}
	}
	var campaignName *string
	if o.CampaignSnapshot != nil {
		campaignName = &o.CampaignSnapshot.Name
	}
	return OrderView{
		ID: o.ID, Code: o.Code, Status: o.Status, Items: items, Note: o.Note, Total: o.Total,
		Subtotal: o.Subtotal, DiscountTotal: o.DiscountTotal, CampaignName: campaignName,
		MenuDiscount: menuDiscountView(o.MenuDiscountSnapshot, o.MenuDiscountTotal),
		PartnerName:  o.PartnerName, TableLabel: o.TableLabel, CancelReason: o.CancelReason, PaymentMethod: o.PaymentMethod,
		PaymentPreference: o.PaymentPreference,
		CreatedAt:         o.CreatedAt, AcceptedAt: o.AcceptedAt, DeliveringAt: o.DeliveringAt, PaidAt: o.PaidAt,
		ClosedAt: o.ClosedAt, UpdatedAt: o.UpdatedAt, MenuPath: "/t/" + url.PathEscape(o.QRToken),
	}
}

// ToPublic ghép view của khách; st là cài đặt chung, notifyZalo do service đọc từ liên kết Zalo.
// Đơn chưa có số phút riêng (chưa nhận, hoặc nhận trước khi có cột này) dùng số phút của cài đặt chung.
func ToPublic(o Order, st settings.Settings, notifyZalo bool) PublicView {
	eta := st.EtaMinutes
	if o.EtaMinutes != nil {
		eta = *o.EtaMinutes
	}
	return PublicView{OrderView: toView(o), EtaMinutes: eta, NotifyZalo: notifyZalo,
		TransferAvailable: st.BankConfigured()}
}

func ToSeller(o Order) SellerView {
	v := SellerView{OrderView: toView(o), PartnerID: o.PartnerID, QRToken: o.QRToken, CustomerPhone: o.CustomerPhone,
		CustomerName: o.CustomerName, CustomerAddress: o.CustomerAddress, CommissionAmount: o.CommissionAmount}
	if o.CommissionRate.Valid {
		r, _ := o.CommissionRate.Decimal.Float64()
		v.CommissionRate = &r
	}
	return v
}

type publicResp struct {
	PublicView
	ServerTime time.Time `json:"server_time"`
}

type sellerResp struct {
	SellerView
	ServerTime time.Time `json:"server_time"`
}

type listResp struct {
	Orders     []SellerView `json:"orders"`
	ServerTime time.Time    `json:"server_time"`
}

type historyResp struct {
	Orders     []SellerView `json:"orders"`
	NextCursor *string      `json:"next_cursor"`
	ServerTime time.Time    `json:"server_time"`
}

// encodeCursor giữ created_at đủ micro giây: cắt bớt thì các đơn cùng mili giây bị bỏ qua khi sang trang.
func encodeCursor(o Order) string {
	return o.CreatedAt.UTC().Format(time.RFC3339Nano) + "," + o.ID.String()
}

func decodeCursor(raw string) (Cursor, error) {
	i := strings.LastIndexByte(raw, ',')
	if i < 0 {
		return Cursor{}, errBadCursor
	}
	at, err := time.Parse(time.RFC3339Nano, raw[:i])
	if err != nil {
		return Cursor{}, errBadCursor
	}
	id, err := uuid.Parse(raw[i+1:])
	if err != nil {
		return Cursor{}, errBadCursor
	}
	return Cursor{CreatedAt: at, ID: id}, nil
}

type CreateReq struct {
	Items []LineReq `json:"items" validate:"required,min=1,max=30,dive"`
	Note  *string   `json:"note" validate:"omitempty,max=200"`
	// Phone bắt buộc: quán gọi khách khi giao và gửi tin trạng thái đơn qua Zalo. Rỗng do service báo lỗi riêng.
	Phone string `json:"phone" validate:"omitempty,max=20"`
	// Name và Address không bắt buộc; rỗng thì đơn lưu NULL.
	Name    *string `json:"name" validate:"omitempty,max=60"`
	Address *string `json:"address" validate:"omitempty,max=200"`
	// CampaignID là ưu đãi khách chọn; có thì bắt buộc ExpectedTotal là tổng khách đã thấy trên giỏ.
	CampaignID    *uuid.UUID `json:"campaign_id"`
	ExpectedTotal *int64     `json:"expected_total"`
}

// QuoteReq là giỏ hiện tại của khách; cùng kiểu dòng với CreateReq.
type QuoteReq struct {
	Items []LineReq `json:"items" validate:"required,min=1,max=30,dive"`
}

type QuoteLine struct {
	Index    int   `json:"index"`
	Discount int64 `json:"discount"`
}

// QuoteOffer là kết quả một ưu đãi trên giỏ; Reason và Hint chỉ có khi chưa áp được.
type QuoteOffer struct {
	ID          uuid.UUID   `json:"id"`
	Name        string      `json:"name"`
	Description string      `json:"description"`
	Eligible    bool        `json:"eligible"`
	Reason      string      `json:"reason,omitempty"`
	Hint        string      `json:"hint,omitempty"`
	Discount    int64       `json:"discount"`
	Total       int64       `json:"total"`
	Lines       []QuoteLine `json:"lines"`
}

// QuoteView: Subtotal là tổng theo giá bán (đã trừ giảm toàn menu), ListSubtotal theo giá gốc.
// MenuDiscount chỉ có khi đợt giảm toàn menu thật sự làm giỏ rẻ hơn.
type QuoteView struct {
	Subtotal     int64             `json:"subtotal"`
	ListSubtotal int64             `json:"list_subtotal"`
	MenuDiscount *MenuDiscountView `json:"menu_discount"`
	Offers       []QuoteOffer      `json:"offers"`
}

type TransitionReq struct {
	To           Status `json:"to" validate:"required,oneof=accepted rejected delivering paid failed"`
	ExpectedFrom Status `json:"expected_from" validate:"required,oneof=sent accepted delivering"`
	// PaymentMethod không còn được dùng: cách thu suy ra từ lựa chọn của khách. Vẫn nhận để bản web cũ
	// đang mở trên máy người bán không bị từ chối vì field lạ.
	PaymentMethod string `json:"payment_method" validate:"omitempty,oneof=cash transfer"`
	Reason        string `json:"reason" validate:"omitempty,max=200"`
	// EtaMinutes là số phút người bán hẹn, chỉ gửi khi nhận đơn; bỏ trống thì dùng cài đặt chung.
	EtaMinutes *int `json:"eta_minutes" validate:"omitempty,min=1,max=60"`
}

// ChoosePaymentReq là cách trả khách chọn trên trang đơn sau khi quán nhận; chỉ gửi được một lần.
type ChoosePaymentReq struct {
	Preference string `json:"preference" validate:"required,oneof=cod transfer"`
}
