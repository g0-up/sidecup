package orders

import (
	"context"
	"errors"
	"regexp"
	"strings"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"

	"sidecup/api/internal/features/campaigns"
	"sidecup/api/internal/features/campaigns/promo"
	"sidecup/api/internal/features/menu"
	"sidecup/api/internal/features/menudiscounts"
	"sidecup/api/internal/features/notifications"
	"sidecup/api/internal/features/settings"
	"sidecup/api/internal/platform/apperr"
	"sidecup/api/internal/platform/clock"
	"sidecup/api/internal/platform/db"
	"sidecup/api/internal/platform/realtime"
)

// Outbox ghi tin chờ gửi trong cùng transaction với thay đổi đơn.
type Outbox interface {
	Enqueue(ctx context.Context, tx *gorm.DB, n notifications.Notification) error
	PurgeRecipients(ctx context.Context, tx *gorm.DB, before time.Time) (int64, error)
}

type Publisher interface {
	Publish(topic, typ string, data any)
}

// ZaloLinked báo tài khoản Zalo gửi tin cho khách có đang liên kết và còn phiên không. Nil khi Zalo chưa
// bật. Lỗi đọc trạng thái phải trả false: thà bảo khách giữ trang mở còn hơn hứa tin không tới.
type ZaloLinked func(ctx context.Context) bool

var (
	ErrOrderNotFound       = apperr.NotFound("ORDER_NOT_FOUND", "Không tìm thấy đơn")
	errNotOwner            = apperr.Forbidden("NOT_OWNER", "Bạn chỉ huỷ được đơn đặt từ máy này")
	errNotChooser          = apperr.Forbidden("NOT_OWNER", "Bạn chỉ chọn cách trả cho đơn đặt từ máy này")
	errPaymentChosen       = apperr.Conflict("PAYMENT_ALREADY_CHOSEN", "Bạn đã chọn cách trả cho đơn này rồi")
	errPaymentTooEarly     = apperr.Conflict("ORDER_NOT_ACCEPTED", "Chờ quán nhận đơn rồi chọn cách trả")
	errIdempotencyMismatch = apperr.Conflict("IDEMPOTENCY_MISMATCH", "Yêu cầu đặt đơn không hợp lệ, vui lòng tải lại trang")
	errEtaNotAllowed       = apperr.Field("eta_minutes", "Chỉ hẹn số phút khi nhận đơn")
	phoneRe                = regexp.MustCompile(`^0\d{9}$`)
)

func invalidTransition(current Status) error {
	return apperr.Conflict("INVALID_TRANSITION", "Đơn đã đổi trạng thái, vui lòng xem lại").With("current_status", current)
}

type Service struct {
	db      *gorm.DB
	clock   clock.Clock
	hub     Publisher
	outbox  Outbox
	writer  Writer
	repo    Repository
	zalo    ZaloLinked
	baseURL string
	// campaigns tính ưu đãi; đặt đơn và báo giá dùng chung để tổng hai bên không lệch.
	campaigns campaigns.Evaluator
}

func NewService(gdb *gorm.DB, clk clock.Clock, hub Publisher, outbox Outbox, zaloLinked ZaloLinked, publicBaseURL string) *Service {
	return &Service{db: gdb, clock: clk, hub: hub, outbox: outbox, zalo: zaloLinked, baseURL: publicBaseURL,
		campaigns: campaigns.Evaluator{Engine: promo.Engine{MinPayable: MinPayableWithCampaign}}}
}

// NormalizePhone bỏ khoảng trắng, dấu chấm, gạch; đổi +84/84 thành 0.
func NormalizePhone(raw string) (string, bool) {
	p := strings.NewReplacer(" ", "", ".", "", "-", "", "\t", "").Replace(strings.TrimSpace(raw))
	switch {
	case strings.HasPrefix(p, "+84"):
		p = "0" + p[3:]
	case strings.HasPrefix(p, "84") && len(p) == 11:
		p = "0" + p[2:]
	}
	return p, phoneRe.MatchString(p)
}

