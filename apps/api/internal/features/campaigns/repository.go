package campaigns

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"sidecup/api/internal/features/campaigns/promo"
)

// Mọi câu SQL của chiến dịch nằm ở đây. Bảng orders, products, categories chỉ đọc bằng raw SQL
// để gói này không import orders hay menu. Câu đọc bỏ qua chiến dịch đã xoá mềm.

func List(ctx context.Context, tx *gorm.DB) ([]Campaign, error) {
	var out []Campaign
	err := tx.WithContext(ctx).Where("deleted_at IS NULL").Order("created_at DESC").Find(&out).Error
	return out, err
}

// Get trả nil nếu không có (hoặc đã xoá).
func Get(ctx context.Context, tx *gorm.DB, id uuid.UUID) (*Campaign, error) {
	var c Campaign
	err := tx.WithContext(ctx).Where("id = ? AND deleted_at IS NULL", id).Take(&c).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &c, nil
}

// GetForUpdate khoá dòng chiến dịch tới hết transaction; một câu duy nhất, không JOIN hay COUNT.
func GetForUpdate(ctx context.Context, tx *gorm.DB, id uuid.UUID) (*Campaign, error) {
	var cs []Campaign
	err := tx.WithContext(ctx).Raw(`SELECT * FROM campaigns WHERE id = ? AND deleted_at IS NULL FOR UPDATE`, id).Scan(&cs).Error
	if err != nil || len(cs) == 0 {
		return nil, err
	}
	return &cs[0], nil
}

func Insert(ctx context.Context, tx *gorm.DB, c *Campaign) error {
	return tx.WithContext(ctx).Create(c).Error
}

func Update(ctx context.Context, tx *gorm.DB, c *Campaign) error {
	return tx.WithContext(ctx).Model(&Campaign{}).Where("id = ?", c.ID).Updates(map[string]any{
		"name": c.Name, "description": c.Description, "active": c.Active,
		"config_version": c.ConfigVersion, "config": c.Config, "conditions": c.Conditions, "limits": c.Limits,
		"starts_at": c.StartsAt, "ends_at": c.EndsAt, "schedule": c.Schedule, "updated_at": gorm.Expr("now()"),
	}).Error
}

func SoftDelete(ctx context.Context, tx *gorm.DB, id uuid.UUID) error {
	return tx.WithContext(ctx).Exec(`UPDATE campaigns SET deleted_at = now(), updated_at = now()
		WHERE id = ? AND deleted_at IS NULL`, id).Error
}

func SetActive(ctx context.Context, tx *gorm.DB, id uuid.UUID, active bool) error {
	return tx.WithContext(ctx).Exec(`UPDATE campaigns SET active = ?, updated_at = now()
		WHERE id = ? AND deleted_at IS NULL`, active, id).Error
}

func PartnerIDs(ctx context.Context, tx *gorm.DB, id uuid.UUID) ([]uuid.UUID, error) {
	var out []uuid.UUID
	err := tx.WithContext(ctx).Raw(`SELECT partner_id FROM campaign_partners WHERE campaign_id = ? ORDER BY partner_id`, id).
		Scan(&out).Error
	return out, err
}

// partnerIDsOf trả quán của nhiều chiến dịch trong một câu, cho trang danh sách.
func partnerIDsOf(ctx context.Context, tx *gorm.DB, ids []uuid.UUID) (map[uuid.UUID][]uuid.UUID, error) {
	out := map[uuid.UUID][]uuid.UUID{}
	if len(ids) == 0 {
		return out, nil
	}
	var rows []CampaignPartner
	err := tx.WithContext(ctx).Where("campaign_id IN ?", ids).Order("partner_id").Find(&rows).Error
	for _, r := range rows {
		out[r.CampaignID] = append(out[r.CampaignID], r.PartnerID)
	}
	return out, err
}

func ReplacePartners(ctx context.Context, tx *gorm.DB, id uuid.UUID, ids []uuid.UUID) error {
	if err := tx.WithContext(ctx).Exec(`DELETE FROM campaign_partners WHERE campaign_id = ?`, id).Error; err != nil {
		return err
	}
	if len(ids) == 0 {
		return nil
	}
	rows := make([]CampaignPartner, len(ids))
	for i, p := range ids {
		rows[i] = CampaignPartner{CampaignID: id, PartnerID: p}
	}
	return tx.WithContext(ctx).Create(&rows).Error
}

func HasPartner(ctx context.Context, tx *gorm.DB, campaignID, partnerID uuid.UUID) (bool, error) {
	var ok bool
	err := tx.WithContext(ctx).Raw(`SELECT EXISTS (SELECT 1 FROM campaign_partners WHERE campaign_id = ? AND partner_id = ?)`,
		campaignID, partnerID).Scan(&ok).Error
	return ok, err
}

