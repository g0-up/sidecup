import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { Link } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { listMenus, menusKey, type MenuSummary } from "@/features/admin-menus/api";
import { FieldError, FormField } from "@/features/admin-products/form-field";
import { applyServerErrors } from "@/features/admin-products/server-errors";
import { listSales, salesKey } from "@/features/admin-sales/api";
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

// Giá trị của lựa chọn "Không có sale" (Select không nhận chuỗi rỗng).
const NO_SALE = "none";

// % nhập tối đa 2 chữ số thập phân ⇔ tỷ lệ 0..1 tối đa 4 chữ số thập phân như API.
const twoDecimals = (v: number) => Math.abs(v * 100 - Math.round(v * 100)) < 1e-6;
const DECIMALS_MSG = "Tối đa 2 chữ số thập phân, ví dụ 12,5";
const toRate = (percent: number) => Math.round(percent * 100) / 10000;
const toPercent = (rate: number) => Math.round(rate * 10000) / 100;

const salePercent = z
  .number({ error: "Nhập % cho sale" })
  .min(0, "% cho sale từ 0 tới 100%")
  .max(100, "% cho sale từ 0 tới 100%")
  .refine(twoDecimals, DECIMALS_MSG);

const schema = z
  .object({
    name: z.string().trim().min(1, "Nhập tên quán").max(100, "Tên quán tối đa 100 ký tự"),
    // Nhập theo %, gửi lên dạng tỷ lệ 0..1 tối đa 4 chữ số thập phân ⇒ % tối đa 2 chữ số thập phân.
    commission_percent: z
      .number({ error: "Nhập tỷ lệ hoa hồng bằng số" })
      .min(0, "Tỷ lệ hoa hồng từ 0 tới 100%")
      .max(100, "Tỷ lệ hoa hồng từ 0 tới 100%")
      .refine(twoDecimals, DECIMALS_MSG),
    payout_period: z.enum(["week", "month"], { error: "Chọn kỳ trả hoa hồng" }),
    active: z.boolean(),
    open_hours: z.array(z.object({ days: z.array(z.number()), from: z.string(), to: z.string() })).superRefine((hours, ctx) => {
      for (const issue of validateOpenHours(hours)) {
        ctx.addIssue({ code: "custom", path: issue.row === null ? [] : [issue.row], message: issue.message });
      }
    }),
    menu_id: z.string().min(1, "Chọn menu"),
    sale_id: z.string(),
    // Ô trống cho NaN; chỉ bắt buộc khi đã chọn sale.
    sale_commission_percent: z.number().or(z.nan()).optional(),
  })
  .superRefine((v, ctx) => {
    if (v.sale_id === NO_SALE) return;
    const r = salePercent.safeParse(v.sale_commission_percent);
    if (!r.success) ctx.addIssue({ code: "custom", path: ["sale_commission_percent"], message: r.error.issues[0].message });
  });

type FormValues = z.infer<typeof schema>;
const FIELDS = [
  "name",
  "commission_percent",
  "payout_period",
  "active",
  "open_hours",
  "menu_id",
  "sale_id",
  "sale_commission_percent",
] as const;

// Lỗi của open_hours có thể là lỗi chung ({message}) hoặc mảng lỗi theo khung ([i].message).
function openHoursErrors(e: unknown): { rows: (string | undefined)[]; form?: string } {
  if (!e || typeof e !== "object") return { rows: [] };
  const rows = Array.isArray(e) ? Array.from(e, (x: { message?: string } | undefined) => x?.message) : [];
  const own = e as { message?: string; root?: { message?: string } };
  return { rows, form: own.message ?? own.root?.message };
}

