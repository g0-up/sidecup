package promo

import (
	"testing"
	"time"

	"github.com/stretchr/testify/assert"
)

// fixedRule trả đúng Outcome cho trước và đếm số lần được gọi.
type fixedRule struct {
	out   Outcome
	calls *int
}

func (fixedRule) Validate() error { return nil }
func (fixedRule) Refs() Refs      { return Refs{} }
func (r fixedRule) Apply(Cart, Names) Outcome {
	if r.calls != nil {
		*r.calls++
	}
	return r.out
}

type fixedSchedule bool

func (s fixedSchedule) Contains(time.Time, *time.Location) bool { return bool(s) }

type fixedCondition struct {
	ok   bool
	hint string
}

func (fixedCondition) Validate() error             { return nil }
func (fixedCondition) Refs() Refs                  { return Refs{} }
func (c fixedCondition) Check(Cart) (bool, string) { return c.ok, c.hint }

var testEngine = Engine{MinPayable: 10000}

func prices(specs ...[2]int64) Cart {
	var c Cart
	for i, s := range specs {
		c.Lines = append(c.Lines, Line{Index: i, UnitPrice: s[0], Qty: int(s[1])})
	}
	return c
}

func evalFixed(c Cart, out Outcome) Outcome {
	return testEngine.Evaluate(Campaign{Active: true, Rule: fixedRule{out: out}}, c, Names{}, time.Now(), time.UTC)
}

func TestEngineFinalize(t *testing.T) {
	t.Run("a", func(t *testing.T) {
		c := prices([2]int64{12000, 1})
		got := evalFixed(c, Outcome{Eligible: true, Lines: []LineDiscount{{0, 12000}}})
		assert.True(t, got.Eligible)
		assert.Equal(t, []LineDiscount{{0, 2000}}, got.Lines)
		assert.Equal(t, int64(10000), c.Subtotal()-got.Discount())
	})
	t.Run("b", func(t *testing.T) {
		got := evalFixed(prices([2]int64{10000, 1}), Outcome{Eligible: true, Lines: []LineDiscount{{0, 10000}}})
		assert.Equal(t, Outcome{Hint: HintNoDiscount}, got)
	})
	t.Run("c", func(t *testing.T) {
		got := evalFixed(prices([2]int64{40000, 1}), Outcome{Eligible: true, OrderDiscount: 50000})
		assert.True(t, got.Eligible)
		assert.Equal(t, int64(30000), got.OrderDiscount)
		assert.Nil(t, got.Lines)
	})
	t.Run("d", func(t *testing.T) {
		got := evalFixed(prices([2]int64{15000, 1}), Outcome{Eligible: true, Lines: []LineDiscount{{0, 0}}})
		assert.False(t, got.Eligible)
	})
	t.Run("e", func(t *testing.T) {
		got := evalFixed(prices([2]int64{20000, 1}, [2]int64{5000, 1}),
			Outcome{Eligible: true, Lines: []LineDiscount{{0, 8000}, {1, 5000}}, OrderDiscount: 3000})
		assert.Equal(t, int64(2000), got.OrderDiscount)
		assert.Equal(t, []LineDiscount{{0, 8000}, {1, 5000}}, got.Lines)
		assert.Equal(t, int64(15000), got.Discount())
	})
	t.Run("f", func(t *testing.T) {
		got := evalFixed(prices([2]int64{8000, 1}, [2]int64{7000, 1}),
			Outcome{Eligible: true, Lines: []LineDiscount{{0, 3000}, {1, 4000}}})
		assert.Equal(t, []LineDiscount{{0, 3000}, {1, 2000}}, got.Lines)
	})
	t.Run("g", func(t *testing.T) {
		got := evalFixed(prices([2]int64{30000, 1}), Outcome{Eligible: true, Lines: []LineDiscount{{0, 50000}}})
		assert.Equal(t, []LineDiscount{{0, 20000}}, got.Lines)
	})
	t.Run("h", func(t *testing.T) {
		got := evalFixed(prices([2]int64{30000, 2}), Outcome{Eligible: true, Lines: []LineDiscount{{0, 10000}, {0, 5000}}})
		assert.Equal(t, []LineDiscount{{0, 15000}}, got.Lines)
	})
}

func TestEngineGates(t *testing.T) {
	now := time.Date(2026, 12, 11, 10, 0, 0, 0, time.UTC)
	c := prices([2]int64{30000, 1})
	ok := Outcome{Eligible: true, Lines: []LineDiscount{{0, 5000}}}
	run := func(camp Campaign) (Outcome, int) {
		calls := 0
		camp.Rule = fixedRule{out: ok, calls: &calls}
		return testEngine.Evaluate(camp, c, Names{}, now, time.UTC), calls
	}

	got, _ := run(Campaign{Active: false})
	assert.Equal(t, HintInactive, got.Hint)

	got, _ = run(Campaign{Active: true, EndsAt: &now})
	assert.Equal(t, HintInactive, got.Hint)

	got, calls := run(Campaign{Active: true, StartsAt: &now})
	assert.True(t, got.Eligible)
	assert.Equal(t, 1, calls)

	got, _ = run(Campaign{Active: true, Schedule: fixedSchedule(false)})
	assert.Equal(t, HintInactive, got.Hint)

	got, calls = run(Campaign{Active: true, Conditions: []Condition{
		fixedCondition{ok: false, hint: "thiếu"}, fixedCondition{ok: false, hint: "không tới đây"},
	}})
	assert.Equal(t, Outcome{Hint: "thiếu"}, got)
	assert.Zero(t, calls)
}
