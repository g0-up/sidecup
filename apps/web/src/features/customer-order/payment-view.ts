import type { PublicOrder } from "@/shared/api/orders";
import { isOpen } from "@/shared/lib/order-status";

// PaymentView là một trạng thái của khối thanh toán trên trang đơn.
// - paid: đã thu tiền; refund-note: đơn đóng sau khi khách có thể đã thấy mã chuyển khoản; none: đơn đóng còn lại.
// - cod-only: quán chưa cài ngân hàng nên chỉ trả khi nhận; choose: chưa chọn.
// - cod / transfer-wait / transfer: đã chọn; transfer-wait là chờ quán nhận đơn mới hiện mã.
export type PaymentView = "paid" | "refund-note" | "none" | "cod-only" | "choose" | "cod" | "transfer-wait" | "transfer";

type PaymentFields = Pick<PublicOrder, "status" | "payment_preference" | "transfer_available" | "accepted_at">;

export function paymentView(o: PaymentFields): PaymentView {
  if (o.status === "paid") return "paid";
  if (!isOpen(o.status)) {
    // Mã chỉ hiện từ lúc quán nhận đơn, nên đơn chưa từng được nhận thì khách chưa thể chuyển tiền.
    return o.payment_preference === "transfer" && o.accepted_at ? "refund-note" : "none";
  }
  if (o.payment_preference === "cod") return "cod";
  if (o.payment_preference === "transfer") return o.status === "sent" ? "transfer-wait" : "transfer";
  return o.transfer_available ? "choose" : "cod-only";
}
