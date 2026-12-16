package orders

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/features/settings"
	"sidecup/api/internal/platform/apperr"
	"sidecup/api/internal/platform/httpx"
)

func TestToPublicEscapesMenuPathAndHidesPrivateFields(t *testing.T) {
	phone := "0901234567"
	o := Order{QRToken: "ab/c d?", CustomerPhone: &phone, ClientID: "client-123"}

	v := ToPublic(o, settings.Settings{EtaMinutes: 7}, true)
	assert.Equal(t, "/t/ab%2Fc%20d%3F", v.MenuPath)
	assert.Equal(t, 7, v.EtaMinutes)
	assert.True(t, v.NotifyZalo)

	body, err := json.Marshal(v)
	require.NoError(t, err)
	var fields map[string]any
	require.NoError(t, json.Unmarshal(body, &fields))
	for _, key := range []string{"customer_phone", "client_id", "qr_token"} {
		assert.NotContains(t, fields, key)
	}
	assert.NotContains(t, string(body), phone)
	assert.Equal(t, "/t/ab%2Fc%20d%3F", fields["menu_path"])
}

func TestSellerViewHasNoCustomerOnlyFields(t *testing.T) {
	body, err := json.Marshal(ToSeller(Order{QRToken: "TOK1"}))
	require.NoError(t, err)
	var fields map[string]any
	require.NoError(t, json.Unmarshal(body, &fields))
	assert.Equal(t, "/t/TOK1", fields["menu_path"])
	assert.NotContains(t, fields, "eta_minutes")
	assert.NotContains(t, fields, "notify_zalo")
}

func TestNotifiesZaloNeedsPhoneAndLiveLink(t *testing.T) {
	phone := "0901234567"
	empty := ""
	linked := func(context.Context) bool { return true }
	unlinked := func(context.Context) bool { return false }

	cases := []struct {
		name  string
		phone *string
		zalo  ZaloLinked
		want  bool
	}{
		{"phone and linked", &phone, linked, true},
		{"phone but link expired or missing", &phone, unlinked, false},
		{"phone but Zalo disabled", &phone, nil, false},
		{"no phone", nil, linked, false},
		{"phone purged to empty", &empty, linked, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			s := &Service{zalo: tc.zalo}
			assert.Equal(t, tc.want, s.publicView(context.Background(), &Order{CustomerPhone: tc.phone}, settings.Settings{EtaMinutes: 5}).NotifyZalo)
		})
	}
}

func TestCursorRoundTripKeepsMicroseconds(t *testing.T) {
	loc, err := time.LoadLocation("Asia/Ho_Chi_Minh")
	require.NoError(t, err)
	o := Order{ID: uuid.New(), CreatedAt: time.Date(2026, 10, 17, 9, 30, 0, 123456000, loc)}

	raw := encodeCursor(o)
	assert.Equal(t, "2026-10-17T02:30:00.123456Z,"+o.ID.String(), raw)
	c, err := decodeCursor(raw)
	require.NoError(t, err)
	assert.True(t, c.CreatedAt.Equal(o.CreatedAt))
	assert.Equal(t, o.ID, c.ID)

	for _, bad := range []string{"", "abc", "2026-10-17T02:30:00Z", "2026-10-17," + o.ID.String(), "2026-10-17T02:30:00Z,not-a-uuid"} {
		_, err := decodeCursor(bad)
		assert.Error(t, err, bad)
	}
}

func TestToViewCarriesDiscount(t *testing.T) {
	o := Order{Subtotal: 45000, DiscountTotal: 15000, Total: 30000, CampaignSnapshot: &CampaignSnapshot{Name: "Mua 2 tặng 1"}}
	v := toView(o)
	assert.Equal(t, int64(45000), v.Subtotal)
	assert.Equal(t, int64(15000), v.DiscountTotal)
	require.NotNil(t, v.CampaignName)
	assert.Equal(t, "Mua 2 tặng 1", *v.CampaignName)

	assert.Nil(t, toView(Order{Subtotal: 10000, Total: 10000}).CampaignName)
}

func TestPublicViewCarriesPaymentChoice(t *testing.T) {
	bin, account := "970436", "0123456789"
	pref := PreferenceTransfer

	body, err := json.Marshal(ToPublic(Order{PaymentPreference: &pref}, settings.Settings{BankBin: &bin, BankAccount: &account}, false))
	require.NoError(t, err)
	var fields map[string]any
	require.NoError(t, json.Unmarshal(body, &fields))
	assert.Equal(t, "transfer", fields["payment_preference"])
	assert.Equal(t, true, fields["transfer_available"])

	body, err = json.Marshal(ToPublic(Order{}, settings.Settings{}, false))
	require.NoError(t, err)
	fields = nil
	require.NoError(t, json.Unmarshal(body, &fields))
	assert.Contains(t, fields, "payment_preference", "chưa chọn vẫn có khoá, giá trị null")
	assert.Nil(t, fields["payment_preference"])
	assert.Equal(t, false, fields["transfer_available"], "chưa cài ngân hàng thì không cho chọn chuyển khoản")

	body, err = json.Marshal(ToSeller(Order{PaymentPreference: &pref}))
	require.NoError(t, err)
	fields = nil
	require.NoError(t, json.Unmarshal(body, &fields))
	assert.Equal(t, "transfer", fields["payment_preference"], "người bán thấy lựa chọn của khách")
	assert.NotContains(t, fields, "transfer_available")
}