// Create tạo đơn idempotent. created=false nghĩa là trả lại đơn đã có cùng Idempotency-Key (200).
func (s *Service) Create(ctx context.Context, token, clientID, idemKey string, req CreateReq) (PublicView, bool, error) {
	if strings.TrimSpace(req.Phone) == "" {
		return PublicView{}, false, apperr.Field("phone", "Nhập số điện thoại để quán gọi khi mang nước tới")
	}
	p, ok := NormalizePhone(req.Phone)
	if !ok {
		return PublicView{}, false, apperr.Field("phone", "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0")
	}
	phone := &p
	if req.CampaignID != nil && req.ExpectedTotal == nil {
		return PublicView{}, false, apperr.Field("expected_total", "Thiếu tổng tiền dự kiến")
	}
	note, name, address := trimmed(req.Note), trimmed(req.Name), trimmed(req.Address)

	var (
		order   *Order
		created bool
		st      settings.Settings
	)
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		// Đọc cài đặt trong transaction: sau commit không còn bước nào lỗi được trước khi báo người bán,
		// nếu không lần gửi lại cùng Idempotency-Key chỉ nhận đơn cũ và order.created mất hẳn.
		var err error
		if st, err = settings.Load(ctx, tx); err != nil {
			return err
		}
		existing, err := s.repo.ByIdempotencyKey(ctx, tx, idemKey)
		if err != nil {
			return err
		}
		if existing != nil {
			order, err = sameClient(existing, clientID)
			return err
		}

		qr, err := menu.LoadQR(ctx, tx, token)
		if err != nil {
			return err
		}
		if !qr.Active {
			return menu.ErrQRRevokedConflict
		}
		table, err := menu.LoadTable(ctx, tx, qr)
		if err != nil {
			return err
		}
		now := s.clock.Now()
		if err := menu.OrderingGate(table.Partner, table.Settings, now, s.clock.Location()).Err(); err != nil {
			return err
		}
		md, err := menudiscounts.ActiveForPartner(ctx, tx, table.Partner.ID, now)
		if err != nil {
			return err
		}
		items, total, err := MergeLines(req.Items, catalogOf(table, md))
		if err != nil {
			return err
		}
		// Không có ưu đãi thì tổng phải trả là total; khách gửi tổng đã thấy thì so luôn, để đợt giảm vừa bắt
		// đầu hay hết giữa lúc xem giỏ và lúc đặt không tạo đơn với giá khách chưa thấy.
		if req.CampaignID == nil && req.ExpectedTotal != nil && total != *req.ExpectedTotal {
			return errCampaignUnavailable(ReasonTotalChanged, "Giá vừa thay đổi, vui lòng xem lại giỏ hàng")
		}

		o := &Order{
			QRToken: qr.Token, PartnerID: table.Partner.ID, PartnerName: table.Partner.Name, TableLabel: qr.TableLabel,
			Items: items, Note: note, Subtotal: total, Total: total, CustomerPhone: phone,
			CustomerName: name, CustomerAddress: address,
			ClientID: clientID, IdempotencyKey: idemKey, CreatedAt: now,
		}
		if o.MenuDiscountTotal = MenuDiscountOf(items); o.MenuDiscountTotal > 0 {
			o.MenuDiscountSnapshot = snapshotOfMenuDiscount(md)
		}
		if req.CampaignID != nil {
			// Khoá dòng chiến dịch trước khi đếm lượt: các đơn cùng chiến dịch xếp hàng ở đây.
			c, err := campaigns.GetForUpdate(ctx, tx, *req.CampaignID)
			if err != nil {
				return err
			}
			// Request song song cùng key có thể đã commit trong lúc chờ khoá; trả đơn đó, không tiêu thêm lượt.
			existing, err := s.repo.ByIdempotencyKey(ctx, tx, idemKey)
			if err != nil {
				return err
			}
			if existing != nil {
				order, err = sameClient(existing, clientID)
				return err
			}
			// Đếm lượt chạy trong Evaluate, sau khi đã giữ khoá.
			res, err := s.evaluateCampaign(ctx, tx, c, table.Partner.ID, items, now)
			if err != nil {
				return err
			}
			if res.Reason != "" {
				return errCampaignUnavailable(res.Reason, res.Outcome.Hint)
			}
			lines, orderDiscount, discount := applyOutcome(items, res.Outcome)
			if total-discount != *req.ExpectedTotal {
				return errCampaignUnavailable(ReasonTotalChanged, "Giá vừa thay đổi, vui lòng xem lại giỏ hàng")
			}
			snap, err := snapshotOf(c)
			if err != nil {
				return err
			}
			o.Items, o.OrderDiscount, o.DiscountTotal, o.Total = lines, orderDiscount, discount, total-discount
			o.CampaignID, o.CampaignSnapshot = &c.ID, snap
		}
		inserted, ok, err := s.writer.Insert(ctx, tx, o)
		if err != nil {
			return err
		}
		if !ok {
			// Request song song cùng key đã thắng; INSERT chờ nó commit nên SELECT lại thấy đơn.
			existing, err := s.repo.ByIdempotencyKey(ctx, tx, idemKey)
			if err != nil {
				return err
			}
			if existing == nil {
				return errors.New("idempotent insert conflicted but order not found")
			}
			order, err = sameClient(existing, clientID)
			return err
		}
		order, created = inserted, true
		if err := s.repo.InsertEvent(ctx, tx, Event{OrderID: order.ID, ToStatus: StatusSent, Actor: ActorCustomer, At: now}); err != nil {
			return err
		}
		return s.outbox.Enqueue(ctx, tx, s.notification(notifications.KindSellerNewOrder, notifications.RecipientSeller, order))
	})
	if err != nil {
		return PublicView{}, false, err
	}
	pub := s.publicView(ctx, order, st)
	if created {
		s.hub.Publish(realtime.TopicSeller, realtime.TypeOrderCreated, ToSeller(*order))
		s.hub.Publish(realtime.TopicOrder(order.ID.String()), realtime.TypeOrderUpdated, pub)
	}
	return pub, created, nil
}

