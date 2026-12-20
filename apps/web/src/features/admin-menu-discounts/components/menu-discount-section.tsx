import { useQuery } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";
import { toast } from "sonner";
import { listPartners, partnersKey } from "@/features/admin-partners/api";
import { errorMessage, isApiError } from "@/shared/api/errors";
import { Button } from "@/shared/ui/button";
import { useMenuDiscounts, useSetMenuDiscountActive } from "../api";
import { MenuDiscountCard } from "./menu-discount-card";

// toggleError: lỗi trùng giờ khi bật lại nằm ở fields.partner_ids, đúng câu server trả.
function toggleError(err: unknown): string {
  if (isApiError(err) && err.fields.partner_ids) return err.fields.partner_ids;
  return errorMessage(err);
}

// MenuDiscountSection: mục "Giảm giá toàn menu" ở đầu trang Ưu đãi, tách khỏi danh sách voucher bên dưới.
export function MenuDiscountSection() {
  const { data, isPending, error, refetch } = useMenuDiscounts();
  const partners = useQuery({ queryKey: partnersKey, queryFn: ({ signal }) => listPartners(signal) });
  const toggle = useSetMenuDiscountActive();
  const [errors, setErrors] = useState<Record<string, string>>({});

  const onToggle = (id: string, active: boolean) => {
    setErrors(({ [id]: _, ...rest }) => rest);
    toggle.mutate(
      { id, active },
      {
        onSuccess: (d) => toast.success(d.active ? `Đã bật "${d.name}"` : `Đã tắt "${d.name}"`),
        onError: (err) => setErrors((e) => ({ ...e, [id]: toggleError(err) })),
      },
    );
  };

  const list = data ?? [];
  const partnerNames = (partners.data ?? []).map((p) => ({ id: p.id, name: p.name }));

  return (
    <section aria-labelledby="menu-discounts-heading" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 id="menu-discounts-heading" className="text-lg font-semibold">
            Giảm giá toàn menu
          </h2>
          <p className="text-sm text-muted-foreground">
            Giảm cùng một mức cho mọi món của quán trong một khoảng thời gian. Khách vẫn dùng thêm được một ưu đãi.
          </p>
        </div>
        <Button asChild variant="outline" className="min-h-11">
          <Link to="/seller/campaigns/menu-discounts/new">
            <Plus /> Tạo đợt giảm
          </Link>
        </Button>
      </div>

      {isPending ? (
        <p className="text-muted-foreground">Đang tải…</p>
      ) : error ? (
        <div role="alert" className="space-y-2">
          <p className="text-destructive">{errorMessage(error)}</p>
          <Button variant="outline" className="min-h-11" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      ) : list.length === 0 ? (
        <p className="rounded-lg border border-dashed bg-background px-4 py-6 text-center text-sm text-muted-foreground">
          Chưa có đợt giảm nào. Ví dụ: "Khai trương −5%" cho mọi món trong 3 ngày đầu.
        </p>
      ) : (
        <div className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(280px,1fr))]">
          {list.map((d) => (
            <MenuDiscountCard
              key={d.id}
              d={d}
              partners={partnerNames}
              toggling={toggle.isPending && toggle.variables?.id === d.id}
              error={errors[d.id]}
              onToggle={(on) => onToggle(d.id, on)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
