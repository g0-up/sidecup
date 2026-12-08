import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { PAYOUT_LABEL } from "@/features/admin-partners/format";
import { errorMessage } from "@/shared/api/errors";
import { useDocumentHead } from "@/shared/hooks/use-document-head";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { listSales, salesKey, type Sale } from "../api";
import { PartnerChips } from "../components/partner-chips";
import { SaleFormDialog } from "../components/sale-form";

export function Component() {
  const { data, isPending, error, refetch } = useQuery({ queryKey: salesKey, queryFn: ({ signal }) => listSales(signal) });
  const [target, setTarget] = useState<Sale | "new" | null>(null);
  useDocumentHead({ title: "Sale — Gọi nước" });

  const sales = [...(data ?? [])].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, "vi"));

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Sale</h1>
          <p className="text-sm text-muted-foreground">
            Người giới thiệu quán. Sale không đăng nhập; hoa hồng tính trên đơn đã thu tiền của các quán họ phụ trách.
          </p>
        </div>
        <Button onClick={() => setTarget("new")}>
          <Plus /> Thêm sale
        </Button>
      </div>

      {isPending ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : error ? (
        <div role="alert" className="space-y-2">
          <p className="text-destructive">{errorMessage(error)}</p>
          <Button variant="outline" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      ) : sales.length === 0 ? (
        <p className="text-muted-foreground">Chưa có sale nào. Bấm “Thêm sale” để bắt đầu.</p>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-background">
          <Table stacked>
            <TableHeader>
              <TableRow>
                <TableHead>Sale</TableHead>
                <TableHead>Trạng thái</TableHead>
                <TableHead>Kỳ trả</TableHead>
                <TableHead>Quán phụ trách</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sales.map((s) => (
                // Dưới sm: tên + trạng thái, rồi kỳ trả, rồi các quán.
                <TableRow key={s.id} className={cn("max-sm:grid-cols-[minmax(0,1fr)_auto]", !s.active && "text-muted-foreground")}>
                  <TableCell className="font-medium max-sm:col-start-1 max-sm:row-start-1">
                    <button
                      type="button"
                      onClick={() => setTarget(s)}
                      className="inline-flex min-h-6 items-center text-left text-primary underline-offset-4 hover:underline"
                    >
                      {s.name}
                    </button>
                  </TableCell>
                  <TableCell className="max-sm:col-start-2 max-sm:row-start-1">
                    {s.active ? <Badge>Đang hoạt động</Badge> : <Badge variant="secondary">Đã tắt</Badge>}
                  </TableCell>
                  <TableCell className="max-sm:col-span-2 max-sm:row-start-2 max-sm:text-muted-foreground">
                    <span className="sm:hidden">Kỳ trả: </span>
                    {PAYOUT_LABEL[s.payout_period] ?? s.payout_period}
                  </TableCell>
                  <TableCell className="whitespace-normal max-sm:col-span-2 max-sm:row-start-3">
                    <PartnerChips partners={s.partners} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <SaleFormDialog target={target} onClose={() => setTarget(null)} />
    </div>
  );
}
