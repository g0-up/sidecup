import { useEffect, useRef } from "react";
import { formatVND } from "@/shared/lib/money";
import {
  isTemperature,
  TEMP_COLOR,
  TEMP_ICON,
  TEMP_TEXT,
  type Temperature,
  type VariantKey,
} from "@/shared/lib/product-badge";
import { cn } from "@/shared/lib/utils";
import { Switch } from "@/shared/ui/switch";
import type { Variant } from "../api";

const CELL_TONE: Record<Temperature, string> = {
  cold: "border-temp-cold bg-temp-cold-bg",
  hot: "border-temp-hot bg-temp-hot-bg",
};

interface Props {
  productName: string;
  temperature: VariantKey;
  variant: Variant | undefined;
  // Món vừa tạo: đưa focus vào ô đầu để người bán thêm loại, nhập giá ngay.
  autoFocus?: boolean;
  onEdit: () => void;
  onToggle: (available: boolean) => void;
}

// Một ô của bảng giá: loại đã có thì hiện giá · ml và công tắc còn/hết; chưa có thì là nút "+ Thêm lạnh/nóng".
// Ô của đồ ăn (loại "none") màu trung tính, không biểu tượng hay ml, chưa có giá thì là "+ Thêm giá".
export function VariantCell({ productName, temperature: t, variant, autoFocus, onEdit, onToggle }: Props) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);
  const temp = isTemperature(t) ? t : null;
  const word = temp ? TEMP_TEXT[temp].toLowerCase() : null;

  if (!variant) {
    return (
      <button
        ref={ref}
        type="button"
        onClick={onEdit}
        aria-label={word ? `Thêm loại ${word} cho ${productName}` : `Thêm giá cho ${productName}`}
        className="flex min-h-11 w-full items-center justify-center rounded-md border-[1.5px] border-dashed border-border bg-background px-2 text-sm font-semibold text-muted-foreground hover:bg-accent"
      >
        + Thêm {word ?? "giá"}
      </button>
    );
  }

  const on = variant.available;
  return (
    <div
      className={cn(
        "rounded-md border-[1.5px] px-2 pt-1.5 pb-1",
        temp ? CELL_TONE[temp] : "border-border bg-background",
      )}
    >
      <button ref={ref} type="button" onClick={onEdit} className="block min-h-11 w-full text-left text-sm">
        <span className="sr-only">{temp ? `Sửa ${productName} ${word}: ` : `Sửa giá ${productName}: `}</span>
        <span className={cn("block font-bold", temp ? TEMP_COLOR[temp] : "text-foreground", !on && "line-through")}>
          {temp && <span aria-hidden="true">{TEMP_ICON[temp]} </span>}
          {formatVND(variant.price)}
        </span>
        {temp && (
          <>
            <span className="sr-only"> · </span>
            <span>{variant.volume_ml ? `${variant.volume_ml}ml` : "chưa ghi ml"}</span>
          </>
        )}
      </button>
      <label className="flex min-h-9 cursor-pointer items-center justify-between gap-2 text-xs">
        <span className={cn(!on && "font-semibold text-destructive")}>{on ? "Đang bán" : "Hết"}</span>
        <Switch
          size="lg"
          checked={on}
          onCheckedChange={onToggle}
          aria-label={`${word ? `${productName} ${word}` : productName}: ${on ? "đang bán" : "hết"}`}
        />
      </label>
    </div>
  );
}
