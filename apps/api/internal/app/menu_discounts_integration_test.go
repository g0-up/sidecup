//go:build integration

package app_test

import (
	"net/http"
	"sync"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/platform/db/testdb"
)

type menuDiscountView struct {
	ID         string    `json:"id"`
	Name       string    `json:"name"`
	Percent    int       `json:"percent"`
	StartsAt   time.Time `json:"starts_at"`
	EndsAt     time.Time `json:"ends_at"`
	Active     bool      `json:"active"`
	Status     string    `json:"status"`
	PartnerIDs []string  `json:"partner_ids"`
}

func menuDiscountBody(name string, percent int, starts, ends time.Time, partnerIDs ...uuid.UUID) map[string]any {
	return map[string]any{
		"name": name, "percent": percent, "starts_at": starts, "ends_at": ends, "active": true, "partner_ids": partnerIDs,
	}
}

func TestMenuDiscountsCRUD(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	now := h.Clock.Now()

	r := s.post("/api/seller/menu-discounts", menuDiscountBody("  Khai trương  ", 5, now.Add(-time.Hour), now.Add(48*time.Hour), f.PartnerID))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var d menuDiscountView
	r.JSON(t, &d)
	assert.Equal(t, "Khai trương", d.Name)
	assert.Equal(t, "running", d.Status)
	assert.Equal(t, []string{f.PartnerID.String()}, d.PartnerIDs)

	bad := []struct {
		field string
		body  map[string]any
	}{
		{"name", menuDiscountBody("   ", 5, now, now.Add(time.Hour), f.PartnerID)},
		{"name", menuDiscountBody("Tên dài quá bốn mươi ký tự để thử giới hạn tên", 5, now, now.Add(time.Hour), f.PartnerID)},
		{"percent", menuDiscountBody("Giảm", 0, now, now.Add(time.Hour), f.PartnerID)},
		{"percent", menuDiscountBody("Giảm", 100, now, now.Add(time.Hour), f.PartnerID)},
		{"ends_at", menuDiscountBody("Giảm", 5, now, now, f.PartnerID)},
		{"partner_ids", menuDiscountBody("Giảm", 5, now.Add(72*time.Hour), now.Add(73*time.Hour))},
		{"partner_ids", menuDiscountBody("Giảm", 5, now.Add(72*time.Hour), now.Add(73*time.Hour), uuid.New())},
	}
	for _, b := range bad {
		assert.Contains(t, fieldErrors(t, s.post("/api/seller/menu-discounts", b.body)), b.field)
	}

	other := testdb.SeedPartner(t, h.DB, testdb.PartnerOpts{Name: "Quán phụ"})
	edited := menuDiscountBody("Khai trương −10%", 10, now.Add(-time.Hour), now.Add(24*time.Hour), other)
	r = s.do(http.MethodPut, "/api/seller/menu-discounts/"+d.ID, edited, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r = s.get("/api/seller/menu-discounts/" + d.ID)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &d)
	assert.Equal(t, 10, d.Percent)
	assert.Equal(t, []string{other.String()}, d.PartnerIDs)

	r = s.do(http.MethodPut, "/api/seller/menu-discounts/"+d.ID+"/active", map[string]any{"active": false}, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &d)
	assert.Equal(t, "off", d.Status)

	r = s.do(http.MethodDelete, "/api/seller/menu-discounts/"+d.ID, nil, nil)
	require.Equal(t, http.StatusNoContent, r.Code, string(r.Body))
	r = s.get("/api/seller/menu-discounts/" + d.ID)
	assert.Equal(t, http.StatusNotFound, r.Code)
	assert.Equal(t, "MENU_DISCOUNT_NOT_FOUND", r.ErrCode(t))
	assert.Equal(t, http.StatusNotFound, s.do(http.MethodDelete, "/api/seller/menu-discounts/"+d.ID, nil, nil).Code)
	var list struct {
		MenuDiscounts []menuDiscountView `json:"menu_discounts"`
	}
	s.get("/api/seller/menu-discounts").JSON(t, &list)
	assert.Empty(t, list.MenuDiscounts)

	assert.Equal(t, http.StatusUnauthorized, h.client(nil).get("/api/seller/menu-discounts").Code)
}

func TestMenuDiscountsListOrder(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	now := h.Clock.Now()

	create := func(name string, starts, ends time.Time, active bool) {
		body := menuDiscountBody(name, 5, starts, ends, f.PartnerID)
		body["active"] = active
		r := s.post("/api/seller/menu-discounts", body)
		require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	}
	create("Hết hạn", now.Add(-72*time.Hour), now.Add(-48*time.Hour), true)
	create("Tắt", now.Add(-time.Hour), now.Add(time.Hour), false)
	create("Sắp tới 2", now.Add(96*time.Hour), now.Add(120*time.Hour), true)
	create("Sắp tới 1", now.Add(48*time.Hour), now.Add(72*time.Hour), true)
	create("Đang chạy", now.Add(-time.Hour), now.Add(24*time.Hour), true)

	var list struct {
		MenuDiscounts []menuDiscountView `json:"menu_discounts"`
	}
	s.get("/api/seller/menu-discounts").JSON(t, &list)
	var names []string
	for _, d := range list.MenuDiscounts {
		names = append(names, d.Name+":"+d.Status)
	}
	assert.Equal(t, []string{"Đang chạy:running", "Sắp tới 1:scheduled", "Sắp tới 2:scheduled", "Tắt:off", "Hết hạn:expired"}, names)
}

