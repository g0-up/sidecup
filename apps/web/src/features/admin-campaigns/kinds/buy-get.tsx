import { useState } from "react";
import { formatVND } from "@/shared/lib/money";
import { Checkbox } from "@/shared/ui/checkbox";
import { Label } from "@/shared/ui/label";
import { AdjustmentField } from "../components/adjustment-field";
import { ItemGroupField } from "../components/item-group-field";
import { NumberField } from "../components/number-field";
import type { ItemGroup } from "../api";
import {
  adjText,
  adjustmentOk,
  cap,
  groupLabel,
  groupOk,
  intIn,
  shortGroup,
  shortVND,
  type Adjustment,
  type Errors,
} from "../rule-text";
import { kindDef, type KindFormProps } from "./define";

// Khớp buyGetV1 phía server. Server không có cờ "cùng nhóm": cùng nhóm nghĩa là get.group giống hệt buy.group.
interface Slot {
  group: ItemGroup;
  qty?: number;
}
interface Config {
  buy: Slot;
  get: Slot;
  adjustment: Adjustment;
  repeat: boolean;
}

const sameGroup = (a: ItemGroup, b: ItemGroup) => JSON.stringify(a) === JSON.stringify(b);

function Form({ value: c, onChange, errors, catalog }: KindFormProps<Config>) {
  // Trạng thái riêng của form: lúc bật, đổi nhóm mua thì nhóm được ưu đãi đổi theo.
  const [same, setSame] = useState(() => sameGroup(c.buy.group, c.get.group));
  return (
    <div className="space-y-4">
      <fieldset className="space-y-3 rounded-lg border p-4">
        <legend className="px-1 font-medium">Khách mua</legend>
        <NumberField
          id="buy-get-buy-qty"
          label="Số lượng"
          small
          value={c.buy.qty}
          onChange={(qty) => onChange({ ...c, buy: { ...c.buy, qty } })}
          error={errors["config.buy.qty"]}
        />
        <ItemGroupField
          id="buy-get-buy-group"
          label="Món được tính"
          value={c.buy.group}
          onChange={(group) => onChange({ ...c, buy: { ...c.buy, group }, get: same ? { ...c.get, group } : c.get })}
          catalog={catalog}
          error={errors["config.buy.group"]}
        />
      </fieldset>
      <fieldset className="space-y-3 rounded-lg border p-4">
        <legend className="px-1 font-medium">Khách được</legend>
        <NumberField
          id="buy-get-get-qty"
          label="Số lượng"
          small
          value={c.get.qty}
          onChange={(qty) => onChange({ ...c, get: { ...c.get, qty } })}
          error={errors["config.get.qty"]}
        />
        <div className="flex min-h-11 items-start gap-2">
          <Checkbox
            id="buy-get-same"
            className="mt-0.5"
            checked={same}
            onCheckedChange={(v) => {
              const on = v === true;
              setSame(on);
              onChange({ ...c, get: { ...c.get, group: on ? c.buy.group : { category_ids: [] } } });
            }}
          />
          <Label htmlFor="buy-get-same" className="block font-normal">
            Cùng nhóm với món mua{" "}
            <span className="text-sm text-muted-foreground">(VD: mua 2 tặng 1 cùng loại; món rẻ nhất mỗi bộ được ưu đãi)</span>
          </Label>
        </div>
        {!same && (
          <ItemGroupField
            id="buy-get-get-group"
            label="Món được ưu đãi (lấy món đắt nhất)"
            value={c.get.group}
            onChange={(group) => onChange({ ...c, get: { ...c.get, group } })}
            catalog={catalog}
            error={errors["config.get.group"]}
          />
        )}
        <AdjustmentField
          id="buy-get-adj"
          path="config.adjustment"
          value={c.adjustment}
          onChange={(adjustment) => onChange({ ...c, adjustment })}
          errors={errors}
          allowFree
        />
      </fieldset>
      <div className="flex min-h-11 items-start gap-2">
        <Checkbox id="buy-get-repeat" className="mt-0.5" checked={c.repeat} onCheckedChange={(v) => onChange({ ...c, repeat: v === true })} />
        <Label htmlFor="buy-get-repeat" className="block font-normal">
          Lặp lại cho mỗi bộ <span className="text-sm text-muted-foreground">(mua 4 tặng 2, mua 6 tặng 3…)</span>
        </Label>
      </div>
    </div>
  );
}

export default kindDef<Config>({
  kind: "buy_get",
  label: "Mua X tặng Y",
  description: "Mua đủ số món nhóm A thì được tặng hoặc giảm món nhóm B.",
  example: "Mua 2 tặng 1 · Cơm thêm 20k có nước · Ly thứ 2 giảm 50%",
  defaults: () => ({
    buy: { group: { category_ids: [] }, qty: 2 },
    get: { group: { category_ids: [] }, qty: 1 },
    adjustment: { type: "free" },
    repeat: true,
  }),
  summary: (c, cat) => {
    const same = sameGroup(c.buy.group, c.get.group);
    const target = `${c.get.qty ?? "…"} ${groupLabel(c.get.group, cat)}${same ? " (món rẻ nhất)" : " (món đắt nhất)"}`;
    const act =
      c.adjustment.type === "free"
        ? `tặng ${target}`
        : c.adjustment.type === "fixed_price"
          ? `thêm ${target} chỉ ${formatVND(c.adjustment.value ?? 0)}`
          : `${adjText(c.adjustment)} cho ${target}`;
    return `Mua ${c.buy.qty ?? "…"} ${groupLabel(c.buy.group, cat)}, ${act}${c.repeat ? ". Lặp lại cho mỗi bộ" : ". Một lần mỗi đơn"}`;
  },
  suggestName: (c, cat) => {
    const A = shortGroup(c.buy.group, cat);
    const B = shortGroup(c.get.group, cat);
    if (c.adjustment.type === "free")
      return sameGroup(c.buy.group, c.get.group) ? `Mua ${c.buy.qty ?? "…"} tặng ${c.get.qty ?? "…"} ${A}` : `Mua ${A} tặng ${B}`;
    if (c.adjustment.type === "fixed_price") return `${cap(A)} thêm ${shortVND(c.adjustment.value)} có ${B}`;
    return `Mua ${c.buy.qty ?? "…"} ${A}, ${adjText(c.adjustment)} ${B}`;
  },
  validate: (c) => {
    const e: Errors = {};
    intIn(c.buy.qty, 1, 10, "config.buy.qty", "Nhập số nguyên từ 1 đến 10", e);
    intIn(c.get.qty, 1, 10, "config.get.qty", "Nhập số nguyên từ 1 đến 10", e);
    groupOk(c.buy.group, "config.buy.group", e);
    groupOk(c.get.group, "config.get.group", e);
    adjustmentOk(c.adjustment, "config.adjustment", e);
    return e;
  },
  Form,
});
