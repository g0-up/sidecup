import type { Condition } from "../api";
import type { Errors } from "../rule-text";
import { NumberField } from "./number-field";

// Hai ô tuỳ chọn trên mảng điều kiện của API; ô trống thì bỏ phần tử đó.
// Điều kiện loại khác (web chưa biết) được giữ nguyên khi sửa.
export function ConditionsField({ value, onChange, errors }: { value: Condition[]; onChange: (v: Condition[]) => void; errors: Errors }) {
  const sub = value.find((c) => c.kind === "min_subtotal");
  const items = value.find((c) => c.kind === "min_items");
  const set = (kind: Condition["kind"], n: number | undefined) => {
    const rest = value.filter((c) => c.kind !== kind);
    if (n === undefined) return onChange(rest);
    const next: Condition = kind === "min_subtotal" ? { kind, amount: n } : { kind, count: n };
    const i = value.findIndex((c) => c.kind === kind);
    onChange(i < 0 ? [...value, next] : value.map((c, k) => (k === i ? next : c)));
  };
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <NumberField
        id="campaign-min-subtotal"
        label="Đơn tối thiểu"
        suffix="đ"
        optional
        value={sub?.kind === "min_subtotal" ? sub.amount : undefined}
        onChange={(n) => set("min_subtotal", n)}
        error={errors["conditions.min_subtotal"]}
      />
      <NumberField
        id="campaign-min-items"
        label="Số món tối thiểu"
        optional
        value={items?.kind === "min_items" ? items.count : undefined}
        onChange={(n) => set("min_items", n)}
        error={errors["conditions.min_items"]}
      />
    </div>
  );
}
