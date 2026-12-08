package partners

import (
	"context"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/shopspring/decimal"
	"gorm.io/gorm"

	"sidecup/api/internal/platform/apperr"
	"sidecup/api/internal/platform/db"
)

// MenuBroadcaster: giờ bán, menu, trạng thái quán đổi thì trang menu của quán đó cần biết.
type MenuBroadcaster interface {
	BroadcastPartner(ctx context.Context, partnerID uuid.UUID)
}

var ErrNotFound = apperr.NotFound("PARTNER_NOT_FOUND", "Không tìm thấy quán")

type Service struct {
	db   *gorm.DB
	repo *Repository
	menu MenuBroadcaster
}

func NewService(gdb *gorm.DB, menu MenuBroadcaster) *Service {
	return &Service{db: gdb, repo: NewRepository(gdb), menu: menu}
}

func (s *Service) List(ctx context.Context) ([]View, error) {
	ps, err := s.repo.List(ctx)
	if err != nil {
		return nil, err
	}
	return s.views(ctx, s.db, ps...)
}

func (s *Service) Get(ctx context.Context, id uuid.UUID) (View, error) {
	p, err := s.repo.Get(ctx, s.db, id)
	if errors.Is(err, gorm.ErrRecordNotFound) {
		return View{}, ErrNotFound
	}
	if err != nil {
		return View{}, err
	}
	return s.view(ctx, s.db, p)
}

func (s *Service) Create(ctx context.Context, req UpsertReq) (View, error) {
	p := Partner{Active: true}
	if err := apply(&p, req); err != nil {
		return View{}, err
	}
	var view View
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		if err := s.checkMenu(ctx, tx, p.MenuID); err != nil {
			return err
		}
		if err := s.checkSale(ctx, tx, Partner{}, p); err != nil {
			return err
		}
		if err := tx.Create(&p).Error; err != nil {
			return err
		}
		var err error
		view, err = s.view(ctx, tx, p)
		return err
	})
	if err != nil {
		return View{}, err
	}
	s.menu.BroadcastPartner(ctx, p.ID)
	return view, nil
}

func (s *Service) Update(ctx context.Context, id uuid.UUID, req UpsertReq) (View, error) {
	var view View
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		p, err := s.repo.Get(ctx, tx, id)
		if errors.Is(err, gorm.ErrRecordNotFound) {
			return ErrNotFound
		}
		if err != nil {
			return err
		}
		stored := p
		if err := apply(&p, req); err != nil {
			return err
		}
		if err := s.checkMenu(ctx, tx, p.MenuID); err != nil {
			return err
		}
		if err := s.checkSale(ctx, tx, stored, p); err != nil {
			return err
		}
		err = tx.Model(&p).Updates(map[string]any{
			"name": p.Name, "commission_rate": p.CommissionRate, "payout_period": p.PayoutPeriod,
			"open_hours": p.OpenHours, "active": p.Active, "menu_id": p.MenuID,
			"sale_id": p.SaleID, "sale_commission_rate": p.SaleCommissionRate,
		}).Error
		if err != nil {
			return err
		}
		view, err = s.view(ctx, tx, p)
		return err
	})
	if err != nil {
		return View{}, err
	}
	s.menu.BroadcastPartner(ctx, id)
	return view, nil
}

func (s *Service) checkMenu(ctx context.Context, tx *gorm.DB, id uuid.UUID) error {
	ok, err := s.repo.MenuExists(ctx, tx, id)
	if err != nil {
		return err
	}
	if !ok {
		return apperr.Field("menu_id", "Menu không tồn tại")
	}
	return nil
}

