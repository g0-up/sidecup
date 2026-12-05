import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { Link } from "react-router";
import { toast } from "sonner";
import { z } from "zod";
import { categoriesKey, listCategories } from "@/features/admin-categories/api";
import { listMenus, menusKey } from "@/features/admin-menus/api";
import { errorMessage } from "@/shared/api/errors";
import { badgeText } from "@/shared/lib/product-badge";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import {
  createProduct,
  listProducts,
  productsKey,
  updateProduct,
  type Product,
  type ProductInput,
} from "../api";
import { FieldError, FormField } from "../form-field";
import { ProductImageField } from "./product-image-field";
import { applyServerErrors } from "../server-errors";

const VOLUME_ERROR = "Dung tích từ 1 đến 5000 ml";

const TEMPERATURES = [
  { value: "cold", label: "Lạnh" },
  { value: "hot", label: "Nóng" },
] as const;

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
  temperature: z.enum(["hot", "cold"]),
  // Ô trống là null: món không ghi dung tích.
  volume_ml: z
    .number({ error: VOLUME_ERROR })
    .int(VOLUME_ERROR)
    .min(1, VOLUME_ERROR)
    .max(5000, VOLUME_ERROR)
    .nullable(),
  menu_ids: z.array(z.string()),
  category_ids: z.array(z.string()),
  // Món khác loại ghép cùng một thẻ cho khách; null: không ghép.
  paired_product_id: z.string().nullable(),
});

type FormValues = z.infer<typeof schema>;
const FIELDS = [
  "name",
  "price",
  "image_url",
  "has_sweet",
  "has_ice",
  "sort",
  "temperature",
  "volume_ml",
  "menu_ids",
  "category_ids",
  "paired_product_id",
] as const;

