import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/shared/lib/utils";
import type { ProductGroup } from "../search";

interface Props {
  groups: ProductGroup[];
  // id phần tử tiêu đề của mỗi nhóm: thanh cuộn tới đó và theo dõi để tô chip đang xem.
  sectionId: (groupId: string) => string;
}

// Thanh chip danh mục dính trên đầu khi cuộn. Ghi chiều cao vào --bar-h để mỗi mục chừa đủ chỗ khi cuộn tới.
export function CategoryBar({ groups, sectionId }: Props) {
  const navRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [picked, setActive] = useState(groups[0]?.id);
  // Danh mục đang tô có thể bị xoá qua menu.updated: khi đó tô chip đầu cho tới lần cuộn sau.
  const active = groups.some((g) => g.id === picked) ? picked : groups[0]?.id;

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const root = document.documentElement;
    const apply = () => root.style.setProperty("--bar-h", `${nav.offsetHeight}px`);
    apply();
    if (typeof ResizeObserver === "undefined") return () => root.style.removeProperty("--bar-h");
    const ro = new ResizeObserver(apply);
    ro.observe(nav);
    return () => {
      ro.disconnect();
      root.style.removeProperty("--bar-h");
    };
  }, []);

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const ids = new Map(groups.map((g) => [sectionId(g.id), g.id]));
    const els = [...ids.keys()].map((id) => document.getElementById(id)).filter((el): el is HTMLElement => el !== null);
    // Mục đang xem là mục có tiêu đề nằm trên cùng trong dải ngay dưới thanh chip.
    const visible = new Set<string>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const id = ids.get(e.target.id);
          if (!id) continue;
          if (e.isIntersecting) visible.add(id);
          else visible.delete(id);
        }
        const first = groups.find((g) => visible.has(g.id));
        if (first) setActive(first.id);
      },
      { rootMargin: `-${navRef.current?.offsetHeight ?? 0}px 0px -60% 0px` },
    );
    for (const el of els) io.observe(el);
    return () => io.disconnect();
  }, [groups, sectionId]);

  // Giữ chip đang chọn trong tầm nhìn khi danh sách chip dài hơn màn hình; chỉ cuộn ngang, không kéo trang.
  useEffect(() => {
    const list = listRef.current;
    const chip = list?.querySelector<HTMLElement>('[aria-current="true"]');
    if (!list || !chip) return;
    const left = chip.offsetLeft - list.offsetLeft;
    if (left < list.scrollLeft || left + chip.offsetWidth > list.scrollLeft + list.clientWidth) {
      list.scrollTo?.({ left: Math.max(0, left - 16), behavior: "smooth" });
    }
  }, [active]);

  return (
    <nav
      ref={navRef}
      aria-label="Danh mục"
      className="sticky top-0 z-30 border-b bg-background/95 backdrop-blur"
    >
      <ul ref={listRef} className="flex gap-2 overflow-x-auto px-4 py-1.5 [scrollbar-width:none]">
        {groups.map((g) => (
          <li key={g.id} className="shrink-0">
            <button
              type="button"
              aria-current={active === g.id ? "true" : undefined}
              onClick={() => {
                setActive(g.id);
                document.getElementById(sectionId(g.id))?.scrollIntoView({ block: "start" });
              }}
              className={cn(
                "min-h-11 rounded-full border px-4 text-sm font-medium whitespace-nowrap transition-colors duration-(--duration-fast)",
                active === g.id
                  ? "border-primary bg-primary text-primary-foreground"
                  : "bg-background text-foreground active:bg-accent",
              )}
            >
              {g.name}
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
