package campaigns

import (
	"context"
	"encoding/json"
	"time"

	"gorm.io/gorm"

	"sidecup/api/internal/features/campaigns/promo"
)

const (
	ReasonInactive     = "inactive"
	ReasonNotEligible  = "not_eligible"
	ReasonLimitReached = "limit_reached"
)

// Result là kết quả áp chiến dịch lên giỏ; Reason rỗng khi áp được.
type Result struct {
	Outcome promo.Outcome
	Reason  string
}

// Evaluator dùng chung cho báo giá và đặt đơn; MinPayable do orders truyền vào khi dựng service.
type Evaluator struct {
	Engine promo.Engine
}

// decoded là chiến dịch đã đọc config, điều kiện và giới hạn qua registry của promo.
type decoded struct {
	rule   promo.Rule
	conds  []promo.Condition
	limits []promo.Limit
}

func decode(c Campaign) (decoded, error) {
	rule, err := promo.DecodeRule(c.Kind, c.ConfigVersion, json.RawMessage(c.Config))
	if err != nil {
		return decoded{}, err
	}
	conds, err := promo.DecodeConditions(json.RawMessage(c.Conditions))
	if err != nil {
		return decoded{}, err
	}
	limits, err := promo.DecodeLimits(json.RawMessage(c.Limits))
	if err != nil {
		return decoded{}, err
	}
	return decoded{rule: rule, conds: conds, limits: limits}, nil
}

func (d decoded) refs() promo.Refs {
	refs := d.rule.Refs()
	for _, c := range d.conds {
		refs = refs.Merge(c.Refs())
	}
	return refs
}

// Evaluate: bật/tắt và thời gian (không chạm DB), điều kiện và quy tắc, rồi mới đếm lượt.
// Dữ liệu hỏng trong DB trả lỗi (thành 500), không bao giờ âm thầm bỏ ưu đãi.
func (e Evaluator) Evaluate(ctx context.Context, tx *gorm.DB, c Campaign, cart promo.Cart, now time.Time, loc *time.Location) (Result, error) {
	d, err := decode(c)
	if err != nil {
		return Result{}, err
	}
	pc := promo.Campaign{ID: c.ID, Name: c.Name, Active: c.Active, StartsAt: c.StartsAt, EndsAt: c.EndsAt,
		Schedule: c.Schedule.Promo(), Rule: d.rule, Conditions: d.conds}
	out := e.Engine.Evaluate(pc, cart, promo.Names{}, now, loc)
	if !out.Eligible && out.Hint == promo.HintInactive {
		return Result{Outcome: out, Reason: ReasonInactive}, nil
	}
	if !out.Eligible {
		// Tên món chỉ đổi câu gợi ý, không đổi tiền; chỉ nạp khi cần.
		names, err := LoadNames(ctx, tx, d.refs())
		if err != nil {
			return Result{}, err
		}
		out = e.Engine.Evaluate(pc, cart, names, now, loc)
		return Result{Outcome: out, Reason: ReasonNotEligible}, nil
	}
	for _, l := range d.limits {
		n, err := Usage(ctx, tx, c.ID, l.Since(now, loc))
		if err != nil {
			return Result{}, err
		}
		if n >= l.Max() {
			return Result{Outcome: promo.Outcome{Hint: l.Hint()}, Reason: ReasonLimitReached}, nil
		}
	}
	return Result{Outcome: out}, nil
}
