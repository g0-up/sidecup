import { QrCode } from "lucide-react";
import { useState } from "react";
import type { SellerOrder } from "@/shared/api/orders";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/shared/ui/alert-dialog";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { useSellerBoard } from "../board-context";
import { actionsFor, showsVietQr, type ActionSpec } from "../store";
import { AcceptDialog } from "./accept-dialog";
import { VietQrDialog } from "./vietqr-dialog";

// OrderActions: một chạm cho mỗi bước; nhận đơn hỏi số phút hẹn khách, từ chối và không gặp khách phải xác nhận
// vì không quay lại được. "Xem mã QR" chỉ mở mã chuyển khoản, không đổi trạng thái đơn.
export function OrderActions({ order }: { order: SellerOrder }) {
  const { runTransition } = useSellerBoard();
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState<ActionSpec | null>(null);
  const [accepting, setAccepting] = useState<ActionSpec | null>(null);
  const [qrOpen, setQrOpen] = useState(false);
  const actions = actionsFor(order.status);
  if (actions.length === 0) return null;

  async function run(a: ActionSpec, etaMinutes?: number) {
    setBusy(true);
    const ok = await runTransition(order, { to: a.to, eta_minutes: etaMinutes });
    setBusy(false);
    if (ok) {
      setQrOpen(false);
      setConfirming(null);
      setAccepting(null);
    }
  }

  function onClick(a: ActionSpec) {
    if (a.eta) setAccepting(a);
    else if (a.confirm) setConfirming(a);
    else void run(a);
  }

  return (
    <>
      <div className="flex flex-wrap gap-2">
        {actions.map((a) => (
          <Button
            key={a.label}
            variant={a.variant}
            size="lg"
            className={cn("h-11 min-w-28 flex-1", a.danger && "text-destructive hover:text-destructive")}
            disabled={busy}
            onClick={(e) => {
              e.stopPropagation();
              onClick(a);
            }}
          >
            {a.label}
          </Button>
        ))}
      </div>
      {showsVietQr(order.status) && (
        <Button
          variant="ghost"
          className="h-11 w-full"
          onClick={(e) => {
            e.stopPropagation();
            setQrOpen(true);
          }}
        >
          <QrCode aria-hidden /> Xem mã QR
        </Button>
      )}

      <AlertDialog open={confirming !== null} onOpenChange={(o) => !o && setConfirming(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirming?.label} · #{order.code}
            </AlertDialogTitle>
            <AlertDialogDescription>{confirming?.confirm}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="h-11" disabled={busy}>
              Quay lại
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              className="h-11"
              disabled={busy}
              onClick={(e) => {
                e.preventDefault();
                if (confirming) void run(confirming);
              }}
            >
              Xác nhận
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AcceptDialog
        order={order}
        open={accepting !== null && order.status === "sent"}
        onOpenChange={(o) => !o && setAccepting(null)}
        busy={busy}
        onAccept={(minutes) => accepting && void run(accepting, minutes)}
      />

      {showsVietQr(order.status) && <VietQrDialog order={order} open={qrOpen} onOpenChange={setQrOpen} />}
    </>
  );
}
