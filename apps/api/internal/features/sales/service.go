package sales

import (
	"context"
	"errors"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"sidecup/api/internal/platform/apperr"
	"sidecup/api/internal/platform/db"
)

const maxNameLen = 100

var (
	ErrNotFound = apperr.NotFound("SALE_NOT_FOUND", "Không tìm thấy sale")
	errNameDup  = apperr.Field("name", "Đã có sale tên này")
)

type Service struct {
	db   *gorm.DB
	repo *Repository
}

func NewService(gdb *gorm.DB) *Service { return &Service{db: gdb, repo: NewRepository(gdb)} }

// List: sale đang hoạt động trước, rồi theo tên; mỗi sale kèm các quán đang gán.
func (s *Service) List(ctx context.Context) ([]View, error) {
	ss, err := s.repo.List(ctx)
	if err != nil {
		return nil, err
	}
	ids := make([]uuid.UUID, len(ss))
	for i, sale := range ss {
		ids[i] = sale.ID
	}
	ps, err := s.repo.Partners(ctx, s.db, ids)
	if err != nil {
		return nil, err
	}
	out := make([]View, len(ss))
	for i, sale := range ss {
		out[i] = toView(sale, ps[sale.ID])
	}
	return out, nil
}

func (s *Service) Get(ctx context.Context, id uuid.UUID) (View, error) {
	sale, err := s.get(ctx, s.db, id)
	if err != nil {
		return View{}, err
	}
	return s.view(ctx, s.db, sale)
}

func (s *Service) Create(ctx context.Context, req UpsertReq) (View, error) {
	sale := Sale{Active: true}
	if err := apply(&sale, req); err != nil {
		return View{}, err
	}
	if err := s.db.WithContext(ctx).Create(&sale).Error; err != nil {
		return View{}, mapNameErr(err)
	}
	return toView(sale, nil), nil
}

// Update luôn cho tắt sale: quán giữ liên kết, chỉ đơn thu tiền sau đó không tính hoa hồng cho sale.
func (s *Service) Update(ctx context.Context, id uuid.UUID, req UpsertReq) (View, error) {
	var out View
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		sale, err := s.get(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := apply(&sale, req); err != nil {
			return err
		}
		err = tx.WithContext(ctx).Model(&sale).Updates(map[string]any{
			"name": sale.Name, "payout_period": sale.PayoutPeriod, "active": sale.Active,
		}).Error
		if err != nil {
			return err
		}
		out, err = s.view(ctx, tx, sale)
		return err
	})
	if err != nil {
		return View{}, mapNameErr(err)
	}
	return out, nil
}

func (s *Service) get(ctx context.Context, tx *gorm.DB, id uuid.UUID) (Sale, error) {
	sale, err := s.repo.Get(ctx, tx, id)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return sale, ErrNotFound
	}
	return sale, err
}

func (s *Service) view(ctx context.Context, tx *gorm.DB, sale Sale) (View, error) {
	ps, err := s.repo.Partners(ctx, tx, []uuid.UUID{sale.ID})
	if err != nil {
		return View{}, err
	}
	return toView(sale, ps[sale.ID]), nil
}

func apply(sale *Sale, req UpsertReq) error {
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return apperr.Field("name", "Không được để trống")
	}
	if utf8.RuneCountInString(name) > maxNameLen {
		return apperr.Field("name", "Tên sale tối đa 100 ký tự")
	}
	sale.Name = name
	sale.PayoutPeriod = req.PayoutPeriod
	if req.Active != nil {
		sale.Active = *req.Active
	}
	return nil
}

// mapNameErr đổi lỗi trùng tên từ unique index thành lỗi theo trường, để hai lần lưu song song cùng một câu báo.
func mapNameErr(err error) error {
	if db.IsPgError(err, "23505", "sales_name_lower_key") {
		return errNameDup
	}
	return err
}
