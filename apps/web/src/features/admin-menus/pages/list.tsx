import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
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
import { createMenu, deleteMenu, duplicateMenu, duplicateName, listMenus, menuKey, menusKey, type MenuSummary } from "../api";
import { MenuNameDialog } from "../components/menu-name-dialog";

export function Component() {
  const { data, isPending, error, refetch } = useQuery({ queryKey: menusKey, queryFn: ({ signal }) => listMenus(signal) });
  const [creating, setCreating] = useState(false);
  const [copying, setCopying] = useState<MenuSummary | null>(null);
  const [deleting, setDeleting] = useState<MenuSummary | null>(null);
  useDocumentHead({ title: "Menu — Gọi nước" });

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Menu</h1>
          <p className="text-sm text-muted-foreground">Mỗi quán dùng một menu; nhiều quán có thể dùng chung.</p>
        </div>
        <Button onClick={() => setCreating(true)}>
          <Plus /> Thêm menu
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
        <p className="text-muted-foreground">Chưa có menu nào. Bấm “Thêm menu” để bắt đầu.</p>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-background">
          <Table stacked>
            <TableHeader>
              <TableRow>
                <TableHead>Menu</TableHead>
                <TableHead>Số món</TableHead>
                <TableHead>Số quán</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.map((m) => (
                // Dưới sm: tên, rồi số món · số quán, rồi các nút.
                <TableRow key={m.id} className="max-sm:grid-cols-[minmax(0,1fr)_auto]">
                  <TableCell className="font-medium max-sm:col-span-2">
                    <Link
                      to={`/seller/menus/${encodeURIComponent(m.id)}`}
                      className="inline-flex min-h-6 items-center text-primary underline-offset-4 hover:underline"
                    >
                      {m.name}
                    </Link>
                  </TableCell>
                  <TableCell className="tabular-nums max-sm:col-start-1 max-sm:row-start-2 max-sm:text-muted-foreground">
                    {m.item_count}
                    <span className="sm:hidden"> món</span>
                  </TableCell>
                  <TableCell className="tabular-nums max-sm:col-start-2 max-sm:row-start-2 max-sm:text-right max-sm:text-muted-foreground">
                    {m.partner_count}
                    <span className="sm:hidden"> quán</span>
                  </TableCell>
                  <TableCell className="max-sm:col-span-2 max-sm:row-start-3">
                    <div className="flex flex-wrap justify-end gap-1 max-sm:justify-start">
                      <Button variant="ghost" size="sm" asChild>
                        <Link to={`/seller/menus/${encodeURIComponent(m.id)}`} aria-label={`Sửa ${m.name}`}>
                          <Pencil /> Sửa
                        </Link>
                      </Button>
                      <Button variant="ghost" size="sm" aria-label={`Nhân bản ${m.name}`} onClick={() => setCopying(m)}>
                        <Copy /> Nhân bản
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        aria-label={`Xoá ${m.name}`}
                        disabled={m.partner_count > 0}
                        title={m.partner_count > 0 ? "Đang có quán dùng" : undefined}
                        onClick={() => setDeleting(m)}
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
      {data && data.some((m) => m.partner_count > 0) && (
        <p className="text-sm text-muted-foreground">Menu đang có quán dùng thì chưa xoá được; đổi menu cho quán trước.</p>
      )}

      <MenuNameDialog
        mode="create"
        open={creating}
        defaultName=""
        onOpenChange={setCreating}
        onSubmit={(name) => createMenu({ name, items: [] })}
      />
      <MenuNameDialog
        mode="duplicate"
        open={copying !== null}
        defaultName={copying ? duplicateName(copying.name) : ""}
        onOpenChange={(open) => !open && setCopying(null)}
        onSubmit={(name) => duplicateMenu(copying?.id ?? "", name)}
      />
      <DeleteMenuDialog menu={deleting} onClose={() => setDeleting(null)} />
    </div>
  );
}

function DeleteMenuDialog({ menu, onClose }: { menu: MenuSummary | null; onClose: () => void }) {
  const qc = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: string) => deleteMenu(id),
    onSuccess: (_, id) => {
      qc.removeQueries({ queryKey: menuKey(id) });
      void qc.invalidateQueries({ queryKey: menusKey, exact: true });
      // Món mất menu này khỏi menu_ids; form món không được gửi lại id menu đã xoá.
      void qc.invalidateQueries({ queryKey: productsKey });
      toast.success("Đã xoá menu");
      onClose();
    },
    // 409 MENU_IN_USE (quán vừa được gán ở máy khác) hiện đúng thông báo của server.
    onError: (err) => {
      toast.error(errorMessage(err));
      void qc.invalidateQueries({ queryKey: menusKey, exact: true });
    },
  });

  return (
    <AlertDialog open={menu !== null} onOpenChange={(open) => !open && !remove.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Xoá menu {menu?.name}?</AlertDialogTitle>
          <AlertDialogDescription>Danh sách món và giá riêng của menu này sẽ mất. Món trong danh mục vẫn giữ nguyên.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={remove.isPending}>Giữ lại</AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            disabled={remove.isPending}
            onClick={(e) => {
              e.preventDefault();
              if (menu) remove.mutate(menu.id);
            }}
          >
            {remove.isPending ? "Đang xoá…" : "Xoá menu"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
