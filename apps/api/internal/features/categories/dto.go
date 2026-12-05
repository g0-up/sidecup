package categories

import (
	"time"

	"github.com/google/uuid"
)

type View struct {
	ID           uuid.UUID `json:"id"`
	Name         string    `json:"name"`
	Sort         int       `json:"sort"`
	ProductCount int       `json:"product_count"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

type UpsertReq struct {
	Name string `json:"name" validate:"required"` // độ dài kiểm sau khi trim (service)
	// Số nhỏ hiện trước, như thứ tự món.
	Sort int `json:"sort" validate:"gte=-10000,lte=10000"`
}
