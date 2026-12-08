import { formatRatePercent } from "@/features/admin-partners/format";
import { cn } from "@/shared/lib/utils";
import type { SalePartner } from "../api";

// Mỗi quán một nhãn "Quán Mây · 5%"; quán đã ngừng hợp tác gạch ngang.
export function PartnerChips({ partners }: { partners: SalePartner[] }) {
  if (partners.length === 0) return <span className="text-muted-foreground">Chưa có quán</span>;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {partners.map((p) => (
        <li
          key={p.id}
          className={cn(
            "inline-flex items-center rounded-full border bg-background px-2.5 py-0.5 text-[13px] whitespace-nowrap",
            !p.active && "text-muted-foreground line-through",
          )}
          title={p.active ? undefined : "Quán đã ngừng hợp tác"}
        >
          {p.name} · {formatRatePercent(p.sale_commission_rate)}
        </li>
      ))}
    </ul>
  );
}
