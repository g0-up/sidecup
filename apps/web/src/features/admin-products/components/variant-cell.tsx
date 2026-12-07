import { useEffect, useRef } from "react";
import { formatVND } from "@/shared/lib/money";
import { TEMP_COLOR, TEMP_ICON, TEMP_TEXT, type Temperature } from "@/shared/lib/product-badge";
import { cn } from "@/shared/lib/utils";
import { Switch } from "@/shared/ui/switch";
import type { Variant } from "../api";

const CELL_TONE: Record<Temperature, string> = {
  cold: "border-temp-cold bg-temp-cold-bg",
  hot: "border-temp-hot bg-temp-hot-bg",
};

interface Props {
  productName: string;
  temperature: Temperature;
  variant: Variant | undefined;
  // Món vừa tạo: đưa focus vào ô lạnh để người bán thêm loại ngay.
  autoFocus?: boolean;
  onEdit: () => void;
  onToggle: (available: boolean) => void;
}

// Một ô của bảng giá: loại đã có thì hiện giá · ml và công tắc còn/hết; chưa có thì là nút "+ Thêm lạnh/nóng".
export function VariantCell({ productName, temperature: t, variant, autoFocus, onEdit, onToggle }: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  const word = TEMP_TEXT[t].toLowerCase();

  if (!variant) {
    return (
      <button
        ref={ref}
        type="button"
        onClick={onEdit}
        aria-label={`Thêm loại ${word} cho ${productName}`}
        className="flex min-h-11 w-full items-center justify-center rounded-md border-[1.5px] border-dashed border-border bg-background px-2 text-sm font-semibold text-muted-foreground hover:bg-accent"
      >
        + Thêm {word}
      </button>
    );
  }

  const on = variant.available;
  return (
    <div className={cn("rounded-md border-[1.5px] px-2 pt-1.5 pb-1", CELL_TONE[t])}>
      <button
        ref={ref}
        type="button"
        onClick={onEdit}
        className="block min-h-11 w-full text-left text-sm"
      >
        <span className="sr-only">{`Sửa ${productName} ${word}: `}</span>
        <span className={cn("block font-bold", TEMP_COLOR[t], !on && "line-through")}>
          <span aria-hidden="true">{TEMP_ICON[t]} </span>
          {formatVND(variant.price)}
        </span>
        <span className="sr-only"> · </span>
        <span>{variant.volume_ml ? `${variant.volume_ml}ml` : "chưa ghi ml"}</span>
      </button>
      <label className="flex min-h-9 cursor-pointer items-center justify-between gap-2 text-xs">
        <span className={cn(!on && "font-semibold text-destructive")}>{on ? "Đang bán" : "Hết"}</span>
        <Switch
          size="lg"
          checked={on}
          onCheckedChange={onToggle}
          aria-label={`${productName} ${word}: ${on ? "đang bán" : "hết"}`}
        />
      </label>
    </div>
  );
}
