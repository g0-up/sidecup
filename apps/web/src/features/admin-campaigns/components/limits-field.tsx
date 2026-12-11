import type { Limit } from "../api";
import type { Errors } from "../rule-text";
import { NumberField } from "./number-field";

// Hai ô tuỳ chọn trên mảng giới hạn của API, cùng quy tắc với ConditionsField.
export function LimitsField({ value, onChange, errors }: { value: Limit[]; onChange: (v: Limit[]) => void; errors: Errors }) {
  const get = (kind: Limit["kind"]) => value.find((l) => l.kind === kind)?.max;
  const set = (kind: Limit["kind"], n: number | undefined) => {
    const i = value.findIndex((l) => l.kind === kind);
    if (n === undefined) return onChange(value.filter((l) => l.kind !== kind));
    onChange(i < 0 ? [...value, { kind, max: n }] : value.map((l, k) => (k === i ? { kind, max: n } : l)));
  };
  return (
    <div className="space-y-1.5">
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField id="campaign-limit-total" label="Tổng số lượt" optional value={get("total")} onChange={(n) => set("total", n)} error={errors["limits.total"]} />
        <NumberField id="campaign-limit-daily" label="Số lượt mỗi ngày" optional value={get("daily")} onChange={(n) => set("daily", n)} error={errors["limits.daily"]} />
      </div>
      <p className="text-xs text-muted-foreground">Để trống là không giới hạn. Lượt của đơn bị huỷ hoặc từ chối được trả lại.</p>
    </div>
  );
}
