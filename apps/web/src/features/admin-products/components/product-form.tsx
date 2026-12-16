import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Link } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { categoriesKey, listCategories } from "@/features/admin-categories/api";
import { listMenus, menusKey } from "@/features/admin-menus/api";
import { listToppings, toppingsKey } from "@/features/admin-toppings/api";
import { errorMessage } from "@/shared/api/errors";
import { formatVND } from "@/shared/lib/money";
import { isTemperature, TEMP_ICON, TEMP_TEXT } from "@/shared/lib/product-badge";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { OptionChoice } from "@/shared/ui/option-choice";
import {
  cacheProduct,
  deleteProduct,
  KIND_TEXT,
  productsKey,
  updateProduct,
  type Product,
  type ProductInput,
} from "../api";
import { FieldError, FormField } from "../form-field";
import { ProductImageField } from "./product-image-field";
import { applyServerErrors } from "../server-errors";

const schema = z.object({
  name: z.string().trim().min(1, "Nhập tên món").max(100, "Tên món tối đa 100 ký tự"),
  kind: z.enum(["drink", "food"]),
  // Ảnh tải lên luôn là URL https của kho ảnh; luật này giữ cho đường dẫn cũ nhập tay vẫn được kiểm.
  image_url: z
    .string()
    .trim()
    .max(500, "Đường dẫn ảnh tối đa 500 ký tự")
    .refine((v) => v === "" || /^https:\/\/\S+$/i.test(v), "Đường dẫn ảnh phải bắt đầu bằng https://"),
  has_sweet: z.boolean(),
  sort: z
    .number({ error: "Nhập thứ tự bằng số" })
    .int("Thứ tự là số nguyên")
    .min(-10000, "Thứ tự từ -10000 tới 10000")
    .max(10000, "Thứ tự từ -10000 tới 10000"),
  menu_ids: z.array(z.string()),
  category_ids: z.array(z.string()),
  topping_ids: z.array(z.string()),
});

type FormValues = z.infer<typeof schema>;
const FIELDS = ["name", "kind", "image_url", "has_sweet", "sort", "menu_ids", "category_ids", "topping_ids"] as const;

interface Props {
  // null: đóng; Product: sửa phần chung của món đó (món mới tạo ở dòng "+ Món mới" của bảng giá).
  product: Product | null;
  onClose: () => void;
}

