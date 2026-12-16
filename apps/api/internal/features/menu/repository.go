package menu

import (
	"context"
	"errors"
	"net/http"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"sidecup/api/internal/features/partners"
	"sidecup/api/internal/features/products"
	"sidecup/api/internal/features/qrcodes"
	"sidecup/api/internal/features/settings"
	"sidecup/api/internal/features/toppings"
	"sidecup/api/internal/platform/apperr"
)

var (
	ErrQRNotFound = apperr.NotFound("QR_NOT_FOUND", "Không tìm thấy mã này")
	// Trang menu trả 410 để web chuyển sang "Mã này không còn dùng"; POST đơn dùng 409 cùng code.
	errQRRevokedGone     = apperr.New(http.StatusGone, "QR_REVOKED", "Mã này không còn dùng")
	ErrQRRevokedConflict = apperr.Conflict("QR_REVOKED", "Mã này không còn dùng")
)

// Table là mọi thứ cần để hiện menu hoặc nhận đơn tại một bàn.
type Table struct {
	QR       qrcodes.QRCode
	Partner  partners.Partner
	Settings settings.Settings
	Products []MenuProduct // món có ít nhất một loại trong menu của quán, sắp theo sort, tên
}

// MenuProduct là một món trong menu của quán với các loại (lạnh trước nóng), giá đã áp giá riêng của menu.
type MenuProduct struct {
	products.Product
	Variants []products.Variant
	// Topping khách chọn được cho món: đang bật, chưa lưu trữ, theo thứ tự topping.
	Toppings []toppings.Topping
}

// LoadQR trả lỗi 404 khi token không tồn tại; caller tự quyết xử lý QR đã thu hồi.
func LoadQR(ctx context.Context, tx *gorm.DB, token string) (qrcodes.QRCode, error) {
	var qr qrcodes.QRCode
	err := tx.WithContext(ctx).First(&qr, "token = ?", token).Error
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return qr, ErrQRNotFound
	}
	return qr, err
}

// LoadTable dùng chung cho GET menu và POST đơn (orders gọi trong transaction của nó).
func LoadTable(ctx context.Context, tx *gorm.DB, qr qrcodes.QRCode) (Table, error) {
	t := Table{QR: qr}
	tx = tx.WithContext(ctx)
	if err := tx.First(&t.Partner, "id = ?", qr.PartnerID).Error; err != nil {
		return t, err
	}
	st, err := settings.Load(ctx, tx)
	if err != nil {
		return t, err
	}
	t.Settings = st
	ps, err := VisibleProducts(ctx, tx, qr.PartnerID)
	if err != nil {
		return t, err
	}
	t.Products = ps
	return t, nil
}

// VisibleProducts trả món trong menu của quán có ít nhất một loại; món đã lưu trữ không bao giờ hiện. Giá mỗi loại là giá riêng của menu
// cho loại đó nếu có, không thì giá gốc của loại. Mỗi món kèm các topping đang bật gắn với nó. Ba câu truy vấn, không N+1.
func VisibleProducts(ctx context.Context, tx *gorm.DB, partnerID uuid.UUID) ([]MenuProduct, error) {
	tx = tx.WithContext(ctx)
	var ps []products.Product
	err := tx.Table("products AS p").Select("p.*").
		Joins("JOIN menu_items mi ON mi.product_id = p.id").
		Joins("JOIN partners pa ON pa.menu_id = mi.menu_id").
		Where("pa.id = ? AND p.archived_at IS NULL", partnerID).
		Order("p.sort, p.name").Scan(&ps).Error
	if err != nil {
		return nil, err
	}
	var vs []products.Variant
	err = tx.Table("product_variants AS v").
		Select(`v.product_id, v.temperature, v.volume_ml, v.available, v.has_ice, v.created_at, v.updated_at,
			COALESCE(CASE v.temperature WHEN 'cold' THEN mi.cold_price WHEN 'hot' THEN mi.hot_price ELSE mi.price END, v.price) AS price`).
		Joins("JOIN menu_items mi ON mi.product_id = v.product_id").
		Joins("JOIN partners pa ON pa.menu_id = mi.menu_id").
		Where("pa.id = ?", partnerID).
		Order("v.product_id, v.temperature").Scan(&vs).Error
	if err != nil {
		return nil, err
	}
	byProduct := map[uuid.UUID][]products.Variant{}
	for _, v := range vs {
		byProduct[v.ProductID] = append(byProduct[v.ProductID], v)
	}
	out := make([]MenuProduct, 0, len(ps))
	ids := make([]uuid.UUID, 0, len(ps))
	for _, p := range ps {
		if variants := byProduct[p.ID]; len(variants) > 0 {
			out = append(out, MenuProduct{Product: p, Variants: variants})
			ids = append(ids, p.ID)
		}
	}
	if len(out) == 0 {
		return out, nil
	}
	tops, err := activeToppings(tx, ids)
	if err != nil {
		return nil, err
	}
	for i := range out {
		out[i].Toppings = tops[out[i].ID]
	}
	return out, nil
}

