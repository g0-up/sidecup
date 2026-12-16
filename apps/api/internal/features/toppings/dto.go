package toppings

import "github.com/google/uuid"

type View struct {
	ID       uuid.UUID `json:"id"`
	Name     string    `json:"name"`
	Price    int64     `json:"price"`
	ImageURL *string   `json:"image_url"`
	Active   bool      `json:"active"`
	Sort     int       `json:"sort"`
	// Số món chưa lưu trữ đang gắn topping này.
	ProductCount int `json:"product_count"`
}

type UpsertReq struct {
	Name     string  `json:"name" validate:"required,max=100"`
	Price    int64   `json:"price" validate:"gte=0,lte=10000000"`
	ImageURL *string `json:"image_url" validate:"omitempty,max=500"`
	// Số nhỏ hiện trước, như thứ tự món.
	Sort int `json:"sort" validate:"gte=-10000,lte=10000"`
}

type ActiveReq struct {
	Active *bool `json:"active" validate:"required"`
}
