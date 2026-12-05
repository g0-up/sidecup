import { Search, X } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Input } from "@/shared/ui/input";
import type { MenuCategory, MenuProduct } from "../api";
import { groupByCategory, matches } from "../search";
import { CategoryBar } from "./category-bar";
import { ProductList } from "./product-list";

interface Props {
  products: MenuProduct[];
  categories: MenuCategory[];
  onPick: (p: MenuProduct) => void;
}

const headingId = (groupId: string) => `menu-group-${groupId}`;

// Ô tìm món, thanh chip danh mục và các mục món. Đang tìm thì hiện một danh sách phẳng, mỗi món một lần.
export function MenuBrowser({ products, categories, onPick }: Props) {
  const [query, setQuery] = useState("");
  const groups = useMemo(() => groupByCategory(products, categories), [products, categories]);
  const found = useMemo(() => products.filter((p) => matches(p, query)), [products, query]);
  const sectionId = useCallback(headingId, []);
  const searching = query.trim() !== "";

  if (products.length === 0) return <ProductList products={products} onPick={onPick} />;

  return (
    <>
      <div className="relative px-4 pt-3 pb-2">
        <Search aria-hidden className="pointer-events-none absolute top-1/2 left-7 mt-0.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          aria-label="Tìm món"
          placeholder="Tìm món…"
          autoComplete="off"
          enterKeyHint="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="h-11 pr-11 pl-9 [&::-webkit-search-cancel-button]:hidden"
        />
        {query && (
          <button
            type="button"
            aria-label="Xoá tìm kiếm"
            onClick={() => setQuery("")}
            className="absolute top-1/2 right-4 mt-0.5 flex size-11 -translate-y-1/2 items-center justify-center text-muted-foreground"
          >
            <X className="size-4" />
          </button>
        )}
      </div>

      <p role="status" className="sr-only">
        {searching ? `${found.length} món phù hợp` : ""}
      </p>
      {searching ? (
        found.length === 0 ? (
          <p className="px-4 py-8 text-center text-muted-foreground">Không tìm thấy món phù hợp</p>
        ) : (
          <ProductList products={found} onPick={onPick} />
        )
      ) : (
        <>
          {groups.length >= 2 && <CategoryBar groups={groups} sectionId={sectionId} />}
          {groups.map((g) =>
            g.name === null ? (
              <ProductList key={g.id} products={g.products} onPick={onPick} />
            ) : (
              <section key={g.id} aria-labelledby={headingId(g.id)}>
                <h2
                  id={headingId(g.id)}
                  className="scroll-mt-(--bar-h) bg-muted/50 px-4 py-2 text-sm font-semibold text-muted-foreground"
                >
                  {g.name}
                </h2>
                <ProductList products={g.products} onPick={onPick} labelledBy={headingId(g.id)} />
              </section>
            ),
          )}
        </>
      )}
    </>
  );
}
