import { Landmark, MapPin, Phone, User } from "lucide-react";
import { Link } from "react-router";
import { itemOptions, menuLineDiscount, toppingsText, type SellerOrder } from "@/shared/api/orders";
import { useNow } from "@/shared/hooks/use-now";
import { formatDiscount, formatVND } from "@/shared/lib/money";
import { cancelReasonLabel, isOpen, SELLER_STATUS_LABEL } from "@/shared/lib/order-status";
import { elapsedMs, formatElapsed, formatTime, type ServerClock } from "@/shared/lib/time";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/ui/badge";
import { isLate } from "../store";
import { OrderActions } from "./order-actions";

interface Props {
  order: SellerOrder;
  clock: ServerClock | null;
  unseen?: boolean;
  onSeen?: () => void;
  linkToDetail?: boolean;
}

export function OrderCard({ order, clock, unseen, onSeen, linkToDetail = true }: Props) {
  const now = useNow(1000);
  const open = isOpen(order.status);
  const elapsed = clock ? elapsedMs(order.created_at, clock, now) : 0;
  const late = isLate(order, clock, now);

  return (
    // Chạm hoặc đưa focus bàn phím vào thẻ đều tính là đã xem.
    <article
      onClick={onSeen}
      onFocus={onSeen}
      className={cn(
        "space-y-3 rounded-xl border bg-card p-4 shadow-sm",
        late && "border-2 border-warning",
        unseen && "ring-2 ring-primary",
      )}
      aria-label={`Đơn ${order.code}`}
    >
      <header className="flex items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-2">
            {linkToDetail ? (
              <Link to={`/seller/orders/${order.id}`} className="-my-2 inline-flex min-h-11 items-center font-mono text-lg font-semibold">
                #{order.code}
              </Link>
            ) : (
              <span className="font-mono text-lg font-semibold">#{order.code}</span>
            )}
            {unseen && <Badge>Mới</Badge>}
          </p>
          <p className="text-sm font-medium">
            {order.partner_name} · {order.table_label}
          </p>
        </div>
        <div className="text-right text-sm">
          {open ? (
            <p className={cn("tabular-nums", late && "font-semibold text-destructive")}>{formatElapsed(elapsed)}</p>
          ) : (
            <Badge variant={order.status === "paid" ? "secondary" : "outline"}>{SELLER_STATUS_LABEL[order.status]}</Badge>
          )}
          <p className="text-muted-foreground">{formatTime(order.created_at)}</p>
        </div>
      </header>

      <ul className="space-y-1">
        {order.items.map((it, i) => (
          <li key={i} className="flex items-baseline justify-between gap-3">
            <span className="min-w-0">
              <span className="font-semibold">{it.qty} ×</span> {it.name}
              {itemOptions(it) && <span className="text-sm text-muted-foreground"> — {itemOptions(it)}</span>}
              {it.toppings && it.toppings.length > 0 && (
                <span className="block text-sm text-muted-foreground">{toppingsText(it.toppings, it.qty)}</span>
              )}
            </span>
            <span className="shrink-0 text-right tabular-nums">
              {it.list_price ? (
                <s className="mr-1 text-sm text-muted-foreground">{formatVND(it.line_total + menuLineDiscount(it))}</s>
              ) : null}
              {formatVND(it.line_total)}
            </span>
          </li>
        ))}
      </ul>
      {order.note && <p className="rounded-md bg-secondary px-3 py-2 text-sm">Ghi chú: {order.note}</p>}
      {(order.customer_name || order.customer_address) && (
        <dl className="space-y-1 text-sm">
          {order.customer_name && (
            <div className="flex items-start gap-1.5">
              <dt>
                <User className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
                <span className="sr-only">Tên khách</span>
              </dt>
              <dd className="min-w-0 font-medium break-words">{order.customer_name}</dd>
            </div>
          )}
          {order.customer_address && (
            <div className="flex items-start gap-1.5">
              <dt>
                <MapPin className="mt-0.5 size-4 text-muted-foreground" aria-hidden />
                <span className="sr-only">Địa chỉ</span>
              </dt>
              <dd className="min-w-0 break-words">{order.customer_address}</dd>
            </div>
          )}
        </dl>
      )}

      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2">
          <span className="text-lg font-semibold tabular-nums">{formatVND(order.total)}</span>
          {order.menu_discount && (
            <span
              title={`${order.menu_discount.name} −${order.menu_discount.percent}%: ${formatDiscount(order.menu_discount.amount)}`}
              className="rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success"
            >
              {order.menu_discount.name} −{order.menu_discount.percent}%: {formatDiscount(order.menu_discount.amount)}
            </span>
          )}
          {order.discount_total > 0 && (
            <span
              title={`Ưu đãi ${order.campaign_name ?? ""}: ${formatDiscount(order.discount_total)} · Tạm tính ${formatVND(order.subtotal)}`}
              className="rounded-full bg-success/10 px-2 py-0.5 text-xs font-semibold text-success"
            >
              Ưu đãi {formatDiscount(order.discount_total)}
            </span>
          )}
        </span>
        {order.customer_phone && (
          <a
            href={`tel:${order.customer_phone}`}
            onClick={(e) => e.stopPropagation()}
            className="-mr-2 inline-flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-primary"
          >
            <Phone className="size-4" aria-hidden /> {order.customer_phone}
          </a>
        )}
      </div>

      {open && <PaymentChoice order={order} />}
      {!open && (order.cancel_reason || order.payment_method) && (
        <p className="text-sm text-muted-foreground">
          {order.payment_method === "cash" && "Tiền mặt"}
          {order.payment_method === "transfer" && "Chuyển khoản"}
          {cancelReasonLabel(order.cancel_reason)}
        </p>
      )}
      <OrderActions order={order} />
    </article>
  );
}

// PaymentChoice: cách trả khách chọn trên trang đơn, chỉ khi đơn còn mở; đơn đóng ghi cách đã thu.
function PaymentChoice({ order }: { order: SellerOrder }) {
  if (order.payment_preference === "cod") {
    return (
      <Badge variant="outline" className="h-6">
        Trả khi nhận
      </Badge>
    );
  }
  if (order.payment_preference !== "transfer") return null;
  return (
    <div className="space-y-1 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
      <p className="flex items-center gap-1.5 font-semibold">
        <Landmark aria-hidden className="size-4 text-primary" />
        Khách chọn chuyển khoản
      </p>
      <p className="text-muted-foreground">
        Đối chiếu {formatVND(order.total)} nội dung <span className="font-mono text-foreground">{order.code}</span> trong app
        ngân hàng trước khi bấm Đã giao
      </p>
    </div>
  );
}
