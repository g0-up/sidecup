package notifications

import (
	"testing"

	"github.com/stretchr/testify/assert"
)

func TestRenderCustomerStatusUsesTheCustomerLabels(t *testing.T) {
	cases := map[string]string{
		"accepted":   "Trạng thái: Quán đã nhận, đang pha",
		"delivering": "Trạng thái: Đang mang ra",
		"paid":       "Trạng thái: Đã nhận nước",
		"rejected":   "Trạng thái: Xin lỗi quý khách, món đang tạm hết. Tiện xin phép liên hệ trực tiếp với quý khách trong 5 phút để đổi món",
		"cancelled":  "Trạng thái: Đã huỷ do quán không nhận kịp",
	}
	for status, want := range cases {
		assert.Contains(t, RenderCustomerStatus(Payload{Status: status}), want, status)
	}
}

func TestRenderCustomerStatusLayout(t *testing.T) {
	got := RenderCustomerStatus(Payload{
		Code: "A1B2", PartnerName: "Văn phòng ABC", TableLabel: "3", Status: "accepted",
		Total: 1035000, OrderURL: "https://sidecup.vn/o/abc",
	})
	assert.Equal(t, "TienDoUong – đơn #A1B2\nVăn phòng ABC · Bàn 3\nTrạng thái: Quán đã nhận, đang pha\nTổng: 1.035.000đ\nXem đơn: https://sidecup.vn/o/abc", got)
}

func TestRenderDeliveringIsShort(t *testing.T) {
	p := Payload{
		Code: "A1B2", PartnerName: "Văn phòng ABC", TableLabel: "3", Status: "delivering", Total: 55000,
		ItemLines:     []string{"1 Bánh mì: 30.000đ", "1 Cà phê sữa (lạnh, 500ml): 25.000đ"},
		DiscountTotal: 5000, CampaignName: "Giờ vàng",
		OrderURL: "https://sidecup.vn/o/abc",
	}
	assert.Equal(t, "TienDoUong – đơn #A1B2\nTrạng thái: Đang mang ra\nXem đơn: https://sidecup.vn/o/abc", RenderCustomerStatus(p),
		"tin mang ra không nhắc lại món, ưu đãi và tổng đã có ở tin quán nhận đơn")
	p.OrderURL = ""
	assert.Equal(t, "TienDoUong – đơn #A1B2\nTrạng thái: Đang mang ra", RenderCustomerStatus(p))
}

func TestRenderCustomerStatusListsLinesBeforeTotal(t *testing.T) {
	got := RenderCustomerStatus(Payload{
		Code: "A1B2", PartnerName: "Văn phòng ABC", TableLabel: "3", Status: "accepted", Total: 55000,
		ItemLines: []string{"1 Bánh mì: 30.000đ", "1 Cà phê sữa (lạnh, 500ml): 25.000đ"},
		OrderURL:  "https://sidecup.vn/o/abc",
	})
	assert.Equal(t, "TienDoUong – đơn #A1B2\nVăn phòng ABC · Bàn 3\nTrạng thái: Quán đã nhận, đang pha\n"+
		"1 Bánh mì: 30.000đ\n1 Cà phê sữa (lạnh, 500ml): 25.000đ\nTổng: 55.000đ\nXem đơn: https://sidecup.vn/o/abc", got)
}

func TestRenderShowsCampaignDiscount(t *testing.T) {
	got := RenderCustomerStatus(Payload{Status: "accepted", Total: 30000, DiscountTotal: 15000, CampaignName: "Mua 2 tặng 1"})
	assert.Contains(t, got, "Ưu đãi Mua 2 tặng 1: −15.000đ\nTổng: 30.000đ")
	assert.NotContains(t, RenderCustomerStatus(Payload{Status: "accepted", Total: 30000}), "Ưu đãi")
}

// Dòng món in giá đã giảm toàn menu (24.000đ thay cho 25.000đ), nên phần giảm toàn menu chỉ là ghi chú:
// cộng dòng món rồi trừ ưu đãi ra đúng Tổng (48.000 − 15.000 = 33.000).
func TestRenderShowsMenuDiscountBeforeCampaign(t *testing.T) {
	got := RenderCustomerStatus(Payload{Status: "accepted", Total: 33000, DiscountTotal: 15000, CampaignName: "Mua 2 tặng 1",
		ItemLines:         []string{"2 Cà phê sữa (lạnh, 500ml): 48.000đ"},
		MenuDiscountTotal: 2000, MenuDiscountName: "Khai trương", MenuDiscountPercent: 5})
	assert.Contains(t, got, "2 Cà phê sữa (lạnh, 500ml): 48.000đ\nGiá món đã giảm Khai trương −5% (bớt 2.000đ)\n"+
		"Ưu đãi Mua 2 tặng 1: −15.000đ\nTổng: 33.000đ")
	assert.NotContains(t, got, ": −2.000đ")
	assert.NotContains(t, RenderCustomerStatus(Payload{Status: "accepted", Total: 30000}), "−")
}
