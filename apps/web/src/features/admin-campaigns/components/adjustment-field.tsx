import { OptionChoice } from "@/shared/ui/option-choice";
import type { Adjustment, AdjustmentType, Errors } from "../rule-text";
import { NumberField } from "./number-field";

const TYPES: Record<AdjustmentType, string> = { free: "Miễn phí", percent: "Giảm %", amount: "Giảm tiền", fixed_price: "Đồng giá" };

interface Props {
  id: string;
  path: string; // đường dẫn lỗi của API, vd. "config.adjustment"
  value: Adjustment;
  onChange: (a: Adjustment) => void;
  errors: Errors;
  allowFree: boolean;
}

// AdjustmentField: cách giảm cho món được ưu đãi; "Miễn phí" không có ô số.
export function AdjustmentField({ id, path, value, onChange, errors, allowFree }: Props) {
  const options = allowFree ? TYPES : (({ free: _free, ...rest }) => rest)(TYPES);
  return (
    <div className="space-y-3">
      <OptionChoice
        label="Cách giảm"
        value={value.type}
        options={options as Record<AdjustmentType, string>}
        onChange={(type) => onChange({ type, value: type === "percent" ? 20 : undefined })}
      />
      {value.type !== "free" && (
        <NumberField
          id={`${id}-value`}
          small
          label={value.type === "percent" ? "Mức giảm" : value.type === "amount" ? "Số tiền giảm mỗi món" : "Giá mỗi món còn"}
          suffix={value.type === "percent" ? "%" : "đ"}
          hint={value.type === "fixed_price" ? "Món đã rẻ hơn mức này thì giữ nguyên giá." : undefined}
          value={value.value}
          onChange={(v) => onChange({ ...value, value: v })}
          error={errors[`${path}.value`]}
        />
      )}
    </div>
  );
}
