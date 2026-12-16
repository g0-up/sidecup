import { itemOptions, toppingsText } from "@/shared/api/orders";
import { formatDiscount, formatVND } from "@/shared/lib/money";
import type { PublicOrder } from "../api";

export function OrderItems({ order }: { order: PublicOrder }) {
  return (
    <section className="rounded-lg border">
      <ul className="divide-y">
        {order.items.map((it, i) => {
          const opts = itemOptions(it);
          return (
            <li key={i} className="flex items-start justify-between gap-3 p-3">
              <div>
                <p className="font-medium">
                  {it.qty} × {it.name}
                </p>
                {opts && <p className="text-sm text-muted-foreground">{opts}</p>}
                {it.toppings && it.toppings.length > 0 && (
                  <p className="text-sm text-muted-foreground">{toppingsText(it.toppings, it.qty)}</p>
                )}
              </div>
              {it.discount ? (
                <span className="text-right tabular-nums">
                  <s className="text-muted-foreground">{formatVND(it.line_total)}</s>{" "}
                  <b>{formatVND(it.line_total - it.discount)}</b>
                </span>
              ) : (
                <span className="tabular-nums">{formatVND(it.line_total)}</span>
              )}
            </li>
          );
        })}
      </ul>
      {order.note && <p className="border-t p-3 text-sm text-muted-foreground">Ghi chú: {order.note}</p>}
      {order.discount_total > 0 && (
        <div className="grid gap-1 border-t p-3 text-sm">
          <p className="flex justify-between gap-3">
            <span>Tạm tính</span>
            <span className="tabular-nums">{formatVND(order.subtotal)}</span>
          </p>
          <p className="flex justify-between gap-3">
            <span>Ưu đãi {order.campaign_name}</span>
            <span className="font-semibold whitespace-nowrap text-success tabular-nums">
              {formatDiscount(order.discount_total)}
            </span>
          </p>
        </div>
      )}
      <div className="flex justify-between border-t p-3 font-semibold">
        <span>Tổng</span>
        <span className="tabular-nums">{formatVND(order.total)}</span>
      </div>
    </section>
  );
}
