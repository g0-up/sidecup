package products

import (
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
	// Các menu có món này; luôn là mảng.
	MenuIDs   []uuid.UUID `json:"menu_ids"`
	CreatedAt time.Time   `json:"created_at"`
	UpdatedAt time.Time   `json:"updated_at"`
}

func ToView(p Product, menuIDs []uuid.UUID) View {
	if menuIDs == nil {
		menuIDs = []uuid.UUID{}
	}
	return View{
		ID: p.ID, Name: p.Name, Price: p.Price, ImageURL: p.ImageURL, HasSweet: p.HasSweet, HasIce: p.HasIce,
		Available: p.Available, Sort: p.Sort, MenuIDs: menuIDs, CreatedAt: p.CreatedAt, UpdatedAt: p.UpdatedAt,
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
	// nil = giữ nguyên các menu đang có món; có giá trị = đúng tập menu này (menu giữ lại giữ giá riêng).
	MenuIDs *[]uuid.UUID `json:"menu_ids"`
}

type AvailabilityReq struct {
	Available *bool `json:"available" validate:"required"`
}
