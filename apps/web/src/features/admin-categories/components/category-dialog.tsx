import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { productsKey } from "@/features/admin-products/api";
import { FormField } from "@/features/admin-products/form-field";
import { errorMessage, isApiError } from "@/shared/api/errors";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { categoriesKey, CATEGORY_NAME_MAX, createCategory, updateCategory, type Category } from "../api";

interface Props {
  // null: đóng; "new": thêm danh mục; Category: sửa danh mục đó.
  target: Category | "new" | null;
  onClose: () => void;
}

export function CategoryDialog({ target, onClose }: Props) {
  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        {target !== null && (
          <CategoryForm key={target === "new" ? "new" : target.id} category={target === "new" ? null : target} onDone={onClose} />
        )}
      </DialogContent>
    </Dialog>
  );
}

interface Errors {
  name?: string;
  sort?: string;
}

function CategoryForm({ category, onDone }: { category: Category | null; onDone: () => void }) {
  const [name, setName] = useState(category?.name ?? "");
  const [sort, setSort] = useState(String(category?.sort ?? 0));
  const [errors, setErrors] = useState<Errors>({});
  const qc = useQueryClient();

  const save = useMutation({
    mutationFn: (body: { name: string; sort: number }) => (category ? updateCategory(category.id, body) : createCategory(body)),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: categoriesKey });
      void qc.invalidateQueries({ queryKey: productsKey });
      toast.success(category ? "Đã lưu danh mục" : "Đã thêm danh mục");
      onDone();
    },
    onError: (err) => {
      const fields = isApiError(err) && err.status === 422 ? err.fields : {};
      if (fields.name || fields.sort) setErrors({ name: fields.name, sort: fields.sort });
      else toast.error(errorMessage(err));
    },
  });

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = name.trim();
        const n = Number(sort);
        const next: Errors = {};
        if (!trimmed) next.name = "Nhập tên danh mục";
        else if ([...trimmed].length > CATEGORY_NAME_MAX) next.name = `Tên danh mục tối đa ${CATEGORY_NAME_MAX} ký tự`;
        if (sort.trim() === "" || !Number.isInteger(n) || n < -10000 || n > 10000) next.sort = "Thứ tự từ -10000 tới 10000";
        setErrors(next);
        if (next.name || next.sort) return;
        save.mutate({ name: trimmed, sort: n });
      }}
    >
      <DialogHeader>
        <DialogTitle>{category ? "Sửa danh mục" : "Thêm danh mục"}</DialogTitle>
        <DialogDescription>Một món có thể nằm trong nhiều danh mục; chọn ở trang Món.</DialogDescription>
      </DialogHeader>
      <FormField id="category-name" label="Tên danh mục" error={errors.name}>
        <Input
          id="category-name"
          autoComplete="off"
          value={name}
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? "category-name-error" : undefined}
          onChange={(e) => setName(e.target.value)}
        />
      </FormField>
      <FormField id="category-sort" label="Thứ tự" error={errors.sort} hint="Số nhỏ hiện trước">
        <Input
          id="category-sort"
          type="number"
          inputMode="numeric"
          value={sort}
          aria-invalid={!!errors.sort}
          aria-describedby={errors.sort ? "category-sort-error" : undefined}
          onChange={(e) => setSort(e.target.value)}
        />
      </FormField>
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
