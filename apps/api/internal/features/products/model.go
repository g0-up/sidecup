package products

import (
	"time"

	"github.com/google/uuid"
)

const (
	TemperatureHot  = "hot"
	TemperatureCold = "cold"
	// TemperatureNone là loại duy nhất của đồ ăn: một giá, không dung tích, không đá.
	TemperatureNone = "none"

	KindDrink = "drink"
	KindFood  = "food"
)

// Product là một món (đồ uống hoặc đồ ăn); giá, dung tích, còn/hết và tuỳ chọn đá nằm ở từng loại phục vụ (Variant).
// Đồ uống có loại lạnh và/hoặc nóng; đồ ăn chỉ có loại "none" và không có độ ngọt.
type Product struct {
	ID       uuid.UUID `gorm:"column:id;type:uuid;primaryKey;default:gen_random_uuid()"`
	Name     string    `gorm:"column:name"`
	Kind     string    `gorm:"column:kind"`
	ImageURL *string   `gorm:"column:image_url"`
	HasSweet bool      `gorm:"column:has_sweet"`
	Sort     int       `gorm:"column:sort"`
	// ArchivedAt khác nil: người bán đã xoá món. Dòng được giữ lại nhưng món không còn ở Bảng giá hay menu nào.
	ArchivedAt *time.Time `gorm:"column:archived_at"`
	CreatedAt  time.Time  `gorm:"column:created_at;autoCreateTime"`
	UpdatedAt  time.Time  `gorm:"column:updated_at;autoUpdateTime"`
}

func (Product) TableName() string { return "products" }

// Variant là một loại phục vụ của món (lạnh, nóng, hoặc "none" của đồ ăn), tối đa một loại mỗi nhiệt độ.
// Loại nóng luôn HasIce = false; loại "none" luôn VolumeML = nil và HasIce = false.
type Variant struct {
	ProductID   uuid.UUID `gorm:"column:product_id;type:uuid;primaryKey"`
	Temperature string    `gorm:"column:temperature;primaryKey"`
	// VolumeML là dung tích hiện cho khách (1–5000 ml); nil ở loại "none" và loại chuyển từ dữ liệu cũ.
	VolumeML  *int      `gorm:"column:volume_ml"`
	Price     int64     `gorm:"column:price"`
	Available bool      `gorm:"column:available"`
	HasIce    bool      `gorm:"column:has_ice"`
	CreatedAt time.Time `gorm:"column:created_at;autoCreateTime"`
	UpdatedAt time.Time `gorm:"column:updated_at;autoUpdateTime"`
}

func (Variant) TableName() string { return "product_variants" }

// MenuPriceColumn là cột giá riêng trong menu_items của một loại.
func MenuPriceColumn(temperature string) string {
	switch temperature {
	case TemperatureCold:
		return "cold_price"
	case TemperatureHot:
		return "hot_price"
	default:
		return "price"
	}
}
