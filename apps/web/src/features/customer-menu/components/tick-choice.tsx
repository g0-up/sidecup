import { Check } from "lucide-react";
import { useId } from "react";

interface Props<T extends string> {
  label: string;
  value: T;
  // Nhãn từng giá trị, theo thứ tự hiện.
  options: Record<T, string>;
  onChange: (v: T) => void;
}

// TickChoice: nhóm chọn một (Độ ngọt, Đá) vẽ thành hàng ô tích. Bên dưới là radio gốc của trình duyệt, vì mỗi
// nhóm luôn có đúng một giá trị: tích ô khác thì ô cũ tự bỏ, phím mũi tên đổi lựa chọn, và trình đọc màn hình
// đọc "1 trên 3". Chữ không đậm lên khi chọn để các ô không nhảy hàng.
export function TickChoice<T extends string>({ label, value, options, onChange }: Props<T>) {
  const name = useId();
  return (
    <fieldset className="px-4">
      <legend className="text-sm font-medium">{label}</legend>
      <div className="flex flex-wrap gap-x-4">
        {(Object.keys(options) as T[]).map((k) => (
          <label key={k} className="relative flex min-h-11 cursor-pointer items-center gap-2">
            <input
              type="radio"
              name={name}
              value={k}
              checked={value === k}
              onChange={() => onChange(k)}
              className="peer sr-only"
            />
            <span
              aria-hidden
              className="flex size-5 shrink-0 items-center justify-center rounded-sm border-[1.5px] border-input text-transparent transition-colors duration-(--duration-fast) peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/50"
            >
              <Check className="size-4" strokeWidth={3} />
            </span>
            <span className="whitespace-nowrap">{options[k]}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
