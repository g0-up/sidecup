package campaigns

import (
	"context"
	"time"

	"github.com/google/uuid"
	"gorm.io/gorm"
)

// Summary là ưu đãi khách thấy trên menu; số tiền giảm chỉ có khi báo giá trên giỏ.
type Summary struct {
	ID          uuid.UUID `json:"id"`
	Name        string    `json:"name"`
	Description string    `json:"description"`
}

// ActiveForPartner trả ưu đãi khách chọn được lúc này ở quán: chỉ lọc bật/tắt, khoảng ngày và khung giờ,
// không đếm lượt, để broadcaster menu giữ rẻ. Hết lượt sẽ được báo khi báo giá.
func ActiveForPartner(ctx context.Context, tx *gorm.DB, partnerID uuid.UUID, now time.Time, loc *time.Location) ([]Summary, error) {
	cs, err := ForPartner(ctx, tx, partnerID)
	if err != nil {
		return nil, err
	}
	out := make([]Summary, 0, len(cs))
	for _, c := range cs {
		if (c.StartsAt == nil || !now.Before(*c.StartsAt)) && (c.EndsAt == nil || now.Before(*c.EndsAt)) &&
			(c.Schedule.Promo() == nil || c.Schedule.Promo().Contains(now, loc)) {
			out = append(out, Summary{ID: c.ID, Name: c.Name, Description: c.Description})
		}
	}
	return out, nil
}
