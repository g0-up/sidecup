// Package toppings quản lý topping: dùng chung cho mọi món và mọi quán, một topping gắn được vào nhiều món.
// Bật/tắt và lưu trữ nằm trên topping nên có hiệu lực ở mọi món đang gắn. Trang khách đọc topping qua package menu.
package toppings

import (
	"time"

	"github.com/google/uuid"
)

type Topping struct {
	ID       uuid.UUID `gorm:"column:id;type:uuid;primaryKey;default:gen_random_uuid()"`
	Name     string    `gorm:"column:name"`
	Price    int64     `gorm:"column:price"`
	ImageURL *string   `gorm:"column:image_url"`
	// Active = false: khách không thấy và không đặt được, người bán vẫn thấy để bật lại.
	Active bool `gorm:"column:active"`
	Sort   int  `gorm:"column:sort"`
	// ArchivedAt khác nil là topping đã lưu trữ: coi như không tồn tại, không khôi phục qua giao diện.
	ArchivedAt *time.Time `gorm:"column:archived_at"`
	CreatedAt  time.Time  `gorm:"column:created_at;autoCreateTime"`
	UpdatedAt  time.Time  `gorm:"column:updated_at;autoUpdateTime"`
}

func (Topping) TableName() string { return "toppings" }

// ProductTopping là liên kết món–topping; xoá món hoặc topping thì liên kết tự mất (ON DELETE CASCADE).
type ProductTopping struct {
	ProductID uuid.UUID `gorm:"column:product_id;type:uuid;primaryKey"`
	ToppingID uuid.UUID `gorm:"column:topping_id;type:uuid;primaryKey"`
}

func (ProductTopping) TableName() string { return "product_toppings" }
