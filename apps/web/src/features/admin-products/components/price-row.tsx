import type { Temperature } from "@/shared/lib/product-badge";
import { TEMPERATURES, variantOf, type Product } from "../api";
import { VariantCell } from "./variant-cell";

interface Props {
  product: Product;
  // Món vừa tạo: focus vào ô lạnh.
  focusCold?: boolean;
  onDetail: () => void;
  onEditCell: (temperature: Temperature) => void;
  onToggle: (temperature: Temperature, available: boolean) => void;
}

// Một món trên bảng giá: tên, "Chi tiết ›" và hai ô ❄️/🔥 cạnh nhau.
export function PriceRow({ product, focusCold, onDetail, onEditCell, onToggle }: Props) {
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
      <div className="mt-1.5 grid grid-cols-2 gap-2">
        {TEMPERATURES.map((t) => (
          <VariantCell
            key={t}
            productName={product.name}
            temperature={t}
            variant={variantOf(product, t)}
            autoFocus={focusCold && t === "cold"}
            onEdit={() => onEditCell(t)}
            onToggle={(available) => onToggle(t, available)}
          />
        ))}
      </div>
      {product.variants.length === 0 && (
        <p className="mt-1.5 text-sm text-muted-foreground">Chưa có loại nào nên khách chưa thấy món này.</p>
      )}
    </li>
  );
}
