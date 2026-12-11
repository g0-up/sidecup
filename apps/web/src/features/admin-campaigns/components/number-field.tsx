import { FieldError } from "@/features/admin-products/form-field";
import { cn } from "@/shared/lib/utils";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

interface Props {
  id: string;
  label: string;
  value: number | undefined;
  onChange: (v: number | undefined) => void;
  error?: string;
  suffix?: string;
  hint?: string;
  optional?: boolean;
  small?: boolean;
}

// NumberField: ô số nguyên không âm; xoá hết chữ số nghĩa là để trống (undefined, không gửi lên API).
export function NumberField({ id, label, value, onChange, error, suffix, hint, optional, small }: Props) {
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>
        {label}
        {optional && <span className="font-normal text-muted-foreground"> (tuỳ chọn)</span>}
      </Label>
      <div className={cn("flex items-center gap-2", small ? "w-40" : "w-full")}>
        <Input
          id={id}
          inputMode="numeric"
          autoComplete="off"
          value={value ?? ""}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "");
            onChange(digits === "" ? undefined : Number(digits));
          }}
        />
        {suffix && <span className="text-sm text-muted-foreground">{suffix}</span>}
      </div>
      {hint && !error && (
        <p id={`${id}-hint`} className="text-xs text-muted-foreground">
          {hint}
        </p>
      )}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
