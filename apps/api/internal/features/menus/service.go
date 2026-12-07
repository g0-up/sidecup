package menus

import (
	"context"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"

	"sidecup/api/internal/platform/apperr"
	"sidecup/api/internal/platform/db"
)

// MenuBroadcaster: menu đổi thì trang khách của các quán dùng menu đó cần biết.
type MenuBroadcaster interface {
	BroadcastAll(ctx context.Context)
}

// maxPrice cùng giới hạn với giá món trong danh mục.
const maxPrice = 10_000_000

var (
	ErrNotFound = apperr.NotFound("MENU_NOT_FOUND", "Không tìm thấy menu")
	errInUse    = apperr.Conflict("MENU_IN_USE", "Menu đang được quán dùng, đổi menu cho quán trước")
	errNameDup  = apperr.Field("name", "Đã có menu tên này")
)

type Service struct {
	db   *gorm.DB
	repo *Repository
	menu MenuBroadcaster
}

func NewService(gdb *gorm.DB, menu MenuBroadcaster) *Service {
	return &Service{db: gdb, repo: NewRepository(gdb), menu: menu}
}

func (s *Service) List(ctx context.Context) ([]Summary, error) { return s.repo.List(ctx) }

func (s *Service) Get(ctx context.Context, id uuid.UUID) (Detail, error) {
	var out Detail
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		m, err := s.get(ctx, tx, id, "")
		if err != nil {
			return err
		}
		out, err = s.detail(ctx, tx, m)
		return err
	})
	return out, err
}

func (s *Service) Create(ctx context.Context, req UpsertReq) (Detail, error) {
	name, items, err := normalize(req)
	if err != nil {
		return Detail{}, err
	}
	var out Detail
	err = db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		if err := s.checkProducts(ctx, tx, items); err != nil {
			return err
		}
		m := Menu{Name: name}
		if err := tx.WithContext(ctx).Create(&m).Error; err != nil {
			return err
		}
		if err := s.repo.ReplaceItems(ctx, tx, m.ID, withMenu(items, m.ID)); err != nil {
			return err
		}
		out, err = s.detail(ctx, tx, m)
		return err
	})
	if err != nil {
		return Detail{}, mapNameErr(err)
	}
	return out, nil
}

func (s *Service) Update(ctx context.Context, id uuid.UUID, req UpsertReq) (Detail, error) {
	name, items, err := normalize(req)
	if err != nil {
		return Detail{}, err
	}
	var out Detail
	err = db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		m, err := s.get(ctx, tx, id, "UPDATE")
		if err != nil {
			return err
		}
		if err := s.checkProducts(ctx, tx, items); err != nil {
			return err
		}
		m.Name = name
		if err := tx.WithContext(ctx).Model(&m).Update("name", name).Error; err != nil {
			return err
		}
		if err := s.repo.ReplaceItems(ctx, tx, m.ID, withMenu(items, m.ID)); err != nil {
			return err
		}
		out, err = s.detail(ctx, tx, m)
		return err
	})
	if err != nil {
		return Detail{}, mapNameErr(err)
	}
	s.menu.BroadcastAll(ctx)
	return out, nil
}

// Delete chỉ xoá menu không quán nào dùng; khoá dòng menu để không lọt việc gán quán chạy song song.
func (s *Service) Delete(ctx context.Context, id uuid.UUID) error {
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		if _, err := s.get(ctx, tx, id, "UPDATE"); err != nil {
			return err
		}
		used, err := s.repo.InUse(ctx, tx, id)
		if err != nil {
			return err
		}
		if used {
			return errInUse
		}
		return tx.WithContext(ctx).Delete(&Menu{}, "id = ?", id).Error
	})
	// Khoá ngoại partners.menu_id là chốt chặn cuối.
	if isPgError(err, "23503", "") {
		return errInUse
	}
	return err
}

// Duplicate tạo menu mới cùng món và giá riêng (cả hai loại) với menu nguồn; không quán nào được gán vào bản sao.
func (s *Service) Duplicate(ctx context.Context, id uuid.UUID, req DuplicateReq) (Detail, error) {
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return Detail{}, apperr.Field("name", "Không được để trống")
	}
	var out Detail
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		// Khoá nguồn: menu đang bị xoá thì chờ rồi báo 404, không tạo bản sao rỗng.
		if _, err := s.get(ctx, tx, id, "SHARE"); err != nil {
			return err
		}
		m := Menu{Name: name}
		if err := tx.WithContext(ctx).Create(&m).Error; err != nil {
			return err
		}
		if err := s.repo.CopyItems(ctx, tx, id, m.ID); err != nil {
			return err
		}
		var err error
		out, err = s.detail(ctx, tx, m)
		return err
	})
	if err != nil {
		return Detail{}, mapNameErr(err)
	}
	return out, nil
}

func (s *Service) get(ctx context.Context, tx *gorm.DB, id uuid.UUID, lock string) (Menu, error) {
	m, err := s.repo.Get(ctx, tx, id, lock)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return m, ErrNotFound
	}
	return m, err
}

func (s *Service) detail(ctx context.Context, tx *gorm.DB, m Menu) (Detail, error) {
	items, err := s.repo.Items(ctx, tx, m.ID)
	if err != nil {
		return Detail{}, err
	}
	ps, err := s.repo.Partners(ctx, tx, m.ID)
	if err != nil {
		return Detail{}, err
	}
	return Detail{ID: m.ID, Name: m.Name, Items: items, Partners: ps, CreatedAt: m.CreatedAt, UpdatedAt: m.UpdatedAt}, nil
}

func (s *Service) checkProducts(ctx context.Context, tx *gorm.DB, items []Item) error {
	if len(items) == 0 {
		return nil
	}
	ids := make([]uuid.UUID, len(items))
	for i, it := range items {
		ids[i] = it.ProductID
	}
	n, err := s.repo.CountProducts(ctx, tx, ids)
	if err != nil {
		return err
	}
	if n != int64(len(ids)) {
		return apperr.Field("items", "Có món không tồn tại")
	}
	return nil
}

// normalize cắt khoảng trắng tên, kiểm giá và bỏ món trùng (giữ dòng sau cùng, giữ thứ tự xuất hiện đầu).
func normalize(req UpsertReq) (string, []Item, error) {
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return "", nil, apperr.Field("name", "Không được để trống")
	}
	idx := map[uuid.UUID]int{}
	items := make([]Item, 0, len(req.Items))
	for _, it := range req.Items {
		if !validPrice(it.ColdPrice) || !validPrice(it.HotPrice) {
			return "", nil, apperr.Field("items", "Giá phải từ 0 đến 10.000.000")
		}
		item := Item{ProductID: it.ProductID, ColdPrice: it.ColdPrice, HotPrice: it.HotPrice}
		if i, ok := idx[it.ProductID]; ok {
			items[i] = item
			continue
		}
		idx[it.ProductID] = len(items)
		items = append(items, item)
	}
	return name, items, nil
}

func validPrice(p *int64) bool { return p == nil || (*p >= 0 && *p <= maxPrice) }

func withMenu(items []Item, menuID uuid.UUID) []Item {
	for i := range items {
		items[i].MenuID = menuID
	}
	return items
}

// mapNameErr đổi lỗi trùng tên từ unique index thành lỗi theo trường, để hai lần lưu song song cùng một câu báo.
func mapNameErr(err error) error {
	if isPgError(err, "23505", "menus_name_lower_key") {
		return errNameDup
	}
	return err
}

func isPgError(err error, code, constraint string) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == code && (constraint == "" || pgErr.ConstraintName == constraint)
}
