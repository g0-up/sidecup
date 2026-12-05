import { Check } from "lucide-react";
import { useState, type ReactNode } from "react";
import { formatVND } from "@/shared/lib/money";
import { badgeText, TEMP_ICON, type Temperature } from "@/shared/lib/product-badge";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { BottomSheet } from "@/shared/ui/bottom-sheet";
import type { Ice, MenuProduct, Sweet } from "../api";
import { ICE_LABEL, SWEET_LABEL, type CartLine } from "../cart";
import { defaultVariant, type MenuCard } from "../product-groups";
import { QtyStepper } from "./qty-stepper";

interface Props {
  card: MenuCard | null;
  onClose: () => void;
  onAdd: (line: CartLine) => void;
}

// Ô Loại đang chọn tô theo loại: Lạnh xanh dương, Nóng cam đỏ. Độ ngọt và Đá giữ nền navy.
const SELECTED: Record<Temperature, string> = {
  cold: "border-temp-cold bg-temp-cold-bg text-temp-cold",
  hot: "border-temp-hot bg-temp-hot-bg text-temp-hot",
};

export function ProductSheet({ card, onClose, onAdd }: Props) {
  // Món đang chọn nằm ở đây để mô tả dưới tiêu đề đổi theo. Mỗi lần mở thẻ (key khác hoặc vừa đóng) chọn lại
  // món mặc định; menu.updated thay đối tượng thẻ nhưng giữ key nên không mất lựa chọn.
  const [picked, setPicked] = useState<{ key: string | null; id: string | null }>({ key: null, id: null });
  const key = card?.key ?? null;
  if (picked.key !== key) setPicked({ key, id: null });
  const chosen = card?.variants.find((v) => v.id === picked.id);
  // Món đã chọn vừa hết thì quay về món mặc định (món còn bán).
  const variant = card ? (chosen?.available ? chosen : defaultVariant(card)) : null;
  return (
    <BottomSheet
      open={card !== null}
      onOpenChange={(open) => !open && onClose()}
      title={card?.lead.name}
      description={
        variant ? (
          <>
            <span aria-hidden="true">{TEMP_ICON[variant.temperature]} </span>
            {badgeText(variant.temperature, variant.volume_ml)} · {formatVND(variant.price)} / ly
          </>
        ) : undefined
      }
    >
      {card && variant && (
        <ProductForm
          key={card.key}
          card={card}
          variant={variant}
          onVariant={(v) => setPicked({ key: card.key, id: v.id })}
          onAdd={onAdd}
        />
      )}
    </BottomSheet>
  );
}

function ProductForm({
  card,
  variant,
  onVariant,
  onAdd,
}: {
  card: MenuCard;
  variant: MenuProduct;
  onVariant: (v: MenuProduct) => void;
  onAdd: (line: CartLine) => void;
}) {
  // Đổi Lạnh/Nóng giữ nguyên độ ngọt, đá và số ly; nhóm nào món đang chọn không có thì ẩn.
  const [sweet, setSweet] = useState<Sweet>("medium");
  const [ice, setIce] = useState<Ice>("normal");
  const [qty, setQty] = useState(1);
  return (
    <>
      <div className="space-y-5 px-4">
        {card.cold && card.hot && <TemperatureChoice card={card} value={variant} onChange={onVariant} />}
        {variant.has_sweet && (
          <Choice<Sweet> label="Độ ngọt" value={sweet} onChange={setSweet} options={SWEET_LABEL} />
        )}
        {variant.has_ice && <Choice<Ice> label="Đá" value={ice} onChange={setIce} options={ICE_LABEL} />}
        <div className="flex items-center justify-between">
          <span className="font-medium">Số ly</span>
          <QtyStepper value={qty} onChange={setQty} label="Số ly" />
        </div>
      </div>
      {/* Nút thêm dính đáy sheet: máy màn thấp vẫn thấy nút mà không phải cuộn qua hết các lựa chọn. */}
      <div className="sticky bottom-0 border-t bg-background px-4 py-3">
        <Button
          variant="cta"
          className="w-full"
          onClick={() =>
            onAdd({
              productId: variant.id,
              name: variant.name,
              unitPrice: variant.price,
              qty,
              sweet: variant.has_sweet ? sweet : null,
              ice: variant.has_ice ? ice : null,
            })
          }
        >
          Thêm vào giỏ · {formatVND(variant.price * qty)}
        </Button>
      </div>
    </>
  );
}

