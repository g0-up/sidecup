package campaigns

import (
	"context"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/features/campaigns/promo"
)

// Chiến dịch đang tắt trả lý do inactive mà không chạm DB (tx nil không được dùng tới).
func TestEvaluateInactiveSkipsDB(t *testing.T) {
	c := Campaign{ID: uuid.New(), Kind: "order_discount", ConfigVersion: 1,
		Config: JSONObject(`{"type":"percent","value":10,"max_amount":30000}`)}
	cart := promo.Cart{Lines: []promo.Line{{Index: 0, ProductID: uuid.New(), UnitPrice: 50000, Qty: 1}}}
	res, err := Evaluator{Engine: promo.Engine{MinPayable: 10000}}.Evaluate(context.Background(), nil, c, cart, time.Now(), time.UTC)
	require.NoError(t, err)
	assert.Equal(t, ReasonInactive, res.Reason)
	assert.Equal(t, promo.HintInactive, res.Outcome.Hint)
}

func TestEvaluateRejectsBrokenConfig(t *testing.T) {
	c := Campaign{Active: true, Kind: "order_discount", ConfigVersion: 1, Config: JSONObject(`{"type":"nope"}`)}
	_, err := Evaluator{}.Evaluate(context.Background(), nil, c, promo.Cart{}, time.Now(), time.UTC)
	assert.Error(t, err)
}
