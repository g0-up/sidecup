// Package menudiscounts quản lý đợt giảm giá toàn menu: một % giảm cho mọi món của các quán được chọn,
// trong một khung thời gian. Gói này không import menu hay orders; menu và orders gọi vào đây.
package menudiscounts

import (
	"time"

	"github.com/google/uuid"
)

type MenuDiscount struct {
	ID        uuid.UUID  `gorm:"column:id;type:uuid;primaryKey;default:gen_random_uuid()"`
	Name      string     `gorm:"column:name"`
	Percent   int        `gorm:"column:percent"`
	StartsAt  time.Time  `gorm:"column:starts_at"`
	EndsAt    time.Time  `gorm:"column:ends_at"`
	Active    bool       `gorm:"column:active"`
	DeletedAt *time.Time `gorm:"column:deleted_at"`
	CreatedAt time.Time  `gorm:"column:created_at;autoCreateTime"`
	UpdatedAt time.Time  `gorm:"column:updated_at;autoUpdateTime"`
}

func (MenuDiscount) TableName() string { return "menu_discounts" }

type MenuDiscountPartner struct {
	MenuDiscountID uuid.UUID `gorm:"column:menu_discount_id;type:uuid;primaryKey"`
	PartnerID      uuid.UUID `gorm:"column:partner_id;type:uuid;primaryKey"`
}

func (MenuDiscountPartner) TableName() string { return "menu_discount_partners" }

// Trạng thái hiển thị cho người bán, tính theo giờ hiện tại.
const (
	StatusRunning   = "running"
	StatusScheduled = "scheduled"
	StatusOff       = "off"
	StatusExpired   = "expired"
)

func status(m MenuDiscount, now time.Time) string {
	switch {
	case !m.Active:
		return StatusOff
	case !now.Before(m.EndsAt):
		return StatusExpired
	case now.Before(m.StartsAt):
		return StatusScheduled
	}
	return StatusRunning
}

// statusRank là thứ tự trên trang danh sách: đang chạy, sắp tới, tắt, hết hạn.
var statusRank = map[string]int{StatusRunning: 0, StatusScheduled: 1, StatusOff: 2, StatusExpired: 3}

// SoldPrice là giá bán sau khi giảm percent%: làm tròn lên bội số 500đ và không vượt giá gốc.
// Tính bằng số nguyên: ceil(list × (100 − p) / 50.000) × 500.
func SoldPrice(list int64, percent int) int64 {
	if percent <= 0 || list <= 0 {
		return list
	}
	sold := (list*int64(100-percent) + 50000 - 1) / 50000 * 500
	return min(sold, list)
}
