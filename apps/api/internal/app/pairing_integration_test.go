//go:build integration

package app_test

import (
	"encoding/json"
	"net/http"
	"testing"

	"github.com/google/uuid"
	"github.com/stretchr/testify/assert"
	"github.com/stretchr/testify/require"

	"sidecup/api/internal/platform/db/testdb"
	"sidecup/api/internal/platform/realtime"
)

type pairedView struct {
	ID              string  `json:"id"`
	Temperature     string  `json:"temperature"`
	PairedProductID *string `json:"paired_product_id"`
}

type customerProduct struct {
	ID      string  `json:"id"`
	GroupID *string `json:"group_id"`
}

// pairBody là body sửa món đầy đủ; extra ghi đè hoặc thêm trường (ví dụ paired_product_id).
func pairBody(name, temperature string, volume int, menuID uuid.UUID, extra map[string]any) map[string]any {
	b := map[string]any{
		"name": name, "price": 25000, "has_sweet": true, "has_ice": temperature == "cold",
		"temperature": temperature, "volume_ml": volume, "menu_ids": []uuid.UUID{menuID},
	}
	for k, v := range extra {
		b[k] = v
	}
	return b
}

func createProduct(t *testing.T, s *client, body map[string]any) pairedView {
	t.Helper()
	r := s.post("/api/seller/products", body)
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var v pairedView
	r.JSON(t, &v)
	return v
}

func sellerProducts(t *testing.T, s *client) map[string]pairedView {
	t.Helper()
	var list struct {
		Products []pairedView `json:"products"`
	}
	s.get("/api/seller/products").JSON(t, &list)
	out := map[string]pairedView{}
	for _, p := range list.Products {
		out[p.ID] = p
	}
	return out
}

func customerGroups(t *testing.T, c *client, token string) map[string]*string {
	t.Helper()
	var m struct {
		Products []customerProduct `json:"products"`
	}
	r := c.get("/api/t/" + token)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &m)
	out := map[string]*string{}
	for _, p := range m.Products {
		out[p.ID] = p.GroupID
	}
	return out
}

func TestProductPairing(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	cust, _ := h.customer()

	a := createProduct(t, s, pairBody("Cacao bạc hà", "cold", 500, f.MenuID, nil))
	b := createProduct(t, s, pairBody("Cacao bạc hà", "hot", 360, f.MenuID, nil))
	assert.Nil(t, a.PairedProductID)

	r := s.put("/api/seller/products/"+a.ID, pairBody("Cacao bạc hà", "cold", 500, f.MenuID,
		map[string]any{"paired_product_id": b.ID}))
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	var av pairedView
	r.JSON(t, &av)
	require.NotNil(t, av.PairedProductID)
	assert.Equal(t, b.ID, *av.PairedProductID)

	list := sellerProducts(t, s)
	require.NotNil(t, list[b.ID].PairedProductID)
	assert.Equal(t, a.ID, *list[b.ID].PairedProductID)
	assert.Nil(t, list[f.Tea.String()].PairedProductID)

	groups := customerGroups(t, cust, f.Token)
	require.NotNil(t, groups[a.ID])
	require.NotNil(t, groups[b.ID])
	assert.Equal(t, *groups[a.ID], *groups[b.ID])
	assert.Nil(t, groups[f.Tea.String()])

	// Trường vắng giữ cặp.
	r = s.put("/api/seller/products/"+a.ID, pairBody("Cacao bạc hà lạnh", "cold", 500, f.MenuID, nil))
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r.JSON(t, &av)
	require.NotNil(t, av.PairedProductID)
	assert.Equal(t, b.ID, *av.PairedProductID)

	// null bỏ ghép cả hai món.
	r = s.put("/api/seller/products/"+b.ID, pairBody("Cacao bạc hà", "hot", 360, f.MenuID,
		map[string]any{"paired_product_id": nil}))
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	list = sellerProducts(t, s)
	assert.Nil(t, list[a.ID].PairedProductID)
	assert.Nil(t, list[b.ID].PairedProductID)
	groups = customerGroups(t, cust, f.Token)
	assert.Nil(t, groups[a.ID])
	assert.Nil(t, groups[b.ID])
}