// trimmed cắt khoảng trắng hai đầu của ô không bắt buộc; bỏ trống thì trả nil để đơn lưu NULL.
func trimmed(s *string) *string {
	if s == nil {
		return nil
	}
	if v := strings.TrimSpace(*s); v != "" {
		return &v
	}
	return nil
}

// catalogOf dựng bảng giá từ menu của bàn và đợt giảm toàn menu đang chạy (nil khi không có);
// đặt đơn và báo giá dùng chung. Giá loại món là giá bán, topping giữ giá.
func catalogOf(table menu.Table, md *menudiscounts.Active) Catalog {
	catalog := make(Catalog, len(table.Products))
	for _, p := range table.Products {
		var tops []PricedTopping
		for _, t := range p.Toppings {
			tops = append(tops, PricedTopping{ID: t.ID, Name: t.Name, Price: t.Price})
		}
		for _, v := range p.Variants {
			price, listPrice := md.Price(v.Price)
			catalog.Add(Priced{
				ProductID: p.ID, Name: p.Name, Temperature: v.Temperature, VolumeML: v.VolumeML, Price: price,
				ListPrice: listPrice, HasSweet: p.HasSweet, HasIce: v.HasIce, Available: v.Available, Toppings: tops,
			})
		}
	}
	return catalog
}

// menuDiscountName và menuDiscountPercent đọc snapshot giảm toàn menu của đơn; rỗng/0 khi đơn không được giảm.
func menuDiscountName(o *Order) string {
	if o.MenuDiscountSnapshot == nil {
		return ""
	}
	return o.MenuDiscountSnapshot.Name
}

func menuDiscountPercent(o *Order) int {
	if o.MenuDiscountSnapshot == nil {
		return 0
	}
	return o.MenuDiscountSnapshot.Percent
}

// campaignName là tên ưu đãi trong snapshot của đơn; rỗng khi đơn không dùng ưu đãi.
func campaignName(o *Order) string {
	if o.CampaignSnapshot == nil {
		return ""
	}
	return o.CampaignSnapshot.Name
}

