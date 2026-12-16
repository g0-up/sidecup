import { useEffect, useState } from "react";
import { formatVND } from "@/shared/lib/money";
import { badgeText } from "@/shared/lib/product-badge";
import { cn } from "@/shared/lib/utils";
import { BottomSheet } from "@/shared/ui/bottom-sheet";
import { Button } from "@/shared/ui/button";
import type { Ice, MenuProduct, MenuTopping, MenuVariant, Sweet } from "../api";
import type { CartTopping, LineChoice } from "../cart";
import type { StepButtons } from "./step-buttons";
import { TickChoice } from "./tick-choice";

// Một nhóm chọn một: nhãn từng giá trị (theo thứ tự hiện) và giá trị tích sẵn khi bảng mở.
interface Choice<T extends string> {
  labels: Record<T, string>;
  initial: T;
}

interface Props {
  product: MenuProduct;
  variant: MenuVariant;
  // Topping khách chọn được cho món, theo thứ tự menu; menu đổi thì danh sách này đổi theo. Rỗng: món không có topping.
  toppings: MenuTopping[];
  // Lời báo của trang (vd. "Quán vừa hết Nha đam…") hiện trong bảng, vì toast của trang nằm dưới nền mờ.
  notice?: string;
  onClose: () => void;
  // Độ ngọt và đá đang tích (null: món hoặc loại không có tuỳ chọn đó), kèm topping có số lượng từ 1 theo thứ tự
  // menu; mảng topping rỗng: thêm món không topping.
  onConfirm: (choice: LineChoice) => void;
  // Topping khách đã chọn vừa bị quán tắt, lưu trữ hoặc gỡ khỏi món.
  onRemoved: (names: string[]) => void;
  // Các phần của trang menu, nhận qua props thay vì import. Bảng này là chunk nạp riêng (xem page.tsx): import
  // thẳng module riêng của trang thì chunk trang phải export cho chunk này và mất khoá `src/…/page.tsx` trong
  // manifest, làm scripts/check-size.mjs không đo được route khách. Chỉ import kiểu từ các module đó.
  Steps: typeof StepButtons;
  sweet: Choice<Sweet>;
  ice: Choice<Ice>;
  // Số phần tối đa của một topping trên một món.
  maxQty: number;
  // Giá một món kèm các topping đang chọn.
  unitOf: (toppings: CartTopping[]) => number;
}

// Số lượng đã chọn theo mã topping; giữ kèm tên để còn báo được khi topping biến mất khỏi menu.
type Selection = Record<string, { name: string; qty: number }>;

