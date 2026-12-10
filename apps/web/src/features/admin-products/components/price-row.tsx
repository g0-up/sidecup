import type { VariantKey } from "@/shared/lib/product-badge";
import { cn } from "@/shared/lib/utils";
import { variantKeysOf, variantOf, type Product } from "../api";
import { VariantCell } from "./variant-cell";

interface Props {
  product: Product;
  // Món vừa tạo: focus vào ô đầu tiên (ô lạnh, hoặc ô giá của đồ ăn).
  focusFirst?: boolean;
  onDetail: () => void;
  onEditCell: (temperature: VariantKey) => void;
  onToggle: (temperature: VariantKey, available: boolean) => void;
}

// Một món trên bảng giá: tên, "Chi tiết ›" và hai ô ❄️/🔥 cạnh nhau; đồ ăn một ô giá chiếm cả hàng.
export function PriceRow({ product, focusFirst, onDetail, onEditCell, onToggle }: Props) {
  const keys = variantKeysOf(product);
  return (
    <li className="border-b px-4 pt-2.5 pb-3 last:border-b-0">
      <div className="flex items-center justify-between gap-2">
        <span className="min-w-0 font-semibold break-words">{product.name}</span>
        <button
          type="button"
          onClick={onDetail}
          aria-label={`Chi tiết ${product.name}`}
          className="-mr-2 inline-flex min-h-11 shrink-0 items-center px-2 text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          Chi tiết ›
        </button>
      </div>
      <div className={cn("mt-1.5 grid gap-2", keys.length > 1 && "grid-cols-2")}>
        {keys.map((t, i) => (
          <VariantCell
            key={t}
            productName={product.name}
            temperature={t}
            variant={variantOf(product, t)}
            autoFocus={focusFirst && i === 0}
            onEdit={() => onEditCell(t)}
            onToggle={(available) => onToggle(t, available)}
          />
        ))}
      </div>
      {product.variants.length === 0 && (
        <p className="mt-1.5 text-sm text-muted-foreground">
          {product.kind === "food" ? "Chưa có giá nên khách chưa thấy món này." : "Chưa có loại nào nên khách chưa thấy món này."}
        </p>
      )}
    </li>
  );
}