func sameClient(o *Order, clientID string) (*Order, error) {
	if o.ClientID != clientID {
		return nil, errIdempotencyMismatch
	}
	return o, nil
}

func (s *Service) GetPublic(ctx context.Context, id uuid.UUID) (PublicView, error) {
	o, err := s.repo.Get(ctx, s.db, id)
	if err != nil {
		return PublicView{}, err
	}
	if o == nil {
		return PublicView{}, ErrOrderNotFound
	}
	st, err := settings.Load(ctx, s.db)
	if err != nil {
		return PublicView{}, err
	}
	return s.publicView(ctx, o, st), nil
}

// publicView là nơi duy nhất dựng view của khách, để response và tin realtime luôn giống nhau.
func (s *Service) publicView(ctx context.Context, o *Order, st settings.Settings) PublicView {
	return ToPublic(*o, st, s.notifiesZalo(ctx, o))
}

// notifiesZalo: khách chỉ nhận tin khi đã để SĐT và Zalo đang liên kết. SĐT bị xoá khi purge người nhận,
// nên đơn cũ tự thành false.
func (s *Service) notifiesZalo(ctx context.Context, o *Order) bool {
	return o.CustomerPhone != nil && *o.CustomerPhone != "" && s.zalo != nil && s.zalo(ctx)
}

func (s *Service) GetSeller(ctx context.Context, id uuid.UUID) (SellerView, error) {
	o, err := s.repo.Get(ctx, s.db, id)
	if err != nil {
		return SellerView{}, err
	}
	if o == nil {
		return SellerView{}, ErrOrderNotFound
	}
	return ToSeller(*o), nil
}

func (s *Service) List(ctx context.Context, scope string, updatedAfter *time.Time) ([]SellerView, error) {
	f := ListFilter{Scope: scope, UpdatedAfter: updatedAfter, ClosedSince: clock.TodayIn(s.clock.Now(), s.clock.Location())}
	os, err := s.repo.List(ctx, s.db, f)
	if err != nil {
		return nil, err
	}
	out := make([]SellerView, len(os))
	for i, o := range os {
		out[i] = ToSeller(o)
	}
	return out, nil
}

type HistoryQuery struct {
	From, To  string // YYYY-MM-DD theo APP_TZ, hai đầu đều bao gồm
	Status    *Status
	PartnerID *uuid.UUID
	Cursor    *Cursor
}

// History trả một trang đơn đặt (created_at) trong khoảng ngày; next là con trỏ trang sau, nil ở trang cuối.
func (s *Service) History(ctx context.Context, q HistoryQuery) ([]SellerView, *string, error) {
	r, err := clock.ParseDateRange(q.From, q.To, s.clock.Location())
	if err != nil {
		return nil, nil, err
	}
	from, to := r.Bounds()
	f := HistoryFilter{From: from, To: to, Status: q.Status, PartnerID: q.PartnerID, Before: q.Cursor}
	// Đọc dư một dòng để biết còn trang sau mà không cần COUNT.
	os, err := s.repo.History(ctx, s.db, f, historyPageSize+1)
	if err != nil {
		return nil, nil, err
	}
	var next *string
	if len(os) > historyPageSize {
		os = os[:historyPageSize]
		c := encodeCursor(os[len(os)-1])
		next = &c
	}
	out := make([]SellerView, len(os))
	for i, o := range os {
		out[i] = ToSeller(o)
	}
	return out, next, nil
}

// Cancel: khách chỉ huỷ được đơn của chính máy mình và chỉ khi còn `sent`.
func (s *Service) Cancel(ctx context.Context, id uuid.UUID, clientID string) (PublicView, error) {
	o, err := s.repo.Get(ctx, s.db, id)
	if err != nil {
		return PublicView{}, err
	}
	if o == nil {
		return PublicView{}, ErrOrderNotFound
	}
	if o.ClientID != clientID {
		return PublicView{}, errNotOwner
	}
	_, pub, err := s.transition(ctx, id, ActorCustomer, o.Status, StatusCancelled, TransitionOpts{Reason: ReasonCustomer})
	return pub, err
}