// OptionsSheet: bảng chọn cho MỘT món, mở ngay sau khi khách bấm + ở món có gì để chọn. Độ ngọt (món có tuỳ chọn
// ngọt) và đá (loại có đá) là hai nhóm ô tích, tích sẵn mức mặc định; món có topping thì kèm danh sách topping.
// Bấm "Thêm vào giỏ" mà không đổi gì vẫn thêm món. Đóng bảng trả focus về nút + đã bấm (dialog gốc lo).
export function OptionsSheet({
  product,
  variant,
  toppings,
  notice,
  onClose,
  onConfirm,
  onRemoved,
  Steps,
  sweet,
  ice,
  maxQty,
  unitOf,
}: Props) {
  const [sel, setSel] = useState<Selection>({});
  const [sweetPick, setSweetPick] = useState(sweet.initial);
  const [icePick, setIcePick] = useState(ice.initial);
  // Bảng đã từng có topping: hết sạch lúc đang mở thì ghi lời báo thay cho danh sách.
  const [hadToppings, setHadToppings] = useState(false);
  if (toppings.length > 0 && !hadToppings) setHadToppings(true);

  // Menu đổi khi bảng đang mở: topping không còn bán rời khỏi lựa chọn, và báo nếu khách đã chọn nó.
  useEffect(() => {
    const gone = Object.keys(sel).filter((id) => !toppings.some((t) => t.id === id));
    if (gone.length === 0) return;
    setSel((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !gone.includes(id))));
    onRemoved(gone.map((id) => sel[id].name));
  }, [toppings, sel, onRemoved]);

  const chosen: CartTopping[] = toppings.flatMap((t) => {
    const qty = sel[t.id]?.qty ?? 0;
    return qty > 0 ? [{ id: t.id, name: t.name, price: t.price, qty }] : [];
  });
  const unit = unitOf(chosen);
  // "Trà sữa · Lạnh 500ml"; đồ ăn chỉ có tên.
  const badge = badgeText(variant.temperature, variant.volume_ml).replace(" · ", " ");
  // Theo menu hiện tại: người bán vừa tắt tuỳ chọn ngọt hoặc đá thì nhóm đó rời bảng và không gửi kèm món.
  const hasSweet = product.has_sweet;
  const hasIce = variant.has_ice;
  const groups = [hasSweet && "độ ngọt", hasIce && "đá", toppings.length > 0 && "topping"].filter(Boolean);

  const step = (t: MenuTopping, by: number) =>
    setSel((prev) => {
      const qty = Math.min(maxQty, (prev[t.id]?.qty ?? 0) + by);
      if (qty > 0) return { ...prev, [t.id]: { name: t.name, qty } };
      return Object.fromEntries(Object.entries(prev).filter(([id]) => id !== t.id));
    });

  return (
    <BottomSheet
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={badge ? `${product.name} · ${badge}` : product.name}
      description={groups.length > 0 ? `Chọn ${groups.join(", ")} cho 1 món.` : undefined}
      notice={notice}
    >
      {hasSweet && <TickChoice label="Độ ngọt" value={sweetPick} options={sweet.labels} onChange={setSweetPick} />}
      {hasIce && <TickChoice label="Đá" value={icePick} options={ice.labels} onChange={setIcePick} />}
      {toppings.length > 0 ? (
        <section className="px-4">
          <h3 className="text-sm font-medium">
            Topping <span className="font-normal text-muted-foreground">· mỗi loại tối đa {maxQty}</span>
          </h3>
          <ul className="divide-y" aria-label="Topping">
            {toppings.map((t) => {
              const qty = sel[t.id]?.qty ?? 0;
              const max = qty >= maxQty;
              return (
                <li key={t.id} className="flex min-h-16 items-center gap-3 py-2">
                  {t.image_url ? (
                    <img
                      src={t.image_url}
                      alt=""
                      loading="lazy"
                      decoding="async"
                      width={48}
                      height={48}
                      className="size-12 shrink-0 rounded-lg bg-muted object-cover"
                    />
                  ) : (
                    <span
                      aria-hidden
                      className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-secondary text-lg font-semibold text-primary"
                    >
                      {t.name.trim().charAt(0).toUpperCase()}
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className={cn("block leading-snug break-words", qty > 0 && "font-semibold")}>{t.name}</span>
                    <span className="block text-sm text-muted-foreground tabular-nums">
                      {t.price > 0 ? `+${formatVND(t.price)}` : "0đ"}
                      {max && ` · tối đa ${maxQty}`}
                    </span>
                  </span>
                  <Steps
                    who={t.name}
                    qty={qty}
                    canAdd={!max}
                    onAdd={() => step(t, 1)}
                    onRemove={() => step(t, -1)}
                    plus="bg-primary text-primary-foreground"
                    minus="border-primary text-primary"
                    live
                  />
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        hadToppings && (
          <p className="px-4 text-sm text-muted-foreground">Quán vừa hết topping của món này. Bạn vẫn thêm món vào giỏ được.</p>
        )
      )}
      {/* Dính ở đáy bảng: món có đủ ngọt, đá và nhiều topping thì bảng dài hơn màn hình nhỏ, nút vẫn luôn bấm được. */}
      <div className="sticky bottom-0 border-t bg-background px-4 py-3">
        <Button
          type="button"
          variant="cta"
          className="w-full tabular-nums"
          onClick={() => onConfirm({ sweet: hasSweet ? sweetPick : null, ice: hasIce ? icePick : null, toppings: chosen })}
        >
          Thêm vào giỏ · {formatVND(unit)}
        </Button>
      </div>
    </BottomSheet>
  );
}
