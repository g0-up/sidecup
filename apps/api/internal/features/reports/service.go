package reports

import (
	"context"
	"errors"
	"slices"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"sidecup/api/internal/features/partners"
	"sidecup/api/internal/features/sales"
	"sidecup/api/internal/platform/apperr"
	"sidecup/api/internal/platform/clock"
)

const defaultFunnelDays = 7

type Service struct {
	db    *gorm.DB
	clock clock.Clock
}

func NewService(db *gorm.DB, clk clock.Clock) *Service { return &Service{db: db, clock: clk} }

// Commission tính theo quán. Với period=current|previous mỗi quán dùng kỳ trả của chính nó (tuần hoặc tháng),
// nên báo cáo "tất cả quán" có thể gồm các khoảng ngày khác nhau; mỗi dòng ghi rõ from/to.
func (s *Service) Commission(ctx context.Context, q Query) (CommissionReport, error) {
	ps, err := s.partners(ctx, q.PartnerID)
	if err != nil {
		return CommissionReport{}, err
	}
	owners := make([]owner, len(ps))
	for i, p := range ps {
		owners[i] = owner{p.ID, p.PayoutPeriod}
	}
	ranges, err := s.ranges(q, owners)
	if err != nil {
		return CommissionReport{}, err
	}

	report := CommissionReport{Rows: []CommissionLine{}}
	for r, ids := range ranges {
		from, to := r.Bounds()
		rows, err := commission(ctx, s.db, ids, from, to)
		if err != nil {
			return CommissionReport{}, err
		}
		for _, row := range rows {
			empty := row.PaidCount == 0 && row.FailedCount == 0 && row.AdjustmentsCount == 0
			if !row.Active && empty && q.PartnerID == nil {
				continue
			}
			rate, _ := row.CommissionRate.Float64()
			line := CommissionLine{
				PartnerID: row.PartnerID, PartnerName: row.PartnerName, CommissionRate: rate, PayoutPeriod: row.PayoutPeriod,
				From: r.From.Format(time.DateOnly), To: r.To.Format(time.DateOnly),
				PaidCount: row.PaidCount, Revenue: row.Revenue, FailedCount: row.FailedCount, Commission: row.Commission,
				MenuDiscountTotal: row.MenuDiscountTotal, MenuDiscountCount: row.MenuDiscountCount,
				AdjustmentsTotal: row.AdjustmentsTotal, AdjustmentsCount: row.AdjustmentsCount,
				Net: row.Commission + row.AdjustmentsTotal,
			}
			report.Rows = append(report.Rows, line)
			t := &report.Total
			t.PaidCount += line.PaidCount
			t.Revenue += line.Revenue
			t.MenuDiscountTotal += line.MenuDiscountTotal
			t.MenuDiscountCount += line.MenuDiscountCount
			t.FailedCount += line.FailedCount
			t.Commission += line.Commission
			t.AdjustmentsTotal += line.AdjustmentsTotal
			t.Net += line.Net
		}
	}
	slices.SortStableFunc(report.Rows, func(a, b CommissionLine) int { return strings.Compare(a.PartnerName, b.PartnerName) })
	return report, nil
}

// owner là quán hoặc sale cùng kỳ trả của nó.
type owner struct {
	ID           uuid.UUID
	PayoutPeriod string
}

// ranges nhóm owner theo khoảng ngày: period=current|previous dùng kỳ trả riêng của từng owner,
// from/to thì một khoảng cho tất cả.
func (s *Service) ranges(q Query, owners []owner) (map[Range][]uuid.UUID, error) {
	out := map[Range][]uuid.UUID{}
	if q.Period != "" {
		if q.Period != PeriodCurrent && q.Period != PeriodPrevious {
			return nil, apperr.Field("period", "Giá trị phải là current hoặc previous")
		}
		for _, o := range owners {
			r := Resolve(o.PayoutPeriod, q.Period, s.clock.Now(), s.clock.Location())
			out[r] = append(out[r], o.ID)
		}
		return out, nil
	}
	r, err := clock.ParseDateRange(q.From, q.To, s.clock.Location())
	if err != nil {
		return nil, err
	}
	for _, o := range owners {
		out[r] = append(out[r], o.ID)
	}
	return out, nil
}

