import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { formatRatePercent } from "@/features/admin-partners/format";
import { formatVND } from "@/shared/lib/money";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/ui/badge";
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import type { SaleCommissionLine, SaleCommissionReport } from "../api";
import { formatDayRange } from "../format";

const num = "text-right tabular-nums max-sm:text-left";
// Dưới sm mỗi sale là một khối: tên, kỳ, "Phải trả" cỡ lớn, rồi các số khác thành hai cột có nhãn.
const row = "max-sm:grid-cols-2";
const head = "max-sm:col-span-2 max-sm:row-start-1";
const net = "max-sm:col-span-2 max-sm:row-start-3 max-sm:text-xl";
const PERIOD = { week: "Tuần", month: "Tháng" } as const;

function Label({ children }: { children: string }) {
  return <span className="block text-xs font-normal text-muted-foreground sm:hidden">{children}</span>;
}

export function SaleCommissionTable({ report }: { report: SaleCommissionReport }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(() => new Set());
  if (report.rows.length === 0) {
    return <p className="text-muted-foreground">Chưa có số liệu trong khoảng thời gian này.</p>;
  }
  const toggle = (id: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const { total } = report;
  return (
    <div className="overflow-hidden rounded-lg border bg-background">
      <Table stacked className="max-lg:[&_th]:whitespace-normal">
        <TableHeader>
          <TableRow>
            <TableHead>Sale</TableHead>
            <TableHead>Kỳ</TableHead>
            <TableHead className="text-right">Đơn thu tiền</TableHead>
            <TableHead className="text-right">Doanh thu</TableHead>
            <TableHead className="text-right">Hoa hồng</TableHead>
            <TableHead className="text-right">Điều chỉnh</TableHead>
            <TableHead className="text-right">Phải trả</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {report.rows.map((r) => (
            <SaleRows key={`${r.sale_id}-${r.from}`} line={r} open={open.has(r.sale_id)} onToggle={() => toggle(r.sale_id)} />
          ))}
        </TableBody>
        <TableFooter>
          <TableRow className={row}>
            <TableCell colSpan={2} className={head}>
              Tổng
            </TableCell>
            <TableCell className={num}>
              <Label>Đơn thu tiền</Label>
              {total.paid_count}
            </TableCell>
            <TableCell className={num}>
              <Label>Doanh thu</Label>
              {formatVND(total.revenue)}
            </TableCell>
            <TableCell className={num}>
              <Label>Hoa hồng</Label>
              {formatVND(total.commission)}
            </TableCell>
            <TableCell className={num}>
              <Label>Điều chỉnh</Label>
              {total.adjustments_total === 0 ? "—" : formatVND(total.adjustments_total)}
            </TableCell>
            <TableCell className={cn(num, "max-sm:col-span-2 max-sm:row-start-2 max-sm:text-xl")} data-testid="sale-commission-total-net">
              <Label>Phải trả</Label>
              {formatVND(total.net)}
            </TableCell>
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  );
}

// Một dòng sale và các dòng con theo quán (ẩn tới khi mở). Số tiền mỗi quán là số đã chốt trên đơn;
// "% tại quán" là tỷ lệ hiện tại, quán đã chuyển sang sale khác thì ghi "Đã chuyển".
function SaleRows({ line: r, open, onToggle }: { line: SaleCommissionLine; open: boolean; onToggle: () => void }) {
  const sub = `sale-partners-${r.sale_id}`;
  const n = r.partners.length;
  return (
    <>
      <TableRow className={row}>
        <TableCell className={head}>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-expanded={open}
              aria-controls={r.partners.map((_, i) => `${sub}-${i}`).join(" ") || undefined}
              aria-label={`Xem ${n} quán của ${r.sale_name}`}
              disabled={n === 0}
              onClick={onToggle}
              className="-m-1 rounded-md p-1 outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
            >
              <ChevronRight className={cn("size-4 transition-transform", open && "rotate-90")} aria-hidden />
            </button>
            <span className="font-medium">{r.sale_name}</span>
            {!r.active && <Badge variant="secondary">Đã tắt</Badge>}
            <span className="text-xs text-muted-foreground">{n} quán</span>
          </div>
        </TableCell>
        <TableCell className="max-lg:whitespace-normal max-sm:col-span-2 max-sm:row-start-2 max-sm:text-sm max-sm:text-muted-foreground">
          {PERIOD[r.payout_period]} · {formatDayRange(r.from, r.to)}
        </TableCell>
        <TableCell className={num}>
          <Label>Đơn thu tiền</Label>
          {r.paid_count}
        </TableCell>
        <TableCell className={num}>
          <Label>Doanh thu</Label>
          {formatVND(r.revenue)}
        </TableCell>
        <TableCell className={num}>
          <Label>Hoa hồng</Label>
          {formatVND(r.commission)}
        </TableCell>
        <TableCell className={cn(num, r.adjustments_total < 0 && "text-destructive")}>
          <Label>Điều chỉnh</Label>
          {r.adjustments_count === 0 ? "—" : formatVND(r.adjustments_total)}
        </TableCell>
        <TableCell className={cn(num, net, "font-semibold")}>
          <Label>Phải trả</Label>
          {formatVND(r.net)}
        </TableCell>
      </TableRow>
      {r.partners.map((p, i) => (
        <TableRow
          key={p.partner_id}
          id={`${sub}-${i}`}
          hidden={!open}
          className={cn(row, "bg-muted/40 text-muted-foreground")}
        >
          <TableCell className={cn(head, "pl-8 text-foreground max-sm:pl-6")}>↳ {p.partner_name}</TableCell>
          <TableCell className="max-sm:col-span-2 max-sm:pl-6">
            {p.assigned && p.current_rate !== null ? (
              `${formatRatePercent(p.current_rate)} tại quán`
            ) : (
              <Badge variant="outline">Đã chuyển</Badge>
            )}
          </TableCell>
          <TableCell className={cn(num, "max-sm:pl-6")}>
            <Label>Đơn thu tiền</Label>
            {p.paid_count}
          </TableCell>
          <TableCell className={num}>
            <Label>Doanh thu</Label>
            {formatVND(p.revenue)}
          </TableCell>
          <TableCell className={cn(num, "max-sm:pl-6")}>
            <Label>Hoa hồng</Label>
            {formatVND(p.commission)}
          </TableCell>
          <TableCell className="max-sm:hidden" />
          <TableCell className="max-sm:hidden" />
        </TableRow>
      ))}
    </>
  );
}
