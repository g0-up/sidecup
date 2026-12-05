import { cn } from "@/shared/lib/utils";

// AddedToast: dòng "Đã thêm …" hiện ở đầu trang sau khi thêm món. Chỉ để nhìn (aria-hidden):
// vùng role="status" của trang là lời báo duy nhất cho trình đọc màn hình.
export function AddedToast({ text }: { text: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "pointer-events-none fixed inset-x-4 top-[max(0.75rem,env(safe-area-inset-top))] z-50 mx-auto max-w-md rounded-md bg-navy-900 px-3 py-2 text-sm text-white shadow-float",
        "transition-[opacity,translate] duration-(--duration-base) ease-(--ease-out)",
        text ? "translate-y-0 opacity-100" : "-translate-y-1.5 opacity-0",
      )}
    >
      {text}
    </div>
  );
}