// SaleCommission tính theo sale, kèm phần của từng quán. Kỳ trả theo sale, giống Commission theo quán.
// Chỉ cộng sale_commission_amount đã ghi cứng trên đơn, không tính lại từ tỷ lệ hiện tại.
func (s *Service) SaleCommission(ctx context.Context, q Query) (SaleCommissionReport, error) {
	ss, err := s.sales(ctx, q.SaleID)
	if err != nil {
		return SaleCommissionReport{}, err
	}
	owners := make([]owner, len(ss))
	for i, sale := range ss {
		owners[i] = owner{sale.ID, sale.PayoutPeriod}
	}
	ranges, err := s.ranges(q, owners)
	if err != nil {
		return SaleCommissionReport{}, err
	}

	report := SaleCommissionReport{Rows: []SaleCommissionLine{}}
	for r, ids := range ranges {
		from, to := r.Bounds()
		rows, parts, err := saleCommission(ctx, s.db, ids, from, to)
		if err != nil {
			return SaleCommissionReport{}, err
		}
		bySale := map[uuid.UUID][]salePartnerRow{}
		for _, p := range parts {
			bySale[p.SaleID] = append(bySale[p.SaleID], p)
		}
		for _, row := range rows {
			line := SaleCommissionLine{
				SaleID: row.SaleID, SaleName: row.SaleName, PayoutPeriod: row.PayoutPeriod, Active: row.Active,
				From: r.From.Format(time.DateOnly), To: r.To.Format(time.DateOnly),
				AdjustmentsTotal: row.AdjustmentsTotal, AdjustmentsCount: row.AdjustmentsCount,
				Partners: []SalePartnerLine{},
			}
			for _, p := range bySale[row.SaleID] {
				pl := SalePartnerLine{PartnerID: p.PartnerID, PartnerName: p.PartnerName, Assigned: p.Assigned,
					PaidCount: p.PaidCount, Revenue: p.Revenue, Commission: p.Commission}
				if p.CurrentRate.Valid {
					rate, _ := p.CurrentRate.Decimal.Float64()
					pl.CurrentRate = &rate
				}
				line.Partners = append(line.Partners, pl)
				line.PaidCount += p.PaidCount
				line.Revenue += p.Revenue
				line.Commission += p.Commission
			}
			if !row.Active && line.PaidCount == 0 && line.AdjustmentsCount == 0 && q.SaleID == nil {
				continue
			}
			line.Net = line.Commission + line.AdjustmentsTotal
			report.Rows = append(report.Rows, line)
			t := &report.Total
			t.PaidCount += line.PaidCount
			t.Revenue += line.Revenue
			t.Commission += line.Commission
			t.AdjustmentsTotal += line.AdjustmentsTotal
			t.Net += line.Net
		}
	}
	slices.SortStableFunc(report.Rows, func(a, b SaleCommissionLine) int { return strings.Compare(a.SaleName, b.SaleName) })
	return report, nil
}

// Export trả bản text cho đúng một quán.
func (s *Service) Export(ctx context.Context, q Query) (string, CommissionLine, error) {
	if q.PartnerID == nil {
		return "", CommissionLine{}, apperr.Field("partner_id", "Chọn một quán để xuất báo cáo")
	}
	rep, err := s.Commission(ctx, q)
	if err != nil {
		return "", CommissionLine{}, err
	}
	if len(rep.Rows) != 1 {
		return "", CommissionLine{}, partners.ErrNotFound
	}
	line := rep.Rows[0]
	return ExportText(line, q.Period != ""), line, nil
}

func (s *Service) Funnel(ctx context.Context, q Query) (FunnelReport, error) {
	var r Range
	if q.From == "" && q.To == "" {
		today := clock.TodayIn(s.clock.Now(), s.clock.Location())
		r = Range{From: today.AddDate(0, 0, -(defaultFunnelDays - 1)), To: today}
	} else {
		var err error
		if r, err = clock.ParseDateRange(q.From, q.To, s.clock.Location()); err != nil {
			return FunnelReport{}, err
		}
	}
	rows, err := funnel(ctx, s.db, r, s.clock.Location().String(), q.PartnerID)
	if err != nil {
		return FunnelReport{}, err
	}
	out := FunnelReport{From: r.From.Format(time.DateOnly), To: r.To.Format(time.DateOnly), Rows: make([]FunnelLine, len(rows))}
	for i, row := range rows {
		out.Rows[i] = FunnelLine{PartnerID: row.PartnerID, PartnerName: row.PartnerName, Day: row.Day.Format(time.DateOnly),
			Views: row.Views, Orders: row.Orders, Paid: row.Paid}
	}
	return out, nil
}

func (s *Service) ListAdjustments(ctx context.Context, q Query) ([]AdjustmentView, error) {
	var r Range
	if q.PartnerID != nil && q.SaleID != nil {
		return nil, apperr.Field("partner_id", "Chọn quán hoặc sale")
	}
	if q.From == "" && q.To == "" && q.Period == "" {
		today := clock.TodayIn(s.clock.Now(), s.clock.Location())
		r = Range{From: today.AddDate(0, 0, -90), To: today}
	} else if q.Period != "" {
		var period string
		switch {
		case q.PartnerID != nil:
			p, err := s.partner(ctx, *q.PartnerID)
			if err != nil {
				return nil, err
			}
			period = p.PayoutPeriod
		case q.SaleID != nil:
			sale, err := s.sale(ctx, *q.SaleID)
			if err != nil {
				return nil, err
			}
			period = sale.PayoutPeriod
		default:
			return nil, apperr.Field("partner_id", "Chọn quán hoặc sale khi lọc theo kỳ")
		}
		r = Resolve(period, q.Period, s.clock.Now(), s.clock.Location())
	} else {
		var err error
		if r, err = clock.ParseDateRange(q.From, q.To, s.clock.Location()); err != nil {
			return nil, err
		}
	}
	from, to := r.Bounds()
	rows, err := listAdjustments(ctx, s.db, q.PartnerID, q.SaleID, from, to)
	if err != nil {
		return nil, err
	}
	out := make([]AdjustmentView, len(rows))
	for i, row := range rows {
		out[i] = AdjustmentView{ID: row.ID, PartnerID: row.PartnerID, PartnerName: row.PartnerName,
			SaleID: row.SaleID, SaleName: row.SaleName, OrderID: row.OrderID, OrderCode: row.OrderCode,
			Amount: row.Amount, Reason: row.Reason, CreatedBy: row.CreatedBy, CreatedAt: row.CreatedAt}
	}
	return out, nil
}

