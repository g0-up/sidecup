package campaigns

import (
	"context"
	"encoding/json"
	"errors"
	"strings"
	"time"
	"unicode/utf8"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"sidecup/api/internal/features/campaigns/promo"
	"sidecup/api/internal/platform/apperr"
	"sidecup/api/internal/platform/clock"
	"sidecup/api/internal/platform/db"
)

const (
	maxNameLen        = 80
	maxDescriptionLen = 300
)

// MenuBroadcaster: ưu đãi đổi thì trang menu của các quán bị ảnh hưởng cần tải lại.
type MenuBroadcaster interface {
	BroadcastPartner(ctx context.Context, partnerID uuid.UUID)
}

var ErrNotFound = apperr.NotFound("CAMPAIGN_NOT_FOUND", "Không tìm thấy ưu đãi")

type Service struct {
	db    *gorm.DB
	clock clock.Clock
	menu  MenuBroadcaster
}

func NewService(gdb *gorm.DB, clk clock.Clock, menu MenuBroadcaster) *Service {
	return &Service{db: gdb, clock: clk, menu: menu}
}

func (s *Service) Kinds() []KindView {
	kinds := promo.RuleKinds()
	out := make([]KindView, 0, len(kinds))
	for _, k := range kinds {
		v, _ := promo.CurrentVersion(k)
		out = append(out, KindView{Kind: k, Version: v})
	}
	return out
}

func (s *Service) List(ctx context.Context) ([]View, error) {
	cs, err := List(ctx, s.db)
	if err != nil {
		return nil, err
	}
	return s.views(ctx, s.db, cs...)
}

func (s *Service) Get(ctx context.Context, id uuid.UUID) (View, error) {
	c, err := s.get(ctx, s.db, id)
	if err != nil {
		return View{}, err
	}
	vs, err := s.views(ctx, s.db, *c)
	if err != nil {
		return View{}, err
	}
	return vs[0], nil
}

func (s *Service) Create(ctx context.Context, req UpsertReq) (View, error) {
	var c *Campaign
	var partnerIDs []uuid.UUID
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		var err error
		if c, partnerIDs, err = s.validate(ctx, tx, req, nil); err != nil {
			return err
		}
		if err := Insert(ctx, tx, c); err != nil {
			return err
		}
		return ReplacePartners(ctx, tx, c.ID, partnerIDs)
	})
	if err != nil {
		return View{}, err
	}
	s.broadcast(ctx, partnerIDs)
	return s.Get(ctx, c.ID)
}

// Update cập nhật dòng campaigns trước rồi mới thay quán, để đơn đang khoá chiến dịch thấy trạng thái nhất quán.
func (s *Service) Update(ctx context.Context, id uuid.UUID, req UpsertReq) (View, error) {
	var affected []uuid.UUID
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		existing, err := s.get(ctx, tx, id)
		if err != nil {
			return err
		}
		old, err := PartnerIDs(ctx, tx, id)
		if err != nil {
			return err
		}
		c, partnerIDs, err := s.validate(ctx, tx, req, existing)
		if err != nil {
			return err
		}
		c.ID = id
		if err := Update(ctx, tx, c); err != nil {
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

func (s *Service) SetActive(ctx context.Context, id uuid.UUID, active bool) (View, error) {
	if err := s.change(ctx, id, func(tx *gorm.DB) error { return SetActive(ctx, tx, id, active) }); err != nil {
		return View{}, err
	}
	return s.Get(ctx, id)
}

// Delete xoá mềm: đơn cũ vẫn trỏ tới chiến dịch và giữ snapshot.
func (s *Service) Delete(ctx context.Context, id uuid.UUID) error {
	return s.change(ctx, id, func(tx *gorm.DB) error { return SoftDelete(ctx, tx, id) })
}

// change cập nhật dòng chiến dịch rồi báo các quán đang gán.
func (s *Service) change(ctx context.Context, id uuid.UUID, fn func(tx *gorm.DB) error) error {
	var partnerIDs []uuid.UUID
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		if _, err := s.get(ctx, tx, id); err != nil {
			return err
		}
		if err := fn(tx); err != nil {
			return err
		}
		var err error
		partnerIDs, err = PartnerIDs(ctx, tx, id)
		return err
	})
	if err != nil {
		return err
	}
	s.broadcast(ctx, partnerIDs)
	return nil
}

func (s *Service) broadcast(ctx context.Context, partnerIDs []uuid.UUID) {
	if s.menu == nil {
		return
	}
	for _, p := range partnerIDs {
		s.menu.BroadcastPartner(ctx, p)
	}
}

func (s *Service) get(ctx context.Context, tx *gorm.DB, id uuid.UUID) (*Campaign, error) {
	c, err := Get(ctx, tx, id)
	if err != nil {
		return nil, err
	}
	if c == nil {
		return nil, ErrNotFound
	}
	return c, nil
}

func (s *Service) views(ctx context.Context, tx *gorm.DB, cs ...Campaign) ([]View, error) {
	ids := make([]uuid.UUID, len(cs))
	for i, c := range cs {
		ids[i] = c.ID
	}
	now, loc := s.clock.Now(), s.clock.Location()
	usage, err := UsageSummary(ctx, tx, ids, clock.TodayIn(now, loc))
	if err != nil {
		return nil, err
	}
	partnerIDs, err := partnerIDsOf(ctx, tx, ids)
	if err != nil {
		return nil, err
	}
	out := make([]View, len(cs))
	for i, c := range cs {
		limits, err := promo.DecodeLimits(json.RawMessage(c.Limits))
		if err != nil {
			return nil, err
		}
		out[i] = toView(c, partnerIDs[c.ID], usage[c.ID], status(c, usage[c.ID], limits, now, loc))
	}
	return out, nil
}

