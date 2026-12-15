//go:build integration

package app_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/platform/db/testdb"
	"sidecup/api/internal/platform/realtime"
)

type paymentChoiceView struct {
	Status            string  `json:"status"`
	PaymentPreference *string `json:"payment_preference"`
	TransferAvailable bool    `json:"transfer_available"`
}

type vietQRView struct {
	Payload     string `json:"payload"`
	Amount      int64  `json:"amount"`
	Purpose     string `json:"purpose"`
	BankAccount string `json:"bank_account"`
}

func choosePayment(c *client, id, pref string) resp {
	return c.post("/api/orders/"+id+"/payment-preference", map[string]any{"preference": pref})
}

func TestCustomerChoosesPaymentOnce(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	cust, _ := h.customer()
	testdb.SetBank(t, h.DB, "970415", "0123456789", "NGUYEN VAN A")
	_, id := cust.placeOrder(f.Token, orderBody(line(f.Tea, 1)))

	var before paymentChoiceView
	cust.get("/api/orders/"+id).JSON(t, &before)
	assert.Nil(t, before.PaymentPreference)
	assert.True(t, before.TransferAvailable)

	r := choosePayment(cust, id, "transfer")
	assert.Equal(t, http.StatusConflict, r.Code, "quán chưa nhận đơn thì chưa chọn được")
	assert.Equal(t, "ORDER_NOT_ACCEPTED", r.ErrCode(t))
	require.Equal(t, http.StatusOK, transition(h.seller(), id, "sent", "accepted", nil).Code)

	other, _ := h.customer()
	r = choosePayment(other, id, "transfer")
	assert.Equal(t, http.StatusForbidden, r.Code)
	assert.Equal(t, "NOT_OWNER", r.ErrCode(t))

	r = choosePayment(cust, id, "card")
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "VALIDATION", r.ErrCode(t))

	r = choosePayment(cust, id, "transfer")
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	assert.Equal(t, "no-store", r.Header.Get("Cache-Control"))
	var chosen paymentChoiceView
	r.JSON(t, &chosen)
	require.NotNil(t, chosen.PaymentPreference)
	assert.Equal(t, "transfer", *chosen.PaymentPreference)
	assert.Equal(t, "accepted", chosen.Status, "chọn cách trả không đổi trạng thái đơn")
	assert.Contains(t, r.Map(t), "server_time")

	r = choosePayment(cust, id, "cod")
	assert.Equal(t, http.StatusConflict, r.Code)
	assert.Equal(t, "PAYMENT_ALREADY_CHOSEN", r.ErrCode(t))

	var seller struct {
		PaymentPreference *string `json:"payment_preference"`
	}
	h.seller().get("/api/seller/orders/"+id).JSON(t, &seller)
	require.NotNil(t, seller.PaymentPreference)
	assert.Equal(t, "transfer", *seller.PaymentPreference)

	var events int64
	h.DB.Table("order_events").Where("order_id = ?", id).Count(&events)
	assert.EqualValues(t, 2, events, "order_events chỉ ghi chuyển trạng thái")
}

func TestPaymentChoiceRejections(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	cust, _ := h.customer()
	s := h.seller()

	_, noBank := cust.placeOrder(f.Token, orderBody(line(f.Tea, 1)))
	require.Equal(t, http.StatusOK, transition(s, noBank, "sent", "accepted", nil).Code)
	var pub paymentChoiceView
	cust.get("/api/orders/"+noBank).JSON(t, &pub)
	assert.False(t, pub.TransferAvailable)
	r := choosePayment(cust, noBank, "transfer")
	assert.Equal(t, http.StatusConflict, r.Code)
	assert.Equal(t, "BANK_NOT_CONFIGURED", r.ErrCode(t))
	r = choosePayment(cust, noBank, "cod")
	require.Equal(t, http.StatusOK, r.Code, "trả khi nhận không cần tài khoản ngân hàng")
	r = choosePayment(cust, noBank, "transfer")
	assert.Equal(t, "PAYMENT_ALREADY_CHOSEN", r.ErrCode(t), "đã chọn thì báo đã chọn trước khi xét ngân hàng")

	_, closed := cust.placeOrder(f.Token, orderBody(line(f.Tea, 2)))
	require.Equal(t, http.StatusOK, transition(s, closed, "sent", "rejected", nil).Code)
	r = choosePayment(cust, closed, "cod")
	assert.Equal(t, http.StatusConflict, r.Code)
	assert.Equal(t, "INVALID_TRANSITION", r.ErrCode(t))
	r = choosePayment(cust, closed, "transfer")
	assert.Equal(t, "INVALID_TRANSITION", r.ErrCode(t), "đơn đã đóng báo đóng, không báo thiếu ngân hàng")

	r = choosePayment(cust, "00000000-0000-0000-0000-000000000000", "cod")
	assert.Equal(t, http.StatusNotFound, r.Code)
	assert.Equal(t, "ORDER_NOT_FOUND", r.ErrCode(t))
}

