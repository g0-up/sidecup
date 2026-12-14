// Package payments trả chuỗi VietQR cho đơn: người bán đưa khách quét khi thu chuyển khoản, và khách đã
// chọn chuyển khoản tự xem trên trang đơn khi quán đã nhận đơn.
package payments

import (
	"context"
	"errors"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
	"gorm.io/gorm"

	"sidecup/api/internal/features/orders"
	"sidecup/api/internal/features/payments/vietqr"
	"sidecup/api/internal/features/settings"
	"sidecup/api/internal/platform/apperr"
	"sidecup/api/internal/platform/httpx"
)

var errVietQRNotReady = apperr.Conflict("VIETQR_NOT_READY", "Mã chuyển khoản hiện khi quán nhận đơn")

type VietQRView struct {
	Payload         string `json:"payload"`
	Amount          int64  `json:"amount"`
	Purpose         string `json:"purpose"`
	BankBin         string `json:"bank_bin"`
	BankAccount     string `json:"bank_account"`
	BankAccountName string `json:"bank_account_name"`
}

type Service struct{ db *gorm.DB }

func NewService(db *gorm.DB) *Service { return &Service{db: db} }

// VietQR là mã của người bán: dựng cho mọi đơn, kể cả khi khách chọn trả khi nhận.
func (s *Service) VietQR(ctx context.Context, orderID uuid.UUID) (VietQRView, error) {
	o, err := s.order(ctx, orderID)
	if err != nil {
		return VietQRView{}, err
	}
	return s.build(ctx, o)
}

// CustomerVietQR là mã khách thấy trên trang đơn: chỉ khi khách đã chọn chuyển khoản và quán đã nhận đơn,
// để khách không chuyển tiền cho đơn quán có thể còn từ chối.
func (s *Service) CustomerVietQR(ctx context.Context, orderID uuid.UUID) (VietQRView, error) {
	o, err := s.order(ctx, orderID)
	if err != nil {
		return VietQRView{}, err
	}
	chose := o.PaymentPreference != nil && *o.PaymentPreference == orders.PreferenceTransfer
	if !chose || (o.Status != orders.StatusAccepted && o.Status != orders.StatusDelivering) {
		return VietQRView{}, errVietQRNotReady.With("current_status", o.Status)
	}
	return s.build(ctx, o)
}

func (s *Service) order(ctx context.Context, id uuid.UUID) (orders.Order, error) {
	var o orders.Order
	err := s.db.WithContext(ctx).First(&o, "id = ?", id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return o, orders.ErrOrderNotFound
	}
	return o, err
}

// build là chỗ duy nhất dựng payload, để mã khách thấy trùng từng ký tự với mã của người bán.
func (s *Service) build(ctx context.Context, o orders.Order) (VietQRView, error) {
	st, err := settings.Load(ctx, s.db)
	if err != nil {
		return VietQRView{}, err
	}
	if !st.BankConfigured() {
		return VietQRView{}, settings.ErrBankNotConfigured
	}
	payload, err := vietqr.Payload(*st.BankBin, *st.BankAccount, o.Total, o.Code)
	if err != nil {
		return VietQRView{}, settings.ErrBankNotConfigured.With("reason", err.Error())
	}
	v := settings.ToView(st)
	return VietQRView{
		Payload: payload, Amount: o.Total, Purpose: vietqr.SanitizePurpose(o.Code),
		BankBin: v.BankBin, BankAccount: v.BankAccount, BankAccountName: v.BankAccountName,
	}, nil
}

type Handler struct{ svc *Service }

func NewHandler(svc *Service) *Handler { return &Handler{svc: svc} }

func (h *Handler) RegisterSeller(g *gin.RouterGroup) {
	g.GET("/orders/:id/vietqr", h.serve(h.svc.VietQR))
}

// RegisterCustomer gắn vào nhóm /api của khách; công khai như GET /orders/:id.
func (h *Handler) RegisterCustomer(g *gin.RouterGroup) {
	g.GET("/orders/:id/vietqr", h.serve(h.svc.CustomerVietQR))
}

func (h *Handler) serve(get func(context.Context, uuid.UUID) (VietQRView, error)) gin.HandlerFunc {
	return func(c *gin.Context) {
		id, err := httpx.ParamUUID(c, "id", orders.ErrOrderNotFound.Code, orders.ErrOrderNotFound.Message)
		if err != nil {
			httpx.Fail(c, err)
			return
		}
		v, err := get(c.Request.Context(), id)
		if err != nil {
			httpx.Fail(c, err)
			return
		}
		c.Header("Cache-Control", "no-store")
		httpx.OK(c, v)
	}
}
