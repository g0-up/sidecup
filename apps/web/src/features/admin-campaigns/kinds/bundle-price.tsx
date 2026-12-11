import { Plus, Trash2 } from "lucide-react";
import { formatVND } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Label } from "@/shared/ui/label";
import { ItemGroupField } from "../components/item-group-field";
import { NumberField } from "../components/number-field";
import type { ItemGroup } from "../api";
import { groupLabel, groupOk, intIn, shortGroup, shortVND, type Errors } from "../rule-text";
import { kindDef, type KindFormProps } from "./define";

// Khớp bundlePriceV1 phía server: 2–5 ô, mỗi ô 1–5 món, giá trọn combo > 0.
interface Slot {
  group: ItemGroup;
  qty?: number;
}
interface Config {
  slots: Slot[];
  price?: number;
  repeat: boolean;
}

const newSlot = (): Slot => ({ group: { category_ids: [] }, qty: 1 });

function Form({ value: c, onChange, errors, catalog }: KindFormProps<Config>) {
  const setSlot = (i: number, s: Slot) => onChange({ ...c, slots: c.slots.map((x, k) => (k === i ? s : x)) });
  return (
    <div className="space-y-4">
      {c.slots.map((s, i) => (
        <fieldset key={i} className="space-y-3 rounded-lg border p-4">
          <legend className="px-1 font-medium">Món {i + 1} trong combo</legend>
          <div className="flex flex-wrap items-end justify-between gap-2">
            <NumberField
              id={`bundle-slot-${i}-qty`}
              label="Số lượng"
              small
              value={s.qty}
              onChange={(qty) => setSlot(i, { ...s, qty })}
              error={errors[`config.slots.${i}.qty`]}
            />
            {c.slots.length > 2 && (
              <Button type="button" variant="ghost" onClick={() => onChange({ ...c, slots: c.slots.filter((_, k) => k !== i) })}>
                <Trash2 /> Bỏ món này
              </Button>
            )}
          </div>
          <ItemGroupField
            id={`bundle-slot-${i}-group`}
            label="Chọn từ"
            value={s.group}
            onChange={(group) => setSlot(i, { ...s, group })}
            catalog={catalog}
            error={errors[`config.slots.${i}.group`]}
          />
        </fieldset>
      ))}
      {c.slots.length < 5 && (
        <Button type="button" variant="outline" onClick={() => onChange({ ...c, slots: [...c.slots, newSlot()] })}>
          <Plus /> Thêm món vào combo
        </Button>
      )}
      <NumberField
        id="bundle-price"
        label="Giá trọn combo"
        suffix="đ"
        small
        hint="Combo chỉ áp khi rẻ hơn tổng giá các món trong bộ."
        value={c.price}
        onChange={(price) => onChange({ ...c, price })}
        error={errors["config.price"]}
      />
      <div className="flex min-h-11 items-center gap-2">
        <Checkbox id="bundle-repeat" checked={c.repeat} onCheckedChange={(v) => onChange({ ...c, repeat: v === true })} />
        <Label htmlFor="bundle-repeat" className="font-normal">
          Lặp lại cho mỗi bộ
        </Label>
      </div>
    </div>
  );
}

export default kindDef<Config>({
  kind: "bundle_price",
  label: "Combo đồng giá",
  description: "Gộp 2–5 món thành bộ với một giá trọn gói.",
  example: "1 cơm + 1 nước = 45k",
  defaults: () => ({ slots: [newSlot(), newSlot()], repeat: false }),
  summary: (c, cat) =>
    `Combo ${c.slots.map((s) => `${s.qty ?? "…"} ${groupLabel(s.group, cat)}`).join(" + ")} = ${formatVND(c.price ?? 0)}${c.repeat ? ". Lặp lại cho mỗi bộ" : ""}`,
  suggestName: (c, cat) => `Combo ${c.slots.map((s) => shortGroup(s.group, cat)).join(" + ")} ${shortVND(c.price)}`,
  validate: (c) => {
    const e: Errors = {};
    c.slots.forEach((s, i) => {
      intIn(s.qty, 1, 5, `config.slots.${i}.qty`, "Nhập số nguyên từ 1 đến 5", e);
      groupOk(s.group, `config.slots.${i}.group`, e);
    });
    if (!(c.price !== undefined && c.price > 0)) e["config.price"] = "Nhập giá combo";
    return e;
  },
  Form,
});
