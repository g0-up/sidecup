//go:build integration

package menudiscounts_test

import (
	"context"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/features/menudiscounts"
	"sidecup/api/internal/platform/clock"
	"sidecup/api/internal/platform/db/testdb"
)

type fakeBroadcaster struct {
	mu   sync.Mutex
	seen []uuid.UUID
}

func (f *fakeBroadcaster) BroadcastPartner(_ context.Context, id uuid.UUID) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.seen = append(f.seen, id)
}

func (f *fakeBroadcaster) take() []uuid.UUID {
	f.mu.Lock()
	defer f.mu.Unlock()
	out := f.seen
	f.seen = nil
	return out
}

func TestServiceBroadcastsOldAndNewPartners(t *testing.T) {
	gdb := testdb.Open(t)
	ctx := context.Background()
	loc, _ := time.LoadLocation("Asia/Ho_Chi_Minh")
	now := time.Date(2027, 1, 10, 9, 0, 0, 0, loc)
	cast := &fakeBroadcaster{}
	svc := menudiscounts.NewService(gdb, clock.NewFake(now, loc), cast)
	a := testdb.SeedPartner(t, gdb, testdb.PartnerOpts{Name: "Quán A"})
	b := testdb.SeedPartner(t, gdb, testdb.PartnerOpts{Name: "Quán B"})

	start, end := now.Add(-time.Hour), now.Add(time.Hour)
	v, err := svc.Create(ctx, menudiscounts.UpsertReq{Name: "Khai trương", Percent: 5, StartsAt: &start, EndsAt: &end,
		Active: true, PartnerIDs: []uuid.UUID{a}})
	require.NoError(t, err)
	assert.ElementsMatch(t, []uuid.UUID{a}, cast.take())

	_, err = svc.Update(ctx, v.ID, menudiscounts.UpsertReq{Name: "Khai trương", Percent: 5, StartsAt: &start, EndsAt: &end,
		Active: true, PartnerIDs: []uuid.UUID{b}})
	require.NoError(t, err)
	assert.ElementsMatch(t, []uuid.UUID{a, b}, cast.take(), "báo cả quán bị bỏ và quán mới")

	_, err = svc.SetActive(ctx, v.ID, false)
	require.NoError(t, err)
	assert.ElementsMatch(t, []uuid.UUID{b}, cast.take())
	require.NoError(t, svc.Delete(ctx, v.ID))
	assert.ElementsMatch(t, []uuid.UUID{b}, cast.take())

	_, err = svc.Create(ctx, menudiscounts.UpsertReq{Name: "", Percent: 5, StartsAt: &start, EndsAt: &end, PartnerIDs: []uuid.UUID{a}})
	require.Error(t, err)
	assert.Empty(t, cast.take(), "ghi lỗi thì không báo")
}

func TestActiveForPartnerAndNextChange(t *testing.T) {
	gdb := testdb.Open(t)
	ctx := context.Background()
	loc, _ := time.LoadLocation("Asia/Ho_Chi_Minh")
	now := time.Date(2027, 1, 10, 9, 0, 0, 0, loc)
	svc := menudiscounts.NewService(gdb, clock.NewFake(now, loc), nil)
	p := testdb.SeedPartner(t, gdb, testdb.PartnerOpts{Name: "Quán A"})
	other := testdb.SeedPartner(t, gdb, testdb.PartnerOpts{Name: "Quán B"})
	create := func(name string, percent int, start, end time.Time, active bool, partner uuid.UUID) {
		_, err := svc.Create(ctx, menudiscounts.UpsertReq{Name: name, Percent: percent, StartsAt: &start, EndsAt: &end,
			Active: active, PartnerIDs: []uuid.UUID{partner}})
		require.NoError(t, err)
	}

	got, err := menudiscounts.ActiveForPartner(ctx, gdb, p, now)
	require.NoError(t, err)
	assert.Nil(t, got)
	at, err := menudiscounts.NextChange(ctx, gdb, p, now)
	require.NoError(t, err)
	assert.Nil(t, at)

	runEnd := now.Add(2 * time.Hour)
	nextStart := now.Add(5 * time.Hour)
	create("Đang chạy", 5, now.Add(-time.Hour), runEnd, true, p)
	create("Sắp tới", 10, nextStart, nextStart.Add(time.Hour), true, p)
	create("Tắt", 20, now.Add(30*time.Minute), now.Add(40*time.Minute), false, p)
	create("Quán khác", 30, now.Add(-time.Hour), now.Add(10*time.Minute), true, other)

	got, err = menudiscounts.ActiveForPartner(ctx, gdb, p, now)
	require.NoError(t, err)
	require.NotNil(t, got)
	assert.Equal(t, "Đang chạy", got.Name)
	assert.Equal(t, 5, got.Percent)
	assert.True(t, got.EndsAt.Equal(runEnd))
	at, err = menudiscounts.NextChange(ctx, gdb, p, now)
	require.NoError(t, err)
	require.NotNil(t, at)
	assert.True(t, at.Equal(runEnd), "mốc sớm nhất là lúc đợt đang chạy hết")

	got, err = menudiscounts.ActiveForPartner(ctx, gdb, p, runEnd)
	require.NoError(t, err)
	assert.Nil(t, got, "đúng giờ kết thúc thì hết giảm")
	at, err = menudiscounts.NextChange(ctx, gdb, p, runEnd)
	require.NoError(t, err)
	require.NotNil(t, at)
	assert.True(t, at.Equal(nextStart))

	got, err = menudiscounts.ActiveForPartner(ctx, gdb, p, nextStart)
	require.NoError(t, err)
	require.NotNil(t, got)
	assert.Equal(t, "Sắp tới", got.Name)
}
