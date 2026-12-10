import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { categoriesKey, type Category } from "@/features/admin-categories/api";
import { menusKey } from "@/features/admin-menus/api";
import { errorMessage, isApiError } from "@/shared/api/errors";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { OptionChoice } from "@/shared/ui/option-choice";
import { cacheProduct, createProduct, KIND_TEXT, type Product, type ProductKind } from "../api";
import { FieldError } from "../form-field";

const SELECT_CLASS =
  "h-11 w-full min-w-0 rounded-md border border-input bg-background px-3 text-base outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:opacity-50 dark:bg-input/30";

interface Props {
  categories: Category[];
  // Mọi menu đang có; món mới vào hết để khách thấy ngay khi có loại. undefined: chưa tải xong.
  menuIds: string[] | undefined;
  nextSort: number;
  onCreated: (product: Product) => void;
}

// Dòng "+ Món mới" của bảng giá: chỉ nhập tên, đồ uống hay đồ ăn và danh mục; giá, ml thêm ở các ô của dòng,
// ảnh và menu ở Chi tiết.
export function NewProductRow({ categories, menuIds, nextSort, onCreated }: Props) {
  const qc = useQueryClient();
  const [name, setName] = useState("");
  const [kind, setKind] = useState<ProductKind>("drink");
  const [category, setCategory] = useState<string>();
  const [error, setError] = useState<string>();
  // Mặc định danh mục đầu tiên; danh mục đã chọn bị xoá ở máy khác thì quay về mặc định.
  const chosen =
    category !== undefined && (category === "" || categories.some((c) => c.id === category))
      ? category
      : (categories[0]?.id ?? "");

  const create = useMutation({
    mutationFn: (trimmed: string) =>
      createProduct({
        name: trimmed,
        kind,
        image_url: null,
        has_sweet: kind === "drink",
        sort: nextSort,
        category_ids: chosen ? [chosen] : [],
        menu_ids: menuIds,
      }),
    onSuccess: (saved) => {
      cacheProduct(qc, saved);
      void qc.invalidateQueries({ queryKey: menusKey });
      void qc.invalidateQueries({ queryKey: categoriesKey });
      setName("");
      toast.success(
        saved.kind === "food"
          ? `Đã tạo ${saved.name}. Chạm ô giá để nhập giá.`
          : `Đã tạo ${saved.name}. Chạm ô ❄️ hoặc 🔥 để thêm loại.`,
      );
      onCreated(saved);
    },
    onError: (err) => {
      if (isApiError(err) && err.status === 422 && err.fields.name) return setError(err.fields.name);
      toast.error(errorMessage(err));
      // Menu hay danh mục vừa bị xoá ở máy khác: tải lại danh sách để lần bấm sau gửi đúng.
      if (isApiError(err) && err.status === 422) {
        if (err.fields.menu_ids) void qc.invalidateQueries({ queryKey: menusKey });
        if (err.fields.category_ids) void qc.invalidateQueries({ queryKey: categoriesKey });
      }
    },
  });

  return (
    <form
      noValidate
      aria-label="Món mới"
      className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 border-b px-4 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = name.trim();
        const problem = !trimmed ? "Nhập tên món" : trimmed.length > 100 ? "Tên món tối đa 100 ký tự" : undefined;
        setError(problem);
        if (!problem) create.mutate(trimmed);
      }}
    >
      <Input
        type="text"
        autoComplete="off"
        placeholder="Tên món mới"
        aria-label="Tên món mới"
        className="h-11"
        value={name}
        aria-invalid={!!error}
        aria-describedby={error ? "new-product-error" : undefined}
        onChange={(e) => {
          setName(e.target.value);
          setError(undefined);
        }}
      />
      <Button type="submit" className="h-11" disabled={create.isPending || menuIds === undefined}>
        {create.isPending ? "Đang tạo…" : "+ Tạo"}
      </Button>
      <div className="col-span-2">
        <OptionChoice label="Loại món" value={kind} onChange={setKind} options={KIND_TEXT} />
      </div>
      <select
        aria-label="Danh mục của món mới"
        className={`${SELECT_CLASS} col-span-2`}
        value={chosen}
        onChange={(e) => setCategory(e.target.value)}
      >
        {categories.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
        <option value="">Chưa có danh mục</option>
      </select>
      <div className="col-span-2 empty:hidden">
        <FieldError id="new-product-error" message={error} />
      </div>
    </form>
  );
}
