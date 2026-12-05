import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { listMenus, menusKey } from "@/features/admin-menus/api";
import { errorMessage } from "@/shared/api/errors";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { createProduct, productsKey, updateProduct, type Product, type ProductInput } from "../api";
import { FieldError, FormField } from "../form-field";
import { ProductImageField } from "./product-image-field";
import { applyServerErrors } from "../server-errors";

const schema = z.object({
  name: z.string().trim().min(1, "Nhập tên món").max(100, "Tên món tối đa 100 ký tự"),
  price: z
    .number({ error: "Nhập giá bằng số" })
    .int("Giá là số nguyên (đồng)")
    .min(0, "Giá không được âm")
    .max(10_000_000, "Giá tối đa 10.000.000đ"),
  // Ảnh tải lên luôn là URL https của kho ảnh; luật này giữ cho đường dẫn cũ nhập tay vẫn được kiểm.
  image_url: z
    .string()
    .trim()
    .max(500, "Đường dẫn ảnh tối đa 500 ký tự")
    .refine((v) => v === "" || /^https:\/\/\S+$/i.test(v), "Đường dẫn ảnh phải bắt đầu bằng https://"),
  has_sweet: z.boolean(),
  has_ice: z.boolean(),
  sort: z
    .number({ error: "Nhập thứ tự bằng số" })
    .int("Thứ tự là số nguyên")
    .min(-10000, "Thứ tự từ -10000 tới 10000")
    .max(10000, "Thứ tự từ -10000 tới 10000"),
  menu_ids: z.array(z.string()),
});

type FormValues = z.infer<typeof schema>;
const FIELDS = ["name", "price", "image_url", "has_sweet", "has_ice", "sort", "menu_ids"] as const;

interface Props {
  // null: đóng; "new": tạo món; Product: sửa món đó.
  target: Product | "new" | null;
  nextSort: number;
  onClose: () => void;
}

export function ProductFormDialog({ target, nextSort, onClose }: Props) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        {target !== null && (
          <ProductForm
            key={target === "new" ? "new" : target.id}
            product={target === "new" ? null : target}
            nextSort={nextSort}
            onDone={onClose}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

function ProductForm({ product, nextSort, onDone }: { product: Product | null; nextSort: number; onDone: () => void }) {
  const qc = useQueryClient();
  const {
    register,
    control,
    handleSubmit,
    setError,
    clearErrors,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: product?.name ?? "",
      price: product?.price ?? 0,
      image_url: product?.image_url ?? "",
      has_sweet: product?.has_sweet ?? true,
      has_ice: product?.has_ice ?? true,
      sort: product?.sort ?? nextSort,
      // Món mới chưa vào menu nào; người bán tự tích.
      menu_ids: product?.menu_ids ?? [],
    },
  });
  const menus = useQuery({ queryKey: menusKey, queryFn: ({ signal }) => listMenus(signal) });

  const [uploading, setUploading] = useState(false);
  const onImageError = useCallback(
    (message: string | null) =>
      message ? setError("image_url", { type: "upload", message }) : clearErrors("image_url"),
    [setError, clearErrors],
  );

  const save = useMutation({
    mutationFn: (v: FormValues) => {
      const body: ProductInput = { ...v, image_url: v.image_url === "" ? null : v.image_url };
      return product ? updateProduct(product.id, body) : createProduct(body);
    },
    onSuccess: (saved) => {
      qc.setQueryData<Product[]>(productsKey, (list) => {
        if (!list) return list;
        const rest = list.filter((p) => p.id !== saved.id);
        return [...rest, saved].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, "vi"));
      });
      void qc.invalidateQueries({ queryKey: productsKey });
      // Số món và danh sách món của menu đổi theo.
      void qc.invalidateQueries({ queryKey: menusKey });
      toast.success(product ? "Đã lưu món" : "Đã thêm món");
      onDone();
    },
    onError: (err) => applyServerErrors(err, setError, FIELDS),
  });

  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>{product ? "Sửa món" : "Thêm món"}</DialogTitle>
        <DialogDescription>Giá tính bằng đồng; món mới mặc định đang bán.</DialogDescription>
      </DialogHeader>

      <FormField id="product-name" label="Tên món" error={errors.name?.message}>
        <Input id="product-name" autoComplete="off" aria-invalid={!!errors.name} {...register("name")} />
      </FormField>
      <div className="grid grid-cols-2 gap-3">
        <FormField id="product-price" label="Giá (đồng)" error={errors.price?.message}>
          <Input
            id="product-price"
            type="number"
            inputMode="numeric"
            min={0}
            step={1000}
            aria-invalid={!!errors.price}
            {...register("price", { valueAsNumber: true })}
          />
        </FormField>
        <FormField id="product-sort" label="Thứ tự" error={errors.sort?.message} hint="Số nhỏ hiện trước">
          <Input
            id="product-sort"
            type="number"
            inputMode="numeric"
            aria-invalid={!!errors.sort}
            {...register("sort", { valueAsNumber: true })}
          />
        </FormField>
      </div>
      <Controller
        control={control}
        name="image_url"
        render={({ field }) => (
          <FormField id="product-image" label="Ảnh (không bắt buộc)" error={errors.image_url?.message}>
            <ProductImageField
              id="product-image"
              value={field.value}
              error={errors.image_url?.message}
              onChange={field.onChange}
              onError={onImageError}
              onBusyChange={setUploading}
            />
          </FormField>
        )}
      />
      <div className="flex flex-wrap gap-6">
        <Controller
          control={control}
          name="has_sweet"
          render={({ field }) => (
            <div className="flex items-center gap-2">
              <Checkbox id="product-sweet" checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} />
              <Label htmlFor="product-sweet" className="min-h-6">Cho chọn độ ngọt</Label>
            </div>
          )}
        />
        <Controller
          control={control}
          name="has_ice"
          render={({ field }) => (
            <div className="flex items-center gap-2">
              <Checkbox id="product-ice" checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} />
              <Label htmlFor="product-ice" className="min-h-6">Cho chọn đá</Label>
            </div>
          )}
        />
      </div>

      <Controller
        control={control}
        name="menu_ids"
        render={({ field }) => (
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">Có trong menu</legend>
            {menus.isPending ? (
              <p className="text-sm text-muted-foreground">Đang tải menu…</p>
            ) : menus.error ? (
              <p className="text-sm text-destructive">{errorMessage(menus.error)}</p>
            ) : menus.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">Chưa có menu nào.</p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {menus.data.map((m) => (
                  <li key={m.id} className="flex items-center gap-2">
                    <Checkbox
                      id={`product-menu-${m.id}`}
                      checked={field.value.includes(m.id)}
                      onCheckedChange={(c) =>
                        field.onChange(c === true ? [...field.value, m.id] : field.value.filter((id) => id !== m.id))
                      }
                    />
                    <Label htmlFor={`product-menu-${m.id}`} className="min-h-6 font-normal">
                      {m.name}
                    </Label>
                  </li>
                ))}
              </ul>
            )}
            <FieldError message={errors.menu_ids?.message} />
          </fieldset>
        )}
      />

      <DialogFooter>
        <Button type="button" variant="outline" onClick={onDone}>
          Huỷ
        </Button>
        <Button type="submit" disabled={save.isPending || uploading}>
          {save.isPending ? "Đang lưu…" : "Lưu"}
        </Button>
      </DialogFooter>
    </form>
  );
}
