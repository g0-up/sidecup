import { useQuery } from "@tanstack/react-query";
import { useId, useState } from "react";
import type { SellerOrder } from "@/shared/api/orders";
import { getSettings, settingsKey } from "@/shared/api/settings";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";

export const ETA_MIN = 1;
export const ETA_MAX = 60;
const QUICK_PICKS = [10, 20, 30, 40];

interface Props {
  order: SellerOrder;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAccept: (minutes: number) => void;
  busy: boolean;
}

// AcceptDialog: nhận đơn kèm số phút hẹn khách. Trang đơn của khách đếm lùi từ số phút này.
export function AcceptDialog({ order, open, onOpenChange, onAccept, busy }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Nhận đơn · #{order.code}</DialogTitle>
          <DialogDescription>Khoảng bao nhiêu phút nữa nước tới? Khách thấy số phút này đếm lùi trên trang đơn.</DialogDescription>
        </DialogHeader>
        {/* Nội dung hộp thoại dựng lại mỗi lần mở nên ô số phút luôn bắt đầu từ cài đặt chung. */}
        <EtaForm onCancel={() => onOpenChange(false)} onAccept={onAccept} busy={busy} />
      </DialogContent>
    </Dialog>
  );
}

function EtaForm({ onCancel, onAccept, busy }: { onCancel: () => void; onAccept: (minutes: number) => void; busy: boolean }) {
  const inputId = useId();
  const errorId = useId();
  const settings = useQuery({ queryKey: settingsKey, queryFn: getSettings });
  // Chưa gõ gì thì ô hiện số phút của cài đặt chung (kể cả khi cài đặt tải xong sau lúc mở).
  const [typed, setTyped] = useState<string | null>(null);
  const value = typed ?? (settings.data ? String(settings.data.eta_minutes) : "");
  const minutes = Number(value);
  const valid = /^\d+$/.test(value.trim()) && minutes >= ETA_MIN && minutes <= ETA_MAX;
  const showError = !valid && value.trim() !== "";

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid && !busy) onAccept(minutes);
      }}
    >
      <div className="space-y-1.5">
        <Label htmlFor={inputId}>Số phút</Label>
        <Input
          id={inputId}
          type="number"
          inputMode="numeric"
          min={ETA_MIN}
          max={ETA_MAX}
          step={1}
          value={value}
          className="h-11 text-lg tabular-nums"
          autoFocus
          aria-invalid={showError}
          aria-describedby={showError ? errorId : undefined}
          onChange={(e) => setTyped(e.target.value)}
        />
        {showError && (
          <p id={errorId} className="text-sm text-destructive">
            Nhập số phút từ {ETA_MIN} tới {ETA_MAX}
          </p>
        )}
      </div>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Chọn nhanh số phút">
        {QUICK_PICKS.map((m) => (
          <Button
            key={m}
            type="button"
            variant={minutes === m ? "default" : "outline"}
            className="h-11 min-w-14 flex-1"
            aria-pressed={minutes === m}
            onClick={() => setTyped(String(m))}
          >
            {m} phút
          </Button>
        ))}
      </div>
      <DialogFooter>
        <Button type="button" variant="outline" className="h-11" onClick={onCancel} disabled={busy}>
          Quay lại
        </Button>
        <Button type="submit" className="h-11" disabled={!valid || busy}>
          {busy ? "Đang lưu…" : "Nhận đơn"}
        </Button>
      </DialogFooter>
    </form>
  );
}
