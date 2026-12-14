import { Check, Copy, Download } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useRef, useState } from "react";
import { isApiError } from "@/shared/api/errors";
import type { VietQR } from "@/shared/api/vietqr";
import { findBank } from "@/shared/lib/banks";
import { formatVND } from "@/shared/lib/money";
import { Button } from "@/shared/ui/button";
import { getOrderVietQR, type PublicOrder } from "../api";

// TransferDetails: mã VietQR và thông tin chép được cho khách đã chọn chuyển khoản, khi quán đã nhận đơn.
type QrState = { status: "loading" } | { status: "ready"; qr: VietQR } | { status: "error"; known: boolean };

// useOrderVietQR tải mã một lần cho mỗi số tiền; trang khách không dùng React Query.
function useOrderVietQR(id: string, total: number) {
  const [state, setState] = useState<QrState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const ctl = new AbortController();
    setState({ status: "loading" });
    getOrderVietQR(id, ctl.signal).then(
      (qr) => setState({ status: "ready", qr }),
      (e: unknown) => {
        if (ctl.signal.aborted) return;
        const known = isApiError(e, "BANK_NOT_CONFIGURED") || isApiError(e, "VIETQR_NOT_READY");
        setState({ status: "error", known });
      },
    );
    return () => ctl.abort();
  }, [id, total, attempt]);
  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, retry };
}

// TransferDetails: mã VietQR và thông tin chép được cho khách đã chọn chuyển khoản, khi quán đã nhận đơn.
export function TransferDetails({ order }: { order: PublicOrder }) {
  const { state, retry } = useOrderVietQR(order.id, order.total);
  const svgRef = useRef<SVGSVGElement>(null);

  if (state.status === "loading") {
    return <p className="rounded-lg border p-6 text-center text-sm text-muted-foreground">Đang tạo mã chuyển khoản…</p>;
  }
  if (state.status === "error") {
    return (
      <div role="alert" className="space-y-2 rounded-lg border p-4 text-center text-sm">
        <p>{state.known ? "Chưa lấy được mã, vui lòng trả khi nhận nước" : "Không tải được mã chuyển khoản"}</p>
        {!state.known && (
          <Button variant="outline" className="min-h-11" onClick={retry}>
            Thử lại
          </Button>
        )}
      </div>
    );
  }

  const v = state.qr;
  const bank = findBank(v.bank_bin);
  return (
    <section aria-label="Thông tin chuyển khoản" className="space-y-4 rounded-lg border p-4">
      <div className="text-center">
        <p className="text-sm text-muted-foreground">Số tiền cần chuyển</p>
        <p className="text-3xl font-bold tabular-nums">{formatVND(v.amount)}</p>
      </div>
      <div className="mx-auto w-full max-w-60 rounded-lg bg-white p-3">
        <QRCodeSVG ref={svgRef} value={v.payload} size={240} level="M" marginSize={2} role="img" aria-label="Mã VietQR" className="h-auto w-full" />
      </div>
      <Button variant="outline" size="lg" className="min-h-11 w-full" onClick={() => void saveQr(svgRef.current, order.code)}>
        <Download aria-hidden />
        Lưu ảnh mã QR
      </Button>
      <dl className="divide-y text-sm">
        <Row label="Ngân hàng" value={bank ? `${bank.short} · ${bank.name}` : v.bank_bin} />
        <Row label="Số tài khoản" value={v.bank_account} mono copy={v.bank_account} />
        <Row label="Chủ tài khoản" value={v.bank_account_name || "—"} />
        <Row label="Số tiền" value={formatVND(v.amount)} copy={String(v.amount)} />
        <Row label="Nội dung chuyển khoản" value={v.purpose} mono copy={v.purpose} />
      </dl>
      <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Lưu ảnh mã rồi mở app ngân hàng, chọn quét mã từ ảnh; hoặc chép số tài khoản.</li>
        <li>
          Giữ đúng nội dung <b className="font-mono text-foreground">{v.purpose}</b> để người bán nhận ra đơn của bạn.
        </li>
        <li>Người bán xác nhận khi nhận được tiền, bạn không cần gửi ảnh chụp.</li>
      </ol>
    </section>
  );
}

function Row({ label, value, mono, copy }: { label: string; value: string; mono?: boolean; copy?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 py-2">
      <div className="min-w-0">
        <dt className="text-muted-foreground">{label}</dt>
        <dd className={mono ? "font-mono break-all" : "break-words"}>{value}</dd>
      </div>
      {copy !== undefined && <CopyButton label={label} value={copy} />}
    </div>
  );
}

function CopyButton({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(t);
  }, [copied]);

  async function onCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
    } catch {
      // Trình duyệt chặn clipboard: chữ vẫn hiện để khách chép tay.
    }
  }

  return (
    <Button variant="outline" className="min-h-11 shrink-0" aria-label={`Chép ${label.toLowerCase()}`} onClick={() => void onCopy()}>
      {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
      {copied ? "Đã chép" : "Chép"}
    </Button>
  );
}

// svgToPng vẽ mã đang hiện ra ảnh PNG nền trắng; chỉ chạy khi khách bấm lưu.
async function svgToPng(svg: SVGSVGElement, size: number): Promise<Blob | null> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, size, size);
  ctx.drawImage(img, 0, 0, size, size);
  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

// saveQr chia sẻ ảnh mã qua bảng chia sẻ của máy (lưu vào Ảnh trên điện thoại), hoặc tải file khi không chia sẻ được.
async function saveQr(svg: SVGSVGElement | null, code: string) {
  const blob = svg && (await svgToPng(svg, 720));
  if (!blob) return;
  const name = `chuyen-khoan-${code}.png`;
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: `Chuyển khoản đơn #${code}` });
      return;
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return;
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  // Thu hồi ngay sau click thì Safari/Firefox có thể huỷ lượt tải.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
