import { Minus, Plus } from "lucide-react";
import { useRef } from "react";
import { formatVND } from "@/shared/lib/money";
import { TEMP_ICON, TEMP_TEXT, type Temperature } from "@/shared/lib/product-badge";
import { cn } from "@/shared/lib/utils";
import type { MenuVariant } from "../api";

interface Props {
  name: string;
  variant: MenuVariant;
  // Tổng số ly loại này trong giỏ, cộng mọi dòng khác ngọt/đá.
  qty: number;
  canAdd: boolean;
  onAdd: () => void;
  onRemove: () => void;
}

const TONE: Record<Temperature, { row: string; text: string; plus: string; minus: string }> = {
  cold: {
    row: "bg-temp-cold-bg",
    text: "text-temp-cold",
    plus: "bg-temp-cold text-white",
    minus: "border-temp-cold text-temp-cold",
  },
  hot: {
    row: "bg-temp-hot-bg",
    text: "text-temp-hot",
    plus: "bg-temp-hot text-white",
    minus: "border-temp-hot text-temp-hot",
  },
};

// VariantRow: một dòng "❄️ Lạnh / 500ml  25.000đ  − 1 +" trên thẻ món, nền theo loại; dung tích xuống dòng dưới
// để nhãn không gãy giữa chừng cạnh ảnh 96px trên máy 360px.
// Loại hết vẫn hiện để khách biết quán có bán, nhưng gạch chữ, ghi "Hết" và không có nút thêm.
export function VariantRow({ name, variant: v, qty, canAdd, onAdd, onRemove }: Props) {
  const t = v.temperature;
  const tone = TONE[t];
  const kind = TEMP_TEXT[t].toLowerCase();
  const plusRef = useRef<HTMLButtonElement>(null);
  const label = (
    <span className="flex min-w-0 flex-1 flex-col text-sm leading-tight font-semibold whitespace-nowrap">
      <span>
        <span aria-hidden="true">{TEMP_ICON[t]} </span>
        {TEMP_TEXT[t]}
      </span>
      {v.volume_ml ? <span className="text-[13px] font-medium">{v.volume_ml}ml</span> : null}
    </span>
  );

  if (!v.available) {
    return (
      <div className="mt-2 flex min-h-13 items-center gap-2 rounded-lg bg-muted py-0.5 pr-3 pl-2.5 text-muted-foreground">
        <span className="flex min-w-0 flex-1 line-through">{label}</span>
        <span className="text-sm font-semibold text-destructive">Hết</span>
      </div>
    );
  }

  return (
    <div className={cn("mt-2 flex min-h-13 items-center gap-1.5 rounded-lg py-0.5 pr-1 pl-2.5", tone.row, tone.text)}>
      {label}
      <span className="text-[15px] font-bold tabular-nums">{formatVND(v.price)}</span>
      <span className="inline-flex items-center">
        {qty > 0 && (
          <>
            <button
              type="button"
              aria-label={`Bớt 1 ${name} ${kind}`}
              onClick={() => {
                // Ly cuối: nút − sắp biến mất, đưa focus sang nút + cùng dòng thay vì rơi về đầu trang.
                if (qty === 1) plusRef.current?.focus();
                onRemove();
              }}
              className={cn(
                "flex size-11 items-center justify-center rounded-full border-[1.5px] bg-background transition-transform duration-(--duration-fast) active:scale-95",
                tone.minus,
              )}
            >
              <Minus aria-hidden className="size-5" />
            </button>
            <span className="min-w-7 text-center font-bold tabular-nums">
              {qty}
            </span>
          </>
        )}
        <button
          ref={plusRef}
          type="button"
          aria-label={`Thêm 1 ${name} ${kind}`}
          disabled={!canAdd}
          onClick={onAdd}
          className={cn(
            "flex size-11 items-center justify-center rounded-full transition-transform duration-(--duration-fast) active:scale-95 disabled:opacity-50",
            tone.plus,
          )}
        >
          <Plus aria-hidden className="size-5" />
        </button>
      </span>
    </div>
  );
}