// Transition chạy một chuyển trạng thái trong transaction (UPDATE có điều kiện + event + outbox),
// rồi publish sau commit. Thua cuộc đua (0 dòng) → 409 INVALID_TRANSITION kèm trạng thái hiện tại.
func (s *Service) Transition(ctx context.Context, id uuid.UUID, actor Actor, from, to Status, opts TransitionOpts) (SellerView, error) {
	seller, _, err := s.transition(ctx, id, actor, from, to, opts)
	return seller, err
}

func (s *Service) transition(ctx context.Context, id uuid.UUID, actor Actor, from, to Status, opts TransitionOpts) (SellerView, PublicView, error) {
	if opts.EtaMinutes != 0 && to != StatusAccepted {
		return SellerView{}, PublicView{}, errEtaNotAllowed
	}
	if !CanTransition(from, to, actor) {
		return SellerView{}, PublicView{}, s.conflict(ctx, id)
	}
	switch to {
	case StatusRejected:
		if opts.Reason == "" {
			opts.Reason = ReasonRejected
		}
	case StatusFailed:
		opts.Reason = ReasonCustomerMissing
	}

	var (
		order *Order
		st    settings.Settings
	)
	err := db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		// Cài đặt đọc trong cùng transaction để tin realtime sau commit không phải truy vấn thêm hay thất bại.
		var err error
		if st, err = settings.Load(ctx, tx); err != nil {
			return err
		}
		// Người bán không hẹn số phút (bản web cũ) thì dùng số phút của cài đặt chung.
		if to == StatusAccepted && opts.EtaMinutes == 0 {
			opts.EtaMinutes = st.EtaMinutes
		}
		order, err = s.transitionTx(ctx, tx, id, actor, from, to, opts)
		return err
	})
	if errors.Is(err, ErrNotFound) {
		return SellerView{}, PublicView{}, s.conflict(ctx, id)
	}
	if err != nil {
		return SellerView{}, PublicView{}, err
	}
	return s.publishUpdated(ctx, order, st)
}

// publishUpdated báo đơn đã đổi cho bảng người bán và trang đơn của khách, sau khi đã commit.
func (s *Service) publishUpdated(ctx context.Context, o *Order, st settings.Settings) (SellerView, PublicView, error) {
	seller, pub := ToSeller(*o), s.publicView(ctx, o, st)
	s.hub.Publish(realtime.TopicSeller, realtime.TypeOrderUpdated, seller)
	s.hub.Publish(realtime.TopicOrder(o.ID.String()), realtime.TypeOrderUpdated, pub)
	return seller, pub, nil
}

// ChoosePayment ghi cách trả khách chọn trên trang đơn. Chỉ máy đã đặt đơn được chọn, chỉ một lần và
// chỉ khi quán đã nhận đơn và đơn còn mở; chọn chuyển khoản cần quán đã cài tài khoản ngân hàng. Không ghi order_events
// (bảng đó chỉ ghi chuyển trạng thái) và không gửi tin Zalo.
func (s *Service) ChoosePayment(ctx context.Context, id uuid.UUID, clientID, pref string) (PublicView, error) {
	o, err := s.repo.Get(ctx, s.db, id)
	if err != nil {
		return PublicView{}, err
	}
	if o == nil {
		return PublicView{}, ErrOrderNotFound
	}
	if o.ClientID != clientID {
		return PublicView{}, errNotChooser
	}
	// Đơn đã chọn hoặc đã đóng báo lý do đó trước, kể cả khi quán chưa cài ngân hàng.
	if err := choiceRejection(o); err != nil {
		return PublicView{}, err
	}
	var (
		order *Order
		st    settings.Settings
	)
	err = db.WithTx(ctx, s.db, func(tx *gorm.DB) error {
		var err error
		if st, err = settings.Load(ctx, tx); err != nil {
			return err
		}
		if pref == PreferenceTransfer && !st.BankConfigured() {
			return settings.ErrBankNotConfigured
		}
		order, err = s.writer.ChoosePayment(ctx, tx, id, pref)
		return err
	})
	if errors.Is(err, ErrNotFound) {
		return PublicView{}, s.choiceConflict(ctx, id)
	}
	if err != nil {
		return PublicView{}, err
	}
	_, pub, err := s.publishUpdated(ctx, order, st)
	return pub, err
}