// checkSale kiểm sale của quán sau khi lưu (next) so với bản đang lưu (stored; rỗng khi tạo mới).
// Liên kết mới phải tới sale đang hoạt động và quán đang hợp tác. Giữ nguyên liên kết cũ thì luôn được,
// để sửa quán có sale đã tắt không bị chặn. Quán đang gán cho sale hoạt động thì không được ngừng hợp tác;
// bỏ sale trong cùng lần lưu thì được, sale và các quán khác của sale không bị ảnh hưởng.
func (s *Service) checkSale(ctx context.Context, tx *gorm.DB, stored, next Partner) error {
	if next.SaleID == nil {
		return nil
	}
	sale, ok, err := s.repo.LockSale(ctx, tx, *next.SaleID)
	if err != nil {
		return err
	}
	if !ok {
		return apperr.Field("sale_id", "Sale không tồn tại")
	}
	newLink := stored.SaleID == nil || *stored.SaleID != *next.SaleID
	switch {
	case newLink && !sale.Active:
		return apperr.Field("sale_id", "Sale đã tắt, chọn sale khác")
	case newLink && !next.Active:
		return apperr.Field("sale_id", "Quán đã ngừng hợp tác, không gán sale được. Bật lại quán trước.")
	case stored.Active && !next.Active && sale.Active:
		return apperr.Field("active", "Quán đang gán cho sale "+sale.Name+
			". Tắt sale hoặc bỏ chọn sale trước khi ngừng hợp tác.")
	}
	return nil
}

func (s *Service) view(ctx context.Context, tx *gorm.DB, p Partner) (View, error) {
	vs, err := s.views(ctx, tx, p)
	if err != nil {
		return View{}, err
	}
	return vs[0], nil
}

// views đổi quán sang View và điền tên, trạng thái sale bằng một truy vấn.
func (s *Service) views(ctx context.Context, tx *gorm.DB, ps ...Partner) ([]View, error) {
	var ids []uuid.UUID
	for _, p := range ps {
		if p.SaleID != nil {
			ids = append(ids, *p.SaleID)
		}
	}
	refs, err := s.repo.Sales(ctx, tx, ids)
	if err != nil {
		return nil, err
	}
	out := make([]View, len(ps))
	for i, p := range ps {
		out[i] = ToView(p)
		if p.SaleID == nil {
			continue
		}
		if ref, ok := refs[*p.SaleID]; ok {
			out[i].SaleName, out[i].SaleActive = &ref.Name, &ref.Active
		}
	}
	return out, nil
}

// apply chuẩn hoá request vào model.
func apply(p *Partner, req UpsertReq) error {
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return apperr.Field("name", "Không được để trống")
	}
	if err := req.OpenHours.Validate(); err != nil {
		return apperr.Field("open_hours", upperFirst(err.Error()))
	}
	rate := decimal.NewFromFloat(*req.CommissionRate)
	if !rate.Equal(rate.Round(4)) {
		return apperr.Field("commission_rate", "Tỷ lệ hoa hồng tối đa 4 chữ số thập phân (ví dụ 0.1500)")
	}
	if req.MenuID == uuid.Nil {
		return apperr.Field("menu_id", "Chọn menu cho quán")
	}
	switch {
	case req.SaleID != nil && req.SaleCommissionRate == nil:
		return apperr.Field("sale_commission_rate", "Nhập % cho sale")
	case req.SaleID == nil && req.SaleCommissionRate != nil:
		return apperr.Field("sale_id", "Chọn sale")
	}
	saleRate := decimal.NullDecimal{}
	if req.SaleCommissionRate != nil {
		saleRate = decimal.NewNullDecimal(decimal.NewFromFloat(*req.SaleCommissionRate))
		if !saleRate.Decimal.Equal(saleRate.Decimal.Round(4)) {
			return apperr.Field("sale_commission_rate", "Tỷ lệ hoa hồng tối đa 4 chữ số thập phân (ví dụ 0.1500)")
		}
	}

	p.Name = name
	p.CommissionRate = rate
	p.PayoutPeriod = req.PayoutPeriod
	p.OpenHours = req.OpenHours.Normalize()
	p.MenuID = req.MenuID
	p.SaleID = req.SaleID
	p.SaleCommissionRate = saleRate
	if req.Active != nil {
		p.Active = *req.Active
	}
	return nil
}

func upperFirst(s string) string {
	r := []rune(s)
	if len(r) == 0 {
		return s
	}
	return strings.ToUpper(string(r[0])) + string(r[1:])
}
