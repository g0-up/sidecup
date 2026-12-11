import { formatVND } from "@/shared/lib/money";
import { OptionChoice } from "@/shared/ui/option-choice";
import { NumberField } from "../components/number-field";
import type { Errors } from "../rule-text";
import { kindDef, type KindFormProps } from "./define";

// Khớp orderDiscountV1 phía server; max_amount chỉ dùng cho percent, để trống là không trần.
interface Config {
  type: "percent" | "amount";
  value?: number;
  max_amount?: number;
}

function Form({ value: c, onChange, errors }: KindFormProps<Config>) {
  const pct = c.type === "percent";
  return (
    <div className="space-y-4">
      <OptionChoice
        label="Kiểu giảm"
        value={c.type}
        options={{ percent: "Giảm %", amount: "Giảm tiền" }}
        onChange={(type) => onChange({ type, value: type === "percent" ? 10 : undefined })}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <NumberField
          id="order-discount-value"
          label={pct ? "Mức giảm" : "Số tiền giảm"}
          suffix={pct ? "%" : "đ"}
          value={c.value}
          onChange={(value) => onChange({ ...c, value })}
          error={errors["config.value"]}
        />
        {pct && (
          <NumberField
            id="order-discount-max"
            label="Giảm tối đa"
            suffix="đ"
            optional
            value={c.max_amount}
            onChange={(max_amount) => onChange({ ...c, max_amount })}
            error={errors["config.max_amount"]}
          />
        )}
      </div>
      <p className="text-xs text-muted-foreground">Mức đơn tối thiểu đặt ở mục Điều kiện.</p>
    </div>
  );
}

export default kindDef<Config>({
  kind: "order_discount",
  label: "Giảm giá cả đơn",
  description: "Giảm theo % hoặc số tiền trên tổng đơn.",
  example: "Đơn từ 200k giảm 10%, tối đa 30k",
  defaults: () => ({ type: "percent", value: 10 }),
  summary: (c) =>
    c.type === "percent"
      ? `Giảm ${c.value ?? "…"}% tổng đơn${c.max_amount ? `, tối đa ${formatVND(c.max_amount)}` : ""}`
      : `Giảm ${formatVND(c.value ?? 0)} trên tổng đơn`,
  suggestName: (c) => (c.type === "percent" ? `Giảm ${c.value ?? "…"}% cả đơn` : `Giảm ${formatVND(c.value ?? 0)} cả đơn`),
  validate: (c) => {
    const e: Errors = {};
    if (c.type === "percent") {
      if (!(c.value !== undefined && c.value >= 1 && c.value <= 100)) e["config.value"] = "Nhập từ 1 đến 100";
      if (c.max_amount !== undefined && c.max_amount <= 0) e["config.max_amount"] = "Để trống hoặc nhập số lớn hơn 0";
    } else if (!(c.value !== undefined && c.value > 0)) e["config.value"] = "Nhập số tiền giảm";
    return e;
  },
  Form,
});
