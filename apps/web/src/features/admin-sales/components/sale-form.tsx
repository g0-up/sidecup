import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { TriangleAlert } from "lucide-react";
import { Controller, useForm } from "react-hook-form";
import { Link } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { partnersKey } from "@/features/admin-partners/api";
import { FormField } from "@/features/admin-products/form-field";
import { applyServerErrors } from "@/features/admin-products/server-errors";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Switch } from "@/shared/ui/switch";
import { createSale, salesKey, updateSale, type Sale } from "../api";
import { PartnerChips } from "./partner-chips";

const schema = z.object({
  name: z.string().trim().min(1, "Nhập tên sale").max(100, "Tên sale tối đa 100 ký tự"),
  payout_period: z.enum(["week", "month"], { error: "Chọn kỳ trả hoa hồng" }),
  active: z.boolean(),
});

type FormValues = z.infer<typeof schema>;
const FIELDS = ["name", "payout_period", "active"] as const;

interface Props {
  // null: đóng; "new": thêm sale; Sale: sửa sale đó.
  target: Sale | "new" | null;
  onClose: () => void;
}

export function SaleFormDialog({ target, onClose }: Props) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        {target !== null && (
          <SaleForm key={target === "new" ? "new" : target.id} sale={target === "new" ? null : target} onDone={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function SaleForm({ sale, onDone }: { sale: Sale | null; onDone: () => void }) {
  const qc = useQueryClient();
  const {
    register,
    control,
    handleSubmit,
    setError,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: sale?.name ?? "",
      payout_period: sale?.payout_period ?? "month",
      active: sale?.active ?? true,
    },
  });

  const save = useMutation({
    mutationFn: (v: FormValues) => (sale ? updateSale(sale.id, v) : createSale(v)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: salesKey });
      // Quán mang theo tên và trạng thái của sale (sale_name, sale_active).
      void qc.invalidateQueries({ queryKey: partnersKey });
      toast.success(sale ? "Đã lưu sale" : "Đã thêm sale");
      onDone();
    },
    onError: (err) => applyServerErrors(err, setError, FIELDS),
  });

  const turningOff = sale?.active === true && !watch("active");

  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>{sale ? "Sửa sale" : "Thêm sale"}</DialogTitle>
        <DialogDescription>Kỳ trả tuần tính từ Thứ Hai tới Chủ Nhật; tháng tính từ ngày 1.</DialogDescription>
      </DialogHeader>

      <FormField id="sale-name" label="Tên sale" error={errors.name?.message}>
        <Input
          id="sale-name"
          autoComplete="off"
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? "sale-name-error" : undefined}
          {...register("name")}
        />
      </FormField>
      <Controller
        control={control}
        name="payout_period"
        render={({ field }) => (
          <FormField id="sale-period" label="Kỳ trả" error={errors.payout_period?.message}>
            <Select value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="sale-period" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="month">Theo tháng</SelectItem>
                <SelectItem value="week">Theo tuần</SelectItem>
              </SelectContent>
            </Select>
          </FormField>
        )}
      />
      <Controller
        control={control}
        name="active"
        render={({ field }) => (
          <div className="flex items-center gap-2">
            <Switch size="lg" id="sale-active" checked={field.value} onCheckedChange={field.onChange} />
            <Label htmlFor="sale-active">Đang hoạt động</Label>
          </div>
        )}
      />
      {turningOff && (
        <p role="status" className="flex gap-2 rounded-md border border-warning bg-warning/15 px-3 py-2 text-sm">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          Tắt sale: các đơn thu tiền từ giờ không tính hoa hồng cho sale này. Quán vẫn giữ liên kết và có thể ngừng hợp tác. Số
          liệu đã chốt không đổi.
        </p>
      )}

      {sale && (
        <section className="space-y-2" aria-labelledby="sale-partners-title">
          <h3 id="sale-partners-title" className="text-sm font-medium">
            Quán đang phụ trách
          </h3>
          <PartnerChips partners={sale.partners} />
          <p className="text-sm text-muted-foreground">
            Gán hoặc bỏ quán trong form của từng quán.{" "}
            <Link to="/seller/partners" className="text-primary underline-offset-4 hover:underline">
              Mở trang Quán
            </Link>
          </p>
        </section>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Huỷ
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Đang lưu…" : "Lưu"}
        </Button>
      </DialogFooter>
    </form>
  );
}
