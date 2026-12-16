import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { ProductImageField } from "@/features/admin-products/components/product-image-field";
import { FormField } from "@/features/admin-products/form-field";
import { applyServerErrors } from "@/features/admin-products/server-errors";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import {
  createTopping,
  refreshToppings,
  TOPPING_NAME_MAX,
  TOPPING_PRICE_MAX,
  updateTopping,
  type Topping,
  type ToppingInput,
} from "../api";

// Giới hạn theo UpsertReq của API. Giá 0đ hợp lệ (vd. thêm cơm).
const schema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Nhập tên topping")
    .max(TOPPING_NAME_MAX, `Tên topping tối đa ${TOPPING_NAME_MAX} ký tự`),
  price: z
    .number({ error: "Nhập giá bằng số" })
    .int("Giá là số nguyên (đồng)")
    .min(0, "Giá không được âm")
    .max(TOPPING_PRICE_MAX, "Giá tối đa 10.000.000đ"),
  sort: z
    .number({ error: "Nhập thứ tự bằng số" })
    .int("Thứ tự là số nguyên")
    .min(-10000, "Thứ tự từ -10000 tới 10000")
    .max(10000, "Thứ tự từ -10000 tới 10000"),
  // Ảnh tải lên luôn là URL https của kho ảnh.
  image_url: z
    .string()
    .trim()
    .max(500, "Đường dẫn ảnh tối đa 500 ký tự")
    .refine((v) => v === "" || /^https:\/\/\S+$/i.test(v), "Đường dẫn ảnh phải bắt đầu bằng https://"),
});
type Values = z.infer<typeof schema>;
const FIELDS = ["name", "price", "sort", "image_url"] as const;

interface Props {
  // null: đóng; "new": thêm topping; Topping: sửa topping đó.
  target: Topping | "new" | null;
  onClose: () => void;
}

export function ToppingDialog({ target, onClose }: Props) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        {target !== null && (
          <ToppingForm key={target === "new" ? "new" : target.id} topping={target === "new" ? null : target} onDone={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ToppingForm({ topping, onDone }: { topping: Topping | null; onDone: () => void }) {
  const qc = useQueryClient();
  const {
    register,
    control,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: topping?.name ?? "",
      // Topping mới để trống ô giá (NaN hiện ô trống): người bán phải gõ giá, kể cả 0.
      price: topping?.price ?? Number.NaN,
      sort: topping?.sort ?? 0,
      image_url: topping?.image_url ?? "",
    },
  });

  const [uploading, setUploading] = useState(false);
  const onImageError = useCallback(
    (message: string | null) =>
      message ? setError("image_url", { type: "upload", message }) : clearErrors("image_url"),
    [setError, clearErrors],
  );

  const save = useMutation({
    mutationFn: (v: Values) => {
      const body: ToppingInput = { ...v, image_url: v.image_url === "" ? null : v.image_url };
      return topping ? updateTopping(topping.id, body) : createTopping(body);
    },
    onSuccess: () => {
      refreshToppings(qc);
      toast.success(topping ? "Đã lưu topping" : "Đã thêm topping");
      onDone();
    },
    onError: (err) => applyServerErrors(err, setError, FIELDS),
  });

  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>{topping ? "Sửa topping" : "Thêm topping"}</DialogTitle>
        <DialogDescription>Gắn topping vào từng món ở trang Bảng giá.</DialogDescription>
      </DialogHeader>
      <FormField id="topping-name" label="Tên topping" error={errors.name?.message}>
        <Input
          id="topping-name"
          autoComplete="off"
          className="h-11"
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? "topping-name-error" : undefined}
          {...register("name")}
        />
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField id="topping-price" label="Giá (đồng)" error={errors.price?.message} hint="Nhập 0 nếu không tính tiền">
          <Input
            id="topping-price"
            type="number"
            inputMode="numeric"
            min={0}
            step={1000}
            placeholder="VD: 7000"
            className="h-11"
            aria-invalid={!!errors.price}
            aria-describedby={errors.price ? "topping-price-error" : undefined}
            {...register("price", { valueAsNumber: true })}
          />
        </FormField>
        <FormField id="topping-sort" label="Thứ tự" error={errors.sort?.message} hint="Số nhỏ hiện trước">
          <Input
            id="topping-sort"
            type="number"
            inputMode="numeric"
            className="h-11"
            aria-invalid={!!errors.sort}
            aria-describedby={errors.sort ? "topping-sort-error" : undefined}
            {...register("sort", { valueAsNumber: true })}
          />
        </FormField>
      </div>
      <Controller
        control={control}
        name="image_url"
        render={({ field }) => (
          <FormField id="topping-image" label="Ảnh (không bắt buộc)" error={errors.image_url?.message}>
            <ProductImageField
              id="topping-image"
              subject="topping"
              value={field.value}
              error={errors.image_url?.message}
              onChange={field.onChange}
              onError={onImageError}
              onBusyChange={setUploading}
            />
          </FormField>
        )}
      />
      <DialogFooter>
        <Button type="button" variant="outline" className="h-11" onClick={onDone}>
          Huỷ
        </Button>
        <Button type="submit" className="h-11" disabled={save.isPending || uploading}>
          {save.isPending ? "Đang lưu…" : "Lưu"}
        </Button>
      </DialogFooter>
    </form>
  );
}
