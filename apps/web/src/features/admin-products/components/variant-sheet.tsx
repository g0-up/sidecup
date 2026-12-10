import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { errorMessage } from "@/shared/api/errors";
import {
  isTemperature,
  TEMP_COLOR,
  TEMP_ICON,
  TEMP_TEXT,
  type Temperature,
  type VariantKey,
} from "@/shared/lib/product-badge";
import { BottomSheet } from "@/shared/ui/bottom-sheet";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Switch } from "@/shared/ui/switch";
import { cacheProduct, deleteVariant, putVariant, variantOf, type Product } from "../api";
import { FormField } from "../form-field";
import { applyServerErrors } from "../server-errors";

const VOLUME_ERROR = "Dung tích từ 1 đến 5000 ml";
// Dung tích gợi ý cho loại mới: ly lạnh 500 ml, ly nóng 360 ml.
const DEFAULT_ML: Record<Temperature, number> = { cold: 500, hot: 360 };

// volume_ml chỉ có ô nhập ở đồ uống; giá của đồ ăn để trống trường này.
const schema = z.object({
  volume_ml: z
    .number({ error: VOLUME_ERROR })
    .int(VOLUME_ERROR)
    .min(1, VOLUME_ERROR)
    .max(5000, VOLUME_ERROR)
    .optional(),
  price: z
    .number({ error: "Nhập giá bằng số" })
    .int("Giá là số nguyên (đồng)")
    .min(0, "Giá không được âm")
    .max(10_000_000, "Giá tối đa 10.000.000đ"),
  has_ice: z.boolean(),
});
type Values = z.infer<typeof schema>;
const FIELDS = ["volume_ml", "price", "has_ice"] as const;

interface Props {
  // null: đóng.
  target: { product: Product; temperature: VariantKey } | null;
  onClose: () => void;
}

// Sheet sửa một ô của bảng giá: dung tích, giá, đá (chỉ loại lạnh); đồ ăn chỉ có giá.
// Loại đã có thì bỏ được, có bước xác nhận.
export function VariantSheet({ target, onClose }: Props) {
  const t = target?.temperature;
  return (
    <BottomSheet
      open={target !== null}
      onOpenChange={(open) => !open && onClose()}
      title={
        !target ? null : !isTemperature(t) ? (
          `Giá ${target.product.name}`
        ) : (
          <>
            {target.product.name} ·{" "}
            <span className={TEMP_COLOR[t]}>
              <span aria-hidden="true">{TEMP_ICON[t]} </span>
              {TEMP_TEXT[t]}
            </span>
          </>
        )
      }
    >
      {target && <VariantForm key={`${target.product.id}:${target.temperature}`} {...target} onDone={onClose} />}
    </BottomSheet>
  );
}

