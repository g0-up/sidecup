import type { Partner } from "../api";
import { formatRatePercent } from "../format";

// "Anh Tuấn · 5%"; sale đã tắt thêm "(đã tắt)" mờ; quán không có sale hiện "—".
export function SaleLabel({ partner }: { partner: Pick<Partner, "sale_name" | "sale_commission_rate" | "sale_active"> }) {
  if (!partner.sale_name) return <span className="text-muted-foreground">—</span>;
  return (
    <>
      {partner.sale_name}
      {partner.sale_commission_rate !== null && ` · ${formatRatePercent(partner.sale_commission_rate)}`}
      {partner.sale_active === false && <span className="text-muted-foreground"> (đã tắt)</span>}
    </>
  );
}