// choiceConflict đọc lại đơn khi ChoosePayment không ghi được dòng nào để báo đúng lý do.
func (s *Service) choiceConflict(ctx context.Context, id uuid.UUID) error {
	o, err := s.repo.Get(ctx, s.db, id)
	if err != nil {
		return err
	}
	if o == nil {
		return ErrOrderNotFound
	}
	if err := choiceRejection(o); err != nil {
		return err
	}
	return invalidTransition(o.Status)
}

// choiceRejection: lý do đơn không nhận lựa chọn cách trả nữa, nil khi còn chọn được.
func choiceRejection(o *Order) error {
	switch {
	case o.PaymentPreference != nil:
		return errPaymentChosen.With("payment_preference", *o.PaymentPreference)
	case !o.Status.Open():
		return invalidTransition(o.Status)
	case o.Status == StatusSent:
		return errPaymentTooEarly
	}
	return nil
}

func (s *Service) transitionTx(ctx context.Context, tx *gorm.DB, id uuid.UUID, actor Actor, from, to Status, opts TransitionOpts) (*Order, error) {
	if to == StatusPaid {
		in, err := s.repo.PaidInputs(ctx, tx, id)
		if err != nil {
			return nil, err
		}
		opts.Total, opts.CommissionRate, opts.SaleID, opts.SaleRate = in.Total, in.CommissionRate, in.SaleID, in.SaleRate
		// Người bán chỉ bấm "Đã giao": cách thu ghi theo lựa chọn của khách, chưa chọn thì coi là tiền mặt.
		opts.PaymentMethod = PaymentCash
		if in.PaymentPreference != nil && *in.PaymentPreference == PreferenceTransfer {
			opts.PaymentMethod = PaymentTransfer
		}
	}
	now := s.clock.Now()
	order, err := s.writer.UpdateWhereStatus(ctx, tx, id, from, applyTransition(to, now, opts))
	if err != nil {
		return nil, err
	}
	var reason *string
	if opts.Reason != "" {
		reason = &opts.Reason
	}
	fromCopy := from
	if err := s.repo.InsertEvent(ctx, tx, Event{OrderID: id, FromStatus: &fromCopy, ToStatus: to, Actor: actor, Reason: reason, At: now}); err != nil {
		return nil, err
	}
	if notifiesCustomer(to, opts.Reason) && order.CustomerPhone != nil && *order.CustomerPhone != "" {
		if err := s.outbox.Enqueue(ctx, tx, s.notification(notifications.KindCustomerStatus, *order.CustomerPhone, order)); err != nil {
			return nil, err
		}
	}
	return order, nil
}

func (s *Service) conflict(ctx context.Context, id uuid.UUID) error {
	o, err := s.repo.Get(ctx, s.db, id)
	if err != nil {
		return err
	}
	if o == nil {
		return ErrOrderNotFound
	}
	return invalidTransition(o.Status)
}

func (s *Service) notification(kind, recipient string, o *Order) notifications.Notification {
	return notifications.Notification{
		Kind: kind, OrderID: o.ID, Recipient: recipient,
		Payload: notifications.Payload{
			OrderID: o.ID, Code: o.Code, PartnerName: o.PartnerName, TableLabel: o.TableLabel,
			Status: string(o.Status), CancelReason: deref(o.CancelReason), Total: o.Total, ItemsSummary: o.Items.Summary(),
			ItemLines: o.Items.Lines(), DiscountTotal: o.DiscountTotal, CampaignName: campaignName(o),
			MenuDiscountTotal: o.MenuDiscountTotal, MenuDiscountName: menuDiscountName(o), MenuDiscountPercent: menuDiscountPercent(o),
			SellerURL: s.baseURL + "/seller/orders/" + o.ID.String(),
			OrderURL:  s.baseURL + "/o/" + o.ID.String(),
		},
	}
}
