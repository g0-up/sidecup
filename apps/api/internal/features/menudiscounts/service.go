package menudiscounts

import (
	"cmp"
	"context"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"sidecup/api/internal/platform/apperr"
	"sidecup/api/internal/platform/clock"
	"sidecup/api/internal/platform/db"
)

const maxNameLen = 40

// MenuBroadcaster: đợt giảm đổi thì trang menu của các quán bị ảnh hưởng cần tải lại giá.
type MenuBroadcaster interface {
	BroadcastPartner(ctx context.Context, partnerID uuid.UUID)
}

var ErrNotFound = apperr.NotFound("MENU_DISCOUNT_NOT_FOUND", "Không tìm thấy đợt giảm giá")

type Service struct {
	db    *gorm.DB
	clock clock.Clock
	menu  MenuBroadcaster
}

func NewService(gdb *gorm.DB, clk clock.Clock, menu MenuBroadcaster) *Service {
	return &Service{db: gdb, clock: clk, menu: menu}
}

// List sắp đợt đang chạy trước, rồi sắp tới, tắt, hết hạn; trong mỗi nhóm theo giờ bắt đầu.
func (s *Service) List(ctx context.Context) ([]View, error) {
	ms, err := List(ctx, s.db)
	if err != nil {
		return nil, err
	}
	out, err := s.views(ctx, s.db, ms...)
	if err != nil {
		return nil, err
	}
	slices.SortStableFunc(out, func(a, b View) int {
		return cmp.Or(cmp.Compare(statusRank[a.Status], statusRank[b.Status]), a.StartsAt.Compare(b.StartsAt))
	})
	return out, nil
}

func (s *Service) Get(ctx context.Context, id uuid.UUID) (View, error) {
	m, err := s.get(ctx, s.db, id)
	if err != nil {
		return View{}, err
	}
	vs, err := s.views(ctx, s.db, *m)
	if err != nil {
		return View{}, err
	}
	return vs[0], nil
}

func (s *Service) Create(ctx context.Context, req UpsertReq) (View, error) {
	m, partnerIDs, err := s.validate(req)
	if err != nil {
		return View{}, err
	}
	err = db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		if err := s.checkPartners(ctx, tx, m, partnerIDs); err != nil {
			return err
		}
		if err := Insert(ctx, tx, m); err != nil {
			return err
		}
		return ReplacePartners(ctx, tx, m.ID, partnerIDs)
	})
	if err != nil {
		return View{}, err
	}
	s.broadcast(ctx, partnerIDs)
	return s.Get(ctx, m.ID)
}

func (s *Service) Update(ctx context.Context, id uuid.UUID, req UpsertReq) (View, error) {
	m, partnerIDs, err := s.validate(req)
	if err != nil {
		return View{}, err
	}
	m.ID = id
	var affected []uuid.UUID
	err = db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		if _, err := s.lock(ctx, tx, id); err != nil {
			return err
		}
		old, err := PartnerIDs(ctx, tx, id)
		if err != nil {
			return err
		}
		if err := s.checkPartners(ctx, tx, m, partnerIDs); err != nil {
			return err
		}
		if err := Update(ctx, tx, m); err != nil {
			return err
		}
		if err := ReplacePartners(ctx, tx, id, partnerIDs); err != nil {
			return err
		}
		affected = uniqueIDs(append(old, partnerIDs...))
		return nil
	})
	if err != nil {
		return View{}, err
	}
	s.broadcast(ctx, affected)
	return s.Get(ctx, id)
}

// SetActive bật lại thì kiểm trùng như khi tạo; tắt thì không cần.
func (s *Service) SetActive(ctx context.Context, id uuid.UUID, active bool) (View, error) {
	err := s.change(ctx, id, func(tx *gorm.DB, m *MenuDiscount, partnerIDs []uuid.UUID) error {
		if active && !m.Active {
			m.Active = true
			if err := s.checkPartners(ctx, tx, m, partnerIDs); err != nil {
				return err
			}
		}
		return SetActive(ctx, tx, id, active)
	})
	if err != nil {
		return View{}, err
	}
	return s.Get(ctx, id)
}

// Delete xoá mềm: đơn cũ vẫn giữ snapshot của đợt.
func (s *Service) Delete(ctx context.Context, id uuid.UUID) error {
	return s.change(ctx, id, func(tx *gorm.DB, _ *MenuDiscount, _ []uuid.UUID) error { return SoftDelete(ctx, tx, id) })
}

