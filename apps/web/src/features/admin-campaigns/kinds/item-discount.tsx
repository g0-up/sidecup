import { AdjustmentField } from "../components/adjustment-field";
import { ItemGroupField } from "../components/item-group-field";
import { NumberField } from "../components/number-field";
import type { ItemGroup } from "../api";
import { adjText, adjustmentOk, cap, groupLabel, groupOk, shortGroup, type Adjustment, type Errors } from "../rule-text";
import { kindDef, type KindFormProps } from "./define";

// Khớp itemDiscountV1 phía server; max_qty để trống là giảm mọi món trong nhóm.
interface Config {
  group: ItemGroup;
  adjustment: Adjustment;
  max_qty?: number;
}

function Form({ value: c, onChange, errors, catalog }: KindFormProps<Config>) {
  return (
    <div className="space-y-4">
      <ItemGroupField
        id="item-discount-group"
        label="Món được giảm"
        value={c.group}
        onChange={(group) => onChange({ ...c, group })}
        catalog={catalog}
        error={errors["config.group"]}
      />
      <AdjustmentField
        id="item-discount-adj"
        path="config.adjustment"
        value={c.adjustment}
        onChange={(adjustment) => onChange({ ...c, adjustment })}
        errors={errors}
        allowFree={false}
      />
      <NumberField
        id="item-discount-max-qty"
        label="Số món được giảm tối đa mỗi đơn"
        optional
        small
        hint="Để trống là giảm mọi món trong nhóm. Có giới hạn thì giảm các món đắt nhất trước."
        value={c.max_qty}
        onChange={(max_qty) => onChange({ ...c, max_qty })}
        error={errors["config.max_qty"]}
      />
    </div>
  );
}

export default kindDef<Config>({
  kind: "item_discount",
  label: "Giảm giá món",
  description: "Giảm giá cho một nhóm món, có thể giới hạn số món mỗi đơn.",
  example: "Giờ vàng nước giảm 20% · Trà sữa đồng giá 25k",
  defaults: () => ({ group: { category_ids: [] }, adjustment: { type: "percent", value: 20 } }),
  summary: (c, cat) =>
    `${cap(adjText(c.adjustment))} cho ${groupLabel(c.group, cat)}${c.max_qty ? `, tối đa ${c.max_qty} món mỗi đơn (món đắt nhất trước)` : ""}`,
  suggestName: (c, cat) => `${cap(shortGroup(c.group, cat))} ${adjText(c.adjustment)}`,
  validate: (c) => {
    const e: Errors = {};
    groupOk(c.group, "config.group", e);
    adjustmentOk(c.adjustment, "config.adjustment", e);
    if (c.max_qty !== undefined && !(c.max_qty >= 1 && c.max_qty <= 50)) e["config.max_qty"] = "Để trống hoặc nhập từ 1 đến 50";
    return e;
  },
  Form,
});
