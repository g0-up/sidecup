import { useEffect, useState } from "react";
import { formatVND } from "@/shared/lib/money";
import { badgeText } from "@/shared/lib/product-badge";
import { cn } from "@/shared/lib/utils";
import { BottomSheet } from "@/shared/ui/bottom-sheet";
import { Button } from "@/shared/ui/button";
import type { MenuProduct, MenuTopping, MenuVariant } from "../api";
import type { CartTopping } from "../cart";
import type { StepButtons } from "./step-buttons";

interface Props {
  product: MenuProduct;
  variant: MenuVariant;
  // Topping khách chọn được cho món, theo thứ tự menu; menu đổi thì danh sách này đổi theo.
  toppings: MenuTopping[];
  // Lời báo của trang (vd. "Quán vừa hết Nha đam…") hiện trong bảng, vì toast của trang nằm dưới nền mờ.
  notice?: string;
  onClose: () => void;
  // Topping có số lượng từ 1, theo thứ tự menu; mảng rỗng: thêm món không topping.
  onConfirm: (toppings: CartTopping[]) => void;
  // Topping khách đã chọn vừa bị quán tắt, lưu trữ hoặc gỡ khỏi món.
  onRemoved: (names: string[]) => void;
  // Ba phần của trang menu, nhận qua props thay vì import. Bảng này là chunk nạp riêng (xem page.tsx): import
  // thẳng module riêng của trang thì chunk trang phải export cho chunk này và mất khoá `src/…/page.tsx` trong
  // manifest, làm scripts/check-size.mjs không đo được route khách. Chỉ import kiểu từ các module đó.
  Steps: typeof StepButtons;
  // Số phần tối đa của một topping trên một món.
  maxQty: number;
  // Giá một món kèm các topping đang chọn.
  unitOf: (toppings: CartTopping[]) => number;
}

// Số lượng đã chọn theo mã topping; giữ kèm tên để còn báo được khi topping biến mất khỏi menu.
type Selection = Record<string, { name: string; qty: number }>;

// ToppingSheet: bảng chọn topping cho MỘT món, mở sau khi khách bấm + ở món có topping.
// Bấm "Thêm vào giỏ" mà không chọn gì vẫn thêm món. Đóng bảng trả focus về nút + đã bấm (dialog gốc lo).
export function ToppingSheet({ product, variant, toppings, notice, onClose, onConfirm, onRemoved, Steps, maxQty, unitOf }: Props) {
  const [sel, setSel] = useState<Selection>({});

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
      description={`Topping cho 1 món, mỗi loại tối đa ${maxQty}.`}
      notice={notice}
    >
      {toppings.length > 0 ? (
        <ul className="divide-y px-4" aria-label="Topping">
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
      ) : (
        <p className="px-4 text-sm text-muted-foreground">Quán vừa hết topping của món này. Bạn vẫn thêm món vào giỏ được.</p>
      )}
      <div className="px-4">
        <Button type="button" variant="cta" className="w-full tabular-nums" onClick={() => onConfirm(chosen)}>
          Thêm vào giỏ · {formatVND(unit)}
        </Button>
      </div>
    </BottomSheet>
  );
}
