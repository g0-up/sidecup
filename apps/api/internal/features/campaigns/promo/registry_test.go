package promo

import (
	"encoding/json"
	"errors"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

type testRule struct {
	Qty int `json:"qty"`
}

func (testRule) Validate() error           { return nil }
func (testRule) Refs() Refs                { return Refs{} }
func (testRule) Apply(Cart, Names) Outcome { return Outcome{} }
func decodeTestRule(raw json.RawMessage) (Rule, error) {
	var r testRule
	if err := DecodeStrict(raw, &r); err != nil {
		return nil, err
	}
	return r, nil
}

func init() { RegisterRule("test_rule", 1, decodeTestRule) }

func TestRegistryDecodesAndRejects(t *testing.T) {
	r, err := DecodeRule("test_rule", 1, json.RawMessage(`{"qty":2}`))
	require.NoError(t, err)
	assert.Equal(t, testRule{Qty: 2}, r)

	_, err = DecodeRule("test_rule", 1, json.RawMessage(`{"qty":2,"extra":1}`))
	var pe *Error
	require.True(t, errors.As(err, &pe))
	assert.Equal(t, "config", pe.Field)

	_, err = DecodeRule("test_rule", 1, json.RawMessage(`{"qty":2} {}`))
	assert.Error(t, err, "dữ liệu thừa")

	_, err = DecodeRule("nope", 1, json.RawMessage(`{}`))
	require.True(t, errors.As(err, &pe))
	assert.Equal(t, "kind", pe.Field)

	_, err = DecodeRule("test_rule", 2, json.RawMessage(`{}`))
	require.True(t, errors.As(err, &pe))
	assert.Equal(t, "config_version", pe.Field)

	v, ok := CurrentVersion("test_rule")
	assert.Equal(t, 1, v)
	assert.True(t, ok)
	_, ok = CurrentVersion("nope")
	assert.False(t, ok)
	assert.Contains(t, RuleKinds(), "test_rule")
}

func TestRegistryDecodesEmptyLists(t *testing.T) {
	for _, raw := range []json.RawMessage{nil, json.RawMessage(`null`), json.RawMessage(`[]`)} {
		conds, err := DecodeConditions(raw)
		require.NoError(t, err)
		assert.NotNil(t, conds)
		assert.Empty(t, conds)
		lims, err := DecodeLimits(raw)
		require.NoError(t, err)
		assert.NotNil(t, lims)
	}
	_, err := DecodeConditions(json.RawMessage(`[{"kind":"nope"}]`))
	var pe *Error
	require.True(t, errors.As(err, &pe))
	assert.Equal(t, "conditions[0].kind", pe.Field)
}

// Điều kiện và giới hạn marshal lại phải ra đúng JSON gốc, để bản lưu decode lại được.
func TestRegistryRoundTripsConditionsAndLimits(t *testing.T) {
	condRaw := `[{"kind":"min_subtotal","amount":200000},{"kind":"min_items","count":3}]`
	conds, err := DecodeConditions(json.RawMessage(condRaw))
	require.NoError(t, err)
	out, err := json.Marshal(conds)
	require.NoError(t, err)
	assert.JSONEq(t, condRaw, string(out))

	limRaw := `[{"kind":"total","max":100},{"kind":"daily","max":1}]`
	lims, err := DecodeLimits(json.RawMessage(limRaw))
	require.NoError(t, err)
	out, err = json.Marshal(lims)
	require.NoError(t, err)
	assert.JSONEq(t, limRaw, string(out))
}

func TestRegistryPanicsOnDuplicate(t *testing.T) {
	assert.Panics(t, func() { RegisterRule("test_rule", 1, decodeTestRule) })
	assert.Panics(t, func() { RegisterRule("test_rule_v0", 0, decodeTestRule) })
}

func TestBuiltinKindsRegistered(t *testing.T) {
	for _, kind := range []string{"buy_get", "item_discount", "order_discount", "bundle_price"} {
		v, ok := CurrentVersion(kind)
		assert.True(t, ok, kind)
		assert.Equal(t, 1, v, kind)
	}
}
