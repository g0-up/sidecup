import { Banknote, Check, Clock, Landmark } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { isApiError } from "@/shared/api/errors";
import type { PaymentPreference } from "@/shared/api/orders";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { choosePayment, type PublicOrder } from "../api";
import { paymentView } from "../payment-view";
import { TransferDetails } from "./transfer-details";

interface Props {
  order: PublicOrder;
  onChange: (order: PublicOrder, serverTime: string) => void;
  onConflict: () => Promise<void>;
}

const CHOICES: { value: PaymentPreference; title: string; body: string; icon: ReactNode }[] = [
  {
    value: "transfer",
    title: "Chuyển khoản ngay",
    body: "Chuyển trước, nhận nước là xong, không cần chờ thối tiền",
    icon: <Landmark aria-hidden className="size-5" />,
  },
  {
    value: "cod",
    title: "Trả khi nhận nước",
    body: "Tiền mặt hoặc chuyển khoản lúc người bán mang ra",
    icon: <Banknote aria-hidden className="size-5" />,
  },
];

// PaymentSection: khách chọn cách trả một lần trên trang đơn, rồi thấy mã chuyển khoản khi quán đã nhận đơn.
export function PaymentSection({ order, onChange, onConflict }: Props) {
  switch (paymentView(order)) {
    case "paid":
      return (
        <p role="status" className="flex items-center justify-center gap-2 rounded-lg bg-muted p-3 text-sm font-medium">
          <Check aria-hidden className="size-4 text-primary" />
          Đã thanh toán · {order.payment_method === "transfer" ? "Chuyển khoản" : "Tiền mặt"}
        </p>
      );
    case "refund-note":
      return (
        <p className="text-center text-sm text-muted-foreground">
          Nếu bạn đã chuyển khoản cho đơn này, người bán sẽ liên hệ để hoàn tiền.
        </p>
      );
    case "none":
      return null;
    case "cod-only":
      return <p className="text-center text-sm text-muted-foreground">Trả tiền khi nhận nước: tiền mặt hoặc chuyển khoản</p>;
    case "choose":
      return <PaymentChoice order={order} onChange={onChange} onConflict={onConflict} />;
    case "cod":
      return <p className="text-center text-sm text-muted-foreground">Bạn trả khi nhận nước: tiền mặt hoặc chuyển khoản</p>;
    case "transfer-wait":
      return (
        <p role="status" className="flex items-start gap-2 rounded-lg border bg-muted/50 p-3 text-sm">
          <Clock aria-hidden className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          Mã chuyển khoản sẽ hiện ngay khi quán nhận đơn, để bạn không chuyển tiền cho đơn bị từ chối.
        </p>
      );
    case "transfer":
      return <TransferDetails order={order} />;
  }
}

function PaymentChoice({ order, onChange, onConflict }: Props) {
  const titleId = useId();
  const [picked, setPicked] = useState<PaymentPreference | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notOwner, setNotOwner] = useState(false);

  async function onConfirm() {
    if (!picked) return;
    setSaving(true);
    setError(null);
    try {
      const { server_time, ...o } = await choosePayment(order.id, picked);
      onChange(o, server_time);
    } catch (e) {
      // 409: đã chọn ở tab khác, đơn vừa đóng hoặc quán vừa gỡ ngân hàng → tải lại để hiện đúng.
      if (isApiError(e) && e.status === 409) await onConflict();
      // Mở đơn trên trình duyệt khác máy đặt (ví dụ link trong tin Zalo): không chọn được, bỏ nhóm chọn.
      else if (isApiError(e) && e.status === 403) setNotOwner(true);
      else setError(isApiError(e) ? e.message : "Chưa lưu được lựa chọn, vui lòng thử lại");
    } finally {
      setSaving(false);
    }
  }

  if (notOwner) {
    return (
      <p role="status" className="text-center text-sm text-muted-foreground">
        Chỉ máy đã đặt đơn mới chọn được cách trả. Bạn trả khi nhận nước: tiền mặt hoặc chuyển khoản.
      </p>
    );
  }

  return (
    <section aria-labelledby={titleId} className="space-y-3">
      <h2 id={titleId} className="font-semibold">
        Bạn muốn trả tiền thế nào?
      </h2>
      <div role="radiogroup" aria-labelledby={titleId} className="grid gap-2">
        {CHOICES.map((c) => {
          const checked = picked === c.value;
          return (
            <button
              key={c.value}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={saving}
              onClick={() => setPicked(c.value)}
              className={cn(
                "flex min-h-11 items-start gap-3 rounded-lg border p-3 text-left transition-colors duration-(--duration-fast) disabled:opacity-60",
                checked ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-input bg-background",
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2",
                  checked ? "border-primary" : "border-muted-foreground/50",
                )}
              >
                {checked && <span className="size-2.5 rounded-full bg-primary" />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 font-medium">
                  {c.icon}
                  {c.title}
                </span>
                <span className="mt-0.5 block text-sm text-muted-foreground">{c.body}</span>
              </span>
            </button>
          );
        })}
      </div>
      <Button size="lg" className="min-h-11 w-full" disabled={!picked || saving} onClick={() => void onConfirm()}>
        {saving ? "Đang lưu…" : "Xác nhận"}
      </Button>
      <p className="text-center text-xs text-muted-foreground">Chọn xong không đổi được</p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </section>
  );
}