func TestProductPairingValidation(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()

	a := createProduct(t, s, pairBody("Cacao", "cold", 500, f.MenuID, nil))
	b := createProduct(t, s, pairBody("Cacao", "hot", 360, f.MenuID, nil))
	c := createProduct(t, s, pairBody("Trà gừng", "hot", 300, f.MenuID, nil))
	d := createProduct(t, s, pairBody("Ca cao nóng", "hot", 300, f.MenuID, nil))
	e := createProduct(t, s, pairBody("Trà đào", "cold", 500, f.MenuID, nil))

	pair := func(id string, temp string, vol int, paired any) resp {
		return s.put("/api/seller/products/"+id, pairBody("Món", temp, vol, f.MenuID, map[string]any{"paired_product_id": paired}))
	}
	require.Equal(t, http.StatusOK, pair(e.ID, "cold", 500, c.ID).Code)

	for name, tc := range map[string]struct {
		paired any
		msg    string
	}{
		"same temperature": {e.ID, "Chỉ ghép được món nóng với món lạnh"},
		"paired elsewhere": {c.ID, "Món này đã ghép với món khác"},
		"unknown":          {uuid.NewString(), "Món ghép không tồn tại"},
		"self":             {a.ID, "Không thể ghép món với chính nó"},
		"bad uuid":         {"x", "Sai kiểu dữ liệu"},
	} {
		r := pair(a.ID, "cold", 500, tc.paired)
		assert.Equal(t, http.StatusUnprocessableEntity, r.Code, name)
		assert.Equal(t, tc.msg, fieldErr(t, r)["paired_product_id"], name)
	}

	require.Equal(t, http.StatusOK, pair(a.ID, "cold", 500, b.ID).Code)

	// Đổi loại món mà vẫn giữ cặp (vắng trường hoặc cùng id) bị chặn ở ô loại món.
	r := s.put("/api/seller/products/"+a.ID, pairBody("Cacao", "hot", 500, f.MenuID, nil))
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Món đang ghép với món khác loại; bỏ ghép trước khi đổi loại", fieldErr(t, r)["temperature"])
	r = pair(a.ID, "hot", 500, b.ID)
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Contains(t, fieldErr(t, r), "temperature")

	// Ghép lại sang món khác: món cũ được bỏ ghép.
	require.Equal(t, http.StatusOK, pair(a.ID, "cold", 500, d.ID).Code)
	list := sellerProducts(t, s)
	assert.Nil(t, list[b.ID].PairedProductID)
	require.NotNil(t, list[d.ID].PairedProductID)
	assert.Equal(t, a.ID, *list[d.ID].PairedProductID)

	// Đổi loại cùng lúc bỏ ghép thì được.
	r = pair(a.ID, "hot", 360, nil)
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	list = sellerProducts(t, s)
	assert.Equal(t, "hot", list[a.ID].Temperature)
	assert.Nil(t, list[a.ID].PairedProductID)
	assert.Nil(t, list[d.ID].PairedProductID)

	// Tạo món kèm ghép.
	n := createProduct(t, s, pairBody("Trà gừng đá", "cold", 500, f.MenuID, map[string]any{"paired_product_id": b.ID}))
	require.NotNil(t, n.PairedProductID)
	assert.Equal(t, b.ID, *n.PairedProductID)
	r = s.post("/api/seller/products", pairBody("Trùng", "cold", 500, f.MenuID, map[string]any{"paired_product_id": b.ID}))
	assert.Equal(t, http.StatusUnprocessableEntity, r.Code)
	assert.Equal(t, "Món này đã ghép với món khác", fieldErr(t, r)["paired_product_id"])

	// Món không tồn tại vẫn trả 404, không phải lỗi ghép.
	r = s.put("/api/seller/products/"+uuid.NewString(), pairBody("X", "cold", 500, f.MenuID, nil))
	assert.Equal(t, http.StatusNotFound, r.Code)
}

