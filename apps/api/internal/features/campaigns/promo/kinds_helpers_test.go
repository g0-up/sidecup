package promo

import (
	"encoding/json"
	"testing"
	"time"

	"github.com/stretchr/testify/require"
)

// evalRule chạy rule qua Engine (MinPayable 10000) để kiểm cả finalize.
func evalRule(r Rule, c Cart, conds ...Condition) Outcome {
	return testEngine.Evaluate(Campaign{Active: true, Rule: r, Conditions: conds}, c, Names{}, time.Now(), time.UTC)
}

func mustRule(t *testing.T, kind, raw string) Rule {
	t.Helper()
	r, err := DecodeRule(kind, 1, json.RawMessage(raw))
	require.NoError(t, err)
	// Config được lưu bằng bản marshal lại, nên decode lại phải ra đúng rule cũ.
	b, err := json.Marshal(r)
	require.NoError(t, err)
	again, err := DecodeRule(kind, 1, b)
	require.NoError(t, err)
	require.Equal(t, r, again)
	return r
}
