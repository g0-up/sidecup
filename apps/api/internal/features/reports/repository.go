package reports

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"
)

// Báo cáo dùng SQL tường minh: chỉ SUM cột đã ghi cứng lúc `paid` (commission_amount), không tính lại từ tỷ lệ.

type commissionRow struct {
	PartnerID         uuid.UUID
	PartnerName       string
	CommissionRate    decimal.Decimal
	PayoutPeriod      string
	Active            bool
	PaidCount         int64
	Revenue           int64
	MenuDiscountTotal int64
	MenuDiscountCount int64
	Commission        int64
	FailedCount       int64
	AdjustmentsTotal  int64
	AdjustmentsCount  int64
}

const commissionSQL = `
SELECT p.id AS partner_id, p.name AS partner_name, p.commission_rate, p.payout_period, p.active,
       COALESCE(paid.paid_count, 0)  AS paid_count,
       COALESCE(paid.revenue, 0)     AS revenue,
       COALESCE(paid.menu_discount_total, 0) AS menu_discount_total,
       COALESCE(paid.menu_discount_count, 0) AS menu_discount_count,
       COALESCE(paid.commission, 0)  AS commission,
       COALESCE(f.failed_count, 0)   AS failed_count,
       COALESCE(a.total, 0)          AS adjustments_total,
       COALESCE(a.cnt, 0)            AS adjustments_count
FROM partners p
LEFT JOIN (
    SELECT partner_id, count(*) AS paid_count, sum(total)::bigint AS revenue, sum(commission_amount)::bigint AS commission,
           sum(menu_discount_total)::bigint AS menu_discount_total,
           count(*) FILTER (WHERE menu_discount_total > 0) AS menu_discount_count
    FROM orders WHERE status = 'paid' AND paid_at >= @from AND paid_at < @to
    GROUP BY partner_id
) paid ON paid.partner_id = p.id
LEFT JOIN (
    SELECT partner_id, count(*) AS failed_count
    FROM orders WHERE status = 'failed' AND closed_at >= @from AND closed_at < @to
    GROUP BY partner_id
) f ON f.partner_id = p.id
LEFT JOIN (
    SELECT partner_id, sum(amount)::bigint AS total, count(*) AS cnt
    FROM adjustments WHERE created_at >= @from AND created_at < @to
    GROUP BY partner_id
) a ON a.partner_id = p.id
WHERE p.id IN @ids
ORDER BY p.name`

func commission(ctx context.Context, db *gorm.DB, ids []uuid.UUID, from, to time.Time) ([]commissionRow, error) {
	var rows []commissionRow
	err := db.WithContext(ctx).Raw(commissionSQL, map[string]any{"ids": ids, "from": from, "to": to}).Scan(&rows).Error
	return rows, err
}

type funnelRow struct {
	PartnerID   uuid.UUID
	PartnerName string
	Day         time.Time
	Views       int64
	Orders      int64
	Paid        int64
}

// Phễu theo quán theo ngày (APP_TZ): thiết bị mở trang (distinct client) → đơn tạo → đơn đã thu tiền.
const funnelSQL = `
WITH v AS (
    SELECT q.partner_id, pv.day, count(DISTINCT pv.client_id) AS views
    FROM page_views pv JOIN qr_codes q ON q.token = pv.qr_token
    WHERE pv.day BETWEEN @from_day AND @to_day
    GROUP BY q.partner_id, pv.day
), o AS (
    SELECT partner_id, (created_at AT TIME ZONE @tz)::date AS day,
           count(*) AS orders, count(*) FILTER (WHERE status = 'paid') AS paid
    FROM orders WHERE created_at >= @from AND created_at < @to
    GROUP BY 1, 2
)
SELECT p.id AS partner_id, p.name AS partner_name, COALESCE(v.day, o.day) AS day,
       COALESCE(v.views, 0) AS views, COALESCE(o.orders, 0) AS orders, COALESCE(o.paid, 0) AS paid
FROM v FULL JOIN o ON o.partner_id = v.partner_id AND o.day = v.day
JOIN partners p ON p.id = COALESCE(v.partner_id, o.partner_id)
WHERE (CAST(@partner_id AS uuid) IS NULL OR p.id = CAST(@partner_id AS uuid))
ORDER BY day DESC, p.name`