// status cho người bán, theo thứ tự: tắt, hết hạn, chưa tới giờ, hết lượt, đang chạy.
// Giới hạn đếm từ một mốc (Since khác nil) là giới hạn theo ngày, so với lượt hôm nay.
func status(c Campaign, usage UsageCount, limits []promo.Limit, now time.Time, loc *time.Location) string {
	switch {
	case !c.Active:
		return StatusOff
	case c.EndsAt != nil && !now.Before(*c.EndsAt):
		return StatusExpired
	case c.StartsAt != nil && now.Before(*c.StartsAt):
		return StatusScheduled
	}
	for _, l := range limits {
		used := usage.Total
		if l.Since(now, loc) != nil {
			used = usage.Today
		}
		if used >= l.Max() {
			return StatusExhausted
		}
	}
	return StatusRunning
}

// validate kiểm yêu cầu và trả chiến dịch sẵn sàng ghi. Config, điều kiện và giới hạn được lưu
// từ bản đã decode, không lưu JSON thô của client.
func (s *Service) validate(ctx context.Context, tx *gorm.DB, req UpsertReq, existing *Campaign) (*Campaign, []uuid.UUID, error) {
	name := strings.TrimSpace(req.Name)
	if name == "" {
		return nil, nil, apperr.Field("name", "Không được để trống")
	}
	if utf8.RuneCountInString(name) > maxNameLen {
		return nil, nil, apperr.Field("name", "Tên ưu đãi tối đa 80 ký tự")
	}
	description := strings.TrimSpace(req.Description)
	if utf8.RuneCountInString(description) > maxDescriptionLen {
		return nil, nil, apperr.Field("description", "Mô tả tối đa 300 ký tự")
	}

	version, ok := promo.CurrentVersion(req.Kind)
	if !ok {
		return nil, nil, apperr.Field("kind", "Loại ưu đãi không hỗ trợ")
	}
	if existing != nil && existing.Kind != req.Kind {
		return nil, nil, apperr.Field("kind", "Không đổi được loại ưu đãi")
	}
	rule, err := promo.DecodeRule(req.Kind, version, req.Config)
	if err != nil {
		return nil, nil, fieldError(err)
	}
	conds, err := promo.DecodeConditions(req.Conditions)
	if err != nil {
		return nil, nil, fieldError(err)
	}
	limits, err := promo.DecodeLimits(req.Limits)
	if err != nil {
		return nil, nil, fieldError(err)
	}
	if err := promo.ValidateLimits(limits); err != nil {
		return nil, nil, fieldError(err)
	}

	var schedule Schedule
	if len(req.Schedule) > 0 {
		if err := req.Schedule.Validate(); err != nil {
			return nil, nil, apperr.Field("schedule", upperFirst(err.Error()))
		}
		schedule = Schedule(req.Schedule.Normalize())
	}
	if req.StartsAt != nil && req.EndsAt != nil && !req.StartsAt.Before(*req.EndsAt) {
		return nil, nil, apperr.Field("ends_at", "Ngày kết thúc phải sau ngày bắt đầu")
	}
	partnerIDs := uniqueIDs(req.PartnerIDs)
	if len(partnerIDs) == 0 {
		return nil, nil, apperr.Field("partner_ids", "Chọn ít nhất một quán")
	}
	d := decoded{rule: rule, conds: conds, limits: limits}
	field, err := MissingRefs(ctx, tx, d.refs(), partnerIDs)
	if err != nil {
		return nil, nil, err
	}
	if field != "" {
		return nil, nil, apperr.Field(field, "Có mục không còn tồn tại")
	}

	config, err := json.Marshal(rule)
	if err != nil {
		return nil, nil, err
	}
	condsJSON, err := marshalList(conds)
	if err != nil {
		return nil, nil, err
	}
	limitsJSON, err := marshalList(limits)
	if err != nil {
		return nil, nil, err
	}
	return &Campaign{
		Name: name, Description: description, Active: req.Active, Kind: req.Kind, ConfigVersion: version,
		Config: config, Conditions: condsJSON, Limits: limitsJSON,
		StartsAt: req.StartsAt, EndsAt: req.EndsAt, Schedule: schedule,
	}, partnerIDs, nil
}

// marshalList ghi danh sách rỗng thành [] (không phải null).
func marshalList[T any](xs []T) ([]byte, error) {
	if xs == nil {
		xs = []T{}
	}
	return json.Marshal(xs)
}

// fieldError đổi lỗi theo field của promo sang lỗi 422 để web hiện dưới ô nhập.
func fieldError(err error) error {
	var pe *promo.Error
	if errors.As(err, &pe) {
		return apperr.Field(pe.Field, pe.Message)
	}
	return apperr.Field("config", "Cấu hình ưu đãi không hợp lệ")
}

func upperFirst(s string) string {
	r, n := utf8.DecodeRuneInString(s)
	if n == 0 {
		return s
	}
	return strings.ToUpper(string(r)) + s[n:]
}