function toPartnerInput(v: FormValues): PartnerInput {
  const hasSale = v.sale_id !== NO_SALE && v.sale_commission_percent !== undefined;
  return {
    name: v.name,
    commission_rate: toRate(v.commission_percent),
    payout_period: v.payout_period,
    active: v.active,
    open_hours: v.open_hours.map((w) => ({ days: [...w.days].sort((a, b) => a - b), from: w.from, to: w.to })),
    menu_id: v.menu_id,
    sale_id: hasSale ? v.sale_id : null,
    sale_commission_rate: hasSale ? toRate(v.sale_commission_percent as number) : null,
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
    clearErrors,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: partner?.name ?? "",
      commission_percent: partner ? toPercent(partner.commission_rate) : 10,
      payout_period: partner?.payout_period ?? "week",
      active: partner?.active ?? true,
      open_hours: partner?.open_hours ?? [{ ...DEFAULT_WINDOW, days: [...DEFAULT_WINDOW.days] }],
      menu_id: partner?.menu_id ?? "",
      sale_id: partner?.sale_id ?? NO_SALE,
      sale_commission_percent: partner?.sale_commission_rate != null ? toPercent(partner.sale_commission_rate) : undefined,
    },
  });
  const menus = useQuery({ queryKey: menusKey, queryFn: ({ signal }) => listMenus(signal) });
  const sales = useQuery({ queryKey: salesKey, queryFn: ({ signal }) => listSales(signal) });

  // Liên kết sale đã lưu của quán (tên và trạng thái lấy từ danh sách sale khi đã tải).
  const stored = partner?.sale_id
    ? (sales.data?.find((x) => x.id === partner.sale_id) ?? {
        id: partner.sale_id,
        name: partner.sale_name ?? "",
        active: partner.sale_active ?? false,
      })
    : null;
  const saleOf = (id: string) => sales.data?.find((x) => x.id === id) ?? (id === stored?.id ? stored : undefined);
  // Quán tắt vẫn giữ được liên kết cũ, trừ khi quán đang hợp tác với sale đang hoạt động (API chặn tắt quán).
  const storedKeepsWhenOff = stored !== null && !(partner?.active && stored.active);
  const saleId = watch("sale_id");
  const active = watch("active");
  const chosen = saleId === NO_SALE ? undefined : saleOf(saleId);
  // Như API: quán đang hợp tác và sale đang chọn còn hoạt động thì chưa ngừng hợp tác được.
  const locked = partner?.active === true && chosen?.active === true;

  // Đang hợp tác: sale đang hoạt động, cộng sale đã tắt đang gán. Đã ngừng: chỉ liên kết cũ được giữ.
  // Sale đang gán luôn có trong danh sách (kể cả lúc danh sách sale chưa tải xong) để ô chọn hiện đúng tên.
  const activeSales = (sales.data ?? []).filter((x) => x.active).sort((a, b) => a.name.localeCompare(b.name, "vi"));
  const saleOptions = active
    ? [...activeSales, ...(stored && !activeSales.some((x) => x.id === stored.id) ? [stored] : [])]
    : storedKeepsWhenOff && stored
      ? [stored]
      : [];

  const chooseSale = (id: string) => {
    setValue("sale_id", id);
    clearErrors(["sale_id", "sale_commission_percent"]);
    // % là của từng cặp sale–quán: đổi sang sale khác thì nhập lại, quay về sale đã lưu thì lấy lại % cũ.
    if (id === partner?.sale_id) setValue("sale_commission_percent", toPercent(partner.sale_commission_rate ?? 0));
    else setValue("sale_commission_percent", undefined);
  };

  // Tắt quán sau khi chọn sale mới: trả ô Sale về liên kết đã lưu (nếu được giữ) hoặc "Không có sale".
  const setActive = (on: boolean) => {
    setValue("active", on);
    const id = getValues("sale_id");
    if (on || id === NO_SALE || (storedKeepsWhenOff && id === stored?.id)) return;
    chooseSale(storedKeepsWhenOff && stored ? stored.id : NO_SALE);
  };

  useEffect(() => {
    if (!partner && menus.data && getValues("menu_id") === "") setValue("menu_id", defaultMenuId(menus.data));
  }, [partner, menus.data, getValues, setValue]);

  const save = useMutation({
    mutationFn: (v: FormValues) => (partner ? updatePartner(partner.id, toPartnerInput(v)) : createPartner(toPartnerInput(v))),
    onSuccess: (saved) => {
      qc.setQueryData(partnerKey(saved.id), saved);
      void qc.invalidateQueries({ queryKey: partnersKey, exact: true });
      // Số quán của từng menu và danh sách quán của từng sale đổi theo.
      void qc.invalidateQueries({ queryKey: menusKey });
      void qc.invalidateQueries({ queryKey: salesKey });
      toast.success(partner ? "Đã lưu quán" : "Đã thêm quán");
      onDone(saved);
    },
    onError: (err) =>
      applyServerErrors(err, setError, FIELDS, {
        commission_rate: "commission_percent",
        sale_commission_rate: "sale_commission_percent",
      }),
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
      <fieldset className="space-y-2 rounded-lg border p-3">
        <legend className="px-1 text-sm font-medium">Sale phụ trách</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          <FormField
            id="partner-sale"
            label="Sale"
            error={errors.sale_id?.message ?? (sales.error ? errorMessage(sales.error) : undefined)}
          >
            <Select value={saleId} onValueChange={chooseSale} disabled={sales.isPending}>
              <SelectTrigger
                id="partner-sale"
                className="w-full"
                aria-invalid={!!errors.sale_id}
                aria-describedby={errors.sale_id || sales.error ? "partner-sale-error" : active ? undefined : "partner-sale-off"}
              >
                <SelectValue placeholder={sales.isPending ? "Đang tải sale…" : undefined} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NO_SALE}>Không có sale</SelectItem>
                {saleOptions.map((x) => (
                  <SelectItem key={x.id} value={x.id}>
                    {x.active ? x.name : `${x.name} (đã tắt)`}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          {saleId !== NO_SALE && (
            <FormField id="partner-sale-commission" label="% cho sale" error={errors.sale_commission_percent?.message}>
              <Input
                id="partner-sale-commission"
                type="number"
                inputMode="decimal"
                min={0}
                max={100}
                step={0.01}
                aria-invalid={!!errors.sale_commission_percent}
                aria-describedby={errors.sale_commission_percent ? "partner-sale-commission-error" : "partner-sale-hint"}
                {...register("sale_commission_percent", { valueAsNumber: true })}
              />
            </FormField>
          )}
        </div>
        {!active && (
          <p id="partner-sale-off" className="text-xs text-muted-foreground">
            Quán đã ngừng hợp tác: bật lại quán để gán sale.
          </p>
        )}
        {saleId !== NO_SALE && (
          <p id="partner-sale-hint" className="text-xs text-muted-foreground">
            Tính trên tổng tiền đơn đã thu, cộng thêm, không trừ vào phần của quán. Mỗi quán đặt % riêng cho sale.
          </p>
        )}
      </fieldset>
      <Controller
        control={control}
        name="active"
        render={({ field }) => (
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <Switch
                size="lg"
                id="partner-active"
                checked={field.value}
                onCheckedChange={setActive}
                disabled={locked}
                aria-describedby={locked ? "partner-active-locked" : errors.active ? "partner-active-error" : undefined}
              />
              <Label htmlFor="partner-active">Đang hợp tác (tắt để ngừng nhận đơn ở mọi bàn của quán)</Label>
            </div>
            {locked && (
              <p id="partner-active-locked" className="text-sm text-muted-foreground">
                Quán đang gán cho sale {chosen?.name}. Tắt sale hoặc chọn “Không có sale” trước khi ngừng hợp tác.{" "}
                <Link to="/seller/sales" className="text-primary underline-offset-4 hover:underline">
                  Mở trang Sale
                </Link>
              </p>
            )}
            <FieldError id="partner-active-error" message={errors.active?.message} />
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