export function ProductFormDialog({ product, onClose }: Props) {
  return (
    <Dialog open={product !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        {product !== null && <ProductForm key={product.id} product={product} onDone={onClose} />}
      </DialogContent>
    </Dialog>
  );
}

// Dòng chỉ đọc các loại đang có: "❄️ 500ml · 25.000đ, 🔥 360ml · 22.000đ"; đồ ăn chỉ có giá "30.000đ".
function variantsSummary(product: Product) {
  return product.variants
    .map(({ temperature: t, volume_ml, price }) =>
      isTemperature(t)
        ? [`${TEMP_ICON[t]} ${volume_ml ? `${volume_ml}ml` : TEMP_TEXT[t]}`, formatVND(price)].join(" · ")
        : formatVND(price),
    )
    .join(", ");
}

function ProductForm({ product, onDone }: { product: Product; onDone: () => void }) {
  const qc = useQueryClient();
  const {
    register,
    control,
    handleSubmit,
    setError,
    clearErrors,
    watch,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: {
      name: product.name,
      kind: product.kind,
      image_url: product.image_url ?? "",
      has_sweet: product.has_sweet,
      sort: product.sort,
      menu_ids: product.menu_ids,
      category_ids: product.category_ids,
      topping_ids: product.topping_ids,
    },
  });
  const menus = useQuery({ queryKey: menusKey, queryFn: ({ signal }) => listMenus(signal) });
  const categories = useQuery({ queryKey: categoriesKey, queryFn: ({ signal }) => listCategories(signal) });
  const toppings = useQuery({ queryKey: toppingsKey, queryFn: ({ signal }) => listToppings(signal) });

  const [uploading, setUploading] = useState(false);
  const onImageError = useCallback(
    (message: string | null) =>
      message ? setError("image_url", { type: "upload", message }) : clearErrors("image_url"),
    [setError, clearErrors],
  );

  const save = useMutation({
    mutationFn: ({ category_ids, topping_ids, ...v }: FormValues) => {
      // Chưa tải được danh sách danh mục thì không gửi category_ids để API giữ nguyên;
      // đã tải thì bỏ id của danh mục vừa bị xoá ở máy khác. Topping theo cùng quy tắc.
      const known = categories.data?.map((c) => c.id);
      const knownToppings = toppings.data?.map((t) => t.id);
      const body: ProductInput = {
        ...v,
        // Đồ ăn không có độ ngọt; API cũng tự ép, gửi đúng để cache khớp ngay.
        has_sweet: v.kind === "drink" && v.has_sweet,
        image_url: v.image_url === "" ? null : v.image_url,
        ...(known ? { category_ids: category_ids.filter((id) => known.includes(id)) } : {}),
        ...(knownToppings ? { topping_ids: topping_ids.filter((id) => knownToppings.includes(id)) } : {}),
      };
      return updateProduct(product.id, body);
    },
    onSuccess: (saved) => {
      cacheProduct(qc, saved);
      void qc.invalidateQueries({ queryKey: productsKey });
      // Số món và danh sách món của menu, số món của danh mục và của topping đổi theo.
      void qc.invalidateQueries({ queryKey: menusKey });
      void qc.invalidateQueries({ queryKey: categoriesKey });
      void qc.invalidateQueries({ queryKey: toppingsKey });
      toast.success("Đã lưu món");
      onDone();
    },
    onError: (err) => applyServerErrors(err, setError, FIELDS),
  });

  const [confirming, setConfirming] = useState(false);
  const keepRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (confirming) keepRef.current?.focus();
  }, [confirming]);

  const remove = useMutation({
    mutationFn: () => deleteProduct(product.id),
    onSuccess: () => {
      qc.setQueryData<Product[]>(productsKey, (list) => list?.filter((p) => p.id !== product.id));
      void qc.invalidateQueries({ queryKey: productsKey });
      // Món rời mọi menu; số món của menu, danh mục và topping đổi theo.
      void qc.invalidateQueries({ queryKey: menusKey });
      void qc.invalidateQueries({ queryKey: categoriesKey });
      void qc.invalidateQueries({ queryKey: toppingsKey });
      toast.success(`Đã xoá ${product.name}`);
      onDone();
    },
    onError: (err) => {
      setConfirming(false);
      toast.error(errorMessage(err));
    },
  });
  const busy = save.isPending || remove.isPending;

  const summary = variantsSummary(product);
  const food = watch("kind") === "food";
  // Đổi đồ uống/đồ ăn chỉ được khi món chưa có loại (API cũng chặn).
  const kindLocked = product.variants.length > 0;

  return (
    <form onSubmit={handleSubmit((v) => save.mutate(v))} noValidate className="space-y-4">
      <DialogHeader>
        <DialogTitle>Chi tiết món</DialogTitle>
        <DialogDescription>Ảnh, loại món, độ ngọt, danh mục, topping và menu của món.</DialogDescription>
      </DialogHeader>

      <div className="rounded-md bg-muted px-3 py-2 text-sm">
        <p>{summary || (product.kind === "food" ? "Chưa có giá" : "Chưa có loại nào")}</p>
        <p className="text-xs text-muted-foreground">
          {product.kind === "food" ? "Sửa giá ở Bảng giá" : "Sửa giá và ml ở Bảng giá"}
        </p>
      </div>

      <FormField id="product-name" label="Tên món" error={errors.name?.message}>
        <Input id="product-name" autoComplete="off" aria-invalid={!!errors.name} {...register("name")} />
      </FormField>
      <FormField id="product-sort" label="Thứ tự" error={errors.sort?.message} hint="Số nhỏ hiện trước">
        <Input
          id="product-sort"
          type="number"
          inputMode="numeric"
          className="max-w-36"
          aria-invalid={!!errors.sort}
          {...register("sort", { valueAsNumber: true })}
        />
      </FormField>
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
      <Controller
        control={control}
        name="kind"
        render={({ field }) => (
          <div>
            <OptionChoice
              label="Loại món"
              value={field.value}
              onChange={field.onChange}
              options={KIND_TEXT}
              disabled={kindLocked}
            />
            {kindLocked && <p className="mt-1 text-xs text-muted-foreground">Bỏ hết loại trên Bảng giá để đổi.</p>}
            <FieldError message={errors.kind?.message} />
          </div>
        )}
      />
      {!food && (
        <Controller
          control={control}
          name="has_sweet"
          render={({ field }) => (
            <div className="flex items-center gap-2">
              <Checkbox id="product-sweet" checked={field.value} onCheckedChange={(c) => field.onChange(c === true)} />
              <Label htmlFor="product-sweet" className="min-h-6">
                Khách chọn độ ngọt
              </Label>
            </div>
          )}
        />
      )}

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

      <Controller
        control={control}
        name="category_ids"
        render={({ field }) => (
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">Danh mục</legend>
            {categories.isPending ? (
              <p className="text-sm text-muted-foreground">Đang tải danh mục…</p>
            ) : categories.error ? (
              <p className="text-sm text-destructive">{errorMessage(categories.error)}</p>
            ) : categories.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Chưa có danh mục.{" "}
                <Link to="/seller/categories" className="text-primary underline-offset-4 hover:underline">
                  Thêm danh mục
                </Link>
              </p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {categories.data.map((c) => (
                  <li key={c.id} className="flex items-center gap-2">
                    <Checkbox
                      id={`product-category-${c.id}`}
                      checked={field.value.includes(c.id)}
                      onCheckedChange={(checked) =>
                        field.onChange(
                          checked === true ? [...field.value, c.id] : field.value.filter((id) => id !== c.id),
                        )
                      }
                    />
                    <Label htmlFor={`product-category-${c.id}`} className="min-h-6 font-normal">
                      {c.name}
                    </Label>
                  </li>
                ))}
              </ul>
            )}
            <FieldError message={errors.category_ids?.message} />
          </fieldset>
        )}
      />

      <Controller
        control={control}
        name="topping_ids"
        render={({ field }) => (
          <fieldset className="space-y-2">
            <legend className="mb-1 text-sm font-medium">Topping</legend>
            {toppings.isPending ? (
              <p className="text-sm text-muted-foreground">Đang tải topping…</p>
            ) : toppings.error ? (
              <p className="text-sm text-destructive">{errorMessage(toppings.error)}</p>
            ) : toppings.data.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Chưa có topping nào.{" "}
                <Link to="/seller/toppings" className="text-primary underline-offset-4 hover:underline">
                  Thêm topping
                </Link>
              </p>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {toppings.data.map((t) => (
                  <li key={t.id} className="flex items-center gap-2">
                    <Checkbox
                      id={`product-topping-${t.id}`}
                      checked={field.value.includes(t.id)}
                      onCheckedChange={(checked) =>
                        field.onChange(
                          checked === true ? [...field.value, t.id] : field.value.filter((id) => id !== t.id),
                        )
                      }
                    />
                    <Label htmlFor={`product-topping-${t.id}`} className="min-h-6 font-normal">
                      {t.name} · {formatVND(t.price)}
                      {!t.active && <span className="text-muted-foreground"> (đang tắt)</span>}
                    </Label>
                  </li>
                ))}
              </ul>
            )}
            <FieldError message={errors.topping_ids?.message} />
          </fieldset>
        )}
      />

      {confirming ? (
        <div className="space-y-3 border-t pt-4" role="group" aria-labelledby="product-remove-question">
          <p id="product-remove-question" className="font-medium">
            Xoá {product.name}?
          </p>
          <p className="text-sm text-muted-foreground">
            Món biến khỏi Bảng giá và mọi menu, khách không đặt được nữa. Đơn cũ vẫn giữ nguyên.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button type="button" variant="destructive" disabled={busy} onClick={() => remove.mutate()}>
              {remove.isPending ? "Đang xoá…" : "Xoá món"}
            </Button>
            <Button ref={keepRef} type="button" variant="outline" onClick={() => setConfirming(false)}>
              Giữ lại
            </Button>
          </div>
        </div>
      ) : (
        <DialogFooter className="sm:justify-between">
          <Button
            type="button"
            variant="outline"
            className="text-destructive hover:text-destructive"
            disabled={busy}
            onClick={() => setConfirming(true)}
          >
            Xoá món
          </Button>
          <div className="flex flex-col-reverse gap-2 sm:flex-row">
            <Button type="button" variant="outline" onClick={onDone}>
              Huỷ
            </Button>
            <Button type="submit" disabled={busy || uploading}>
              {save.isPending ? "Đang lưu…" : "Lưu"}
            </Button>
          </div>
        </DialogFooter>
      )}
    </form>
  );
}
