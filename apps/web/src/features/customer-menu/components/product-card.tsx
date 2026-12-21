import { cn } from "@/shared/lib/utils";
import type { MenuProduct, MenuVariant } from "../api";
import { VariantRow } from "./variant-row";

export interface CardActions {
  // Phần trăm của đợt giảm toàn menu đang chạy, để gắn nhãn "−p%" ở món được giảm; null khi không có đợt.
  discountPercent: number | null;
  qtyOf: (product: MenuProduct, variant: MenuVariant) => number;
  canAdd: (product: MenuProduct, variant: MenuVariant) => boolean;
  onAdd: (product: MenuProduct, variant: MenuVariant) => void;
  onRemove: (product: MenuProduct, variant: MenuVariant) => void;
}

interface Props extends CardActions {
  product: MenuProduct;
  // Danh sách không món nào có ảnh thì bỏ hẳn ô ảnh, khỏi một cột ô xám giống nhau.
  showThumb: boolean;
  // Thẻ gọn trong cột hẹp cạnh cột danh mục: ảnh 64px đứng cạnh tên, các dòng loại chiếm cả bề ngang thẻ.
  compact?: boolean;
}

// ProductCard: tên, ảnh và mỗi loại một dòng có nút +/− theo thứ tự lạnh rồi nóng; đồ ăn có một dòng giá.
export function ProductCard({ product: p, showThumb, compact = false, ...actions }: Props) {
  // Hết mọi loại: chữ xám đủ tương phản thay cho mờ cả thẻ (opacity làm chữ tụt dưới 4.5:1).
  const soldOut = p.variants.every((v) => !v.available);
  const discounted = actions.discountPercent !== null && p.variants.some((v) => v.list_price);
  const thumbSize = compact ? "size-16 rounded-lg" : "size-24 rounded-xl";
  const thumb = !showThumb ? null : p.image_url ? (
    <img
      src={p.image_url}
      alt=""
      loading="lazy"
      decoding="async"
      width={compact ? 64 : 96}
      height={compact ? 64 : 96}
      className={cn("shrink-0 bg-muted object-cover", thumbSize, soldOut && "grayscale")}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center bg-secondary font-semibold text-primary",
        thumbSize,
        compact ? "text-xl" : "text-2xl",
      )}
    >
      {p.name.trim().charAt(0).toUpperCase()}
    </span>
  );
  const title = (
    <h3 className={cn("mt-0.5 line-clamp-2 text-base leading-snug font-semibold break-words", soldOut && "text-muted-foreground")}>
      {p.name}
      {discounted && (
        <span className="ml-1.5 inline-block rounded-md bg-success/10 px-1.5 align-[2px] text-xs font-semibold text-success">
          −{actions.discountPercent}%
        </span>
      )}
    </h3>
  );
  const rows = p.variants.map((v) => (
    <VariantRow
      key={v.temperature}
      name={p.name}
      variant={v}
      qty={actions.qtyOf(p, v)}
      canAdd={actions.canAdd(p, v)}
      onAdd={() => actions.onAdd(p, v)}
      onRemove={() => actions.onRemove(p, v)}
      compact={compact}
    />
  ));

  if (compact) {
    return (
      <li className="relative p-3 not-first:before:absolute not-first:before:inset-x-3 not-first:before:top-0 not-first:before:border-t not-first:before:border-border/70">
        <div className="flex items-start gap-3">
          {thumb}
          <div className="min-w-0 flex-1">{title}</div>
        </div>
        {rows}
      </li>
    );
  }
  return (
    // Đường kẻ giữa các món thụt vào hai bên (không chạy sát mép màn) cho trang đỡ rối.
    <li className="relative flex gap-3.5 p-4 not-first:before:absolute not-first:before:inset-x-4 not-first:before:top-0 not-first:before:border-t not-first:before:border-border/70">
      {thumb}
      <div className="min-w-0 flex-1">
        {title}
        {rows}
      </div>
    </li>
  );
}

// ProductCards: danh sách thẻ món; luật ảnh tính trên cả danh sách đang hiện.
export function ProductCards({
  products,
  label,
  compact,
  ...actions
}: CardActions & { products: MenuProduct[]; label: string; compact?: boolean }) {
  const showThumb = products.some((p) => p.image_url);
  return (
    <ul aria-label={label}>
      {products.map((p) => (
        <ProductCard key={p.id} product={p} showThumb={showThumb} compact={compact} {...actions} />
      ))}
    </ul>
  );
}
