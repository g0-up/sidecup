import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { Archive, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { errorMessage } from "@/shared/api/errors";
import { useDocumentHead } from "@/shared/hooks/use-document-head";
import { formatVND } from "@/shared/lib/money";
import { cn } from "@/shared/lib/utils";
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
import { Switch } from "@/shared/ui/switch";
import { archiveTopping, listToppings, refreshToppings, setToppingActive, toppingsKey, type Topping } from "../api";
import { ToppingDialog } from "../components/topping-dialog";

interface ActiveVars {
  id: string;
  active: boolean;
}

function setActive(qc: QueryClient, id: string, active: boolean) {
  qc.setQueryData<Topping[]>(toppingsKey, (list) => list?.map((t) => (t.id === id ? { ...t, active } : t)));
}

// Bật/tắt là thao tác nóng khi hết hàng: đổi ngay trên danh sách, lỗi thì trả lại trạng thái cũ.
function useToppingActive() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, active }: ActiveVars) => setToppingActive(id, active),
    onMutate: async ({ id, active }: ActiveVars) => {
      await qc.cancelQueries({ queryKey: toppingsKey });
      const was = qc.getQueryData<Topping[]>(toppingsKey)?.find((t) => t.id === id)?.active;
      setActive(qc, id, active);
      return { was };
    },
    // Chỉ trả lại đúng topping đã gạt: lấy lại cả bản chụp cũ sẽ đè lên topping khác vừa được server xác nhận.
    onError: (err, { id }, ctx) => {
      if (ctx?.was !== undefined) setActive(qc, id, ctx.was);
      toast.error(`Không đổi được trạng thái topping: ${errorMessage(err)}`);
    },
    // Ghi topping server vừa trả vào cache thay vì tải lại cả danh sách: tải lại có thể đè lên một lần gạt khác đang chờ.
    onSuccess: (saved) =>
      qc.setQueryData<Topping[]>(toppingsKey, (list) => list?.map((t) => (t.id === saved.id ? saved : t))),
  });
}

export function Component() {
  const { data, isPending, error, refetch } = useQuery({
    queryKey: toppingsKey,
    queryFn: ({ signal }) => listToppings(signal),
  });
  // null: đóng; "new": thêm; Topping: sửa topping đó.
  const [editing, setEditing] = useState<Topping | "new" | null>(null);
  const [archiving, setArchiving] = useState<Topping | null>(null);
  const toggle = useToppingActive();
  useDocumentHead({ title: "Topping — Gọi nước" });

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-semibold">Topping</h1>
          <p className="text-sm text-muted-foreground">Tạo topping ở đây, rồi vào Bảng giá để gắn vào từng món.</p>
        </div>
        {/* Danh sách rỗng đã có nút tạo ngay trong lời nhắn. */}
        {(isPending || error || data.length > 0) && (
          <Button className="h-11" onClick={() => setEditing("new")}>
            <Plus /> Thêm topping
          </Button>
        )}
      </div>

      {isPending ? (
        <ListSkeleton />
      ) : error ? (
        <div role="alert" className="space-y-2">
          <p className="text-destructive">{errorMessage(error)}</p>
          <Button variant="outline" className="h-11" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      ) : data.length === 0 ? (
        <div className="space-y-3 rounded-lg border border-dashed bg-background px-4 py-10 text-center">
          <p className="font-medium">Chưa có topping nào</p>
          <p className="text-sm text-muted-foreground">Ví dụ: Trân châu đen 7.000đ, Nha đam 5.000đ.</p>
          <Button className="h-11" onClick={() => setEditing("new")}>
            <Plus /> Thêm topping
          </Button>
        </div>
      ) : (
        <ul aria-label="Danh sách topping" className="divide-y overflow-hidden rounded-lg border bg-background">
          {data.map((t) => (
            <ToppingRow
              key={t.id}
              topping={t}
              onToggle={(active) => toggle.mutate({ id: t.id, active })}
              onEdit={() => setEditing(t)}
              onArchive={() => setArchiving(t)}
            />
          ))}
        </ul>
      )}

      <ToppingDialog target={editing} onClose={() => setEditing(null)} />
      <ArchiveToppingDialog topping={archiving} onClose={() => setArchiving(null)} />
    </div>
  );
}

