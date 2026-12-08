import { cn } from "@/shared/lib/utils";

interface Props<T extends string> {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
  className?: string;
}

// Hai, ba lựa chọn loại trừ nhau dạng nút bấm (aria-pressed), như nút chọn cột ở bảng đơn.
export function Segmented<T extends string>({ label, value, options, onChange, className }: Props<T>) {
  return (
    <div role="group" aria-label={label} className={cn("inline-flex gap-1 rounded-lg bg-muted p-1", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "min-h-9 flex-1 rounded-md px-3 text-sm font-medium text-foreground/70 outline-none focus-visible:ring-2 focus-visible:ring-ring",
            value === o.value && "bg-background text-foreground shadow-sm",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