type toppingLink struct {
	ProductID uuid.UUID
	toppings.Topping
}

// activeToppings trả topping khách chọn được của từng món: đang bật, chưa lưu trữ, theo thứ tự topping.
func activeToppings(tx *gorm.DB, productIDs []uuid.UUID) (map[uuid.UUID][]toppings.Topping, error) {
	var links []toppingLink
	err := tx.Table("product_toppings AS pt").Select("pt.product_id, t.*").
		Joins("JOIN toppings t ON t.id = pt.topping_id").
		Where("pt.product_id IN ? AND t.active AND t.archived_at IS NULL", productIDs).
		Order("t.sort, lower(t.name), t.id").Scan(&links).Error
	if err != nil {
		return nil, err
	}
	out := map[uuid.UUID][]toppings.Topping{}
	for _, l := range links {
		out[l.ProductID] = append(out[l.ProductID], l.Topping)
	}
	return out, nil
}

type categoryLink struct {
	ProductID  uuid.UUID
	CategoryID uuid.UUID
	Name       string
}

// categoryLinks trả các cặp món–danh mục của các món cho trước, sắp theo thứ tự danh mục.
func categoryLinks(ctx context.Context, tx *gorm.DB, productIDs []uuid.UUID) ([]categoryLink, error) {
	var out []categoryLink
	err := tx.WithContext(ctx).Raw(`SELECT pc.product_id, c.id AS category_id, c.name
		FROM product_categories pc
		JOIN categories c ON c.id = pc.category_id
		WHERE pc.product_id IN ?
		ORDER BY c.sort, lower(c.name), c.id`, productIDs).Scan(&out).Error
	return out, err
}

// CategoryIDsOf trả danh mục của từng món; món không có danh mục không có khoá.
func CategoryIDsOf(ctx context.Context, tx *gorm.DB, productIDs []uuid.UUID) (map[uuid.UUID][]uuid.UUID, error) {
	out := map[uuid.UUID][]uuid.UUID{}
	if len(productIDs) == 0 {
		return out, nil
	}
	links, err := categoryLinks(ctx, tx, productIDs)
	if err != nil {
		return nil, err
	}
	for _, l := range links {
		out[l.ProductID] = append(out[l.ProductID], l.CategoryID)
	}
	return out, nil
}

type myOrder struct {
	ID     uuid.UUID `json:"id"`
	Code   string    `json:"code"`
	Status string    `json:"status"`
}

// myOrders: đơn của thiết bị này tại bàn này trong ngày (theo APP_TZ), để quét lại thấy lối vào đơn đang chạy.
func myOrders(ctx context.Context, tx *gorm.DB, token, clientID string, since time.Time) ([]myOrder, error) {
	out := []myOrder{}
	err := tx.WithContext(ctx).Table("orders").Select("id, code, status").
		Where("qr_token = ? AND client_id = ? AND created_at >= ?", token, clientID, since).
		Order("created_at DESC").Limit(5).Scan(&out).Error
	return out, err
}

func recordPageView(ctx context.Context, tx *gorm.DB, token, clientID string, day, now time.Time) error {
	return tx.WithContext(ctx).Exec(`INSERT INTO page_views (qr_token, day, client_id, first_seen_at)
		VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING`, token, day.Format(time.DateOnly), clientID, now).Error
}
