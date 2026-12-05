package categories

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"

	"sidecup/api/internal/platform/apperr"
	"sidecup/api/internal/platform/db"
)

// MenuBroadcaster: danh mục đổi thì mọi trang menu đang mở cần vẽ lại thanh danh mục.
type MenuBroadcaster interface {
	BroadcastAll(ctx context.Context)
}

const maxNameLen = 50

var (
	ErrNotFound = apperr.NotFound("CATEGORY_NOT_FOUND", "Không tìm thấy danh mục")
	errNameDup  = apperr.Field("name", "Đã có danh mục tên này")
)

type Service struct {
	db   *gorm.DB
	repo *Repository
	menu MenuBroadcaster
}

func NewService(gdb *gorm.DB, menu MenuBroadcaster) *Service {
	return &Service{db: gdb, repo: NewRepository(gdb), menu: menu}
}

func (s *Service) List(ctx context.Context) ([]View, error) { return s.repo.List(ctx) }

func (s *Service) Create(ctx context.Context, req UpsertReq) (View, error) {
	name, err := normalizeName(req.Name)
	if err != nil {
		return View{}, err
	}
	var out View
	err = db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		c := Category{Name: name, Sort: req.Sort}
		if err := tx.WithContext(ctx).Create(&c).Error; err != nil {
			return err
		}
		var err error
		out, err = s.repo.View(ctx, tx, c.ID)
		return err
	})
	if err != nil {
		return View{}, mapNameErr(err)
	}
	s.menu.BroadcastAll(ctx)
	return out, nil
}

func (s *Service) Update(ctx context.Context, id uuid.UUID, req UpsertReq) (View, error) {
	name, err := normalizeName(req.Name)
	if err != nil {
		return View{}, err
	}
	var out View
	err = db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		res := tx.WithContext(ctx).Model(&Category{}).Where("id = ?", id).
			Updates(map[string]any{"name": name, "sort": req.Sort})
		if res.Error != nil {
			return res.Error
		}
		if res.RowsAffected == 0 {
			return ErrNotFound
		}
		var err error
		out, err = s.repo.View(ctx, tx, id)
		return err
	})
	if err != nil {
		return View{}, mapNameErr(err)
	}
	s.menu.BroadcastAll(ctx)
	return out, nil
}

// Delete xoá danh mục; liên kết món tự mất (ON DELETE CASCADE), món vẫn còn.
func (s *Service) Delete(ctx context.Context, id uuid.UUID) error {
	res := s.db.WithContext(ctx).Delete(&Category{}, "id = ?", id)
	if res.Error != nil {
		return res.Error
	}
	if res.RowsAffected == 0 {
		return ErrNotFound
	}
	s.menu.BroadcastAll(ctx)
	return nil
}

func normalizeName(raw string) (string, error) {
	name := strings.TrimSpace(raw)
	if name == "" {
		return "", apperr.Field("name", "Không được để trống")
	}
	if utf8.RuneCountInString(name) > maxNameLen {
		return "", apperr.Field("name", "Tối đa 50 ký tự")
	}
	return name, nil
}

// mapNameErr đổi lỗi trùng tên từ unique index thành lỗi theo trường, để hai lần lưu song song cùng một câu báo.
func mapNameErr(err error) error {
	var pgErr *pgconn.PgError
	if errors.As(err, &pgErr) && pgErr.Code == "23505" && pgErr.ConstraintName == "categories_name_lower_key" {
		return errNameDup
	}
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return ErrNotFound
	}
	return err
}
