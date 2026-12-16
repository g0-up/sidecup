import { Minus, Plus } from "lucide-react";
import { useRef } from "react";
import { cn } from "@/shared/lib/utils";

interface Props {
  // Tên đọc trên nút: "Thêm 1 <who>", "Bớt 1 <who>".
  who: string;
  qty: number;
  canAdd: boolean;
  onAdd: () => void;
  onRemove: () => void;
  // Màu nút + và viền nút − (theo loại lạnh/nóng ở thẻ món).
  plus: string;
  minus: string;
  // Tự đọc số mới cho trình đọc màn hình. Thẻ món không cần: trang menu đã đọc lời báo "Đã thêm…" riêng.
  live?: boolean;
}

// StepButtons: cụm "− 1 +" tròn, vùng chạm 44px. Số lượng 0 thì chỉ còn nút +.
export function StepButtons({ who, qty, canAdd, onAdd, onRemove, plus, minus, live }: Props) {
  const plusRef = useRef<HTMLButtonElement>(null);
  return (
    <span className="inline-flex items-center">
      {qty > 0 && (
        <button
          type="button"
          aria-label={`Bớt 1 ${who}`}
          onClick={() => {
            // Phần cuối: nút − sắp biến mất, đưa focus sang nút + cùng dòng thay vì rơi về đầu trang.
            if (qty === 1) plusRef.current?.focus();
            onRemove();
          }}
          className={cn(
            "flex size-11 items-center justify-center rounded-full border-[1.5px] bg-background transition-transform duration-(--duration-fast) active:scale-95",
            minus,
          )}
        >
          <Minus aria-hidden className="size-5" />
        </button>
      )}
      {/* live: số luôn có trong DOM để trình đọc màn hình đọc số mới; số 0 không cần nhìn thấy. */}
      {(qty > 0 || live) && (
        <span aria-live={live ? "polite" : undefined} className={cn("min-w-7 text-center font-bold tabular-nums", qty === 0 && "sr-only")}>
          {qty}
        </span>
      )}
      <button
        ref={plusRef}
        type="button"
        aria-label={`Thêm 1 ${who}`}
        disabled={!canAdd}
        onClick={onAdd}
        className={cn(
          "flex size-11 items-center justify-center rounded-full transition-transform duration-(--duration-fast) active:scale-95 disabled:opacity-50",
          plus,
        )}
      >
        <Plus aria-hidden className="size-5" />
      </button>
    </span>
  );
}
