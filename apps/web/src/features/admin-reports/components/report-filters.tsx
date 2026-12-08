import { FieldError } from "@/features/admin-products/form-field";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { filterError, PERIOD_LABEL, type PeriodMode, type ReportFilter, type ReportView } from "../period";

const ALL = "all";

export interface PartnerOption {
  id: string;
  name: string;
}

interface Props {
  value: ReportFilter;
  onChange: (value: ReportFilter) => void;
  view: ReportView;
  partners: PartnerOption[];
  sales: PartnerOption[];
}

// Ô đầu tiên chọn quán hoặc sale tuỳ chế độ xem; mỗi chế độ giữ lựa chọn riêng trong bộ lọc.
export function ReportFilters({ value, onChange, view, partners, sales }: Props) {
  const set = (patch: Partial<ReportFilter>) => onChange({ ...value, ...patch });
  const error = filterError(value);
  const bySale = view === "sale";
  const owner = bySale
    ? { id: "report-sale", label: "Sale", all: "Tất cả sale", value: value.saleId, options: sales }
    : { id: "report-partner", label: "Quán", all: "Tất cả quán", value: value.partnerId, options: partners };
  const setOwner = (v: string) => {
    const id = v === ALL ? null : v;
    set(bySale ? { saleId: id } : { partnerId: id });
  };

  return (
    <div className="space-y-2">
      <div className="grid gap-3 sm:flex sm:flex-wrap sm:items-end">
        <div className="space-y-1.5">
          <Label htmlFor={owner.id}>{owner.label}</Label>
          <Select key={owner.id} value={owner.value ?? ALL} onValueChange={setOwner}>
            <SelectTrigger id={owner.id} className="w-full sm:w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>{owner.all}</SelectItem>
              {owner.options.map((p) => (
                <SelectItem key={p.id} value={p.id}>
                  {p.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="report-mode">Thời gian</Label>
          <Select value={value.mode} onValueChange={(v) => set({ mode: v as PeriodMode })}>
            <SelectTrigger id="report-mode" className="w-full sm:w-40">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(PERIOD_LABEL) as PeriodMode[]).map((m) => (
                <SelectItem key={m} value={m}>
                  {PERIOD_LABEL[m]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        {value.mode === "day" && (
          <div className="space-y-1.5">
            <Label htmlFor="report-day">Ngày</Label>
            <Input id="report-day" type="date" className="w-full sm:w-40" value={value.day} onChange={(e) => set({ day: e.target.value })} />
          </div>
        )}
        {value.mode === "range" && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor="report-from">Từ ngày</Label>
              <Input id="report-from" type="date" className="w-full sm:w-40" value={value.from} onChange={(e) => set({ from: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-to">Đến ngày</Label>
              <Input id="report-to" type="date" className="w-full sm:w-40" value={value.to} onChange={(e) => set({ to: e.target.value })} />
            </div>
          </>
        )}
      </div>
      {(value.mode === "current" || value.mode === "previous") && (
        <p className="text-xs text-muted-foreground">
          Mỗi {bySale ? "sale" : "quán"} tính theo kỳ trả của {bySale ? "sale" : "quán"} đó (tuần: T2–CN, tháng: ngày 1 – cuối tháng).
        </p>
      )}
      <FieldError message={error ?? undefined} />
    </div>
  );
}