// CreateAdjustment ghi điều chỉnh cho đúng một quán hoặc một sale. Sale đã tắt vẫn nhận điều chỉnh
// (thường là chốt khoản trả cuối); mã đơn, nếu có, phải là đơn đã ghi hoa hồng cho đúng sale đó.
func (s *Service) CreateAdjustment(ctx context.Context, req CreateAdjustmentReq) (AdjustmentView, error) {
	reason := strings.TrimSpace(req.Reason)
	if reason == "" {
		return AdjustmentView{}, apperr.Field("reason", "Không được để trống")
	}
	if (req.PartnerID == nil) == (req.SaleID == nil) {
		return AdjustmentView{}, apperr.Field("partner_id", "Chọn quán hoặc sale")
	}
	adj := Adjustment{Amount: req.Amount, Reason: reason, CreatedBy: "seller", CreatedAt: s.clock.Now()}
	view := AdjustmentView{}
	if req.PartnerID != nil {
		p, err := s.partner(ctx, *req.PartnerID)
		if err != nil {
			return AdjustmentView{}, err
		}
		adj.PartnerID, view.PartnerID, view.PartnerName = &p.ID, &p.ID, &p.Name
	} else {
		sale, err := s.sale(ctx, *req.SaleID)
		if err != nil {
			return AdjustmentView{}, err
		}
		adj.SaleID, view.SaleID, view.SaleName = &sale.ID, &sale.ID, &sale.Name
	}
	if c := strings.ToUpper(strings.TrimSpace(req.OrderCode)); c != "" {
		var row struct {
			ID        uuid.UUID
			PartnerID uuid.UUID
			SaleID    *uuid.UUID
		}
		res := s.db.WithContext(ctx).Table("orders").Select("id, partner_id, sale_id").Where("code = ?", c).Scan(&row)
		if res.Error != nil {
			return AdjustmentView{}, res.Error
		}
		if res.RowsAffected == 0 {
			return AdjustmentView{}, apperr.Field("order_code", "Không tìm thấy đơn với mã này")
		}
		if adj.PartnerID != nil && row.PartnerID != *adj.PartnerID {
			return AdjustmentView{}, apperr.Field("order_code", "Đơn này thuộc quán khác")
		}
		if adj.SaleID != nil && (row.SaleID == nil || *row.SaleID != *adj.SaleID) {
			return AdjustmentView{}, apperr.Field("order_code", "Đơn này không tính hoa hồng cho sale này")
		}
		adj.OrderID, view.OrderCode = &row.ID, &c
	}
	if err := s.db.WithContext(ctx).Create(&adj).Error; err != nil {
		return AdjustmentView{}, err
	}
	view.ID, view.OrderID, view.Amount, view.Reason, view.CreatedBy, view.CreatedAt =
		adj.ID, adj.OrderID, adj.Amount, adj.Reason, adj.CreatedBy, adj.CreatedAt
	return view, nil
}

func (s *Service) partners(ctx context.Context, id *uuid.UUID) ([]partners.Partner, error) {
	if id != nil {
		p, err := s.partner(ctx, *id)
		return []partners.Partner{p}, err
	}
	var ps []partners.Partner
	err := s.db.WithContext(ctx).Order("name").Find(&ps).Error
	return ps, err
}

func (s *Service) partner(ctx context.Context, id uuid.UUID) (partners.Partner, error) {
	var p partners.Partner
	err := s.db.WithContext(ctx).First(&p, "id = ?", id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return p, partners.ErrNotFound
	}
	return p, err
}

func (s *Service) sales(ctx context.Context, id *uuid.UUID) ([]sales.Sale, error) {
	if id != nil {
		sale, err := s.sale(ctx, *id)
		return []sales.Sale{sale}, err
	}
	var ss []sales.Sale
	err := s.db.WithContext(ctx).Order("name").Find(&ss).Error
	return ss, err
}

func (s *Service) sale(ctx context.Context, id uuid.UUID) (sales.Sale, error) {
	var sale sales.Sale
	err := s.db.WithContext(ctx).First(&sale, "id = ?", id).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return sale, sales.ErrNotFound
	}
	return sale, err
}
