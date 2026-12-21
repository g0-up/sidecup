import { formatVND } from "@/shared/lib/money";
import { isTemperature, TEMP_ICON, TEMP_TEXT, type VariantKey } from "@/shared/lib/product-badge";
import { cn } from "@/shared/lib/utils";
import type { MenuVariant } from "../api";
import { StepButtons } from "./step-buttons";

interface Props {
  name: string;
  variant: MenuVariant;
  // Tổng số món loại này trong giỏ, cộng mọi dòng khác ngọt/đá.
  qty: number;
  canAdd: boolean;
  onAdd: () => void;
  onRemove: () => void;
  // Dòng gọn cho cột hẹp cạnh cột danh mục: loại và dung tích một hàng, giá xuống hàng dưới, bộ đếm bên phải,
  // để "− 1 +" không chen vào giá trên máy 360px.
  compact?: boolean;
}

// Đồ ăn ("none") không có loại lạnh/nóng: tông trung tính theo màu chính của trang.
const TONE: Record<VariantKey, { row: string; text: string; plus: string; minus: string }> = {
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
  none: {
    row: "bg-secondary",
    text: "text-primary",
    plus: "bg-primary text-primary-foreground",
    minus: "border-primary text-primary",
  },
};

// VariantRow: một dòng "❄️ Lạnh / 500ml  25.000đ  − 1 +" trên thẻ món, nền theo loại; dung tích xuống dòng dưới
// để nhãn không gãy giữa chừng cạnh ảnh 96px trên máy 360px.
// Đồ ăn chỉ có giá bên trái, nút +/− bên phải, không biểu tượng hay nhãn loại.
// Loại hết vẫn hiện để khách biết quán có bán, nhưng gạch chữ, ghi "Hết" và không có nút thêm.
export function VariantRow({ name, variant: v, qty, canAdd, onAdd, onRemove, compact = false }: Props) {
  const t = v.temperature;
  const tone = TONE[t];
  const temp = isTemperature(t) ? t : null;
  // Nhãn đọc màn hình: "Thêm 1 Cà phê sữa lạnh", đồ ăn chỉ "Thêm 1 Bánh mì".
  const who = temp ? `${name} ${TEMP_TEXT[temp].toLowerCase()}` : name;
  // Có đợt giảm toàn menu: giá gốc gạch ngang nhỏ nằm trên giá bán, để dòng không rộng thêm trên máy 360px.
  const price = v.list_price ? (
    <span className={cn("flex leading-tight", compact ? "flex-wrap items-baseline gap-x-1.5" : "flex-col", !compact && temp && "items-end")}>
      <s className="text-xs font-medium text-muted-foreground tabular-nums">{formatVND(v.list_price)}</s>
      <span className="text-[15px] font-bold tabular-nums">{formatVND(v.price)}</span>
    </span>
  ) : (
    <span className="text-[15px] font-bold tabular-nums">{formatVND(v.price)}</span>
  );
  const label = compact ? (
    <span className="flex min-w-0 flex-1 flex-col gap-0.5 leading-tight">
      {temp && (
        <span className="flex flex-wrap items-baseline gap-x-1.5 text-sm font-semibold">
          <span className="whitespace-nowrap">
            <span aria-hidden="true">{TEMP_ICON[temp]} </span>
            {TEMP_TEXT[temp]}
          </span>
          {v.volume_ml ? <span className="text-[13px] font-medium whitespace-nowrap">{v.volume_ml}ml</span> : null}
        </span>
      )}
      {price}
    </span>
  ) : temp ? (
    <span className="flex min-w-0 flex-1 flex-col text-sm leading-tight font-semibold whitespace-nowrap">
      <span>
        <span aria-hidden="true">{TEMP_ICON[temp]} </span>
        {TEMP_TEXT[temp]}
      </span>
      {v.volume_ml ? <span className="text-[13px] font-medium">{v.volume_ml}ml</span> : null}
    </span>
  ) : (
    <span className="flex min-w-0 flex-1">{price}</span>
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
      {temp && !compact && price}
      <StepButtons who={who} qty={qty} canAdd={canAdd} onAdd={onAdd} onRemove={onRemove} plus={tone.plus} minus={tone.minus} />
    </div>
  );
}