func TestCustomerVietQRAfterAccept(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	cust, _ := h.customer()
	s := h.seller()
	testdb.SetBank(t, h.DB, "970415", "0123456789", "NGUYEN VAN A")

	_, id := cust.placeOrder(f.Token, orderBody(line(f.Tea, 3)))

	stranger := h.client(map[string]string{"X-Client-Id": "11111111-1111-4111-8111-111111111111"})
	r := stranger.get("/api/orders/" + id + "/vietqr")
	assert.Equal(t, http.StatusConflict, r.Code)
	assert.Equal(t, "VIETQR_NOT_READY", r.ErrCode(t), "đơn còn sent thì chưa có mã")

	require.Equal(t, http.StatusOK, transition(s, id, "sent", "accepted", nil).Code)
	require.Equal(t, http.StatusOK, choosePayment(cust, id, "transfer").Code)
	r = stranger.get("/api/orders/" + id + "/vietqr")
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	assert.Equal(t, "no-store", r.Header.Get("Cache-Control"))
	var mine, sellers vietQRView
	r.JSON(t, &mine)
	s.get("/api/seller/orders/"+id+"/vietqr").JSON(t, &sellers)
	assert.Equal(t, sellers, mine, "khách và người bán thấy cùng một mã")
	assert.Equal(t, int64(45000), mine.Amount)
	assert.Equal(t, "0123456789", mine.BankAccount)

	require.Equal(t, http.StatusOK, transition(s, id, "accepted", "delivering", nil).Code)
	assert.Equal(t, http.StatusOK, stranger.get("/api/orders/"+id+"/vietqr").Code)
	r = transition(s, id, "delivering", "paid", nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	assert.Equal(t, "transfer", r.Map(t)["payment_method"], "khách chọn chuyển khoản thì đơn ghi chuyển khoản")
	r = stranger.get("/api/orders/" + id + "/vietqr")
	assert.Equal(t, http.StatusConflict, r.Code, "đơn đã thu thì thôi hiện mã")
	assert.Equal(t, "VIETQR_NOT_READY", r.ErrCode(t))

	_, cod := cust.placeOrder(f.Token, orderBody(line(f.Tea, 1)))
	require.Equal(t, http.StatusOK, transition(s, cod, "sent", "accepted", nil).Code)
	require.Equal(t, http.StatusOK, choosePayment(cust, cod, "cod").Code)
	r = cust.get("/api/orders/" + cod + "/vietqr")
	assert.Equal(t, http.StatusConflict, r.Code)
	assert.Equal(t, "VIETQR_NOT_READY", r.ErrCode(t), "khách chọn trả khi nhận thì không có mã")
	require.Equal(t, http.StatusOK, transition(s, cod, "accepted", "delivering", nil).Code)
	r = transition(s, cod, "delivering", "paid", map[string]any{"payment_method": "transfer"})
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	assert.Equal(t, "cash", r.Map(t)["payment_method"], "payment_method gửi lên bị bỏ qua, ghi theo lựa chọn của khách")

	// Người bán gỡ ngân hàng sau khi khách chọn chuyển khoản và quán đã nhận đơn.
	_, late := cust.placeOrder(f.Token, orderBody(line(f.Tea, 1)))
	require.Equal(t, http.StatusOK, transition(s, late, "sent", "accepted", nil).Code)
	require.Equal(t, http.StatusOK, choosePayment(cust, late, "transfer").Code)
	testdb.SetBank(t, h.DB, "", "", "")
	r = cust.get("/api/orders/" + late + "/vietqr")
	assert.Equal(t, http.StatusConflict, r.Code)
	assert.Equal(t, "BANK_NOT_CONFIGURED", r.ErrCode(t))
}

func TestPaymentChoicePublishesOrderUpdated(t *testing.T) {
	h := newHarness(t)
	f := h.fixture()
	s := h.seller()
	cust, cid := h.customer()
	_, id := cust.placeOrder(f.Token, orderBody(line(f.Tea, 1)))
	require.Equal(t, http.StatusOK, transition(s, id, "sent", "accepted", nil).Code)

	sellerWS := s.ws("/ws/seller")
	h.waitSubscribed(realtime.TopicSeller, 1)
	custWS := h.client(nil).ws("/ws/customer?client_id=" + cid + "&order=" + id)
	h.waitSubscribed(realtime.TopicOrder(id), 1)

	require.Equal(t, http.StatusOK, choosePayment(cust, id, "cod").Code)
	for _, conn := range []struct {
		name string
		msg  wsMsg
	}{{"seller", next(t, sellerWS, realtime.TypeOrderUpdated)}, {"customer", next(t, custWS, realtime.TypeOrderUpdated)}} {
		var v paymentChoiceView
		require.NoError(t, json.Unmarshal(conn.msg.Data, &v), conn.name)
		require.NotNil(t, v.PaymentPreference, conn.name)
		assert.Equal(t, "cod", *v.PaymentPreference, conn.name)
	}
}
