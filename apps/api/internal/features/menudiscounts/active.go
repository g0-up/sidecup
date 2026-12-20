package menudiscounts

import (
	"context"
	"database/sql"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// Active là đợt đang áp cho một quán tại một thời điểm.
type Active struct {
	ID      uuid.UUID `json:"-"`
	Name    string    `json:"name"`
	Percent int       `json:"percent"`
	EndsAt  time.Time `json:"ends_at"`
}

// Price trả giá bán và giá gốc của một loại món. Không có đợt, hoặc giảm không đổi giá (giá nhỏ, làm tròn lên
// bằng giá gốc), thì giá gốc trả về là 0 để client không gạch giá.
func (a *Active) Price(list int64) (sold, listPrice int64) {
	if a == nil {
		return list, 0
	}
	sold = SoldPrice(list, a.Percent)
	if sold == list {
		return list, 0
	}
	return sold, list
}

// Snapshot là phần đơn ghi lại về đợt lúc đặt; đổi tên hay xoá đợt sau đó không đổi đơn cũ.
type Snapshot struct {
	ID      uuid.UUID `json:"id"`
	Name    string    `json:"name"`
	Percent int       `json:"percent"`
}

func (a *Active) Snapshot() Snapshot { return Snapshot{ID: a.ID, Name: a.Name, Percent: a.Percent} }

// ActiveForPartner trả đợt đang chạy của quán lúc now, hoặc nil. Phần chặn trùng khi ghi đảm bảo
// có tối đa một đợt; ORDER BY chỉ để kết quả ổn định nếu dữ liệu cũ lỡ trùng.
func ActiveForPartner(ctx context.Context, tx *gorm.DB, partnerID uuid.UUID, now time.Time) (*Active, error) {
	var rows []MenuDiscount
	err := tx.WithContext(ctx).Raw(`SELECT md.* FROM menu_discounts md
		JOIN menu_discount_partners mdp ON mdp.menu_discount_id = md.id AND mdp.partner_id = ?
		WHERE md.active AND md.deleted_at IS NULL AND md.starts_at <= ? AND ? < md.ends_at
		ORDER BY md.starts_at DESC, md.id LIMIT 1`, partnerID, now, now).Scan(&rows).Error
	if err != nil || len(rows) == 0 {
		return nil, err
	}
	m := rows[0]
	return &Active{ID: m.ID, Name: m.Name, Percent: m.Percent, EndsAt: m.EndsAt}, nil
}

// NextChange trả mốc sớm nhất sau now mà giá menu của quán đổi: hết đợt đang chạy hoặc bắt đầu đợt sắp tới.
// Không có mốc nào thì trả nil.
func NextChange(ctx context.Context, tx *gorm.DB, partnerID uuid.UUID, now time.Time) (*time.Time, error) {
	var at sql.NullTime
	err := tx.WithContext(ctx).Raw(`SELECT min(t) FROM (
			SELECT CASE WHEN md.starts_at > ? THEN md.starts_at ELSE md.ends_at END AS t
			FROM menu_discounts md
			JOIN menu_discount_partners mdp ON mdp.menu_discount_id = md.id AND mdp.partner_id = ?
			WHERE md.active AND md.deleted_at IS NULL AND ? < md.ends_at
		) s`, now, partnerID, now).Row().Scan(&at)
	if err != nil || !at.Valid {
		return nil, err
	}
	return &at.Time, nil
}
