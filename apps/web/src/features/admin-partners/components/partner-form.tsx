import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { Link } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { listMenus, menusKey, type MenuSummary } from "@/features/admin-menus/api";
import { FormField } from "@/features/admin-products/form-field";
import { applyServerErrors } from "@/features/admin-products/server-errors";
import { errorMessage } from "@/shared/api/errors";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { Switch } from "@/shared/ui/switch";
import { createPartner, partnerKey, partnersKey, updatePartner, type Partner, type PartnerInput } from "../api";
import { DEFAULT_WINDOW, validateOpenHours } from "../open-hours";
import { OpenHoursEditor } from "./open-hours-editor";

const schema = z.object({
  name: z.string().trim().min(1, "Nhập tên quán").max(100, "Tên quán tối đa 100 ký tự"),
  // Nhập theo %, gửi lên dạng tỷ lệ 0..1 tối đa 4 chữ số thập phân ⇒ % tối đa 2 chữ số thập phân.
  commission_percent: z
    .number({ error: "Nhập tỷ lệ hoa hồng bằng số" })
    .min(0, "Tỷ lệ hoa hồng từ 0 tới 100%")
    .max(100, "Tỷ lệ hoa hồng từ 0 tới 100%")
    .refine((v) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6, "Tối đa 2 chữ số thập phân, ví dụ 12,5"),
  payout_period: z.enum(["week", "month"], { error: "Chọn kỳ trả hoa hồng" }),
  active: z.boolean(),
  open_hours: z.array(z.object({ days: z.array(z.number()), from: z.string(), to: z.string() })).superRefine((hours, ctx) => {
    for (const issue of validateOpenHours(hours)) {
      ctx.addIssue({ code: "custom", path: issue.row === null ? [] : [issue.row], message: issue.message });
    }
  }),
  menu_id: z.string().min(1, "Chọn menu"),
});

type FormValues = z.infer<typeof schema>;
const FIELDS = ["name", "commission_percent", "payout_period", "active", "open_hours", "menu_id"] as const;

// Lỗi của open_hours có thể là lỗi chung ({message}) hoặc mảng lỗi theo khung ([i].message).
function openHoursErrors(e: unknown): { rows: (string | undefined)[]; form?: string } {
  if (!e || typeof e !== "object") return { rows: [] };
  const rows = Array.isArray(e) ? Array.from(e, (x: { message?: string } | undefined) => x?.message) : [];
  const own = e as { message?: string; root?: { message?: string } };
  return { rows, form: own.message ?? own.root?.message };
}

function toPartnerInput(v: FormValues): PartnerInput {
  return {
    name: v.name,
    commission_rate: Math.round(v.commission_percent * 100) / 10000,
    payout_period: v.payout_period,
    active: v.active,
    open_hours: v.open_hours.map((w) => ({ days: [...w.days].sort((a, b) => a - b), from: w.from, to: w.to })),
    menu_id: v.menu_id,
  };
}

// Quán mới: chỉ có một menu thì chọn sẵn menu đó, không thì chọn "Menu chung" nếu có.
function defaultMenuId(menus: MenuSummary[]): string {
  if (menus.length === 1) return menus[0].id;
  return menus.find((m) => m.name.toLowerCase() === "menu chung")?.id ?? "";
}

interface Props {
  // null: đóng; "new": tạo quán; Partner: sửa quán đó.
  target: Partner | "new" | null;
  onClose: () => void;
  onSaved?: (partner: Partner, created: boolean) => void;
}

