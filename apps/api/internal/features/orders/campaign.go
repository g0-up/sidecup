package orders

import (
	"context"
	"encoding/json"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"sidecup/api/internal/features/campaigns"
	"sidecup/api/internal/features/campaigns/promo"
	"sidecup/api/internal/features/menu"
	"sidecup/api/internal/features/menudiscounts"
	"sidecup/api/internal/platform/apperr"
)

// ReasonTotalChanged: tổng khách thấy khác tổng tính lại lúc đặt (giá hoặc ưu đãi vừa đổi).
const ReasonTotalChanged = "total_changed"

// errCampaignUnavailable: 409 kèm lý do máy đọc được và câu gợi ý cho khách.
func errCampaignUnavailable(reason, hint string) error {
	return apperr.Conflict("CAMPAIGN_UNAVAILABLE", "Ưu đãi không còn áp dụng cho đơn này").
		With("reason", reason).With("hint", hint)
}

// cartOf dựng giỏ cho engine từ các dòng đã gộp; Index là vị trí dòng trong đơn.
func cartOf(ctx context.Context, tx *gorm.DB, items OrderItems) (promo.Cart, error) {
	ids := make([]uuid.UUID, 0, len(items))
	for _, it := range items {
		ids = append(ids, it.ProductID)
	}
	cats, err := menu.CategoryIDsOf(ctx, tx, ids)
	if err != nil {
		return promo.Cart{}, err
	}
	return cartFrom(items, cats), nil
}

// cartFrom chuyển các dòng đơn thành giỏ của engine. Engine chỉ thấy giá món (UnitPrice): tiền topping không
// được giảm và không tính vào điều kiện đơn tối thiểu.
func cartFrom(items OrderItems, cats map[uuid.UUID][]uuid.UUID) promo.Cart {
	lines := make([]promo.Line, len(items))
	for i, it := range items {
		lines[i] = promo.Line{Index: i, ProductID: it.ProductID, CategoryIDs: cats[it.ProductID], UnitPrice: it.UnitPrice, Qty: it.Qty}
	}
	return promo.Cart{Lines: lines}
}

// evaluateCampaign không khoá và không so expected_total; c == nil nghĩa là không tìm thấy.
func (s *Service) evaluateCampaign(ctx context.Context, tx *gorm.DB, c *campaigns.Campaign, partnerID uuid.UUID,
	items OrderItems, now time.Time) (campaigns.Result, error) {
	inactive := campaigns.Result{Outcome: promo.Outcome{Hint: promo.HintInactive}, Reason: campaigns.ReasonInactive}
	if c == nil {
		return inactive, nil
	}
	ok, err := campaigns.HasPartner(ctx, tx, c.ID, partnerID)
	if err != nil {
		return campaigns.Result{}, err
	}
	if !ok {
		return inactive, nil
	}
	cart, err := cartOf(ctx, tx, items)
	if err != nil {
		return campaigns.Result{}, err
	}
	return s.campaigns.Evaluate(ctx, tx, *c, cart, now, s.clock.Location())
}

// applyOutcome trả bản sao items có Discount từng dòng, cùng phần giảm cấp đơn và tổng giảm.
func applyOutcome(items OrderItems, out promo.Outcome) (OrderItems, int64, int64) {
	lines := make(OrderItems, len(items))
	copy(lines, items)
	for _, l := range out.Lines {
		lines[l.Index].Discount = l.Amount
	}
	return lines, out.OrderDiscount, out.Discount()
}

// snapshotOf chụp chiến dịch lúc đặt; điều kiện và giới hạn trống ghi [] chứ không ghi null.
func snapshotOf(c *campaigns.Campaign) (*CampaignSnapshot, error) {
	conds, err := c.Conditions.MarshalJSON()
	if err != nil {
		return nil, err
	}
	limits, err := c.Limits.MarshalJSON()
	if err != nil {
		return nil, err
	}
	return &CampaignSnapshot{ID: c.ID, Name: c.Name, Kind: c.Kind, ConfigVersion: c.ConfigVersion,
		Config: json.RawMessage(c.Config), Conditions: conds, Limits: limits}, nil
}

// Quote báo giá mọi ưu đãi đang bật của quán trên giỏ, đi đúng đường của đặt đơn nhưng không khoá, không ghi.
// Không kiểm giờ mở cửa: quán đóng vẫn báo giá được, nút đặt đã khoá ở trang menu.
func (s *Service) Quote(ctx context.Context, token string, req QuoteReq) (QuoteView, error) {
	tx := s.db.WithContext(ctx)
	qr, err := menu.LoadQR(ctx, tx, token)
	if err != nil {
		return QuoteView{}, err
	}
	if !qr.Active {
		return QuoteView{}, menu.ErrQRRevokedConflict
	}
	table, err := menu.LoadTable(ctx, tx, qr)
	if err != nil {
		return QuoteView{}, err
	}
	now := s.clock.Now()
	md, err := menudiscounts.ActiveForPartner(ctx, tx, table.Partner.ID, now)
	if err != nil {
		return QuoteView{}, err
	}
	items, subtotal, err := MergeLines(req.Items, catalogOf(table, md))
	if err != nil {
		return QuoteView{}, err
	}
	list, err := campaigns.ForPartner(ctx, tx, table.Partner.ID)
	if err != nil {
		return QuoteView{}, err
	}
	menuDiscount := MenuDiscountOf(items)
	view := QuoteView{Subtotal: subtotal, ListSubtotal: subtotal + menuDiscount, Offers: make([]QuoteOffer, 0, len(list))}
	if menuDiscount > 0 {
		view.MenuDiscount = &MenuDiscountView{Name: md.Name, Percent: md.Percent, Amount: menuDiscount}
	}
	for i := range list {
		c := &list[i]
		res, err := s.evaluateCampaign(ctx, tx, c, table.Partner.ID, items, now)
		if err != nil {
			return QuoteView{}, err
		}
		_, _, discount := applyOutcome(items, res.Outcome)
		lines := make([]QuoteLine, 0, len(res.Outcome.Lines))
		for _, l := range res.Outcome.Lines {
			lines = append(lines, QuoteLine{Index: l.Index, Discount: l.Amount})
		}
		view.Offers = append(view.Offers, QuoteOffer{
			ID: c.ID, Name: c.Name, Description: c.Description, Eligible: res.Reason == "",
			Reason: res.Reason, Hint: res.Outcome.Hint, Discount: discount, Total: subtotal - discount, Lines: lines,
		})
	}
	return view, nil
}
