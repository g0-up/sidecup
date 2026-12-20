import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { listPartners, partnersKey } from "@/features/admin-partners/api";
import { listProducts, productsKey } from "@/features/admin-products/api";
import { errorMessage } from "@/shared/api/errors";
import { useDocumentHead } from "@/shared/hooks/use-document-head";
import { Button } from "@/shared/ui/button";
import { useMenuDiscount } from "../api";
import { MenuDiscountForm } from "../components/menu-discount-form";

// Trang tạo (/seller/campaigns/menu-discounts/new) và sửa (/seller/campaigns/menu-discounts/:id) đợt giảm toàn menu.
export function Component() {
  const { id } = useParams();
  useDocumentHead({ title: `${id ? "Sửa" : "Tạo"} đợt giảm toàn menu — Gọi nước` });
  // Dùng chung query key với các trang quản trị khác nên đi lại giữa trang không tải lại.
  const partners = useQuery({ queryKey: partnersKey, queryFn: ({ signal }) => listPartners(signal) });
  const products = useQuery({ queryKey: productsKey, queryFn: ({ signal }) => listProducts(signal) });
  const discount = useMenuDiscount(id);

  const queries = [partners, products, ...(id ? [discount] : [])];
  const failed = queries.find((q) => q.error);
  if (failed) {
    return (
      <div role="alert" className="mx-auto max-w-5xl space-y-2 p-4">
        <p className="text-destructive">{errorMessage(failed.error)}</p>
        <Button variant="outline" className="min-h-11" onClick={() => queries.forEach((q) => q.error && void q.refetch())}>
          Thử lại
        </Button>
      </div>
    );
  }
  if (queries.some((q) => q.isPending)) {
    return <p className="mx-auto max-w-5xl p-4 text-muted-foreground">Đang tải…</p>;
  }
  return (
    <MenuDiscountForm
      key={id ?? "new"}
      initial={id ? (discount.data ?? null) : null}
      partners={partners.data ?? []}
      products={products.data ?? []}
    />
  );
}
