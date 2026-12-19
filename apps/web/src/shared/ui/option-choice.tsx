import { Check } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "@/shared/lib/utils";

interface ChoiceProps<T extends string> {
  label: string;
  // Phần đọc thêm cho trình đọc màn hình, ví dụ tên món và loại khi giỏ có nhiều dòng cùng nhóm.
  srSuffix?: string;
  value: T;
  onChange: (v: T) => void;
  options: Record<T, string>;
  // id nút của từng giá trị, để giỏ đưa focus về đúng nút sau khi gộp hoặc tách dòng.
  idOf?: (v: T) => string;
  disabled?: boolean;
}

// OptionChoice: nhóm chọn một của người bán (Đồ uống / Đồ ăn, cách giảm của ưu đãi...). Ô rộng theo chữ và giãn cho đầy hàng; hết chỗ thì cả ô xuống hàng,
// chữ không bao giờ gãy hay bị cắt.
export function OptionChoice<T extends string>({
  label,
  srSuffix,
  value,
  onChange,
  options,
  idOf,
  disabled,
}: ChoiceProps<T>) {
  return (
    <fieldset disabled={disabled} className="disabled:opacity-60">
      <legend className="mb-1.5 text-sm font-medium">
        {label}
        {srSuffix && <span className="sr-only"> {srSuffix}</span>}
      </legend>
      <div className="flex flex-wrap gap-2">
        {(Object.keys(options) as T[]).map((k) => (
          <ChoiceButton key={k} id={idOf?.(k)} selected={value === k} onClick={() => onChange(k)}>
            {options[k]}
          </ChoiceButton>
        ))}
      </div>
    </fieldset>
  );
}

function ChoiceButton({
  id,
  selected,
  onClick,
  children,
}: {
  id?: string;
  selected: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      id={id}
      type="button"
      aria-pressed={selected}
      onClick={onClick}
      className={cn(
        "grid h-11 flex-auto place-items-center disabled:cursor-not-allowed rounded-lg border px-2 text-sm whitespace-nowrap transition-colors duration-(--duration-fast)",
        selected ? "border-primary bg-primary text-primary-foreground" : "border-input bg-background text-foreground",
      )}
    >
      {/* Lớp ẩn giữ chỗ cho dấu tích và chữ đậm, để chọn ô không làm ô đổi cỡ hay nhảy hàng. */}
      <span aria-hidden className="invisible col-start-1 row-start-1 inline-flex items-center gap-1 font-semibold">
        <Check className="size-4" />
        {children}
      </span>
      <span className={cn("col-start-1 row-start-1 inline-flex items-center gap-1", selected && "font-semibold")}>
        {selected && <Check aria-hidden className="size-4 shrink-0" />}
        {children}
      </span>
    </button>
  );
}
