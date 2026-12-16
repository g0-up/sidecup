package products

import (
	"github.com/google/uuid"
)

// VariantView là một loại phục vụ của món; trang khách dùng cùng dạng với giá đã theo menu.
type VariantView struct {
	// "cold", "hot" (đồ uống) hoặc "none" (đồ ăn).
	Temperature string `json:"temperature"`
	// Dung tích (ml); null ở loại "none" và loại chuyển từ dữ liệu cũ.
	VolumeML  *int  `json:"volume_ml"`
	Price     int64 `json:"price"`
	Available bool  `json:"available"`
	HasIce    bool  `json:"has_ice"`
}

func ToVariantView(v Variant) VariantView {
	return VariantView{Temperature: v.Temperature, VolumeML: v.VolumeML, Price: v.Price, Available: v.Available, HasIce: v.HasIce}
}

type View struct {
	ID   uuid.UUID `json:"id"`
	Name string    `json:"name"`
	// "drink" hoặc "food".
	Kind     string  `json:"kind"`
	ImageURL *string `json:"image_url"`
	HasSweet bool    `json:"has_sweet"`
	Sort     int     `json:"sort"`
	// Các menu có món này; luôn là mảng.
	MenuIDs []uuid.UUID `json:"menu_ids"`
	// Các danh mục có món này, theo thứ tự danh mục; luôn là mảng.
	CategoryIDs []uuid.UUID `json:"category_ids"`
	// Các topping gắn với món, theo thứ tự topping; luôn là mảng. Gồm cả topping đang tắt (để form món hiện
	// đúng), không gồm topping đã lưu trữ.
	ToppingIDs []uuid.UUID `json:"topping_ids"`
	// Các loại của món theo thứ tự cold, hot, none; luôn là mảng (món mới tạo chưa có loại nào).
	Variants []VariantView `json:"variants"`
}

func ToView(p Product, menuIDs, categoryIDs, toppingIDs []uuid.UUID, variants []Variant) View {
	if menuIDs == nil {
		menuIDs = []uuid.UUID{}
	}
	if categoryIDs == nil {
		categoryIDs = []uuid.UUID{}
	}
	if toppingIDs == nil {
		toppingIDs = []uuid.UUID{}
	}
	vs := make([]VariantView, len(variants))
	for i, v := range variants {
		vs[i] = ToVariantView(v)
	}
	return View{
		ID: p.ID, Name: p.Name, Kind: p.Kind, ImageURL: p.ImageURL, HasSweet: p.HasSweet, Sort: p.Sort,
		MenuIDs: menuIDs, CategoryIDs: categoryIDs, ToppingIDs: toppingIDs, Variants: vs,
	}
}

type UpsertReq struct {
	Name string `json:"name" validate:"required,max=100"`
	// "drink" hoặc "food"; nil = đồ uống khi tạo, giữ nguyên khi sửa. Chỉ đổi được khi món chưa có loại nào.
	Kind     *string `json:"kind" validate:"omitempty,oneof=drink food"`
	ImageURL *string `json:"image_url" validate:"omitempty,max=500"`
	HasSweet bool    `json:"has_sweet"`
	Sort     int     `json:"sort" validate:"gte=-10000,lte=10000"`
	// nil = giữ nguyên các menu đang có món; có giá trị = đúng tập menu này (menu giữ lại giữ giá riêng).
	MenuIDs *[]uuid.UUID `json:"menu_ids"`
	// nil = giữ nguyên danh mục của món; có giá trị = đúng tập danh mục này.
	CategoryIDs *[]uuid.UUID `json:"category_ids"`
	// nil = giữ nguyên topping của món; có giá trị = đúng tập topping này ([] = bỏ hết).
	ToppingIDs *[]uuid.UUID `json:"topping_ids"`
}

// VariantReq thêm hoặc sửa một loại. Loại nóng luôn lưu has_ice = false; loại "none" luôn lưu
// volume_ml = null và has_ice = false.
type VariantReq struct {
	// Bắt buộc với loại cold/hot, 1–5000 ml; bỏ qua với loại "none".
	VolumeML *int  `json:"volume_ml"`
	Price    int64 `json:"price" validate:"gte=0,lte=10000000"`
	HasIce   bool  `json:"has_ice"`
	// nil = giữ nguyên (loại mới thì đang bán).
	Available *bool `json:"available"`
}

type AvailabilityReq struct {
	Available *bool `json:"available" validate:"required"`
}
