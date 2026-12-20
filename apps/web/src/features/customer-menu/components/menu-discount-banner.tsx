import { BadgePercent } from "lucide-react";
import type { MenuDiscount } from "../api";
import { formatEnds } from "../format-ends";

// MenuDiscountBanner: báo khách cả menu đang được giảm, để giá gạch ngang ở từng món có lý do.
export function MenuDiscountBanner({ discount }: { discount: MenuDiscount | null }) {
  if (!discount) return null;
  return (
    <p className="mx-4 mb-3 flex items-center gap-2 rounded-lg bg-success/10 px-4 py-3 text-sm font-semibold text-success">
      <BadgePercent className="size-5 shrink-0" aria-hidden />
      <span>
        {discount.name} −{discount.percent}% toàn menu · đến {formatEnds(discount.ends_at)}
      </span>
    </p>
  );
}