func funnel(ctx context.Context, db *gorm.DB, r Range, tz string, partnerID *uuid.UUID) ([]funnelRow, error) {
	from, to := r.Bounds()
	var rows []funnelRow
	err := db.WithContext(ctx).Raw(funnelSQL, map[string]any{
		"from_day": r.From.Format(time.DateOnly), "to_day": r.To.Format(time.DateOnly),
		"from": from, "to": to, "tz": tz, "partner_id": partnerID,
	}).Scan(&rows).Error
	return rows, err
}

type saleRow struct {
	SaleID           uuid.UUID
	SaleName         string
	PayoutPeriod     string
	Active           bool
	AdjustmentsTotal int64
	AdjustmentsCount int64
}

// Tiền đơn lấy từ breakdown theo quán (salePartnerSQL) rồi cộng lên, nên ở đây chỉ còn sale và điều chỉnh.
const saleSQL = `
SELECT s.id AS sale_id, s.name AS sale_name, s.payout_period, s.active,
       COALESCE(a.total, 0) AS adjustments_total,
       COALESCE(a.cnt, 0)   AS adjustments_count
FROM sales s
LEFT JOIN (
    SELECT sale_id, sum(amount)::bigint AS total, count(*) AS cnt
    FROM adjustments WHERE sale_id IN @ids AND created_at >= @from AND created_at < @to
    GROUP BY sale_id
) a ON a.sale_id = s.id
WHERE s.id IN @ids`

type salePartnerRow struct {
	SaleID      uuid.UUID
	PartnerID   uuid.UUID
	PartnerName string
	Assigned    bool
	CurrentRate decimal.NullDecimal
	PaidCount   int64
	Revenue     int64
	Commission  int64
}

// Mỗi sale: các quán có đơn đã ghi hoa hồng cho sale trong khoảng, cộng các quán đang gán cho sale (số 0 nếu chưa có đơn).
// Tỷ lệ là tỷ lệ hiện tại, chỉ khi quán còn gán cho đúng sale đó.
const salePartnerSQL = `
WITH o AS (
    SELECT sale_id, partner_id, count(*) AS paid_count, sum(total)::bigint AS revenue,
           sum(sale_commission_amount)::bigint AS commission
    FROM orders
    WHERE status = 'paid' AND sale_id IN @ids AND paid_at >= @from AND paid_at < @to
    GROUP BY sale_id, partner_id
), k AS (
    SELECT sale_id, partner_id FROM o
    UNION
    SELECT sale_id, id FROM partners WHERE sale_id IN @ids
)
SELECT k.sale_id, k.partner_id, p.name AS partner_name,
       COALESCE(p.sale_id = k.sale_id, false) AS assigned,
       CASE WHEN p.sale_id = k.sale_id THEN p.sale_commission_rate END AS current_rate,
       COALESCE(o.paid_count, 0) AS paid_count,
       COALESCE(o.revenue, 0)    AS revenue,
       COALESCE(o.commission, 0) AS commission
FROM k
JOIN partners p ON p.id = k.partner_id
LEFT JOIN o ON o.sale_id = k.sale_id AND o.partner_id = k.partner_id
ORDER BY p.name`

func saleCommission(ctx context.Context, db *gorm.DB, ids []uuid.UUID, from, to time.Time) ([]saleRow, []salePartnerRow, error) {
	args := map[string]any{"ids": ids, "from": from, "to": to}
	var sales []saleRow
	if err := db.WithContext(ctx).Raw(saleSQL, args).Scan(&sales).Error; err != nil {
		return nil, nil, err
	}
	var parts []salePartnerRow
	err := db.WithContext(ctx).Raw(salePartnerSQL, args).Scan(&parts).Error
	return sales, parts, err
}

type adjustmentRow struct {
	Adjustment
	PartnerName *string
	SaleName    *string
	OrderCode   *string
}

func listAdjustments(ctx context.Context, db *gorm.DB, partnerID, saleID *uuid.UUID, from, to time.Time) ([]adjustmentRow, error) {
	q := db.WithContext(ctx).Table("adjustments a").
		Select("a.*, p.name AS partner_name, s.name AS sale_name, o.code AS order_code").
		Joins("LEFT JOIN partners p ON p.id = a.partner_id").
		Joins("LEFT JOIN sales s ON s.id = a.sale_id").
		Joins("LEFT JOIN orders o ON o.id = a.order_id").
		Where("a.created_at >= ? AND a.created_at < ?", from, to).
		Order("a.created_at DESC")
	if partnerID != nil {
		q = q.Where("a.partner_id = ?", *partnerID)
	}
	if saleID != nil {
		q = q.Where("a.sale_id = ?", *saleID)
	}
	var rows []adjustmentRow
	err := q.Scan(&rows).Error
	return rows, err
}
