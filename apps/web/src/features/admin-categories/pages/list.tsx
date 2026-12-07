import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { productsKey } from "@/features/admin-products/api";
import { errorMessage } from "@/shared/api/errors";
import { useDocumentHead } from "@/shared/hooks/use-document-head";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/alert-dialog";
import { Button } from "@/shared/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import { categoriesKey, deleteCategory, listCategories, type Category } from "../api";
import { CategoryDialog } from "../components/category-dialog";

export function Component() {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: categoriesKey,
    queryFn: ({ signal }) => listCategories(signal),
  });
  // null: đóng; "new": thêm; Category: sửa danh mục đó.
  const [editing, setEditing] = useState<Category | "new" | null>(null);
  const [deleting, setDeleting] = useState<Category | null>(null);
  useDocumentHead({ title: "Danh mục — Gọi nước" });

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Danh mục</h1>
          <p className="text-sm text-muted-foreground">Khách thấy món theo nhóm và lướt nhanh qua thanh danh mục.</p>
        </div>
        <Button onClick={() => setEditing("new")}>
          <Plus /> Thêm danh mục
        </Button>
      </div>

      {isPending ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : error ? (
        <div role="alert" className="space-y-2">
          <p className="text-destructive">{errorMessage(error)}</p>
          <Button variant="outline" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      ) : data.length === 0 ? (
        <p className="text-muted-foreground">Chưa có danh mục. Thêm danh mục để khách tìm món nhanh hơn.</p>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-background">
          <Table stacked>
            <TableHeader>
              <TableRow>
                <TableHead>Tên</TableHead>
                <TableHead>Thứ tự</TableHead>
                <TableHead>Số món</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((c) => (
                // Dưới sm: tên, rồi thứ tự · số món, rồi các nút.
                <TableRow key={c.id} className="max-sm:grid-cols-[minmax(0,1fr)_auto]">
                  <TableCell className="font-medium max-sm:col-span-2">{c.name}</TableCell>
                  <TableCell className="tabular-nums max-sm:col-start-1 max-sm:row-start-2 max-sm:text-muted-foreground">
                    <span className="sm:hidden">Thứ tự </span>
                    {c.sort}
                  </TableCell>
                  <TableCell className="tabular-nums max-sm:col-start-2 max-sm:row-start-2 max-sm:text-right max-sm:text-muted-foreground">
                    {c.product_count}
                    <span className="sm:hidden"> món</span>
                  </TableCell>
                  <TableCell className="max-sm:col-span-2 max-sm:row-start-3">
                    <div className="flex flex-wrap justify-end gap-1 max-sm:justify-start">
                      <Button variant="ghost" size="sm" aria-label={`Sửa ${c.name}`} onClick={() => setEditing(c)}>
                        <Pencil /> Sửa
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        aria-label={`Xoá ${c.name}`}
                        onClick={() => setDeleting(c)}
                      >
                        <Trash2 /> Xoá
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <CategoryDialog target={editing} onClose={() => setEditing(null)} />
      <DeleteCategoryDialog category={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

function DeleteCategoryDialog({ category, onClose }: { category: Category | null; onClose: () => void }) {
  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: string) => deleteCategory(id),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: categoriesKey });
      // Món mất danh mục này khỏi category_ids; form món không được gửi lại id đã xoá.
      void qc.invalidateQueries({ queryKey: productsKey });
      toast.success("Đã xoá danh mục");
      onClose();
    },
    onError: (err) => {
      toast.error(errorMessage(err));
      void qc.invalidateQueries({ queryKey: categoriesKey });
    },
  });

  return (
    <AlertDialog open={category !== null} onOpenChange={(open) => !open && !remove.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Xoá danh mục {category?.name}?</AlertDialogTitle>
          <AlertDialogDescription>Các món vẫn còn, chỉ bỏ khỏi danh mục này.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>Giữ lại</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            onClick={(e) => {
              e.preventDefault();
              if (category) remove.mutate(category.id);
            }}
          >
            {remove.isPending ? "Đang xoá…" : "Xoá danh mục"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