function VariantForm({
  product,
  temperature: t,
  onDone,
}: {
  product: Product;
  temperature: VariantKey;
  onDone: () => void;
}) {
  const qc = useQueryClient();
  const existing = variantOf(product, t);
  const temp: Temperature | null = isTemperature(t) ? t : null;
  const word = temp ? TEMP_TEXT[temp].toLowerCase() : null;
  const cold = t === "cold";
  const [confirming, setConfirming] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);
  const {
    register,
    control,
    handleSubmit,
    setError,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      volume_ml: temp ? (existing?.volume_ml ?? DEFAULT_ML[temp]) : undefined,
      // Loại mới để trống ô giá (NaN hiện ô trống, bấm Thêm thì báo "Nhập giá bằng số").
      price: existing?.price ?? Number.NaN,
      has_ice: existing ? existing.has_ice : cold,
    },
  });

  useEffect(() => {
    if (confirming) keepRef.current?.focus();
  }, [confirming]);

  const save = useMutation({
    mutationFn: (v: Values) =>
      putVariant(product.id, t, temp ? { ...v, has_ice: cold && v.has_ice } : { price: v.price }),
    onSuccess: (saved) => {
      cacheProduct(qc, saved);
      toast.success(word ? `Đã lưu ${saved.name} · ${word}` : `Đã lưu giá ${saved.name}`);
      onDone();
    },
    onError: (err) => applyServerErrors(err, setError, FIELDS),
  });

  const remove = useMutation({
    mutationFn: () => deleteVariant(product.id, t),
    onSuccess: (saved) => {
      cacheProduct(qc, saved);
      // Giá menu riêng của loại này bị xoá theo.
      void qc.invalidateQueries({ queryKey: ["seller", "menus"] });
      toast.success(word ? `Đã bỏ loại ${word} của ${saved.name}` : `Đã bỏ giá của ${saved.name}`);
      onDone();
    },
    onError: (err) => {
      setConfirming(false);
      toast.error(errorMessage(err));
    },
  });

  const busy = save.isPending || remove.isPending;

  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate className="space-y-4 px-4">
      <div className={temp ? "grid grid-cols-2 gap-3" : "grid gap-3"}>
        {temp && (
          <FormField id="variant-ml" label="Dung tích (ml)" error={errors.volume_ml?.message}>
            <Input
              id="variant-ml"
              type="number"
              inputMode="numeric"
              min={1}
              max={5000}
              className="h-11"
              aria-invalid={!!errors.volume_ml}
              aria-describedby={errors.volume_ml ? "variant-ml-error" : undefined}
              {...register("volume_ml", { valueAsNumber: true })}
            />
          </FormField>
        )}
        <FormField id="variant-price" label="Giá (đồng)" error={errors.price?.message}>
          <Input
            id="variant-price"
            type="number"
            inputMode="numeric"
            min={0}
            step={1000}
            placeholder="VD: 25000"
            autoFocus
            className="h-11"
            aria-invalid={!!errors.price}
            aria-describedby={errors.price ? "variant-price-error" : undefined}
            {...register("price", { valueAsNumber: true })}
          />
        </FormField>
      </div>
      {cold ? (
        <Controller
          control={control}
          name="has_ice"
          render={({ field }) => (
            <div className="flex min-h-11 items-center justify-between gap-3">
              <Label htmlFor="variant-ice">Khách chọn lượng đá</Label>
              <Switch id="variant-ice" size="lg" checked={field.value} onCheckedChange={field.onChange} />
            </div>
          )}
        />
      ) : temp ? (
        <p className="text-sm text-muted-foreground">Món nóng không có đá.</p>
      ) : null}

      {confirming ? (
        <div className="space-y-3" role="group" aria-labelledby="variant-remove-question">
          <p id="variant-remove-question" className="font-medium">
            {word ? `Bỏ loại ${word} khỏi món?` : "Bỏ giá của món?"}
          </p>
          <p className="text-sm text-muted-foreground">
            {word
              ? "Khách sẽ không thấy loại này nữa; giá menu riêng của loại này cũng bị xoá."
              : "Khách sẽ không thấy món này nữa; giá menu riêng của món cũng bị xoá."}
          </p>
          <div className="grid gap-2">
            <Button
              type="button"
              variant="destructive"
              className="h-11"
              disabled={busy}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? "Đang bỏ…" : word ? "Bỏ loại" : "Bỏ giá"}
            </Button>
            <Button ref={keepRef} type="button" variant="outline" className="h-11" onClick={() => setConfirming(false)}>
              Giữ lại
            </Button>
          </div>
        </div>
      ) : (
        <div className="grid gap-2">
          <Button type="submit" className="h-11" disabled={busy}>
            {save.isPending ? "Đang lưu…" : existing ? "Lưu" : "Thêm"}
          </Button>
          {existing && (
            <Button
              type="button"
              variant="outline"
              className="h-11 text-destructive hover:text-destructive"
              disabled={busy}
              onClick={() => setConfirming(true)}
            >
              {word ? `Bỏ loại ${word}` : "Bỏ giá"}
            </Button>
          )}
        </div>
      )}
    </form>
  );
}