// TemperatureChoice: nhóm Loại của thẻ ghép. Ô đang chọn viền 2px, chữ đậm; padding bớt 1px để ô không đổi cỡ.
// Món hết vẫn hiện (viền đứt, gạch chữ, "Hết") nhưng không bấm được.
function TemperatureChoice({
  card,
  value,
  onChange,
}: {
  card: MenuCard;
  value: MenuProduct;
  onChange: (v: MenuProduct) => void;
}) {
  const options = [card.cold!, card.hot!];
  const pricesDiffer = options[0].price !== options[1].price;
  return (
    <fieldset>
      <legend className="mb-2 font-medium">Loại</legend>
      <div className="flex gap-2">
        {options.map((v) => {
          const selected = v.id === value.id;
          const sold = !v.available;
          const label = badgeText(v.temperature, v.volume_ml);
          return (
            <button
              key={v.id}
              type="button"
              aria-pressed={selected}
              disabled={sold}
              aria-label={sold ? `${label}, Hết` : undefined}
              onClick={() => onChange(v)}
              className={cn(
                "relative grid min-h-15 min-w-0 flex-1 content-center justify-items-center gap-0.5 rounded-lg text-sm transition-colors duration-(--duration-fast)",
                selected
                  ? cn(SELECTED[v.temperature], "border-2 px-[9px] py-[7px] font-bold")
                  : "border border-input bg-background px-2.5 py-2 text-foreground",
                sold && "border-dashed bg-muted text-muted-foreground",
              )}
            >
              {selected && <Check aria-hidden className="absolute top-1 right-1 size-3.5" />}
              <span className="inline-flex items-center gap-1 whitespace-nowrap">
                <span aria-hidden="true">{TEMP_ICON[v.temperature]}</span>
                <span className={cn(sold && "line-through")}>{label}</span>
              </span>
              {sold ? (
                <span className="text-xs font-semibold text-destructive">Hết</span>
              ) : (
                pricesDiffer && (
                  <span className={cn("text-xs", selected ? "font-semibold" : "text-muted-foreground")}>
                    {formatVND(v.price)}
                  </span>
                )
              )}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function Choice<T extends string>({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  options: Record<T, string>;
}) {
  return (
    <fieldset>
      <legend className="mb-2 font-medium">{label}</legend>
      {/* Ô rộng theo chữ và giãn cho đầy hàng; hết chỗ thì cả ô xuống hàng, chữ không bao giờ gãy hay bị cắt. */}
      <div className="flex flex-wrap gap-2">
        {(Object.keys(options) as T[]).map((k) => (
          <ChoiceButton key={k} selected={value === k} onClick={() => onChange(k)}>
            {options[k]}
          </ChoiceButton>
        ))}
      </div>
    </fieldset>
  );
}

function ChoiceButton({
  selected,
  onClick,
  children,
}: {
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "grid h-11 flex-auto place-items-center rounded-lg border px-2 text-sm whitespace-nowrap transition-colors duration-(--duration-fast)",
        selected ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background text-foreground",
      )}
    >
      {/* Lớp ẩn giữ chỗ cho dấu tích và chữ đậm, để chọn ô không làm ô đổi cỡ hay nhảy hàng. */}
      <span aria-hidden className="invisible col-start-1 row-start-1 inline-flex items-center gap-1 font-semibold">
        <Check className="size-4" />
        {children}
      </span>
      <span className={cn("col-start-1 row-start-1 inline-flex items-center gap-1", selected && "font-semibold")}>
        {selected && <Check aria-hidden className="size-4 shrink-0" />}
        {children}
      </span>
    </button>
  );
}