export function PartnerFormDialog({ target, onClose, onSaved }: Props) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        {target !== null && (
          <PartnerForm
            key={target === "new" ? "new" : target.id}
            partner={target === "new" ? null : target}
            onDone={(saved) => {
              onClose();
              onSaved?.(saved, target === "new");
            }}
            onCancel={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function PartnerForm({
  partner,
  onDone,
  onCancel,
}: {
  partner: Partner | null;
  onDone: (saved: Partner) => void;
  onCancel: () => void;
}) {
  const qc = useQueryClient();
  const {
    register,
    control,
    handleSubmit,
    setError,
    getValues,
    setValue,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: partner?.name ?? "",
      commission_percent: partner ? Math.round(partner.commission_rate * 10000) / 100 : 10,
      payout_period: partner?.payout_period ?? "week",
      active: partner?.active ?? true,
      open_hours: partner?.open_hours ?? [{ ...DEFAULT_WINDOW, days: [...DEFAULT_WINDOW.days] }],
      menu_id: partner?.menu_id ?? "",
    },
  });
  const menus = useQuery({ queryKey: menusKey, queryFn: ({ signal }) => listMenus(signal) });

  useEffect(() => {
    if (!partner && menus.data && getValues("menu_id") === "") setValue("menu_id", defaultMenuId(menus.data));
  }, [partner, menus.data, getValues, setValue]);

  const save = useMutation({
    mutationFn: (v: FormValues) => (partner ? updatePartner(partner.id, toPartnerInput(v)) : createPartner(toPartnerInput(v))),
    onSuccess: (saved) => {
      qc.setQueryData(partnerKey(saved.id), saved);
      void qc.invalidateQueries({ queryKey: partnersKey, exact: true });
      // Số quán của từng menu đổi theo.
      void qc.invalidateQueries({ queryKey: menusKey });
      toast.success(partner ? "Đã lưu quán" : "Đã thêm quán");
      onDone(saved);
    },
    onError: (err) => applyServerErrors(err, setError, FIELDS, { commission_rate: "commission_percent" }),
  });

  const oh = openHoursErrors(errors.open_hours);

  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>{partner ? "Sửa quán" : "Thêm quán"}</DialogTitle>
        <DialogDescription>Hoa hồng tính trên đơn đã thu tiền; kỳ trả tuần tính từ Thứ Hai tới Chủ Nhật.</DialogDescription>
      </DialogHeader>

      <FormField id="partner-name" label="Tên quán" error={errors.name?.message}>
        <Input id="partner-name" autoComplete="off" aria-invalid={!!errors.name} {...register("name")} />
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField id="partner-commission" label="Hoa hồng (%)" error={errors.commission_percent?.message}>
          <Input
            id="partner-commission"
            type="number"
            inputMode="decimal"
            min={0}
            max={100}
            step={0.01}
            aria-invalid={!!errors.commission_percent}
            {...register("commission_percent", { valueAsNumber: true })}
          />
        </FormField>
        <Controller
          control={control}
          name="payout_period"
          render={({ field }) => (
            <FormField id="partner-period" label="Kỳ trả" error={errors.payout_period?.message}>
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger id="partner-period" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="week">Theo tuần</SelectItem>
                  <SelectItem value="month">Theo tháng</SelectItem>
                </SelectContent>
              </Select>
            </FormField>
          )}
        />
      </div>
      <Controller
        control={control}
        name="active"
        render={({ field }) => (
          <div className="flex items-center gap-2">
            <Switch size="lg" id="partner-active" checked={field.value} onCheckedChange={field.onChange} />
            <Label htmlFor="partner-active">Đang hợp tác (tắt để ngừng nhận đơn ở mọi bàn của quán)</Label>
          </div>
        )}
      />
      <Controller
        control={control}
        name="open_hours"
        render={({ field }) => (
          <OpenHoursEditor value={field.value} onChange={field.onChange} rowErrors={oh.rows} error={oh.form} />
        )}
      />
      <Controller
        control={control}
        name="menu_id"
        render={({ field }) => (
          <FormField id="partner-menu" label="Menu" error={errors.menu_id?.message ?? (menus.error ? errorMessage(menus.error) : undefined)}>
            <Select value={field.value} onValueChange={field.onChange} disabled={menus.isPending}>
              <SelectTrigger
                id="partner-menu"
                className="w-full"
                aria-invalid={!!errors.menu_id}
                aria-describedby={errors.menu_id || menus.error ? "partner-menu-error" : undefined}
              >
                <SelectValue placeholder={menus.isPending ? "Đang tải menu…" : "Chọn menu"} />
              </SelectTrigger>
              <SelectContent>
                {(menus.data ?? []).map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Link
              to="/seller/menus"
              className="inline-flex min-h-6 items-center text-sm text-primary underline-offset-4 hover:underline"
            >
              Quản lý menu
            </Link>
          </FormField>
        )}
      />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Huỷ
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Đang lưu…" : "Lưu"}
        </Button>
      </DialogFooter>
    </form>
  );
}
