import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { categoriesKey, listCategories } from "@/features/admin-categories/api";
import { listMenus, menusKey } from "@/features/admin-menus/api";
import { errorMessage } from "@/shared/api/errors";
import { useDocumentHead } from "@/shared/hooks/use-document-head";
import type { VariantKey } from "@/shared/lib/product-badge";
import { Button } from "@/shared/ui/button";
import { byProductOrder, listProducts, productsKey, type Product } from "./api";
import { NewProductRow } from "./components/new-product-row";
import { PriceRow } from "./components/price-row";
import { ProductFormDialog } from "./components/product-form";
import { VariantSheet } from "./components/variant-sheet";
import { useVariantAvailability } from "./hooks/use-variant-availability";

interface Group {
  id: string;
  name: string;
  products: Product[];
}

export function Component() {
  const products = useQuery({ queryKey: productsKey, queryFn: ({ signal }) => listProducts(signal) });
  const categories = useQuery({ queryKey: categoriesKey, queryFn: ({ signal }) => listCategories(signal) });
  const menus = useQuery({ queryKey: menusKey, queryFn: ({ signal }) => listMenus(signal) });
  const toggle = useVariantAvailability();
  useDocumentHead({ title: "Bảng giá — Gọi nước" });
  // Mở theo id để sheet và form luôn đọc món mới nhất trong cache (sau khi bật/tắt, lưu ô…).
  const [cell, setCell] = useState<{ id: string; temperature: VariantKey } | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);

  const list = products.data;
  const byId = useMemo(() => new Map((list ?? []).map((p) => [p.id, p])), [list]);
  // Theo thứ tự danh mục; món nhiều danh mục hiện dưới từng danh mục; món chưa có danh mục ở cuối.
  const groups = useMemo<Group[]>(() => {
    const sorted = [...(list ?? [])].sort(byProductOrder);
    const cats = categories.data ?? [];
    const known = new Set(cats.map((c) => c.id));
    return [
      ...cats.map((c) => ({ id: c.id, name: c.name, products: sorted.filter((p) => p.category_ids.includes(c.id)) })),
      { id: "", name: "Chưa có danh mục", products: sorted.filter((p) => !p.category_ids.some((id) => known.has(id))) },
    ].filter((g) => g.products.length > 0);
  }, [list, categories.data]);
  const nextSort = Math.min(10000, Math.max(0, ...(list ?? []).map((p) => p.sort)) + 10);

  const error = products.error ?? categories.error;
  const cellProduct = cell ? byId.get(cell.id) : undefined;
  const detail = detailId ? (byId.get(detailId) ?? null) : null;
  // Món vừa tạo nằm ở nhiều danh mục thì chỉ ô đầu của lần xuất hiện đầu nhận focus.
  let focusPending = createdId !== null;

  return (
    <div className="mx-auto max-w-2xl pb-6">
      <div className="px-4 pt-4 pb-2">
        <h1 className="text-xl font-semibold">Bảng giá</h1>
        <p className="text-sm text-muted-foreground">Chạm ô để sửa giá, ml; gạt công tắc khi hết.</p>
      </div>

      {error ? (
        <div role="alert" className="space-y-2 px-4">
          <p className="text-destructive">{errorMessage(error)}</p>
          <Button
            variant="outline"
            onClick={() => {
              void products.refetch();
              void categories.refetch();
            }}
          >
            Thử lại
          </Button>
        </div>
      ) : !list || !categories.data ? (
        <p className="px-4 text-muted-foreground">Đang tải…</p>
      ) : (
        <div className="border-y bg-background sm:rounded-lg sm:border">
          <NewProductRow
            categories={categories.data}
            menuIds={menus.data?.map((m) => m.id)}
            nextSort={nextSort}
            onCreated={(p) => setCreatedId(p.id)}
          />
          {menus.error && (
            <p role="alert" className="border-b px-4 py-2 text-sm text-destructive">
              Không tải được danh sách menu nên chưa tạo được món: {errorMessage(menus.error)}
            </p>
          )}
          {groups.length === 0 ? (
            <p className="px-4 py-6 text-muted-foreground">Chưa có món nào. Nhập tên món mới ở trên để bắt đầu.</p>
          ) : (
            groups.map((g) => (
              <section key={g.id || "none"} aria-labelledby={`group-${g.id || "none"}`}>
                <h2 id={`group-${g.id || "none"}`} className="bg-muted px-4 pt-2.5 pb-1 text-sm font-bold text-muted-foreground">
                  {g.name}
                </h2>
                <ul>
                  {g.products.map((p) => {
                    const focusFirst = focusPending && p.id === createdId;
                    if (focusFirst) focusPending = false;
                    return (
                      <PriceRow
                        key={p.id}
                        product={p}
                        focusFirst={focusFirst}
                        onDetail={() => setDetailId(p.id)}
                        onEditCell={(temperature) => {
                          setCreatedId(null);
                          setCell({ id: p.id, temperature });
                        }}
                        onToggle={(temperature, available) => toggle.mutate({ id: p.id, temperature, available })}
                      />
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </div>
      )}

      <VariantSheet
        target={cell && cellProduct ? { product: cellProduct, temperature: cell.temperature } : null}
        onClose={() => setCell(null)}
      />
      <ProductFormDialog product={detail} onClose={() => setDetailId(null)} />
    </div>
  );
}