// ForPartner trả chiến dịch đang bật, chưa xoá, có gán quán; thời gian và khung giờ do Evaluate xét.
func ForPartner(ctx context.Context, tx *gorm.DB, partnerID uuid.UUID) ([]Campaign, error) {
	var out []Campaign
	err := tx.WithContext(ctx).Raw(`SELECT c.* FROM campaigns c
		JOIN campaign_partners cp ON cp.campaign_id = c.id AND cp.partner_id = ?
		WHERE c.active AND c.deleted_at IS NULL
		ORDER BY c.created_at`, partnerID).Scan(&out).Error
	return out, err
}

// Usage đếm đơn đã dùng chiến dịch, trừ đơn bị từ chối, huỷ hoặc lỗi; since nil là đếm từ trước tới nay.
func Usage(ctx context.Context, tx *gorm.DB, id uuid.UUID, since *time.Time) (int64, error) {
	var n int64
	err := tx.WithContext(ctx).Raw(`SELECT count(*) FROM orders
		WHERE campaign_id = ? AND status NOT IN ('rejected', 'cancelled', 'failed')
		  AND (?::timestamptz IS NULL OR created_at >= ?)`, id, since, since).Scan(&n).Error
	return n, err
}

type UsageCount struct {
	Total int64 `json:"total"`
	Today int64 `json:"today"`
}

// UsageSummary đếm lượt dùng của nhiều chiến dịch trong một câu, cho trang danh sách người bán.
func UsageSummary(ctx context.Context, tx *gorm.DB, ids []uuid.UUID, today time.Time) (map[uuid.UUID]UsageCount, error) {
	out := map[uuid.UUID]UsageCount{}
	if len(ids) == 0 {
		return out, nil
	}
	var rows []struct {
		CampaignID uuid.UUID
		Total      int64
		Today      int64
	}
	err := tx.WithContext(ctx).Raw(`SELECT campaign_id, count(*) AS total, count(*) FILTER (WHERE created_at >= ?) AS today
		FROM orders
		WHERE campaign_id IN ? AND status NOT IN ('rejected', 'cancelled', 'failed')
		GROUP BY campaign_id`, today, ids).Scan(&rows).Error
	for _, r := range rows {
		out[r.CampaignID] = UsageCount{Total: r.Total, Today: r.Today}
	}
	return out, err
}

type idName struct {
	ID   uuid.UUID
	Name string
}

// LoadNames đọc tên món và danh mục để câu gợi ý cho khách có tên cụ thể.
func LoadNames(ctx context.Context, tx *gorm.DB, refs promo.Refs) (promo.Names, error) {
	names := promo.Names{Products: map[uuid.UUID]string{}, Categories: map[uuid.UUID]string{}}
	load := func(table string, ids []uuid.UUID, dst map[uuid.UUID]string) error {
		if len(ids) == 0 {
			return nil
		}
		var rows []idName
		if err := tx.WithContext(ctx).Raw(`SELECT id, name FROM `+table+` WHERE id IN ?`, ids).Scan(&rows).Error; err != nil {
			return err
		}
		for _, r := range rows {
			dst[r.ID] = r.Name
		}
		return nil
	}
	if err := load("products", refs.ProductIDs, names.Products); err != nil {
		return promo.Names{}, err
	}
	if err := load("categories", refs.CategoryIDs, names.Categories); err != nil {
		return promo.Names{}, err
	}
	return names, nil
}

// MissingRefs trả tên field đầu tiên có id không còn tồn tại, hoặc "" khi đủ.
func MissingRefs(ctx context.Context, tx *gorm.DB, refs promo.Refs, partnerIDs []uuid.UUID) (string, error) {
	checks := []struct {
		field, table string
		ids          []uuid.UUID
	}{
		{"product_ids", "products", refs.ProductIDs},
		{"category_ids", "categories", refs.CategoryIDs},
		{"partner_ids", "partners", partnerIDs},
	}
	for _, c := range checks {
		ids := uniqueIDs(c.ids)
		if len(ids) == 0 {
			continue
		}
		var n int64
		if err := tx.WithContext(ctx).Raw(`SELECT count(*) FROM `+c.table+` WHERE id IN ?`, ids).Scan(&n).Error; err != nil {
			return "", err
		}
		if n != int64(len(ids)) {
			return c.field, nil
		}
	}
	return "", nil
}

func uniqueIDs(ids []uuid.UUID) []uuid.UUID {
	seen := make(map[uuid.UUID]bool, len(ids))
	out := make([]uuid.UUID, 0, len(ids))
	for _, id := range ids {
		if !seen[id] {
			seen[id] = true
			out = append(out, id)
		}
	}
	return out
}
