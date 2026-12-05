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

type pairRow struct {
	ID          uuid.UUID
	GroupID     *uuid.UUID
	Temperature string
}

// lockPairRows khoá (FOR UPDATE) các món ids cùng món đang ghép với selfID, theo thứ tự id:
// hai tab ghép chéo các món này thì khoá theo cùng một thứ tự, không deadlock.
func lockPairRows(ctx context.Context, tx *gorm.DB, selfID uuid.UUID, ids []uuid.UUID) (map[uuid.UUID]pairRow, error) {
	var rows []pairRow
	err := tx.WithContext(ctx).Raw(`SELECT id, group_id, temperature FROM products
		WHERE id IN ? OR (group_id IS NOT NULL AND group_id = (SELECT group_id FROM products WHERE id = ?))
		ORDER BY id FOR UPDATE`, ids, selfID).Scan(&rows).Error
	if err != nil {
		return nil, err
	}
	out := make(map[uuid.UUID]pairRow, len(rows))
	for _, r := range rows {
		out[r.ID] = r
	}
	return out, nil
}

// clearGroup bỏ ghép mọi món trong nhóm (cả hai món của cặp).
func clearGroup(ctx context.Context, tx *gorm.DB, group uuid.UUID) error {
	return tx.WithContext(ctx).Exec(`UPDATE products SET group_id = NULL, updated_at = now() WHERE group_id = ?`, group).Error
}

// setGroup ghép các món ids vào một nhóm. Raw SQL nên tự đặt updated_at (autoUpdateTime chỉ chạy với GORM model).
func setGroup(ctx context.Context, tx *gorm.DB, group uuid.UUID, ids []uuid.UUID) error {
	return tx.WithContext(ctx).Exec(`UPDATE products SET group_id = ?, updated_at = now() WHERE id IN ?`, group, ids).Error
}

// partnerOf trả món còn lại trong nhóm của món id; nil khi nhóm không còn món nào khác.
func partnerOf(ctx context.Context, tx *gorm.DB, group, id uuid.UUID) (*uuid.UUID, error) {
	var ids []uuid.UUID
	err := tx.WithContext(ctx).Raw(`SELECT id FROM products WHERE group_id = ? AND id <> ? LIMIT 1`, group, id).
		Scan(&ids).Error
	if err != nil || len(ids) == 0 {
		return nil, err
	}
	return &ids[0], nil
}
