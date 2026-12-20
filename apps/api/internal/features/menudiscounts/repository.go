package menudiscounts

import (
	"context"
	"errors"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
	"gorm.io/gorm/clause"
)

// Mọi câu SQL của đợt giảm giá toàn menu nằm ở đây. Câu đọc bỏ qua đợt đã xoá mềm.

func List(ctx context.Context, tx *gorm.DB) ([]MenuDiscount, error) {
	var out []MenuDiscount
	err := tx.WithContext(ctx).Where("deleted_at IS NULL").Order("starts_at, id").Find(&out).Error
	return out, err
}

// Get trả nil nếu không có (hoặc đã xoá).
func Get(ctx context.Context, tx *gorm.DB, id uuid.UUID) (*MenuDiscount, error) {
	return get(tx.WithContext(ctx), id)
}

// GetForUpdate như Get nhưng khoá dòng đợt tới hết transaction: hai lần sửa/bật cùng một đợt chạy lần lượt,
// lần sau đọc khung giờ và tập quán đã commit của lần trước (kiểm trùng và báo quán cũ mới đúng).
// Luôn khoá dòng đợt trước rồi mới khoá quán, nên không tạo vòng chờ với LockPartners.
func GetForUpdate(ctx context.Context, tx *gorm.DB, id uuid.UUID) (*MenuDiscount, error) {
	return get(tx.WithContext(ctx).Clauses(clause.Locking{Strength: "UPDATE"}), id)
}

func get(q *gorm.DB, id uuid.UUID) (*MenuDiscount, error) {
	var m MenuDiscount
	err := q.Where("id = ? AND deleted_at IS NULL", id).Take(&m).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return nil, nil
	}
	if err != nil {
		return nil, err
	}
	return &m, nil
}

func Insert(ctx context.Context, tx *gorm.DB, m *MenuDiscount) error {
	return tx.WithContext(ctx).Create(m).Error
}

func Update(ctx context.Context, tx *gorm.DB, m *MenuDiscount) error {
	return tx.WithContext(ctx).Model(&MenuDiscount{}).Where("id = ? AND deleted_at IS NULL", m.ID).Updates(map[string]any{
		"name": m.Name, "percent": m.Percent, "starts_at": m.StartsAt, "ends_at": m.EndsAt, "active": m.Active,
		"updated_at": gorm.Expr("now()"),
	}).Error
}

func SoftDelete(ctx context.Context, tx *gorm.DB, id uuid.UUID) error {
	return tx.WithContext(ctx).Exec(`UPDATE menu_discounts SET deleted_at = now(), updated_at = now()
		WHERE id = ? AND deleted_at IS NULL`, id).Error
}

func SetActive(ctx context.Context, tx *gorm.DB, id uuid.UUID, active bool) error {
	return tx.WithContext(ctx).Exec(`UPDATE menu_discounts SET active = ?, updated_at = now()
		WHERE id = ? AND deleted_at IS NULL`, active, id).Error
}

func PartnerIDs(ctx context.Context, tx *gorm.DB, id uuid.UUID) ([]uuid.UUID, error) {
	var out []uuid.UUID
	err := tx.WithContext(ctx).Raw(`SELECT partner_id FROM menu_discount_partners WHERE menu_discount_id = ?
		ORDER BY partner_id`, id).Scan(&out).Error
	return out, err
}

// partnerIDsOf trả quán của nhiều đợt trong một câu, cho trang danh sách.
func partnerIDsOf(ctx context.Context, tx *gorm.DB, ids []uuid.UUID) (map[uuid.UUID][]uuid.UUID, error) {
	out := map[uuid.UUID][]uuid.UUID{}
	if len(ids) == 0 {
		return out, nil
	}
	var rows []MenuDiscountPartner
	err := tx.WithContext(ctx).Where("menu_discount_id IN ?", ids).Order("partner_id").Find(&rows).Error
	for _, r := range rows {
		out[r.MenuDiscountID] = append(out[r.MenuDiscountID], r.PartnerID)
	}
	return out, err
}

func ReplacePartners(ctx context.Context, tx *gorm.DB, id uuid.UUID, ids []uuid.UUID) error {
	if err := tx.WithContext(ctx).Exec(`DELETE FROM menu_discount_partners WHERE menu_discount_id = ?`, id).Error; err != nil {
		return err
	}
	if len(ids) == 0 {
		return nil
	}
	rows := make([]MenuDiscountPartner, len(ids))
	for i, p := range ids {
		rows[i] = MenuDiscountPartner{MenuDiscountID: id, PartnerID: p}
	}
	return tx.WithContext(ctx).Create(&rows).Error
}

// LockPartners khoá các dòng quán theo thứ tự id tới hết transaction, để hai lần ghi đợt cho cùng quán
// chạy lần lượt và lần sau thấy đợt lần trước vừa ghi. Trả số quán còn tồn tại.
// FOR NO KEY UPDATE không chặn câu INSERT đơn (khoá FOR KEY SHARE của khoá ngoại).
func LockPartners(ctx context.Context, tx *gorm.DB, ids []uuid.UUID) (int, error) {
	var locked []uuid.UUID
	err := tx.WithContext(ctx).Raw(`SELECT id FROM partners WHERE id IN ? ORDER BY id FOR NO KEY UPDATE`, ids).
		Scan(&locked).Error
	return len(locked), err
}

// Overlap là một đợt khác đang bật trùng giờ với đợt đang ghi, ở một quán chung.
type Overlap struct {
	PartnerName string
	Name        string
	StartsAt    time.Time
	EndsAt      time.Time
}

// FindOverlap tìm đợt khác (khác self) đang bật, chưa xoá, có khoảng [starts_at, ends_at) giao với [start, end)
// ở một trong các quán. Hai đợt chạm mốc (một đợt hết đúng lúc đợt kia bắt đầu) không tính là trùng.
func FindOverlap(ctx context.Context, tx *gorm.DB, self uuid.UUID, partnerIDs []uuid.UUID, start, end time.Time) (*Overlap, error) {
	var rows []Overlap
	err := tx.WithContext(ctx).Raw(`SELECT p.name AS partner_name, md.name, md.starts_at, md.ends_at
		FROM menu_discounts md
		JOIN menu_discount_partners mdp ON mdp.menu_discount_id = md.id
		JOIN partners p ON p.id = mdp.partner_id
		WHERE md.active AND md.deleted_at IS NULL AND md.id <> ?
		  AND md.starts_at < ? AND ? < md.ends_at AND mdp.partner_id IN ?
		ORDER BY md.starts_at, p.name LIMIT 1`, self, end, start, partnerIDs).Scan(&rows).Error
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	return &rows[0], nil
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
