// Package campaigns lưu chiến dịch ưu đãi, gán quán, đếm lượt dùng và cung cấp Evaluate dùng chung
// cho báo giá và đặt đơn. Mọi phép tính tiền nằm trong gói promo; gói này chỉ đọc/ghi DB.
package campaigns

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"
	"time"

	"github.com/google/uuid"

	"sidecup/api/internal/features/campaigns/promo"
	"sidecup/api/internal/features/partners"
)

// JSONArray là cột jsonb dạng mảng; rỗng hoặc null được ghi thành [] để khớp CHECK của bảng.
type JSONArray json.RawMessage

func (a JSONArray) Value() (driver.Value, error) {
	if len(a) == 0 || string(a) == "null" {
		return "[]", nil
	}
	return string(a), nil
}

func (a *JSONArray) Scan(src any) error { return scanRaw((*json.RawMessage)(a), src) }

func (a JSONArray) MarshalJSON() ([]byte, error) {
	if len(a) == 0 {
		return []byte("[]"), nil
	}
	return a, nil
}

// JSONObject là cột jsonb dạng object (config của loại ưu đãi).
type JSONObject json.RawMessage

func (o JSONObject) Value() (driver.Value, error) { return string(o), nil }

func (o *JSONObject) Scan(src any) error { return scanRaw((*json.RawMessage)(o), src) }

func (o JSONObject) MarshalJSON() ([]byte, error) {
	if len(o) == 0 {
		return []byte("{}"), nil
	}
	return o, nil
}

func scanRaw(dst *json.RawMessage, src any) error {
	switch v := src.(type) {
	case []byte:
		*dst = append(json.RawMessage(nil), v...)
	case string:
		*dst = json.RawMessage(v)
	case nil:
		*dst = nil
	default:
		return fmt.Errorf("jsonb: kiểu không hỗ trợ %T", src)
	}
	return nil
}

// Schedule là khung giờ áp dụng của chiến dịch; rỗng được lưu NULL, nghĩa là áp cả ngày.
// Khác OpenHours của quán: OpenHours rỗng ghi [] và nghĩa là không bao giờ mở.
type Schedule partners.OpenHours

func (s Schedule) Value() (driver.Value, error) {
	if len(s) == 0 {
		return nil, nil
	}
	return partners.OpenHours(s).Value()
}

func (s *Schedule) Scan(src any) error {
	if src == nil {
		*s = nil
		return nil
	}
	return (*partners.OpenHours)(s).Scan(src)
}

// Promo là chỗ duy nhất tạo promo.Schedule: rỗng thì trả nil thật (không phải nil có kiểu).
func (s Schedule) Promo() promo.Schedule {
	if len(s) == 0 {
		return nil
	}
	return partners.OpenHours(s)
}

type Campaign struct {
	ID            uuid.UUID  `gorm:"column:id;type:uuid;primaryKey;default:gen_random_uuid()"`
	Name          string     `gorm:"column:name"`
	Description   string     `gorm:"column:description"`
	Active        bool       `gorm:"column:active"`
	Kind          string     `gorm:"column:kind"`
	ConfigVersion int        `gorm:"column:config_version"`
	Config        JSONObject `gorm:"column:config;type:jsonb"`
	Conditions    JSONArray  `gorm:"column:conditions;type:jsonb"`
	Limits        JSONArray  `gorm:"column:limits;type:jsonb"`
	StartsAt      *time.Time `gorm:"column:starts_at"`
	EndsAt        *time.Time `gorm:"column:ends_at"`
	Schedule      Schedule   `gorm:"column:schedule;type:jsonb"`
	DeletedAt     *time.Time `gorm:"column:deleted_at"`
	CreatedAt     time.Time  `gorm:"column:created_at;autoCreateTime"`
	UpdatedAt     time.Time  `gorm:"column:updated_at;autoUpdateTime"`
}

func (Campaign) TableName() string { return "campaigns" }

type CampaignPartner struct {
	CampaignID uuid.UUID `gorm:"column:campaign_id;type:uuid;primaryKey"`
	PartnerID  uuid.UUID `gorm:"column:partner_id;type:uuid;primaryKey"`
}

func (CampaignPartner) TableName() string { return "campaign_partners" }
