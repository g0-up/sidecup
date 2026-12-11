import { Check } from "lucide-react";
import { formatDiscount } from "@/shared/lib/money";
import { cn } from "@/shared/lib/utils";
import type { CampaignSummary } from "../api";
import { bestOfferId, type Checkout, type OfferRow } from "../offers";

// TodayOffers: dải ưu đãi đang chạy trên đầu menu, cuộn ngang; khách chọn ưu đãi trong giỏ.
export function TodayOffers({ campaigns }: { campaigns: CampaignSummary[] }) {
  if (campaigns.length === 0) return null;
  return (
    <section aria-labelledby="today-offers" className="pt-3">
      <h2 id="today-offers" className="px-4 text-sm font-semibold text-muted-foreground">
        Ưu đãi hôm nay · chọn trong giỏ
      </h2>
      <div
        tabIndex={0}
        aria-label="Danh sách ưu đãi, cuộn ngang"
        className="flex snap-x snap-mandatory gap-2 overflow-x-auto px-4 pt-2 pb-1 [scrollbar-width:none]"
      >
        {campaigns.map((c) => (
          <div key={c.id} className="grid w-[220px] shrink-0 snap-start content-start gap-0.5 rounded-lg bg-secondary p-3">
            <b className="text-sm font-semibold text-navy-900">{c.name}</b>
            {c.description && <span className="text-xs text-secondary-foreground">{c.description}</span>}
          </div>
        ))}
      </div>
    </section>
  );
}

interface Props {
  rows: OfferRow[];
  selected: string | null;
  failed: boolean;
  co: Checkout;
  onSelect: (id: string | null) => void;
  onRetry: () => void;
}

// OfferList: thẻ ưu đãi trong giỏ, chọn tối đa một; bấm lại thẻ đang chọn thì bỏ chọn.
// Thẻ chưa áp được viền đứt, ghi câu gợi ý và không chọn được.
export function OfferList({ rows, selected, failed, co, onSelect, onRetry }: Props) {
  if (rows.length === 0) return null;
  const best = bestOfferId(rows);
  return (
    <section aria-labelledby="cart-offers" className="grid gap-3">
      <h3 id="cart-offers" className="font-semibold">
        Ưu đãi <span className="text-sm font-normal text-muted-foreground">· dùng 1 ưu đãi mỗi đơn</span>
      </h3>
      {co.kind === "campaign" && (
        <p role="status" className="flex items-center gap-2 rounded-md bg-success/10 px-3 py-2 text-sm font-semibold text-success">
          <Check aria-hidden className="size-[18px] shrink-0" />
          Đã áp dụng "{co.name}" · tiết kiệm {formatDiscount(co.discount)}
        </p>
      )}
      {failed && (
        <p role="status" className="flex flex-wrap items-center gap-x-2 text-sm text-muted-foreground">
          Chưa tính được ưu đãi lúc này. Bạn vẫn đặt đơn được với giá gốc.
          <button type="button" onClick={onRetry} className="min-h-11 font-semibold text-primary underline-offset-2 hover:underline">
            Thử lại
          </button>
        </p>
      )}
      <div role="radiogroup" aria-labelledby="cart-offers" className="grid gap-2">
        {rows.map((r) => {
          const on = selected === r.id;
          // Lúc tính lỗi, chưa chọn được thẻ nào cho tới khi tính lại xong.
          const off = r.state === "ineligible" || failed;
          return (
            <button
              key={r.id}
              type="button"
              role="radio"
              aria-checked={on}
              aria-disabled={off || undefined}
              onClick={() => !off && onSelect(on ? null : r.id)}
              className={cn(
                "relative grid min-h-11 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-lg border bg-background p-3 text-left",
                on && "border-success shadow-[inset_0_0_0_1px_var(--success)]",
                off && "cursor-default border-dashed bg-muted/40",
              )}
            >
              {best === r.id && (
                <span className="absolute -top-2.5 left-3 rounded-full bg-primary bg-(image:--gradient-accent) px-2 text-xs leading-[18px] font-bold text-white">
                  Tiết kiệm nhất
                </span>
              )}
              <span className="min-w-0">
                <span className={cn("block font-semibold", off && "text-muted-foreground")}>{r.name}</span>
                {r.description && <span className="block text-sm text-muted-foreground">{r.description}</span>}
              </span>
              {r.state === "eligible" ? (
                <span className="font-bold text-success tabular-nums">{formatDiscount(r.discount ?? 0)}</span>
              ) : r.state === "pending" && !failed ? (
                <span className="text-sm text-muted-foreground">Đang tính…</span>
              ) : (
                <span />
              )}
              {r.state === "ineligible" ? (
                <span className="col-span-2 text-sm text-amber-700">{r.hint}</span>
              ) : (
                r.state === "eligible" && !failed && (
                  <span
                    aria-hidden
                    className={cn(
                      "col-start-2 row-start-2 inline-flex min-h-8 items-center gap-1 justify-self-end rounded-full border border-primary px-3 text-sm font-semibold text-primary",
                      on && "border-success bg-success text-white",
                    )}
                  >
                    {on && <Check className="size-3.5" />}
                    {on ? "Đã áp dụng" : "Áp dụng"}
                  </span>
                )
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}