func TestMenuDiscountsOverlap(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	other := testdb.SeedPartner(t, h.DB, testdb.PartnerOpts{Name: "Quán phụ"})
	start := time.Date(2027, 1, 10, 8, 0, 0, 0, h.Loc)
	end := start.Add(48 * time.Hour)

	r := s.post("/api/seller/menu-discounts", menuDiscountBody("Khai trương", 5, start, end, f.PartnerID))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))

	r = s.post("/api/seller/menu-discounts", menuDiscountBody("Cuối tuần", 10, start.Add(24*time.Hour), end.Add(24*time.Hour), other, f.PartnerID))
	assert.Equal(t, "Quán test đã có đợt 'Khai trương' (10/01 08:00–12/01 08:00) trùng thời gian", fieldErrors(t, r)["partner_ids"])

	r = s.post("/api/seller/menu-discounts", menuDiscountBody("Quán khác", 10, start, end, other))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body), "khác quán thì được")

	r = s.post("/api/seller/menu-discounts", menuDiscountBody("Nối tiếp", 10, end, end.Add(24*time.Hour), f.PartnerID))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body), "chạm mốc không tính là trùng")
	var next menuDiscountView
	r.JSON(t, &next)

	off := menuDiscountBody("Đang tắt", 10, start, end, f.PartnerID)
	off["active"] = false
	r = s.post("/api/seller/menu-discounts", off)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body), "đợt tắt không cần kiểm trùng")
	var paused menuDiscountView
	r.JSON(t, &paused)
	r = s.do(http.MethodPut, "/api/seller/menu-discounts/"+paused.ID+"/active", map[string]any{"active": true}, nil)
	assert.Contains(t, fieldErrors(t, r)["partner_ids"], "trùng thời gian", "bật lại đợt trùng bị chặn")

	// Sửa chính đợt đang có không tự chặn mình.
	r = s.do(http.MethodPut, "/api/seller/menu-discounts/"+next.ID, menuDiscountBody("Nối tiếp", 15, end, end.Add(24*time.Hour), f.PartnerID), nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	// Kéo đợt nối tiếp lùi vào đợt khai trương thì bị chặn.
	r = s.do(http.MethodPut, "/api/seller/menu-discounts/"+next.ID, menuDiscountBody("Nối tiếp", 15, end.Add(-time.Hour), end.Add(24*time.Hour), f.PartnerID), nil)
	assert.Contains(t, fieldErrors(t, r)["partner_ids"], "Khai trương")
}

// Hai yêu cầu tạo đợt trùng giờ cho cùng quán gửi cùng lúc: chỉ một cái thành công.
func TestMenuDiscountsConcurrentOverlap(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	start := time.Date(2027, 2, 1, 8, 0, 0, 0, h.Loc)

	const n = 6
	codes := make([]int, n)
	var wg sync.WaitGroup
	for i := range n {
		wg.Add(1)
		go func() {
			defer wg.Done()
			codes[i] = s.post("/api/seller/menu-discounts", menuDiscountBody("Đợt", 5, start, start.Add(time.Hour), f.PartnerID)).Code
		}()
	}
	wg.Wait()
	created := 0
	for _, c := range codes {
		if c == http.StatusCreated {
			created++
		} else {
			assert.Equal(t, http.StatusUnprocessableEntity, c)
		}
	}
	assert.Equal(t, 1, created)
}

// Sửa khung giờ một đợt đang tắt và bật nó cùng lúc: dù thứ tự nào, quán không bao giờ có hai đợt đang bật trùng giờ.
// Bật phải đọc khung giờ đã commit của lần sửa, không phải khung giờ cũ đọc trước khi lần sửa xong.
func TestMenuDiscountsConcurrentEditAndEnable(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	start := time.Date(2027, 3, 1, 8, 0, 0, 0, h.Loc)

	r := s.post("/api/seller/menu-discounts", menuDiscountBody("Đang chạy", 5, start, start.Add(2*time.Hour), f.PartnerID))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	apart := menuDiscountBody("Sau đó", 10, start.Add(3*time.Hour), start.Add(4*time.Hour), f.PartnerID)
	apart["active"] = false
	r = s.post("/api/seller/menu-discounts", apart)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var later menuDiscountView
	r.JSON(t, &later)
	overlapping := menuDiscountBody("Sau đó", 10, start.Add(time.Hour), start.Add(4*time.Hour), f.PartnerID)
	overlapping["active"] = false

	for range 10 {
		r = s.do(http.MethodPut, "/api/seller/menu-discounts/"+later.ID, apart, nil)
		require.Equal(t, http.StatusOK, r.Code, string(r.Body))
		var wg sync.WaitGroup
		wg.Add(2)
		go func() {
			defer wg.Done()
			s.do(http.MethodPut, "/api/seller/menu-discounts/"+later.ID, overlapping, nil)
		}()
		go func() {
			defer wg.Done()
			s.do(http.MethodPut, "/api/seller/menu-discounts/"+later.ID+"/active", map[string]any{"active": true}, nil)
		}()
		wg.Wait()

		var got menuDiscountView
		r = s.do(http.MethodGet, "/api/seller/menu-discounts/"+later.ID, nil, nil)
		require.Equal(t, http.StatusOK, r.Code, string(r.Body))
		r.JSON(t, &got)
		if got.Active {
			require.True(t, got.StartsAt.Equal(start.Add(3*time.Hour)), "đợt đang bật mà khung giờ trùng đợt đang chạy: %v", got.StartsAt)
		}
	}
}
