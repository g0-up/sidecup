import { useCallback, useEffect, useRef, useState } from "react";
import { getQuote, type CreateOrderLine, type Quote } from "../api";
import { cartKey, type QuoteState } from "../offers";

const DEBOUNCE_MS = 300;

type Result = { cartKey: string; quote: Quote | null };

// useQuote: báo giá lại sau 300 ms mỗi khi giỏ hoặc danh sách ưu đãi đổi; request cũ bị huỷ.
// Trạng thái suy từ kết quả gần nhất: kết quả chưa khớp cartKey hiện tại nghĩa là đang tính.
// Không có ưu đãi hoặc giỏ rỗng thì không gọi mạng. Mọi lỗi (kể cả 429) chuyển sang "error".
export function useQuote(token: string, items: CreateOrderLine[], campaignIds: string[]) {
  const enabled = items.length > 0 && campaignIds.length > 0;
  const key = cartKey(items, campaignIds);
  const [result, setResult] = useState<Result | null>(null);
  const [nonce, setNonce] = useState(0);
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  });

  useEffect(() => {
    if (!enabled) return;
    const ctrl = new AbortController();
    const t = setTimeout(() => {
      getQuote(token, itemsRef.current, ctrl.signal).then(
        (quote) => setResult({ cartKey: key, quote }),
        (e: unknown) => {
          if (!(e instanceof DOMException && e.name === "AbortError")) setResult({ cartKey: key, quote: null });
        },
      );
    }, DEBOUNCE_MS);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
  }, [token, key, enabled, nonce]);

  // refresh: buộc báo giá lại cùng giỏ (sau 409 khi đặt); bỏ kết quả cũ để giỏ chờ số mới.
  const refresh = useCallback(() => {
    setResult(null);
    setNonce((n) => n + 1);
  }, []);

  const state: QuoteState = !enabled
    ? { status: "idle" }
    : result?.cartKey !== key
      ? { status: "loading", cartKey: key }
      : result.quote
        ? { status: "ready", cartKey: key, quote: result.quote }
        : { status: "error", cartKey: key };
  return { state, key, refresh };
}
