package orders

import (
	"database/sql/driver"
	"encoding/json"
	"fmt"

	"github.com/google/uuid"
)

// CampaignSnapshot là bản sao chiến dịch lúc đặt đơn; đổi hay xoá chiến dịch không đổi đơn cũ.
type CampaignSnapshot struct {
	ID            uuid.UUID       `json:"id"`
	Name          string          `json:"name"`
	Kind          string          `json:"kind"`
	ConfigVersion int             `json:"config_version"`
	Config        json.RawMessage `json:"config"`
	Conditions    json.RawMessage `json:"conditions"`
	Limits        json.RawMessage `json:"limits"`
}

// MinPayableWithCampaign: đơn có ưu đãi phải trả tối thiểu chừng này sau giảm (khớp orders_min_payable_check).
const MinPayableWithCampaign int64 = 10000

func (c CampaignSnapshot) Value() (driver.Value, error) {
	b, err := json.Marshal(c)
	return string(b), err
}

func (c *CampaignSnapshot) Scan(src any) error {
	switch v := src.(type) {
	case []byte:
		return json.Unmarshal(v, c)
	case string:
		return json.Unmarshal([]byte(v), c)
	default:
		return fmt.Errorf("CampaignSnapshot: kiểu không hỗ trợ %T", src)
	}
}
