package products

import (
	"context"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5/pgconn"
	"gorm.io/gorm"

	"sidecup/api/internal/platform/apperr"
)

const groupTemperatureKey = "products_group_temperature_key"

var (
	errPairSelf     = apperr.Field("paired_product_id", "Không thể ghép món với chính nó")
	errPairMissing  = apperr.Field("paired_product_id", "Món ghép không tồn tại")
	errPairSameTemp = apperr.Field("paired_product_id", "Chỉ ghép được món nóng với món lạnh")
	errPairTaken    = apperr.Field("paired_product_id", "Món này đã ghép với món khác")
	errPairTempKept = apperr.Field("temperature", "Món đang ghép với món khác loại; bỏ ghép trước khi đổi loại")
)

// pairPlan là việc cần ghi cho cặp của một món, đã kiểm tra xong.
type pairPlan struct {
	prevGroup *uuid.UUID // nhóm hiện tại của món; nil = chưa ghép
	partner   *uuid.UUID // món ghép sau khi lưu; nil = không ghép
	keep      bool       // partner là món đang ghép: không đổi gì
}

// lockPair khoá món, món ghép muốn đặt và món đang ghép (khi có), rồi trả các dòng đã khoá.
// Món mới (chưa có dòng) chỉ khoá món ghép muốn đặt.
func lockPair(ctx context.Context, tx *gorm.DB, selfID uuid.UUID, field OptionalUUID) (map[uuid.UUID]pairRow, error) {
	ids := []uuid.UUID{selfID}
	if field.Set && field.ID != nil {
		ids = append(ids, *field.ID)
	}
	rows, err := lockPairRows(ctx, tx, selfID, ids)
	if err != nil || !missingPartner(rows, selfID) {
		return rows, err
	}
	// Câu khoá tìm món đang ghép theo nhóm đọc lúc câu lệnh bắt đầu: nếu vừa chờ một transaction khác ghép
	// món này rồi commit, dòng món đã có nhóm mới nhưng món ghép chưa được khoá. Khoá lại với snapshot mới;
	// món này đã bị khoá nên nhóm của nó không đổi nữa.
	return lockPairRows(ctx, tx, selfID, ids)
}

// missingPartner: món selfID có nhóm nhưng không dòng nào khác trong rows cùng nhóm.
func missingPartner(rows map[uuid.UUID]pairRow, selfID uuid.UUID) bool {
	self, ok := rows[selfID]
	if !ok || self.GroupID == nil {
		return false
	}
	for id, r := range rows {
		if id != selfID && r.GroupID != nil && *r.GroupID == *self.GroupID {
			return false
		}
	}
	return true
}

// planPair kiểm tra yêu cầu ghép theo loại món sau khi sửa (temperature) và các dòng đã khoá.
// Trường vắng giữ món đang ghép; null bỏ ghép; id ghép với món đó.
func planPair(rows map[uuid.UUID]pairRow, selfID uuid.UUID, temperature string, field OptionalUUID) (pairPlan, error) {
	var plan pairPlan
	var current *uuid.UUID
	if self, ok := rows[selfID]; ok && self.GroupID != nil {
		plan.prevGroup = self.GroupID
		for id, r := range rows {
			if id != selfID && r.GroupID != nil && *r.GroupID == *self.GroupID {
				current = &id
			}
		}
	}
	want := current
	if field.Set {
		want = field.ID
	}
	if want == nil {
		return plan, nil
	}
	if *want == selfID {
		return plan, errPairSelf
	}
	other, ok := rows[*want]
	if !ok {
		return plan, errPairMissing
	}
	kept := current != nil && *current == *want
	if other.Temperature == temperature {
		if kept {
			return plan, errPairTempKept
		}
		return plan, errPairSameTemp
	}
	if !kept && other.GroupID != nil {
		return plan, errPairTaken
	}
	plan.partner = want
	plan.keep = kept
	return plan, nil
}

// releasePair bỏ cặp cũ khi plan không giữ nó, cả hai món: nhóm một món không bao giờ còn lại.
// Gọi trước khi ghi loại món mới: món còn ở nhóm cũ mà đổi sang loại của món kia thì vướng index
// products_group_temperature_key.
func releasePair(ctx context.Context, tx *gorm.DB, plan pairPlan) error {
	if plan.keep || plan.prevGroup == nil {
		return nil
	}
	return clearGroup(ctx, tx, *plan.prevGroup)
}

// joinPair ghép món với món trong plan (sau releasePair) và trả nhóm mới của món (nil = không ghép).
func joinPair(ctx context.Context, tx *gorm.DB, selfID uuid.UUID, plan pairPlan) (*uuid.UUID, error) {
	if plan.keep {
		return plan.prevGroup, nil
	}
	if plan.partner == nil {
		return nil, nil
	}
	group := uuid.New()
	if err := setGroup(ctx, tx, group, []uuid.UUID{selfID, *plan.partner}); err != nil {
		// Tab khác vừa ghép món kia với món cùng loại (lọt qua khoá): báo như món đã ghép.
		if isPgError(err, "23505", groupTemperatureKey) {
			return nil, errPairTaken
		}
		return nil, err
	}
	return &group, nil
}

func isPgError(err error, code, constraint string) bool {
	var pgErr *pgconn.PgError
	return errors.As(err, &pgErr) && pgErr.Code == code && (constraint == "" || pgErr.ConstraintName == constraint)
}
