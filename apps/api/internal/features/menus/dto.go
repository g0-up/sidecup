package menus

import (
	"time"

	"github.com/google/uuid"
)

type Summary struct {
	ID           uuid.UUID `json:"id"`
	Name         string    `json:"name"`
	ItemCount    int       `json:"item_count"`
	PartnerCount int       `json:"partner_count"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

type ItemView struct {
	ProductID uuid.UUID `json:"product_id"`
	Price     *int64    `json:"price"`
}

type PartnerRef struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
}

type Detail struct {
	ID        uuid.UUID    `json:"id"`
	Name      string       `json:"name"`
	Items     []ItemView   `json:"items"`
	Partners  []PartnerRef `json:"partners"`
	CreatedAt time.Time    `json:"created_at"`
	UpdatedAt time.Time    `json:"updated_at"`
}

type ItemReq struct {
	ProductID uuid.UUID `json:"product_id" validate:"required"`
	// Giá riêng của món trong menu; null dùng giá gốc trong danh mục.
	Price *int64 `json:"price"`
}

type UpsertReq struct {
	Name  string    `json:"name" validate:"required,max=100"`
	Items []ItemReq `json:"items" validate:"dive"`
}

type DuplicateReq struct {
	Name string `json:"name" validate:"required,max=100"`
}
