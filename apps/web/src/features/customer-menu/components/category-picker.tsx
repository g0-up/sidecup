import { Check, ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { BottomSheet } from "@/shared/ui/bottom-sheet";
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

// CategoryPicker: nút xổ xuống ghi mục đang xem; chạm mở sheet "Danh mục" kèm số món,
// chọn mục thì đóng sheet, cuộn tiêu đề mục lên ngay dưới hàng dính và đưa focus tới tiêu đề đó.
export function CategoryPicker({ groups, active, onPick }: Props) {
  const [open, setOpen] = useState(false);
  const target = useRef<string | null>(null);
  const current = groups[active] ?? groups[0];

  // Chạy sau khi sheet đã gỡ: lúc gỡ, dialog đóng và trình duyệt trả focus về nút này; focus tiêu đề ghi đè sau đó.
  useEffect(() => {
    if (open || target.current === null) return;
    const heading = document.getElementById(sectionId(target.current));
    target.current = null;
    if (!heading) return;
    heading.scrollIntoView({ block: "start", behavior: prefersReducedMotion() ? "auto" : "smooth" });
    heading.focus({ preventScroll: true });
  }, [open]);

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={`Danh mục: ${current.name}`}
        onClick={() => setOpen(true)}
        className="flex h-11 min-w-0 flex-[1.1] items-center gap-1.5 rounded-full border bg-background pr-3 pl-4 text-[15px] font-semibold"
      >
        <span className="min-w-0 flex-1 truncate text-left">{current.name}</span>
        <ChevronDown aria-hidden className="size-[18px] shrink-0" />
      </button>
      <BottomSheet open={open} onOpenChange={setOpen} title="Danh mục">
        <ul className="px-3">
          {groups.map((g, i) => {
            const on = i === active;
            return (
              <li key={g.id}>
                <button
                  type="button"
                  aria-current={on ? "true" : undefined}
                  onClick={() => {
                    target.current = g.id;
                    onPick(i);
                    setOpen(false);
                  }}
                  className="flex min-h-13 w-full items-center gap-2.5 rounded-lg px-3 text-left text-base font-medium aria-[current=true]:bg-secondary aria-[current=true]:font-bold aria-[current=true]:text-primary"
                >
                  <span className="w-5 shrink-0 text-primary">{on && <Check aria-hidden className="size-5" />}</span>
                  <span className="min-w-0 flex-1 break-words">{g.name}</span>
                  <span className="shrink-0 text-sm font-normal text-muted-foreground">{g.products.length} món</span>
                </button>
              </li>
            );
          })}
        </ul>
      </BottomSheet>
    </>
  );
}