// change cập nhật dòng đợt rồi báo các quán đang gán.
func (s *Service) change(ctx context.Context, id uuid.UUID, fn func(tx *gorm.DB, m *MenuDiscount, partnerIDs []uuid.UUID) error) error {
	var partnerIDs []uuid.UUID
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		m, err := s.lock(ctx, tx, id)
		if err != nil {
			return err
		}
		if partnerIDs, err = PartnerIDs(ctx, tx, id); err != nil {
			return err
		}
		return fn(tx, m, partnerIDs)
	})
	if err != nil {
		return err
	}
	s.broadcast(ctx, partnerIDs)
	return nil
}

// checkPartners khoá các quán, kiểm quán còn tồn tại và, nếu đợt đang bật, kiểm không trùng giờ với đợt khác.
// Khoá theo thứ tự id nên hai lần ghi cho cùng quán chạy lần lượt mà không deadlock.
func (s *Service) checkPartners(ctx context.Context, tx *gorm.DB, m *MenuDiscount, partnerIDs []uuid.UUID) error {
	n, err := LockPartners(ctx, tx, partnerIDs)
	if err != nil {
		return err
	}
	if n != len(partnerIDs) {
		return apperr.Field("partner_ids", "Có quán không còn tồn tại")
	}
	if !m.Active {
		return nil
	}
	o, err := FindOverlap(ctx, tx, m.ID, partnerIDs, m.StartsAt, m.EndsAt)
	if err != nil || o == nil {
		return err
	}
	loc := s.clock.Location()
	const layout = "02/01 15:04"
	return apperr.Field("partner_ids", fmt.Sprintf("%s đã có đợt '%s' (%s–%s) trùng thời gian",
		o.PartnerName, o.Name, o.StartsAt.In(loc).Format(layout), o.EndsAt.In(loc).Format(layout)))
}

func (s *Service) broadcast(ctx context.Context, partnerIDs []uuid.UUID) {
	if s.menu == nil {
		return
	}
	for _, p := range partnerIDs {
		s.menu.BroadcastPartner(ctx, p)
	}
}

func (s *Service) get(ctx context.Context, tx *gorm.DB, id uuid.UUID) (*MenuDiscount, error) {
	return found(Get(ctx, tx, id))
}

func (s *Service) lock(ctx context.Context, tx *gorm.DB, id uuid.UUID) (*MenuDiscount, error) {
	return found(GetForUpdate(ctx, tx, id))
}

func found(m *MenuDiscount, err error) (*MenuDiscount, error) {
	if err != nil {
		return nil, err
	}
	if m == nil {
		return nil, ErrNotFound
	}
	return m, nil
}

func (s *Service) views(ctx context.Context, tx *gorm.DB, ms ...MenuDiscount) ([]View, error) {
	ids := make([]uuid.UUID, len(ms))
	for i, m := range ms {
		ids[i] = m.ID
	}
	partnerIDs, err := partnerIDsOf(ctx, tx, ids)
	if err != nil {
		return nil, err
	}
	now := s.clock.Now()
	out := make([]View, len(ms))
	for i, m := range ms {
		out[i] = toView(m, partnerIDs[m.ID], now)
	}
	return out, nil
}

// validate kiểm các trường không cần DB; quán và trùng giờ kiểm trong transaction.
func (s *Service) validate(req UpsertReq) (*MenuDiscount, []uuid.UUID, error) {
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return nil, nil, apperr.Field("name", "Không được để trống")
	}
	if utf8.RuneCountInString(name) > maxNameLen {
		return nil, nil, apperr.Field("name", fmt.Sprintf("Tên đợt tối đa %d ký tự", maxNameLen))
	}
	if req.Percent < 1 || req.Percent > 99 {
		return nil, nil, apperr.Field("percent", "Mức giảm từ 1% đến 99%")
	}
	if req.StartsAt == nil {
		return nil, nil, apperr.Field("starts_at", "Chọn thời gian bắt đầu")
	}
	if req.EndsAt == nil {
		return nil, nil, apperr.Field("ends_at", "Chọn thời gian kết thúc")
	}
	if !req.StartsAt.Before(*req.EndsAt) {
		return nil, nil, apperr.Field("ends_at", "Thời gian kết thúc phải sau thời gian bắt đầu")
	}
	partnerIDs := uniqueIDs(req.PartnerIDs)
	if len(partnerIDs) == 0 {
		return nil, nil, apperr.Field("partner_ids", "Chọn ít nhất một quán")
	}
	slices.SortFunc(partnerIDs, func(a, b uuid.UUID) int { return strings.Compare(a.String(), b.String()) })
	return &MenuDiscount{
		Name: name, Percent: req.Percent, StartsAt: *req.StartsAt, EndsAt: *req.EndsAt, Active: req.Active,
	}, partnerIDs, nil
}
