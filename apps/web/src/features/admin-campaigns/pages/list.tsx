import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { MenuDiscountSection } from "@/features/admin-menu-discounts/components/menu-discount-section";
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
import { campaignsKey, deleteCampaign, listCampaigns, setCampaignActive, STATUS_LABEL, type Campaign, type CampaignStatus } from "../api";
import { CampaignCard } from "../components/campaign-card";
import { useLookups } from "../use-lookups";

type Filter = "all" | CampaignStatus;
const FILTERS: Filter[] = ["all", "running", "scheduled", "exhausted", "off", "expired"];

export function Component() {
  useDocumentHead({ title: "Ưu đãi — Gọi nước" });
  const navigate = useNavigate();
  const qc = useQueryClient();
  const { data, isPending, error, refetch } = useQuery({ queryKey: campaignsKey, queryFn: ({ signal }) => listCampaigns(signal) });
  const { catalog, partners } = useLookups();
  const [filter, setFilter] = useState<Filter>("all");
  const [deleting, setDeleting] = useState<Campaign | null>(null);

  const toggle = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => setCampaignActive(id, active),
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: campaignsKey });
      toast.success(c.active ? `Đã bật "${c.name}"` : `Đã tắt "${c.name}"`);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const remove = useMutation({
    mutationFn: (c: Campaign) => deleteCampaign(c.id),
    onSuccess: (_, c) => {
      void qc.invalidateQueries({ queryKey: campaignsKey });
      toast.success(`Đã xoá "${c.name}"`);
      setDeleting(null);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const all = data ?? [];
  const counts = all.reduce<Partial<Record<CampaignStatus, number>>>((m, c) => ({ ...m, [c.status]: (m[c.status] ?? 0) + 1 }), {});
  // Bộ lọc đang chọn hết ưu đãi (vd. vừa xoá cái cuối) thì quay về Tất cả.
  const active: Filter = filter === "all" || counts[filter] ? filter : "all";
  const shown = active === "all" ? all : all.filter((c) => c.status === active);
  const create = () => navigate("/seller/campaigns/new");

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4">
      <h1 className="text-xl font-semibold">Ưu đãi</h1>

      <MenuDiscountSection />

      <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-5">
        <div>
          <h2 className="text-lg font-semibold">Ưu đãi khách chọn</h2>
          <p className="text-sm text-muted-foreground">Khách chọn tối đa một ưu đãi mỗi đơn, giỏ hàng gợi ý ưu đãi tiết kiệm nhất.</p>
        </div>
        <Button className="min-h-11" onClick={create}>
          <Plus /> Tạo ưu đãi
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
      ) : all.length === 0 ? (
        <div className="grid justify-items-center gap-3 rounded-xl border bg-background px-6 py-12 text-center">
          <h2 className="text-lg font-semibold">Chưa có ưu đãi nào</h2>
          <p className="max-w-md text-muted-foreground">
            Bắt đầu bằng một kiểu quen thuộc: mua 2 tặng 1, giờ vàng giảm giá, hoặc combo đồng giá.
          </p>
          <Button onClick={create}>
            <Plus /> Tạo ưu đãi
          </Button>
        </div>
      ) : (
        <>
          <div role="group" aria-label="Lọc theo trạng thái" className="flex flex-wrap gap-2">
            {FILTERS.filter((f) => f === "all" || counts[f]).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={active === f}
                onClick={() => setFilter(f)}
                className="inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm aria-pressed:border-primary aria-pressed:bg-primary/10 aria-pressed:font-semibold aria-pressed:text-primary"
              >
                {f === "all" ? "Tất cả" : STATUS_LABEL[f]}
                <span className="text-xs text-muted-foreground tabular-nums">{f === "all" ? all.length : counts[f]}</span>
              </button>
            ))}
          </div>
          <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(300px,1fr))]">
            {shown.map((c) => (
              <CampaignCard
                key={c.id}
                c={c}
                catalog={catalog}
                partners={partners}
                toggling={toggle.isPending && toggle.variables?.id === c.id}
                onToggle={(on) => toggle.mutate({ id: c.id, active: on })}
                onEdit={() => navigate(`/seller/campaigns/${c.id}`)}
                onDelete={() => setDeleting(c)}
              />
            ))}
          </div>
        </>
      )}

      <AlertDialog open={deleting !== null} onOpenChange={(open) => !open && !remove.isPending && setDeleting(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Xoá "{deleting?.name}"?</AlertDialogTitle>
            <AlertDialogDescription>
              Khách sẽ không thấy ưu đãi này nữa. Đơn đã đặt vẫn giữ nguyên tiền giảm và tên ưu đãi.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>Giữ lại</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={remove.isPending}
              onClick={(e) => {
                // Giữ hộp thoại mở tới khi API trả lời để thấy lỗi nếu có.
                e.preventDefault();
                if (deleting) remove.mutate(deleting);
              }}
            >
              {remove.isPending ? "Đang xoá…" : "Xoá ưu đãi"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