func bindCreate(t *testing.T, body string) (CreateReq, error) {
	t.Helper()
	gin.SetMode(gin.TestMode)
	c, _ := gin.CreateTestContext(httptest.NewRecorder())
	c.Request = httptest.NewRequest(http.MethodPost, "/", strings.NewReader(body))
	var req CreateReq
	err := httpx.BindJSON(c, &req)
	return req, err
}

// Số lượng topping ngoài 1–10 bị chặn ngay ở binder, đúng vị trí phần tử, trước khi vào MergeLines.
func TestCreateReqValidatesToppingQty(t *testing.T) {
	pid, tid := uuid.New().String(), uuid.New().String()
	body := func(toppings string) string {
		return `{"phone":"0901234567","items":[{"product_id":"` + pid + `","qty":1},{"product_id":"` + pid + `","qty":1,"toppings":` + toppings + `}]}`
	}
	for qty, msg := range map[string]string{
		"0":  "Phải lớn hơn hoặc bằng 1",
		"-3": "Phải lớn hơn hoặc bằng 1",
		"11": "Phải nhỏ hơn hoặc bằng 10",
	} {
		_, err := bindCreate(t, body(`[{"id":"`+tid+`","qty":1},{"id":"`+tid+`","qty":`+qty+`}]`))
		e, ok := apperr.As(err)
		require.True(t, ok, "qty %s: %v", qty, err)
		assert.Equal(t, 422, e.Status)
		assert.Equal(t, map[string]string{"items[1].toppings[1].qty": msg}, e.Details["fields"], "qty %s", qty)
	}

	_, err := bindCreate(t, body(`[{"qty":1}]`))
	e, ok := apperr.As(err)
	require.True(t, ok)
	assert.Equal(t, map[string]string{"items[1].toppings[0].id": "Không được để trống"}, e.Details["fields"])

	req, err := bindCreate(t, body(`[{"id":"`+tid+`","qty":1},{"id":"`+tid+`","qty":10}]`))
	require.NoError(t, err)
	assert.Nil(t, req.Items[0].Toppings, "dòng không gửi toppings (client cũ) vẫn hợp lệ")
	assert.Equal(t, []ToppingReq{{ID: uuid.MustParse(tid), Qty: 1}, {ID: uuid.MustParse(tid), Qty: 10}}, req.Items[1].Toppings)

	req, err = bindCreate(t, body(`[]`))
	require.NoError(t, err)
	assert.Empty(t, req.Items[1].Toppings)
}

// Giới hạn của binder và hằng số dùng trong MergeLines, checkMoney phải là một.
func TestToppingReqLimitMatchesMaxToppingQty(t *testing.T) {
	assert.Equal(t, 10, MaxToppingQty)
}

// Đơn đặt trước khi có topping: view không có khoá toppings, các trường khác như trước.
func TestToViewOldOrderWithoutToppings(t *testing.T) {
	raw := `[{"product_id":"` + uuid.New().String() + `","name":"Trà đá","unit_price":15000,"qty":2,"sweet":"less","ice":"none","line_total":30000}]`
	var items OrderItems
	require.NoError(t, items.Scan(raw))
	body, err := json.Marshal(toView(Order{Items: items, Subtotal: 30000, Total: 30000}))
	require.NoError(t, err)
	assert.NotContains(t, string(body), "toppings")
	assert.Contains(t, string(body), `"name":"Trà đá","unit_price":15000,"qty":2,"sweet":"less","ice":"none","line_total":30000`)
}

func TestToViewCarriesToppings(t *testing.T) {
	tid := uuid.New()
	o := Order{Items: OrderItems{{Name: "Trà sữa", UnitPrice: 25000, Qty: 1, LineTotal: 32000,
		Toppings: []OrderTopping{{ID: tid, Name: "Trân châu đen", Price: 7000, Qty: 1}}}}}
	body, err := json.Marshal(toView(o))
	require.NoError(t, err)
	assert.Contains(t, string(body), `"toppings":[{"id":"`+tid.String()+`","name":"Trân châu đen","price":7000,"qty":1}]`)
}