function ListSkeleton() {
  return (
    <div aria-busy="true">
      <p className="sr-only">Đang tải topping…</p>
      <div aria-hidden="true" className="animate-pulse divide-y overflow-hidden rounded-lg border bg-background">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex items-center gap-3 p-3">
            <div className="size-12 shrink-0 rounded-md bg-muted" />
            <div className="flex-1 space-y-2">
              <div className="h-4 w-40 max-w-full rounded bg-muted" />
              <div className="h-3 w-24 rounded bg-muted" />
            </div>
            <div className="h-6 w-10 rounded-full bg-muted" />
          </div>
        ))}
      </div>
    </div>
  );
}

interface RowProps {
  topping: Topping;
  onToggle: (active: boolean) => void;
  onEdit: () => void;
  onArchive: () => void;
}

// Dưới sm: ảnh, tên và công tắc ở hàng trên; Sửa và Lưu trữ ở hàng dưới. Từ sm: tất cả trên một hàng.
function ToppingRow({ topping: t, onToggle, onEdit, onArchive }: RowProps) {
  return (
    <li className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 p-3 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
      {t.image_url ? (
        <img
          src={t.image_url}
          alt=""
          loading="lazy"
          decoding="async"
          width={48}
          height={48}
          className={cn("size-12 rounded-md bg-muted object-cover", !t.active && "grayscale")}
        />
      ) : (
        <span
          aria-hidden
          className="flex size-12 items-center justify-center rounded-md bg-secondary text-lg font-semibold text-primary"
        >
          {t.name.trim().charAt(0).toUpperCase()}
        </span>
      )}
      <div className="min-w-0">
        <p className={cn("font-medium break-words", !t.active && "text-muted-foreground")}>{t.name}</p>
        <p className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground tabular-nums">{formatVND(t.price)}</span> · Gắn với{" "}
          {t.product_count} món
        </p>
      </div>
      <label className="flex min-h-11 cursor-pointer flex-col items-end justify-center gap-0.5 text-xs sm:flex-row-reverse sm:items-center sm:gap-2">
        <Switch size="lg" checked={t.active} onCheckedChange={onToggle} aria-label={`Đang bán ${t.name}`} />
        <span className={cn(!t.active && "font-semibold text-destructive")}>{t.active ? "Đang bán" : "Đang tắt"}</span>
      </label>
      <div className="col-span-3 flex flex-wrap gap-1 sm:col-span-1 sm:justify-end">
        <Button variant="ghost" className="h-11" aria-label={`Sửa ${t.name}`} onClick={onEdit}>
          <Pencil /> Sửa
        </Button>
        <Button
          variant="ghost"
          className="h-11 text-destructive hover:text-destructive"
          aria-label={`Lưu trữ ${t.name}`}
          onClick={onArchive}
        >
          <Archive /> Lưu trữ
        </Button>
      </div>
    </li>
  );
}

function ArchiveToppingDialog({ topping, onClose }: { topping: Topping | null; onClose: () => void }) {
  const qc = useQueryClient();
  const archive = useMutation({
    mutationFn: (id: string) => archiveTopping(id),
    onSuccess: (_void, id) => {
      qc.setQueryData<Topping[]>(toppingsKey, (list) => list?.filter((t) => t.id !== id));
      // Món mất topping này khỏi topping_ids; form món không được gửi lại mã đã lưu trữ.
      refreshToppings(qc);
      toast.success("Đã lưu trữ topping");
      onClose();
    },
    onError: (err) => {
      toast.error(errorMessage(err));
      void qc.invalidateQueries({ queryKey: toppingsKey });
    },
  });

  return (
    <AlertDialog open={topping !== null} onOpenChange={(open) => !open && !archive.isPending && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Lưu trữ {topping?.name}?</AlertDialogTitle>
          <AlertDialogDescription>
            Topping sẽ mất khỏi {topping?.product_count ?? 0} món và không khôi phục được. Đơn cũ không đổi.
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="h-11" disabled={archive.isPending}>
            Giữ lại
          </AlertDialogCancel>
          <AlertDialogAction
            variant="destructive"
            className="h-11"
            disabled={archive.isPending}
            onClick={(e) => {
              e.preventDefault();
              if (topping) archive.mutate(topping.id);
            }}
          >
            {archive.isPending ? "Đang lưu trữ…" : "Lưu trữ"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
