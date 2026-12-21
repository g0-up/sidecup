import { Search, X } from "lucide-react";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Input } from "@/shared/ui/input";
import type { MenuCategory, MenuProduct } from "../api";
import { useActiveSection } from "../hooks/use-active-section";
import { groupByCategory, matches, sectionId } from "../search";
import { CategorySections } from "./category-sections";
import { CategorySidebar } from "./category-sidebar";
import { ProductCards, type CardActions } from "./product-card";

interface Props extends CardActions {
  products: MenuProduct[];
  categories: MenuCategory[];
}

// MenuBrowser: menu là một trang cuộn, mỗi danh mục một mục có tiêu đề; hàng dính đầu trang là ô tìm, bên dưới là
// cột danh mục dọc bên trái (dính theo) và các mục món bên phải. Đang tìm thì kết quả trên mọi món thay chỗ cột và
// các mục, chiếm cả bề ngang. Menu chỉ có một nhóm thì hiện thẳng danh sách, không có cột danh mục.
// Ô tìm luôn ở cùng một chỗ trong cây JSX để hiện/ẩn cột không dựng lại ô khi khách đang gõ (IME).
export function MenuBrowser({ products, categories, ...actions }: Props) {
  const [query, setQuery] = useState("");
  const stickyRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const groups = useMemo(() => groupByCategory(products, categories), [products, categories]);
  const found = useMemo(() => products.filter((p) => matches(p, query)), [products, query]);
  const flat = groups.length <= 1;
  const searching = query.trim() !== "";
  const showSections = !flat && !searching;
  const headingIds = useMemo(() => (showSections ? groups.map((g) => sectionId(g.id)) : []), [showSections, groups]);
  const [active, pin] = useActiveSection(headingIds, stickyRef);

  // Ô tìm dính đầu trang nên khách có thể gõ khi đang cuộn sâu; kết quả thay chỗ các mục mà trang vẫn đứng yên,
  // nên kéo đầu kết quả lên ngay dưới hàng dính mỗi khi chữ tìm đổi.
  useLayoutEffect(() => {
    if (!searching) return;
    const top = topRef.current?.getBoundingClientRect().top ?? 0;
    if (top < 0) window.scrollBy(0, top);
  }, [searching, query]);

  return (
    <>
      <div ref={topRef} aria-hidden />
      <div
        ref={stickyRef}
        // Cao đúng 60px (h-15): cột danh mục dính ngay dưới hàng này bằng top-15.
        className="sticky top-0 z-30 flex h-15 items-center border-b bg-background/95 px-4 shadow-[0_6px_12px_-12px_rgb(0_0_0/0.35)] backdrop-blur"
      >
        <div className="relative min-w-0 flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={inputRef}
            type="search"
            aria-label="Tìm món"
            placeholder="Tìm món…"
            autoComplete="off"
            enterKeyHint="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="h-11 rounded-full pr-11 pl-9 [&::-webkit-search-cancel-button]:hidden"
          />
          {query && (
            <button
              type="button"
              aria-label="Xoá tìm kiếm"
              onClick={() => {
                setQuery("");
                // Nút sắp biến mất: giữ focus ở ô tìm thay vì rơi về đầu trang.
                inputRef.current?.focus();
              }}
              className="absolute top-0 right-0 flex size-11 items-center justify-center rounded-full text-muted-foreground"
            >
              <X className="size-[18px]" />
            </button>
          )}
        </div>
      </div>

      <p role="status" className="sr-only">
        {searching ? `${found.length} món phù hợp` : ""}
      </p>

      {searching ? (
        found.length === 0 ? (
          <p className="px-4 py-10 text-center text-muted-foreground">Không tìm thấy món phù hợp.</p>
        ) : (
          <section aria-labelledby="menu-found">
            <h2 id="menu-found" className="px-4 pt-4 text-sm font-semibold text-muted-foreground">
              {found.length} món phù hợp
            </h2>
            <ProductCards products={found} label="Kết quả tìm" {...actions} />
          </section>
        )
      ) : !flat ? (
        <div className="flex items-start">
          <CategorySidebar groups={groups} active={active} onPick={pin} />
          <div className="min-w-0 flex-1">
            <CategorySections groups={groups} {...actions} />
          </div>
        </div>
      ) : products.length > 0 ? (
        <ProductCards products={products} label="Tất cả món" {...actions} />
      ) : (
        <p className="px-4 py-8 text-center text-muted-foreground">Menu đang được cập nhật</p>
      )}
    </>
  );
}
