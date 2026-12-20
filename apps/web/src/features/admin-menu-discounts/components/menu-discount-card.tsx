import { Pencil } from "lucide-react";
import { Link } from "react-router";
import { partnersText } from "@/features/admin-campaigns/draft";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Switch } from "@/shared/ui/switch";
import { STATUS_LABEL, type MenuDiscount, type MenuDiscountStatus } from "../api";
import { periodText } from "../draft";

const STATUS_CLASS: Record<MenuDiscountStatus, string> = {
  running: "bg-success/10 text-success",
  scheduled: "bg-primary/10 text-primary",
  off: "bg-muted text-muted-foreground",
  expired: "bg-muted text-muted-foreground",
};

interface Props {
  d: MenuDiscount;
  partners: { id: string; name: string }[];
  toggling: boolean;
  // Lỗi của lần bật/tắt gần nhất (vd. trùng giờ với đợt khác khi bật lại), hiện ngay dưới thẻ.
  error?: string;
  onToggle: (active: boolean) => void;
}

// MenuDiscountCard: một đợt giảm toàn menu trên trang Ưu đãi.
export function MenuDiscountCard({ d, partners, toggling, error, onToggle }: Props) {
  const dim = d.status === "off" || d.status === "expired";
  const errorId = `menu-discount-${d.id}-error`;
  return (
    <div className="grid content-start gap-2">
      <article
        aria-labelledby={`menu-discount-${d.id}-name`}
        className={cn("grid content-start gap-3 rounded-lg border bg-background p-4", dim && "bg-muted/30", error && "border-destructive/60")}
      >
        <div className="flex items-start justify-between gap-2">
          <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS_CLASS[d.status])}>
            {STATUS_LABEL[d.status] ?? d.status}
          </span>
          <span className={cn("text-lg font-bold tabular-nums", dim ? "text-muted-foreground" : "text-success")}>−{d.percent}%</span>
        </div>
        <h3 id={`menu-discount-${d.id}-name`} className={cn("font-semibold", dim && "text-muted-foreground")}>
          {d.name}
        </h3>
        <div className="grid gap-0.5 text-sm text-muted-foreground">
          <span className="tabular-nums">{periodText(d.starts_at, d.ends_at)}</span>
          <span>{partnersText(d.partner_ids, partners)}</span>
        </div>
        <div className="flex items-center justify-between gap-2 border-t pt-2">
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <Switch
              size="lg"
              checked={d.active}
              disabled={toggling}
              aria-label={`Bật ${d.name}`}
              aria-describedby={error ? errorId : undefined}
              onCheckedChange={onToggle}
            />
            {d.active ? "Đang bật" : "Đang tắt"}
          </label>
          <Button asChild variant="ghost" className="min-h-11">
            <Link to={`/seller/campaigns/menu-discounts/${d.id}`} aria-label={`Sửa ${d.name}`}>
              <Pencil /> Sửa
            </Link>
          </Button>
        </div>
      </article>
      {error && (
        <p id={errorId} role="alert" className="px-1 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
