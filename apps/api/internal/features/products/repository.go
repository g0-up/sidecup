package products

import (
	"context"
	"slices"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

type menuRow struct {
	ProductID uuid.UUID
	MenuID    uuid.UUID
}

// menusByProduct trả map món → các menu có món đó; ids rỗng nghĩa là mọi món.
func menusByProduct(ctx context.Context, tx *gorm.DB, ids ...uuid.UUID) (map[uuid.UUID][]uuid.UUID, error) {
	var rows []menuRow
	q := tx.WithContext(ctx).Table("menu_items AS mi").Select("mi.product_id, mi.menu_id").
		Joins("JOIN menus m ON m.id = mi.menu_id").Order("mi.product_id, lower(m.name)")
	if len(ids) > 0 {
		q = q.Where("mi.product_id IN ?", ids)
	}
	if err := q.Scan(&rows).Error; err != nil {
		return nil, err
	}
	out := map[uuid.UUID][]uuid.UUID{}
	for _, r := range rows {
		out[r.ProductID] = append(out[r.ProductID], r.MenuID)
	}
	return out, nil
}

// syncMenus đặt món vào đúng các menu cho trước: thêm menu thiếu (không giá riêng), bỏ menu không còn,
// menu giữ lại giữ nguyên giá riêng. Menu nào đổi món thì đổi updated_at, để trang sửa menu đang mở
// dựng lại từ dữ liệu mới thay vì lưu đè bằng danh sách món cũ.
func syncMenus(ctx context.Context, tx *gorm.DB, productID uuid.UUID, menuIDs []uuid.UUID) error {
	tx = tx.WithContext(ctx)
	// Khoá trước mọi menu có thể đổi, theo thứ tự id, như lưu menu (khoá menu rồi mới đụng menu_items):
	// không có thứ tự khoá ngược nhau nên không deadlock.
	// uuid.Nil giữ cho "IN ?" không rỗng khi món bị bỏ khỏi mọi menu.
	withNil := append(slices.Clone(menuIDs), uuid.Nil)
	var locked []uuid.UUID
	if err := tx.Raw(`SELECT id FROM menus
		WHERE id IN (SELECT menu_id FROM menu_items WHERE product_id = ?) OR id IN ?
		ORDER BY id FOR NO KEY UPDATE`, productID, withNil).Scan(&locked).Error; err != nil {
		return err
	}
	var removed, added []uuid.UUID
	if err := tx.Raw(`DELETE FROM menu_items WHERE product_id = ? AND menu_id NOT IN ? RETURNING menu_id`,
		productID, withNil).Scan(&removed).Error; err != nil {
		return err
	}
	if len(menuIDs) > 0 {
		if err := tx.Raw(`INSERT INTO menu_items (menu_id, product_id)
			SELECT id, ? FROM menus WHERE id IN ? ON CONFLICT DO NOTHING RETURNING menu_id`,
			productID, menuIDs).Scan(&added).Error; err != nil {
			return err
		}
	}
	changed := append(removed, added...)
	if len(changed) == 0 {
		return nil
	}
	return tx.Exec(`UPDATE menus SET updated_at = now() WHERE id IN ?`, changed).Error
}

// lockMenus đếm các menu còn tồn tại trong ids và khoá chúng (FOR KEY SHARE) tới hết transaction:
// menu đang bị xoá thì chờ lệnh xoá xong rồi không đếm, thay vì để khoá ngoại báo lỗi 500.
func lockMenus(ctx context.Context, tx *gorm.DB, ids []uuid.UUID) (int64, error) {
	var found []uuid.UUID
	err := tx.WithContext(ctx).Raw(`SELECT id FROM menus WHERE id IN ? FOR KEY SHARE`, ids).Scan(&found).Error
	return int64(len(found)), err
}

type categoryRow struct {
	ProductID  uuid.UUID
	CategoryID uuid.UUID
}

// categoriesByProduct trả map món → các danh mục của món, theo thứ tự danh mục; ids rỗng nghĩa là mọi món.
func categoriesByProduct(ctx context.Context, tx *gorm.DB, ids ...uuid.UUID) (map[uuid.UUID][]uuid.UUID, error) {
	var rows []categoryRow
	q := tx.WithContext(ctx).Table("product_categories AS pc").Select("pc.product_id, pc.category_id").
		Joins("JOIN categories c ON c.id = pc.category_id").Order("pc.product_id, c.sort, lower(c.name)")
	if len(ids) > 0 {
		q = q.Where("pc.product_id IN ?", ids)
	}
	if err := q.Scan(&rows).Error; err != nil {
		return nil, err
	}
	out := map[uuid.UUID][]uuid.UUID{}
	for _, r := range rows {
		out[r.ProductID] = append(out[r.ProductID], r.CategoryID)
	}
	return out, nil
}

// syncCategories đặt món vào đúng các danh mục cho trước: bỏ liên kết không còn, thêm liên kết thiếu.
func syncCategories(ctx context.Context, tx *gorm.DB, productID uuid.UUID, categoryIDs []uuid.UUID) error {
	tx = tx.WithContext(ctx)
	// uuid.Nil giữ cho "NOT IN ?" không rỗng khi món bị bỏ khỏi mọi danh mục.
	withNil := append(slices.Clone(categoryIDs), uuid.Nil)
	if err := tx.Exec(`DELETE FROM product_categories WHERE product_id = ? AND category_id NOT IN ?`,
		productID, withNil).Error; err != nil {
		return err
	}
	if len(categoryIDs) == 0 {
		return nil
	}
	return tx.Exec(`INSERT INTO product_categories (product_id, category_id)
		SELECT ?, id FROM categories WHERE id IN ? ON CONFLICT DO NOTHING`, productID, categoryIDs).Error
}

// lockCategories đếm các danh mục còn tồn tại trong ids và khoá chúng (FOR KEY SHARE) tới hết transaction,
// như lockMenus: danh mục đang bị xoá thì chờ xoá xong rồi không đếm, thay vì để khoá ngoại báo lỗi 500.
func lockCategories(ctx context.Context, tx *gorm.DB, ids []uuid.UUID) (int64, error) {
	var found []uuid.UUID
	err := tx.WithContext(ctx).Raw(`SELECT id FROM categories WHERE id IN ? FOR KEY SHARE`, ids).Scan(&found).Error
	return int64(len(found)), err
}

type toppingRow struct {
	ProductID uuid.UUID
	ToppingID uuid.UUID
}

// toppingsByProduct trả map món → các topping chưa lưu trữ gắn với món, theo thứ tự topping; ids rỗng nghĩa là
// mọi món. SQL thô trên bảng của package toppings: products không import package đó.
func toppingsByProduct(ctx context.Context, tx *gorm.DB, ids ...uuid.UUID) (map[uuid.UUID][]uuid.UUID, error) {
	var rows []toppingRow
	q := tx.WithContext(ctx).Table("product_toppings AS pt").Select("pt.product_id, pt.topping_id").
		Joins("JOIN toppings t ON t.id = pt.topping_id AND t.archived_at IS NULL").
		Order("pt.product_id, t.sort, lower(t.name), t.id")
	if len(ids) > 0 {
		q = q.Where("pt.product_id IN ?", ids)
	}
	if err := q.Scan(&rows).Error; err != nil {
		return nil, err
	}
	out := map[uuid.UUID][]uuid.UUID{}
	for _, r := range rows {
		out[r.ProductID] = append(out[r.ProductID], r.ToppingID)
	}
	return out, nil
}

// syncToppings đặt đúng các topping cho trước vào món: bỏ liên kết không còn, thêm liên kết thiếu.
func syncToppings(ctx context.Context, tx *gorm.DB, productID uuid.UUID, toppingIDs []uuid.UUID) error {
	tx = tx.WithContext(ctx)
	// uuid.Nil giữ cho "NOT IN ?" không rỗng khi món bị bỏ hết topping.
	withNil := append(slices.Clone(toppingIDs), uuid.Nil)
	if err := tx.Exec(`DELETE FROM product_toppings WHERE product_id = ? AND topping_id NOT IN ?`,
		productID, withNil).Error; err != nil {
		return err
	}
	if len(toppingIDs) == 0 {
		return nil
	}
	return tx.Exec(`INSERT INTO product_toppings (product_id, topping_id)
		SELECT ?, id FROM toppings WHERE id IN ? AND archived_at IS NULL ON CONFLICT DO NOTHING`, productID, toppingIDs).Error
}

// lockToppings đếm các topping chưa lưu trữ trong ids và khoá chúng (FOR KEY SHARE) tới hết transaction,
// như lockCategories: topping đang bị lưu trữ thì chờ xong rồi không đếm, nên không gắn được topping đã lưu trữ.
func lockToppings(ctx context.Context, tx *gorm.DB, ids []uuid.UUID) (int64, error) {
	var found []uuid.UUID
	err := tx.WithContext(ctx).Raw(`SELECT id FROM toppings WHERE id IN ? AND archived_at IS NULL FOR KEY SHARE`, ids).
		Scan(&found).Error
	return int64(len(found)), err
}

// variantsByProduct trả map món → các loại của món theo thứ tự cold, hot, none; ids rỗng nghĩa là mọi món.
func variantsByProduct(ctx context.Context, tx *gorm.DB, ids ...uuid.UUID) (map[uuid.UUID][]Variant, error) {
	var rows []Variant
	q := tx.WithContext(ctx).Order("product_id, temperature")
	if len(ids) > 0 {
		q = q.Where("product_id IN ?", ids)
	}
	if err := q.Find(&rows).Error; err != nil {
		return nil, err
	}
	out := map[uuid.UUID][]Variant{}
	for _, v := range rows {
		out[v.ProductID] = append(out[v.ProductID], v)
	}
	return out, nil
}

// upsertVariant thêm hoặc sửa một loại; available nil giữ nguyên (loại mới thì đang bán).
// Trả created = true khi loại vừa được tạo.
func upsertVariant(ctx context.Context, tx *gorm.DB, v Variant, available *bool) (bool, error) {
	var created bool
	err := tx.WithContext(ctx).Raw(`INSERT INTO product_variants (product_id, temperature, volume_ml, price, available, has_ice)
		VALUES (?, ?, ?, ?, COALESCE(?, true), ?)
		ON CONFLICT (product_id, temperature) DO UPDATE SET
			volume_ml = EXCLUDED.volume_ml, price = EXCLUDED.price, has_ice = EXCLUDED.has_ice,
			available = COALESCE(?, product_variants.available), updated_at = now()
		RETURNING xmax = 0`, v.ProductID, v.Temperature, v.VolumeML, v.Price, available, v.HasIce, available).
		Row().Scan(&created)
	return created, err
}

// clearMenuPrices bỏ giá riêng của một loại ở mọi menu có món, để loại thêm lại sau bắt đầu từ giá gốc.
// Khoá menu theo thứ tự id như syncMenus; menu nào đổi giá thì đổi updated_at để trang sửa menu đang mở
// dựng lại thay vì lưu đè giá cũ.
func clearMenuPrices(ctx context.Context, tx *gorm.DB, productID uuid.UUID, temperature string) error {
	tx = tx.WithContext(ctx)
	col := MenuPriceColumn(temperature)
	var locked []uuid.UUID
	if err := tx.Raw(`SELECT id FROM menus WHERE id IN (SELECT menu_id FROM menu_items WHERE product_id = ? AND `+col+` IS NOT NULL)
		ORDER BY id FOR NO KEY UPDATE`, productID).Scan(&locked).Error; err != nil {
		return err
	}
	if len(locked) == 0 {
		return nil
	}
	var changed []uuid.UUID
	if err := tx.Raw(`UPDATE menu_items SET `+col+` = NULL WHERE product_id = ? AND menu_id IN ? AND `+col+` IS NOT NULL
		RETURNING menu_id`, productID, locked).Scan(&changed).Error; err != nil {
		return err
	}
	if len(changed) == 0 {
		return nil
	}
	return tx.Exec(`UPDATE menus SET updated_at = now() WHERE id IN ?`, changed).Error
}
