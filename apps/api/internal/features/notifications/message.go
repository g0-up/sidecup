package notifications

import (
	"fmt"
	"strings"

	"sidecup/api/internal/features/reports"
)

// customerStatusLabels khớp nhãn khách thấy trên trang theo dõi đơn (web: CUSTOMER_STATUS_LABEL).
// Riêng `rejected` ghi đủ cả lời xin lỗi và lời hẹn liên hệ như trang đơn, vì tin Zalo không có dòng phụ.
var customerStatusLabels = map[string]string{
	"accepted":   "Quán đã nhận, đang pha",
	"delivering": "Đang mang ra",
	"paid":       "Đã nhận nước",
	"rejected":   "Xin lỗi quý khách, món đang tạm hết. Tiện xin phép liên hệ trực tiếp với quý khách trong 5 phút để đổi món",
}

// Đơn tự huỷ là trạng thái huỷ duy nhất báo khách (khách tự huỷ thì đã biết).
const timeoutCancelLabel = "Đã huỷ do quán không nhận kịp"

// RenderCustomerStatus dựng tin Zalo gửi khách khi đơn đổi trạng thái: từng dòng món kèm giá trước dòng Tổng
// (payload cũ không có dòng món thì in như trước). Không chứa SĐT.
// Tin "Đang mang ra" chỉ có mã đơn, trạng thái và link: khách đã nhận đủ món và tổng ở tin quán nhận đơn,
// nhắc lại cả đơn dài chỉ để đổi một dòng trạng thái thì khó đọc.
func RenderCustomerStatus(p Payload) string {
	label, ok := customerStatusLabels[p.Status]
	if !ok {
		label = timeoutCancelLabel
		if p.Status != "cancelled" {
			label = p.Status
		}
	}
	var b strings.Builder
	fmt.Fprintf(&b, "TienDoUong – đơn #%s\n", p.Code)
	if p.Status == "delivering" {
		fmt.Fprintf(&b, "Trạng thái: %s", label)
		if p.OrderURL != "" {
			fmt.Fprintf(&b, "\nXem đơn: %s", p.OrderURL)
		}
		return b.String()
	}
	fmt.Fprintf(&b, "%s · Bàn %s\n", p.PartnerName, p.TableLabel)
	fmt.Fprintf(&b, "Trạng thái: %s\n", label)
	for _, line := range p.ItemLines {
		fmt.Fprintf(&b, "%s\n", line)
	}
	// Giá ở dòng món đã là giá sau giảm toàn menu, nên phần giảm chỉ ghi chú lại chứ không trừ thêm:
	// các dòng món trừ ưu đãi phải ra đúng Tổng.
	if p.MenuDiscountTotal > 0 {
		fmt.Fprintf(&b, "Giá món đã giảm %s −%d%% (bớt %s)\n", p.MenuDiscountName, p.MenuDiscountPercent, reports.FormatVND(p.MenuDiscountTotal))
	}
	if p.DiscountTotal > 0 {
		fmt.Fprintf(&b, "Ưu đãi %s: −%s\n", p.CampaignName, reports.FormatVND(p.DiscountTotal))
	}
	fmt.Fprintf(&b, "Tổng: %s", reports.FormatVND(p.Total))
	if p.OrderURL != "" {
		fmt.Fprintf(&b, "\nXem đơn: %s", p.OrderURL)
	}
	return b.String()
}
