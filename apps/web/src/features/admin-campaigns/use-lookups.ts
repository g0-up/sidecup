import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { categoriesKey, listCategories } from "@/features/admin-categories/api";
import { listPartners, partnersKey } from "@/features/admin-partners/api";
import { listProducts, productsKey } from "@/features/admin-products/api";
import type { Catalog } from "./rule-text";

// useLookups: món, danh mục và quán để chọn nhóm món, chọn quán và đọc tên trong câu tóm tắt.
// Dùng chung query key với các trang quản trị khác nên đi lại giữa trang không tải lại.
export function useLookups() {
  const products = useQuery({ queryKey: productsKey, queryFn: ({ signal }) => listProducts(signal) });
  const categories = useQuery({ queryKey: categoriesKey, queryFn: ({ signal }) => listCategories(signal) });
  const partners = useQuery({ queryKey: partnersKey, queryFn: ({ signal }) => listPartners(signal) });
  const catalog = useMemo<Catalog>(
    () => ({
      products: (products.data ?? []).map((p) => ({ id: p.id, name: p.name })),
      categories: (categories.data ?? []).map((c) => ({ id: c.id, name: c.name })),
    }),
    [products.data, categories.data],
  );
  const qs = [products, categories, partners];
  return {
    catalog,
    partners: useMemo(() => (partners.data ?? []).map((p) => ({ id: p.id, name: p.name })), [partners.data]),
    isPending: qs.some((q) => q.isPending),
    error: qs.find((q) => q.error)?.error ?? null,
    refetch: () => qs.forEach((q) => q.error && void q.refetch()),
  };
}
