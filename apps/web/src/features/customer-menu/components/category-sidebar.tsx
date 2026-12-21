import { useEffect, useRef } from "react";
import { sectionId, type ProductGroup } from "../search";

interface Props {
  groups: ProductGroup[];
  // Chỉ số mục đang xem trong groups.
  active: number;
  onPick: (index: number) => void;
}

function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

// CategorySidebar: cột danh mục dọc bên trái, dính ngay dưới hàng tìm (cao 60px, top-15) và cuộn riêng khi dài.
// Cao bằng màn hình trừ hàng tìm và phần đệm 6rem đáy trang dành cho thanh giỏ, nên cột không bị đẩy lên khi
// cuộn tới cuối menu và mục cuối không nằm dưới thanh giỏ.
// Mục đang xem in đậm màu chính, có vạch bên phải và aria-current; chạm mục thì cuộn tiêu đề mục lên ngay dưới
// hàng dính và đưa focus tới tiêu đề đó.
export function CategorySidebar({ groups, active, onPick }: Props) {
  const navRef = useRef<HTMLElement>(null);

  // Mục đang xem đổi khi khách cuộn menu: kéo mục đó vào khung cột (chỉ cuộn cột, không đụng tới trang).
  useEffect(() => {
    const nav = navRef.current;
    const item = nav?.querySelectorAll("li")[active];
    if (!nav || !item) return;
    const top = item.offsetTop;
    const bottom = top + item.offsetHeight;
    if (top >= nav.scrollTop && bottom <= nav.scrollTop + nav.clientHeight) return;
    nav.scrollTo?.({ top: Math.max(0, top - nav.clientHeight / 3), behavior: prefersReducedMotion() ? "auto" : "smooth" });
  }, [active]);

  function pick(index: number) {
    onPick(index);
    const heading = document.getElementById(sectionId(groups[index].id));
    if (!heading) return;
    heading.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    heading.focus({ preventScroll: true });
  }

  return (
    <nav
      ref={navRef}
      aria-label="Danh mục"
      className="sticky top-15 h-[calc(100dvh-9.75rem-env(safe-area-inset-bottom))] w-21 shrink-0 self-start overflow-y-auto overscroll-contain border-r bg-muted/60 [scrollbar-width:none]"
    >
      <ul>
        {groups.map((g, i) => (
          <li key={g.id} className="border-b border-border/70">
            <button
              type="button"
              aria-current={i === active ? "true" : undefined}
              onClick={() => pick(i)}
              className="relative flex min-h-14 w-full items-center px-2.5 py-2.5 text-left text-[13px] leading-snug font-medium break-words text-foreground/80 aria-[current=true]:bg-background aria-[current=true]:font-bold aria-[current=true]:text-primary aria-[current=true]:after:absolute aria-[current=true]:after:inset-y-2 aria-[current=true]:after:right-0 aria-[current=true]:after:w-[3px] aria-[current=true]:after:rounded-l-full aria-[current=true]:after:bg-primary"
            >
              <span className="line-clamp-3 min-w-0">{g.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
