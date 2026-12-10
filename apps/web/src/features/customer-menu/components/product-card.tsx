import { cn } from "@/shared/lib/utils";
import type { MenuProduct, MenuVariant } from "../api";
import { VariantRow } from "./variant-row";

export interface CardActions {
  qtyOf: (product: MenuProduct, variant: MenuVariant) => number;
  canAdd: (product: MenuProduct, variant: MenuVariant) => boolean;
  onAdd: (product: MenuProduct, variant: MenuVariant) => void;
  onRemove: (product: MenuProduct, variant: MenuVariant) => void;
}

interface Props extends CardActions {
  product: MenuProduct;
  // Danh sách không món nào có ảnh thì bỏ hẳn ô ảnh, khỏi một cột ô xám giống nhau.
  showThumb: boolean;
}

// ProductCard: tên, ảnh và mỗi loại một dòng có nút +/− theo thứ tự lạnh rồi nóng; đồ ăn có một dòng giá.
export function ProductCard({ product: p, showThumb, ...actions }: Props) {
  // Hết mọi loại: chữ xám đủ tương phản thay cho mờ cả thẻ (opacity làm chữ tụt dưới 4.5:1).
  const soldOut = p.variants.every((v) => !v.available);
  return (
    // Đường kẻ giữa các món thụt vào hai bên (không chạy sát mép màn) cho trang đỡ rối.
    <li className="relative flex gap-3.5 p-4 not-first:before:absolute not-first:before:inset-x-4 not-first:before:top-0 not-first:before:border-t not-first:before:border-border/70">
      {!showThumb ? null : p.image_url ? (
        <img
          src={p.image_url}
          alt=""
          loading="lazy"
          decoding="async"
          width={96}
          height={96}
          className={cn("size-24 shrink-0 rounded-xl bg-muted object-cover", soldOut && "grayscale")}
        />
      ) : (
        <span
          aria-hidden
          className="flex size-24 shrink-0 items-center justify-center rounded-xl bg-secondary text-2xl font-semibold text-primary"
        >
          {p.name.trim().charAt(0).toUpperCase()}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <h3 className={cn("mt-0.5 line-clamp-2 text-base leading-snug font-semibold break-words", soldOut && "text-muted-foreground")}>
          {p.name}
        </h3>
        {p.variants.map((v) => (
          <VariantRow
            key={v.temperature}
            name={p.name}
            variant={v}
            qty={actions.qtyOf(p, v)}
            canAdd={actions.canAdd(p, v)}
            onAdd={() => actions.onAdd(p, v)}
            onRemove={() => actions.onRemove(p, v)}
          />
        ))}
      </div>
    </li>
  );
}

// ProductCards: danh sách thẻ món; luật ảnh tính trên cả danh sách đang hiện.
export function ProductCards({
  products,
  label,
  ...actions
}: CardActions & { products: MenuProduct[]; label: string }) {
  const showThumb = products.some((p) => p.image_url);
  return (
    <ul aria-label={label}>
      {products.map((p) => (
        <ProductCard key={p.id} product={p} showThumb={showThumb} {...actions} />
      ))}
    </ul>
  );
}
