import { FieldError } from "@/features/admin-products/form-field";
import { OptionChoice } from "@/shared/ui/option-choice";
import { Checkbox } from "@/shared/ui/checkbox";
import { Label } from "@/shared/ui/label";
import type { ItemGroup } from "../api";
import type { Catalog } from "../rule-text";

type Mode = "all" | "cats" | "products";
const MODES: Record<Mode, string> = { all: "Mọi món", cats: "Chọn danh mục", products: "Chọn món" };

interface Props {
  id: string;
  label: string;
  value: ItemGroup;
  onChange: (g: ItemGroup) => void;
  catalog: Catalog;
  error?: string;
}

// ItemGroupField: nhóm món đúng JSON của API: {all: true}, {category_ids} hoặc {product_ids}.
export function ItemGroupField({ id, label, value, onChange, catalog, error }: Props) {
  const mode: Mode = value.all ? "all" : value.product_ids ? "products" : "cats";
  const key = mode === "products" ? "product_ids" : "category_ids";
  const picked = value[key] ?? [];
  const items = mode === "products" ? catalog.products : catalog.categories;
  return (
    <div className="space-y-2">
      <OptionChoice
        label={label}
        value={mode}
        options={MODES}
        onChange={(m) => onChange(m === "all" ? { all: true } : m === "products" ? { product_ids: [] } : { category_ids: [] })}
      />
      {mode !== "all" &&
        (items.length === 0 ? (
          <p className="text-sm text-muted-foreground">{mode === "products" ? "Chưa có món nào." : "Chưa có danh mục nào."}</p>
        ) : (
          <ul className="flex flex-wrap gap-2" aria-label={`${label}: ${MODES[mode]}`}>
            {items.map((it) => {
              const cid = `${id}-${it.id}`;
              const on = picked.includes(it.id);
              return (
                <li key={it.id} className="flex min-h-11 items-center gap-2 rounded-md border px-3">
                  <Checkbox
                    id={cid}
                    checked={on}
                    onCheckedChange={(c) => onChange({ [key]: c === true ? [...picked, it.id] : picked.filter((x) => x !== it.id) })}
                  />
                  <Label htmlFor={cid} className="font-normal">
                    {it.name}
                  </Label>
                </li>
              );
            })}
          </ul>
        ))}
      <FieldError id={`${id}-error`} message={error} />
    </div>
  );
}
