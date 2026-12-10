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

// ItemView là một món trong menu với giá riêng từng loại; null = giá gốc của loại đó.
type ItemView struct {
	ProductID uuid.UUID `json:"product_id"`
	ColdPrice *int64    `json:"cold_price"`
	HotPrice  *int64    `json:"hot_price"`
	// Giá riêng của đồ ăn trong menu này; null dùng giá Bảng giá.
	Price *int64 `json:"price"`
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
	// Giá riêng của loại lạnh / nóng trong menu; null dùng giá gốc của loại đó.
	ColdPrice *int64 `json:"cold_price"`
	HotPrice  *int64 `json:"hot_price"`
	// Giá riêng của đồ ăn trong menu này; null dùng giá Bảng giá.
	Price *int64 `json:"price"`
}

type UpsertReq struct {
	Name  string    `json:"name" validate:"required,max=100"`
	Items []ItemReq `json:"items" validate:"dive"`
}

type DuplicateReq struct {
	Name string `json:"name" validate:"required,max=100"`
}
