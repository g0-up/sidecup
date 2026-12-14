package orders

import (
	"context"
	"encoding/json"
	"testing"
	"time"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/features/settings"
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
