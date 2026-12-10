import { Minus, Plus } from "lucide-react";
import { Button } from "@/shared/ui/button";
import { MAX_ITEMS_PER_ORDER } from "../cart";

interface Props {
  value: number;
  onChange: (qty: number) => void;
  label: string;
  max?: number;
}

export function QtyStepper({ value, onChange, label, max = MAX_ITEMS_PER_ORDER }: Props) {
  return (
    <div className="inline-flex items-center gap-1" role="group" aria-label={label}>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11"
        aria-label="Bớt một món"
        disabled={value <= 1}
        onClick={() => onChange(value - 1)}
      >
        <Minus />
      </Button>
      <span className="w-8 text-center tabular-nums" aria-live="polite">
        {value}
      </span>
      <Button
        type="button"
        variant="outline"
        size="icon"
        className="size-11"
        aria-label="Thêm một món"
        disabled={value >= max}
        onClick={() => onChange(value + 1)}
      >
        <Plus />
      </Button>
    </div>
  );
}
