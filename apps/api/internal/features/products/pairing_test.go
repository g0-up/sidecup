package products

import (
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"
)

func set(id uuid.UUID) OptionalUUID { return OptionalUUID{Set: true, ID: &id} }

func TestPlanPairRules(t *testing.T) {
	self, hot, hot2, cold := uuid.New(), uuid.New(), uuid.New(), uuid.New()
	g, other := uuid.New(), uuid.New()
	unpaired := map[uuid.UUID]pairRow{
		self: {ID: self, Temperature: TemperatureCold},
		hot:  {ID: hot, Temperature: TemperatureHot},
		cold: {ID: cold, Temperature: TemperatureCold},
		hot2: {ID: hot2, Temperature: TemperatureHot, GroupID: &other},
	}
	paired := map[uuid.UUID]pairRow{
		self: {ID: self, Temperature: TemperatureCold, GroupID: &g},
		hot:  {ID: hot, Temperature: TemperatureHot, GroupID: &g},
	}

	t.Run("pairs with an unpaired product of the other temperature", func(t *testing.T) {
		plan, err := planPair(unpaired, self, TemperatureCold, set(hot))
		require.NoError(t, err)
		assert.Equal(t, &hot, plan.partner)
		assert.False(t, plan.keep)
	})
	t.Run("rejects", func(t *testing.T) {
		for name, tc := range map[string]struct {
			rows  map[uuid.UUID]pairRow
			temp  string
			field OptionalUUID
			want  error
		}{
			"self":             {unpaired, TemperatureCold, set(self), errPairSelf},
			"unknown":          {unpaired, TemperatureCold, set(uuid.New()), errPairMissing},
			"same temperature": {unpaired, TemperatureCold, set(cold), errPairSameTemp},
			"paired elsewhere": {unpaired, TemperatureCold, set(hot2), errPairTaken},
			"kept partner, new temperature (omitted)": {paired, TemperatureHot, OptionalUUID{}, errPairTempKept},
			"kept partner, new temperature (same id)": {paired, TemperatureHot, set(hot), errPairTempKept},
		} {
			_, err := planPair(tc.rows, self, tc.temp, tc.field)
			assert.Same(t, tc.want, err, name)
		}
	})
	t.Run("omitted keeps the pair", func(t *testing.T) {
		plan, err := planPair(paired, self, TemperatureCold, OptionalUUID{})
		require.NoError(t, err)
		assert.True(t, plan.keep)
		assert.Equal(t, &g, plan.prevGroup)
	})
	t.Run("null unpairs, even with a new temperature", func(t *testing.T) {
		plan, err := planPair(paired, self, TemperatureHot, OptionalUUID{Set: true})
		require.NoError(t, err)
		assert.Nil(t, plan.partner)
		assert.Equal(t, &g, plan.prevGroup)
	})
	t.Run("unpaired and omitted does nothing", func(t *testing.T) {
		plan, err := planPair(unpaired, self, TemperatureCold, OptionalUUID{})
		require.NoError(t, err)
		assert.Equal(t, pairPlan{}, plan)
	})
}

func TestMissingPartnerOnlyWhenGroupHasNoOtherLockedRow(t *testing.T) {
	self, hot := uuid.New(), uuid.New()
	g := uuid.New()
	assert.False(t, missingPartner(map[uuid.UUID]pairRow{self: {ID: self}}, self))
	assert.False(t, missingPartner(map[uuid.UUID]pairRow{}, self))
	assert.True(t, missingPartner(map[uuid.UUID]pairRow{self: {ID: self, GroupID: &g}, hot: {ID: hot}}, self))
	assert.False(t, missingPartner(map[uuid.UUID]pairRow{self: {ID: self, GroupID: &g}, hot: {ID: hot, GroupID: &g}}, self))
}