const UNPAIRED_HINT = "Đã bỏ ghép vì đổi loại món";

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
    setValue,
    getValues,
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
      temperature: product?.temperature ?? "cold",
      volume_ml: product?.volume_ml ?? null,
      // Món mới chưa vào menu nào; người bán tự tích.
      menu_ids: product?.menu_ids ?? [],
      category_ids: product?.category_ids ?? [],
      paired_product_id: product?.paired_product_id ?? null,
    },
  });
  const menus = useQuery({ queryKey: menusKey, queryFn: ({ signal }) => listMenus(signal) });
  const categories = useQuery({ queryKey: categoriesKey, queryFn: ({ signal }) => listCategories(signal) });
  // Trang danh sách món đã tải sẵn; dùng để liệt kê món ghép được.
  const allProducts = useQuery({ queryKey: productsKey, queryFn: ({ signal }) => listProducts(signal) });
  const temperature = useWatch({ control, name: "temperature" });
  const hot = temperature === "hot";
  // Chỉ ghép món khác loại, chưa ghép với món nào (hoặc đang ghép với chính món này).
  const pairable = (allProducts.data ?? [])
    .filter(
      (p) =>
        p.id !== product?.id &&
        p.temperature !== temperature &&
        (p.paired_product_id === null || p.id === product?.paired_product_id),
    )
    .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, "vi"));
  const [unpairedHint, setUnpairedHint] = useState(false);

  const [uploading, setUploading] = useState(false);
  const onImageError = useCallback(
    (message: string | null) =>
      message ? setError("image_url", { type: "upload", message }) : clearErrors("image_url"),
    [setError, clearErrors],
  );

  const save = useMutation({
    mutationFn: ({ category_ids, ...v }: FormValues) => {
      // Chưa tải được danh sách danh mục thì không gửi category_ids để API giữ nguyên;
      // đã tải thì bỏ id của danh mục vừa bị xoá ở máy khác.
      const known = categories.data?.map((c) => c.id);
      const body: ProductInput = {
        ...v,
        image_url: v.image_url === "" ? null : v.image_url,
        ...(known ? { category_ids: category_ids.filter((id) => known.includes(id)) } : {}),
      };
      return product ? updateProduct(product.id, body) : createProduct(body);
    },
    onSuccess: (saved) => {
      qc.setQueryData<Product[]>(productsKey, (list) => {
        if (!list) return list;
        const rest = list.filter((p) => p.id !== saved.id);
        return [...rest, saved].sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name, "vi"));
      });
      void qc.invalidateQueries({ queryKey: productsKey });
      // Số món và danh sách món của menu, số món của danh mục đổi theo.
      void qc.invalidateQueries({ queryKey: menusKey });
      void qc.invalidateQueries({ queryKey: categoriesKey });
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
      <div className="grid grid-cols-2 gap-3">
        <Controller
          control={control}
          name="temperature"
          render={({ field }) => (
            <fieldset className="space-y-1.5">
              <legend className="mb-1.5 text-sm font-medium">Loại</legend>
              <div className="flex gap-4">
                {TEMPERATURES.map((t) => (
                  <label key={t.value} className="flex min-h-6 cursor-pointer items-center gap-2 text-sm">
                    <input
                      type="radio"
                      name={field.name}
                      value={t.value}
                      checked={field.value === t.value}
                      className="size-4 accent-primary"
                      onChange={() => {
                        field.onChange(t.value);
                        // Món nóng không có đá; đổi lại Lạnh thì người bán tự tích lại nếu cần.
                        if (t.value === "hot") setValue("has_ice", false);
                        // Món ghép giờ cùng loại thì bỏ ghép; lưu sẽ gửi null cùng loại mới.
                        const pid = getValues("paired_product_id");
                        const partner = allProducts.data?.find((p) => p.id === pid);
                        if (pid && (!partner || partner.temperature === t.value)) {
                          setValue("paired_product_id", null);
                          setUnpairedHint(true);
                        }
                      }}
                    />
                    {t.label}
                  </label>
                ))}
              </div>
              <FieldError message={errors.temperature?.message} />
            </fieldset>
          )}
        />
        <FormField id="product-volume" label="Dung tích (ml)" error={errors.volume_ml?.message}>
          <Input
            id="product-volume"
            type="number"
            inputMode="numeric"
            placeholder="VD: 500"
            min={1}
            max={5000}
            aria-invalid={!!errors.volume_ml}
            aria-describedby={errors.volume_ml ? "product-volume-error" : undefined}
            {...register("volume_ml", { setValueAs: (v: string) => (v === "" || v === null ? null : Number(v)) })}
          />
        </FormField>
      </div>
      <Controller
        control={control}
        name="paired_product_id"
        render={({ field }) => (
          <FormField
            id="product-pair"
            label={hot ? "Ghép với món lạnh" : "Ghép với món nóng"}
            error={errors.paired_product_id?.message}
            hint={allProducts.error ? errorMessage(allProducts.error) : unpairedHint ? UNPAIRED_HINT : undefined}
          >
            <select
              id="product-pair"
              name={field.name}
              ref={field.ref}
              value={field.value ?? ""}
              // Chưa có danh sách món (đang tải hoặc lỗi): khoá ô và giữ món đang ghép, form vẫn gửi id đó.
              disabled={!allProducts.data}
              aria-invalid={!!errors.paired_product_id}
              aria-describedby={errors.paired_product_id ? "product-pair-error" : undefined}
              onBlur={field.onBlur}
              onChange={(e) => {
                field.onChange(e.target.value === "" ? null : e.target.value);
                setUnpairedHint(false);
              }}
              className={cn(
                "h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30",
                "focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
                "aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40",
              )}
            >
              <option value="">{allProducts.isPending ? "Đang tải món…" : "Không ghép"}</option>
              {field.value && !pairable.some((p) => p.id === field.value) && (
                <option value={field.value}>Món đang ghép</option>
              )}
              {pairable.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} · {badgeText(p.temperature, p.volume_ml)}
                </option>
              ))}
            </select>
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
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <Checkbox
                  id="product-ice"
                  checked={field.value}
                  disabled={hot}
                  aria-describedby={hot ? "product-ice-hint" : undefined}
                  onCheckedChange={(c) => field.onChange(c === true)}
                />
                <Label htmlFor="product-ice" className="min-h-6">Cho chọn đá</Label>
              </div>
              {hot && (
                <p id="product-ice-hint" className="text-xs text-muted-foreground">
                  Món nóng không có đá
                </p>
              )}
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
                        field.onChange(checked === true ? [...field.value, c.id] : field.value.filter((id) => id !== c.id))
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
