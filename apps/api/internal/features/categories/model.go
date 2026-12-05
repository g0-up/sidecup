// Package categories quản lý danh mục món: dùng chung cho mọi quán và menu, một món thuộc nhiều danh mục.
// Trang khách đọc danh mục qua package menu (chỉ các danh mục có món trong menu của quán).
package categories

import (
	"time"

	"github.com/google/uuid"
)

type Category struct {
	ID        uuid.UUID `gorm:"column:id;type:uuid;primaryKey;default:gen_random_uuid()"`
	Name      string    `gorm:"column:name"`
	Sort      int       `gorm:"column:sort"`
	CreatedAt time.Time `gorm:"column:created_at;autoCreateTime"`
	UpdatedAt time.Time `gorm:"column:updated_at;autoUpdateTime"`
}

func (Category) TableName() string { return "categories" }

// ProductCategory là liên kết món–danh mục; xoá món hoặc danh mục thì liên kết tự mất (ON DELETE CASCADE).
type ProductCategory struct {
	ProductID  uuid.UUID `gorm:"column:product_id;type:uuid;primaryKey"`
	CategoryID uuid.UUID `gorm:"column:category_id;type:uuid;primaryKey"`
}

func (ProductCategory) TableName() string { return "product_categories" }
