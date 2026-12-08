import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { FormField } from "@/features/admin-products/form-field";
import { applyServerErrors } from "@/features/admin-products/server-errors";
import { formatVND } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui/select";
import { createAdjustment, reportsKey } from "../api";
import type { ReportView } from "../period";
import type { PartnerOption } from "./report-filters";
import { Segmented } from "./segmented";

const LIMIT = 100_000_000;
const TARGETS = [
  { value: "partner", label: "Quán" },
  { value: "sale", label: "Sale" },
] as const;

const schema = z
  .object({
    kind: z.enum(["partner", "sale"]),
    target_id: z.string(),
    amount: z
      .number({ error: "Nhập số tiền bằng số" })
      .int("Số tiền là số nguyên (đồng)")
      .refine((v) => v !== 0, "Số tiền phải khác 0")
      .refine((v) => Math.abs(v) <= LIMIT, `Số tiền tối đa ±${formatVND(LIMIT)}`),
    reason: z.string().trim().min(1, "Nhập lý do").max(200, "Lý do tối đa 200 ký tự"),
    order_code: z.string().trim().toUpperCase().max(12, "Mã đơn tối đa 12 ký tự"),
  })
  .superRefine((v, ctx) => {
    if (!v.target_id) ctx.addIssue({ code: "custom", path: ["target_id"], message: v.kind === "sale" ? "Chọn sale" : "Chọn quán" });
  });

type FormValues = z.output<typeof schema>;
const FIELDS = ["target_id", "amount", "reason", "order_code"] as const;

interface Props {
  partners: PartnerOption[];
  sales: PartnerOption[];
  // Mặc định theo chế độ xem và quán/sale đang lọc.
  defaultKind: ReportView;
  defaultTargetId: string | null;
}

// Điều chỉnh cộng/trừ vào số phải trả của một quán hoặc một sale (vd. -20.000đ khi đơn bị trả lại sau khi đã thu tiền).
export function AdjustmentForm({ partners, sales, defaultKind, defaultTargetId }: Props) {
  const qc = useQueryClient();
  const {
    register,
    control,
    handleSubmit,
    reset,
    setError,
    setValue,
    clearErrors,
    getValues,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { kind: defaultKind, target_id: defaultTargetId ?? "", amount: Number.NaN, reason: "", order_code: "" },
  });
  const kind = watch("kind");
  const bySale = kind === "sale";

  const save = useMutation({
    mutationFn: (v: FormValues) =>
      createAdjustment({
        ...(v.kind === "sale" ? { sale_id: v.target_id } : { partner_id: v.target_id }),
        amount: v.amount,
        reason: v.reason,
        order_code: v.order_code || undefined,
      }),
    onSuccess: (adj) => {
      void qc.invalidateQueries({ queryKey: reportsKey });
      reset({ kind: getValues("kind"), target_id: getValues("target_id"), amount: Number.NaN, reason: "", order_code: "" });
      toast.success(`Đã ghi điều chỉnh ${formatVND(adj.amount)} cho ${adj.sale_name ?? adj.partner_name}`);
    },
    onError: (err) => applyServerErrors(err, setError, FIELDS, { partner_id: "target_id", sale_id: "target_id" }),
  });

  const chooseKind = (k: ReportView) => {
    if (k === kind) return;
    setValue("kind", k);
    setValue("target_id", "");
    clearErrors(["target_id", "order_code"]);
  };

  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate className="grid gap-3 sm:grid-cols-2">
      <div className="space-y-1.5 sm:col-span-2">
        <span aria-hidden className="block text-sm leading-none font-medium">
          Đối tượng
        </span>
        <Segmented label="Đối tượng" value={kind} options={TARGETS} onChange={chooseKind} className="flex w-full sm:w-64" />
      </div>
      <Controller
        control={control}
        name="target_id"
        render={({ field }) => (
          <FormField id="adj-target" label={bySale ? "Sale" : "Quán"} error={errors.target_id?.message}>
            <Select key={kind} value={field.value} onValueChange={field.onChange}>
              <SelectTrigger id="adj-target" className="w-full" aria-invalid={!!errors.target_id}>
                <SelectValue placeholder={bySale ? "Chọn sale" : "Chọn quán"} />
              </SelectTrigger>
              <SelectContent>
                {(bySale ? sales : partners).map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
        )}
      />
      <FormField id="adj-amount" label="Số tiền (đồng, âm để trừ)" error={errors.amount?.message} hint="Ví dụ -20000 để trừ 20.000đ">
        <Input
          id="adj-amount"
          type="number"
          inputMode="numeric"
          step={1000}
          aria-invalid={!!errors.amount}
          {...register("amount", { valueAsNumber: true })}
        />
      </FormField>
      <FormField id="adj-reason" label="Lý do" error={errors.reason?.message}>
        <Input id="adj-reason" autoComplete="off" aria-invalid={!!errors.reason} {...register("reason")} />
      </FormField>
      <FormField id="adj-order" label="Mã đơn (không bắt buộc)" error={errors.order_code?.message}>
        <Input id="adj-order" autoComplete="off" aria-invalid={!!errors.order_code} {...register("order_code")} />
      </FormField>
      <div className="sm:col-span-2">
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Đang lưu…" : "Ghi điều chỉnh"}
        </Button>
      </div>
    </form>
  );
}
