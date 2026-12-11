import { Pencil, Trash2 } from "lucide-react";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Switch } from "@/shared/ui/switch";
import { STATUS_LABEL, type Campaign, type CampaignStatus } from "../api";
import { partnersText, ruleSuffix, scheduleText } from "../draft";
import { kindForm } from "../kinds/registry";
import type { Catalog } from "../rule-text";

const STATUS_CLASS: Record<CampaignStatus, string> = {
  running: "bg-success/10 text-success",
  scheduled: "bg-primary/10 text-primary",
  exhausted: "bg-warning/20 text-amber-800",
  off: "bg-muted text-muted-foreground",
  expired: "bg-muted text-muted-foreground",
};

export function StatusBadge({ status }: { status: CampaignStatus }) {
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", STATUS_CLASS[status])}>
      {STATUS_LABEL[status] ?? status}
    </span>
  );
}

// Thanh lượt dùng: theo giới hạn mỗi ngày nếu có, không thì tổng; không giới hạn thì chỉ có chữ.
function Usage({ c }: { c: Campaign }) {
  const text = `Đã dùng ${c.usage.total} · hôm nay ${c.usage.today}`;
  const daily = c.limits.find((l) => l.kind === "daily");
  const total = c.limits.find((l) => l.kind === "total");
  // Có cả hai giới hạn thì vẽ theo giới hạn đã dùng tỉ lệ cao hơn, để "Hết lượt" khớp thanh đầy.
  const opts = [
    daily && { used: c.usage.today, max: daily.max, unit: "hôm nay" },
    total && { used: c.usage.total, max: total.max, unit: "tổng" },
  ].filter((x) => !!x);
  const lim = opts.reduce<(typeof opts)[number] | null>((a, b) => (!a || b.used / b.max > a.used / a.max ? b : a), null);
  if (!lim) return <p className="text-sm">{text}</p>;
  const pct = Math.min(100, Math.round((lim.used / lim.max) * 100));
  return (
    <div className="grid gap-1.5">
      <div className="flex justify-between gap-2 text-sm">
        <span>{text}</span>
        <span className="text-muted-foreground tabular-nums">
          {lim.used}/{lim.max} {lim.unit}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={`Lượt dùng ${lim.unit}`}
        aria-valuemin={0}
        aria-valuemax={lim.max}
        aria-valuenow={lim.used}
        className="h-1.5 overflow-hidden rounded-full bg-muted"
      >
        <i className={cn("block h-full rounded-full", pct >= 100 ? "bg-amber-600" : "bg-primary")} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

interface Props {
  c: Campaign;
  catalog: Catalog;
  partners: { id: string; name: string }[];
  toggling: boolean;
  onToggle: (active: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
}

export function CampaignCard({ c, catalog, partners, toggling, onToggle, onEdit, onDelete }: Props) {
  // Loại web chưa biết (server mới hơn web) vẫn hiện, bật/tắt và xoá được, nhưng chưa sửa được.
  const k = kindForm(c.kind);
  const dim = c.status === "off" || c.status === "expired";
  return (
    <article className={cn("grid content-start gap-3 rounded-xl border bg-background p-4", dim && "bg-muted/30")}>
      <div className="flex items-center justify-between gap-2">
        <StatusBadge status={c.status} />
        <span className="rounded-md border px-2 py-0.5 text-xs text-muted-foreground">{k?.label ?? c.kind}</span>
      </div>
      <div>
        <h3 className={cn("font-semibold", dim && "text-muted-foreground")}>{c.name}</h3>
        {c.description && <p className="text-sm text-muted-foreground">{c.description}</p>}
      </div>
      {k && (
        <p className="rounded-md bg-secondary px-3 py-2 text-sm text-secondary-foreground">
          {k.summary(c.config, catalog)}
          {ruleSuffix(c.conditions)}.
        </p>
      )}
      <div className="grid gap-0.5 text-sm text-muted-foreground">
        <span>{scheduleText(c)}</span>
        <span>{partnersText(c.partner_ids, partners)}</span>
      </div>
      <Usage c={c} />
      <div className="flex items-center justify-between gap-2 border-t pt-2">
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <Switch size="lg" checked={c.active} disabled={toggling} aria-label={`Bật ${c.name}`} onCheckedChange={onToggle} />
          {c.active ? "Đang bật" : "Đang tắt"}
        </label>
        <span className="flex items-center">
          <Button variant="ghost" className="min-h-11" onClick={onEdit} disabled={!k}>
            <Pencil /> Sửa
          </Button>
          <Button variant="ghost" size="icon" className="size-11" aria-label={`Xoá ${c.name}`} title="Xoá" onClick={onDelete}>
            <Trash2 />
          </Button>
        </span>
      </div>
    </article>
  );
}
