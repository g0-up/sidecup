package products

import (
	"time"

	"github.com/google/uuid"
)

const (
	TemperatureHot  = "hot"
	TemperatureCold = "cold"
)

type Product struct {
	ID       uuid.UUID `gorm:"column:id;type:uuid;primaryKey;default:gen_random_uuid()"`
	Name     string    `gorm:"column:name"`
	Price    int64     `gorm:"column:price"`
	ImageURL *string   `gorm:"column:image_url"`
	HasSweet bool      `gorm:"column:has_sweet"`
	HasIce   bool      `gorm:"column:has_ice"`
	// Temperature là TemperatureHot hoặc TemperatureCold; món nóng luôn HasIce = false.
	Temperature string `gorm:"column:temperature"`
	// VolumeML là dung tích hiện cho khách (1–5000 ml); nil = không ghi.
	VolumeML *int `gorm:"column:volume_ml"`
	// GroupID nối món này với món khác loại thành một cặp (khách thấy một thẻ); nil = không ghép.
	GroupID   *uuid.UUID `gorm:"column:group_id"`
	Available bool       `gorm:"column:available"`
	Sort      int        `gorm:"column:sort"`
	CreatedAt time.Time  `gorm:"column:created_at;autoCreateTime"`
	UpdatedAt time.Time  `gorm:"column:updated_at;autoUpdateTime"`
}

func (Product) TableName() string { return "products" }
