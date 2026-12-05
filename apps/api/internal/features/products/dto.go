package products

import (
	"bytes"
	"encoding/json"
	"reflect"
	"time"

	"github.com/google/uuid"
)

type View struct {
	ID        uuid.UUID `json:"id"`
	Name      string    `json:"name"`
	Price     int64     `json:"price"`
	ImageURL  *string   `json:"image_url"`
	HasSweet  bool      `json:"has_sweet"`
	HasIce    bool      `json:"has_ice"`
	Available bool      `json:"available"`
	Sort      int       `json:"sort"`
	// "hot" hoặc "cold".
	Temperature string `json:"temperature"`
	// Dung tích (ml); null = không ghi.
	VolumeML *int `json:"volume_ml"`
	// Các menu có món này; luôn là mảng.
	MenuIDs []uuid.UUID `json:"menu_ids"`
	// Các danh mục có món này, theo thứ tự danh mục; luôn là mảng.
	CategoryIDs []uuid.UUID `json:"category_ids"`
	// Món khác loại đang ghép với món này; null = không ghép.
	PairedProductID *uuid.UUID `json:"paired_product_id"`
	CreatedAt       time.Time  `json:"created_at"`
	UpdatedAt       time.Time  `json:"updated_at"`
}

func ToView(p Product, menuIDs, categoryIDs []uuid.UUID, pairedID *uuid.UUID) View {
	if menuIDs == nil {
		menuIDs = []uuid.UUID{}
	}
	if categoryIDs == nil {
		categoryIDs = []uuid.UUID{}
	}
	return View{
		ID: p.ID, Name: p.Name, Price: p.Price, ImageURL: p.ImageURL, HasSweet: p.HasSweet, HasIce: p.HasIce,
		Available: p.Available, Sort: p.Sort, Temperature: p.Temperature, VolumeML: p.VolumeML,
		MenuIDs: menuIDs, CategoryIDs: categoryIDs, PairedProductID: pairedID, CreatedAt: p.CreatedAt, UpdatedAt: p.UpdatedAt,
	}
}

type UpsertReq struct {
	Name      string  `json:"name" validate:"required,max=100"`
	Price     int64   `json:"price" validate:"gte=0,lte=10000000"`
	ImageURL  *string `json:"image_url" validate:"omitempty,max=500"`
	HasSweet  bool    `json:"has_sweet"`
	HasIce    bool    `json:"has_ice"`
	Available *bool   `json:"available"`
	Sort      int     `json:"sort" validate:"gte=-10000,lte=10000"`
	// "hot" hoặc "cold"; bỏ trống = "cold". Món nóng luôn lưu has_ice = false.
	Temperature string `json:"temperature"`
	// Dung tích 1–5000 ml; null hoặc bỏ trống = không ghi.
	VolumeML *int `json:"volume_ml"`
	// nil = giữ nguyên các menu đang có món; có giá trị = đúng tập menu này (menu giữ lại giữ giá riêng).
	MenuIDs *[]uuid.UUID `json:"menu_ids"`
	// nil = giữ nguyên danh mục của món; có giá trị = đúng tập danh mục này.
	CategoryIDs *[]uuid.UUID `json:"category_ids"`
	// Bỏ trống = giữ nguyên cặp; null = bỏ ghép; id = ghép với món khác loại đó.
	PairedProductID OptionalUUID `json:"paired_product_id"`
}

// OptionalUUID phân biệt trường vắng (Set=false), null (Set=true, ID=nil) và một id.
type OptionalUUID struct {
	Set bool
	ID  *uuid.UUID
}

func (o *OptionalUUID) UnmarshalJSON(b []byte) error {
	o.Set = true
	o.ID = nil
	if bytes.Equal(bytes.TrimSpace(b), []byte("null")) {
		return nil
	}
	var id uuid.UUID
	if err := json.Unmarshal(b, &id); err != nil {
		// encoding/json điền Field vào lỗi này, BindJSON trả 422 đúng ô.
		return &json.UnmarshalTypeError{Value: "string", Type: reflect.TypeOf(uuid.UUID{})}
	}
	o.ID = &id
	return nil
}

type AvailabilityReq struct {
	Available *bool `json:"available" validate:"required"`
}
