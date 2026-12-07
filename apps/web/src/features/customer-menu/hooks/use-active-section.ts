import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import { activeSectionIndex } from "../search";

// Khoảng dưới đáy hàng dính mà tiêu đề mục phải chạm tới mới tính là đang xem.
const LINE_GAP = 8;

// useActiveSection: theo dõi mục danh mục đang xem khi khách cuộn trang.
// headingIds là id DOM của tiêu đề từng mục theo thứ tự trên trang; rỗng thì không nghe cuộn.
// pin(i) giữ mục khách vừa chọn trong danh sách cho tới lần chạm, nhấn chuột, lăn chuột hay bấm phím tiếp theo,
// để mục cuối quá ngắn (không cuộn lên tới vạch được) vẫn hiện đúng tên khách đã chọn.
export function useActiveSection(
  headingIds: string[],
  stickyRef: RefObject<HTMLElement | null>,
): [number, (index: number) => void] {
  const [active, setActive] = useState(0);
  const pinned = useRef(false);
  const key = headingIds.join(" ");

  useEffect(() => {
    pinned.current = false;
    if (key === "") return;
    const ids = key.split(" ");
    let frame = 0;
    const measure = () => {
      frame = 0;
      if (pinned.current) return;
      // Ở đầu trang mọi tiêu đề còn nằm dưới hàng dính: mục đầu.
      if (window.scrollY <= 0) return setActive(0);
      const line = (stickyRef.current?.getBoundingClientRect().bottom ?? 0) + LINE_GAP;
      const tops = ids.map((id) => document.getElementById(id)?.getBoundingClientRect().top ?? Infinity);
      setActive(activeSectionIndex(tops, line));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    const unpin = () => {
      pinned.current = false;
    };
    // pointerdown bắt cả lúc kéo thanh cuộn bằng chuột.
    const unpinEvents = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule, { passive: true });
    for (const t of unpinEvents) window.addEventListener(t, unpin, { passive: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      for (const t of unpinEvents) window.removeEventListener(t, unpin);
    };
  }, [key, stickyRef]);

  const pin = useCallback((index: number) => {
    pinned.current = true;
    setActive(index);
  }, []);

  // Menu đổi qua menu.updated làm mất mục cuối: kéo chỉ số về trong khoảng.
  const count = key === "" ? 0 : headingIds.length;
  return [Math.min(active, Math.max(0, count - 1)), pin];
}
