// Package menus quản lý các menu có tên: mỗi menu là một tập món của danh mục với giá riêng tuỳ chọn.
// Mỗi quán dùng đúng một menu (partners.menu_id); trang khách đọc menu qua package menu.
package menus

import (
	"time"

	"github.com/google/uuid"
)

type Menu struct {
	ID        uuid.UUID `gorm:"column:id;type:uuid;primaryKey;default:gen_random_uuid()"`
	Name      string    `gorm:"column:name"`
	CreatedAt time.Time `gorm:"column:created_at;autoCreateTime"`
	UpdatedAt time.Time `gorm:"column:updated_at;autoUpdateTime"`
}

func (Menu) TableName() string { return "menus" }

// Item là một món trong menu. Price nil = dùng giá gốc của món.
type Item struct {
	MenuID    uuid.UUID `gorm:"column:menu_id;type:uuid;primaryKey"`
	ProductID uuid.UUID `gorm:"column:product_id;type:uuid;primaryKey"`
	Price     *int64    `gorm:"column:price"`
}

func (Item) TableName() string { return "menu_items" }