func TestPairingBroadcastsMenuUpdate(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	hot := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Cacao bạc hà", Price: 25000, Hot: true, VolumeML: ml(360)})
	testdb.ShowProduct(t, h.DB, f.PartnerID, hot)

	_, cid := h.customer()
	ws := h.client(nil).ws("/ws/customer?client_id=" + cid + "&token=" + f.Token)
	h.waitSubscribed(realtime.TopicMenu(f.Token), 1)

	groupsOf := func(m wsMsg) map[string]*string {
		var data struct {
			Products []customerProduct `json:"products"`
		}
		require.NoError(t, json.Unmarshal(m.Data, &data))
		out := map[string]*string{}
		for _, p := range data.Products {
			out[p.ID] = p.GroupID
		}
		return out
	}

	r := s.put("/api/seller/products/"+f.Tea.String(), pairBody("Trà đá", "cold", 500, f.MenuID,
		map[string]any{"paired_product_id": hot}))
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	g := groupsOf(next(t, ws, realtime.TypeMenuUpdated))
	require.NotNil(t, g[f.Tea.String()])
	require.NotNil(t, g[hot.String()])
	assert.Equal(t, *g[f.Tea.String()], *g[hot.String()])

	r = s.put("/api/seller/products/"+hot.String(), pairBody("Cacao bạc hà", "hot", 360, f.MenuID,
		map[string]any{"paired_product_id": nil}))
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	g = groupsOf(next(t, ws, realtime.TypeMenuUpdated))
	assert.Nil(t, g[f.Tea.String()])
	assert.Nil(t, g[hot.String()])
}

func TestOrderBothTemperaturesOfPair(t *testing.T) {
	h := newHarness(t)
	s := h.seller()
	f := h.fixture()
	cold := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Cacao bạc hà", Price: 30000, VolumeML: ml(500)})
	hot := testdb.SeedProduct(t, h.DB, testdb.ProductOpts{Name: "Cacao bạc hà", Price: 25000, Hot: true, VolumeML: ml(360)})
	testdb.ShowProduct(t, h.DB, f.PartnerID, cold)
	testdb.ShowProduct(t, h.DB, f.PartnerID, hot)
	testdb.PairProducts(t, h.DB, cold, hot)
	cust, _ := h.customer()

	r, id := cust.placeOrder(f.Token, orderBody(line(hot, 1), line(cold, 1)))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
	var o struct {
		Items []struct {
			ProductID   string  `json:"product_id"`
			Temperature *string `json:"temperature"`
			VolumeML    *int    `json:"volume_ml"`
		} `json:"items"`
	}
	r.JSON(t, &o)
	require.Len(t, o.Items, 2)
	assert.Equal(t, hot.String(), o.Items[0].ProductID)
	assert.Equal(t, "hot", *o.Items[0].Temperature)
	assert.Equal(t, ml(360), o.Items[0].VolumeML)
	assert.Equal(t, "cold", *o.Items[1].Temperature)
	assert.Equal(t, ml(500), o.Items[1].VolumeML)

	var summary string
	require.NoError(t, h.DB.Raw(`SELECT payload->>'items_summary' FROM notification_outbox WHERE order_id = ?`, id).Row().Scan(&summary))
	assert.Contains(t, summary, "nóng, 360ml")
	assert.Contains(t, summary, "lạnh, 500ml")

	// Bỏ ghép rồi đặt lại món lạnh: dòng giỏ cũ (theo product_id) vẫn đặt được.
	r = s.put("/api/seller/products/"+hot.String(), pairBody("Cacao bạc hà", "hot", 360, f.MenuID,
		map[string]any{"paired_product_id": nil}))
	require.Equal(t, http.StatusOK, r.Code, string(r.Body))
	r, _ = cust.placeOrder(f.Token, orderBody(line(cold, 1)))
	require.Equal(t, http.StatusCreated, r.Code, string(r.Body))
}
