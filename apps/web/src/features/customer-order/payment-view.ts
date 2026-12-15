import type { PublicOrder } from "@/shared/api/orders";
import { isOpen } from "@/shared/lib/order-status";

// PaymentView là một trạng thái của khối thanh toán trên trang đơn.
// - paid: đã thu tiền; refund-note: đơn đóng sau khi khách có thể đã thấy mã chuyển khoản; none: đơn đóng còn lại.
// - pending: quán chưa nhận đơn nên chưa hỏi cách trả, để khách không chuyển tiền cho đơn có thể bị từ chối.
// - cod-only: quán chưa cài ngân hàng nên chỉ trả khi nhận; choose: chưa chọn.
// - cod / transfer: đã chọn; chọn chuyển khoản là thấy mã ngay vì quán đã nhận đơn.
export type PaymentView = "paid" | "refund-note" | "none" | "pending" | "cod-only" | "choose" | "cod" | "transfer";

type PaymentFields = Pick<PublicOrder, "status" | "payment_preference" | "transfer_available" | "accepted_at">;

export function paymentView(o: PaymentFields): PaymentView {
  if (o.status === "paid") return "paid";
  if (!isOpen(o.status)) {
    // Mã chỉ hiện từ lúc quán nhận đơn, nên đơn chưa từng được nhận thì khách chưa thể chuyển tiền.
    return o.payment_preference === "transfer" && o.accepted_at ? "refund-note" : "none";
  }
  // Quán chưa cài ngân hàng thì không có gì để chọn: câu "trả khi nhận" hiện từ lúc gửi đơn.
  if (o.status === "sent") return o.transfer_available ? "pending" : "cod-only";
  if (o.payment_preference === "cod") return "cod";
  if (o.payment_preference === "transfer") return "transfer";
  return o.transfer_available ? "choose" : "cod-only";
}
