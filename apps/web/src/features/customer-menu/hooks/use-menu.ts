import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { getClientId } from "@/shared/api/client-id";
import { ApiError, isApiError } from "@/shared/api/errors";
import { MSG, wsUrl } from "@/shared/realtime/messages";
import { useSocket } from "@/shared/realtime/use-socket";
import { getMenu, type Menu, type MenuProduct, type MenuUpdate } from "../api";

// orderable: món đã chuẩn hoá cho trang, dùng chung cho lần tải đầu và menu.updated.
// Bỏ món không có loại nào (dữ liệu lỗi hoặc bản API cũ), để trang không vỡ khi thiếu variants.
// Bản API chưa có topping không gửi topping_ids: coi như món không có topping, để trang không vỡ.
export function orderable(products: MenuProduct[]): MenuProduct[] {
  return products
    .filter((p) => Array.isArray(p.variants) && p.variants.length > 0)
    .map((p) => (Array.isArray(p.topping_ids) ? p : { ...p, topping_ids: [] }));
}

// Chờ tối đa một ngày cho một lần hẹn; mốc xa hơn thì hẹn lại khi tới hạn hoặc khi có dữ liệu mới.
export const MAX_PRICE_WAIT_MS = 24 * 60 * 60 * 1000;
// Tải lại trễ hơn mốc một chút để server chắc chắn đã qua mốc khi trả menu.
const PRICE_CHANGE_MARGIN_MS = 1000;

// priceChangeDelay: số ms chờ tới mốc giá đổi theo đồng hồ server (offset = giờ server − giờ máy), giới hạn 24 giờ.
// Mốc đã qua vẫn chờ ít nhất một khoảng đệm, để đồng hồ lệch không làm tải lại liên tục.
export function priceChangeDelay(changesAt: string, offsetMs: number, nowMs: number): number {
  const wait = Date.parse(changesAt) - (nowMs + offsetMs) + PRICE_CHANGE_MARGIN_MS;
  return Math.min(Math.max(wait, PRICE_CHANGE_MARGIN_MS), MAX_PRICE_WAIT_MS);
}

export type MenuState =
  | { status: "loading" }
  | { status: "ready"; menu: Menu }
  | { status: "error"; error: ApiError };

// useMenu: tải menu một lần, nghe menu.updated qua WebSocket, tự polling 15 giây khi WS không nối được.
// Mã đã thu hồi (410 hoặc message revoked) → chuyển sang /revoked.
export function useMenu(token: string) {
  const navigate = useNavigate();
  const [state, setState] = useState<MenuState>({ status: "loading" });
  const hasData = useRef(false);
  // Độ lệch đồng hồ server so với máy, đo ở lần tải menu gần nhất; message menu.updated không mang server_time.
  const clockOffset = useRef(0);

  const load = useCallback(async () => {
    try {
      const menu = await getMenu(token);
      hasData.current = true;
      clockOffset.current = Date.parse(menu.server_time) - Date.now() || 0;
      setState({
        status: "ready",
        menu: {
          ...menu,
          products: orderable(menu.products),
          toppings: menu.toppings ?? [],
          campaigns: menu.campaigns ?? [],
          menu_discount: menu.menu_discount ?? null,
          price_changes_at: menu.price_changes_at ?? null,
        },
      });
    } catch (e) {
      if (isApiError(e, "QR_REVOKED")) {
        navigate("/revoked", { replace: true });
        return;
      }
      // Lỗi mạng khi đã có menu (đang polling) thì giữ nguyên màn hình, lần sau thử lại.
      if (hasData.current && isApiError(e) && (e.isNetwork || e.status >= 500)) return;
      setState({ status: "error", error: isApiError(e) ? e : new ApiError(0, "UNKNOWN", "Không tải được menu") });
    }
  }, [token, navigate]);

  useEffect(() => {
    hasData.current = false;
    setState({ status: "loading" });
    void load();
  }, [load]);

  // Server không phát sự kiện theo mốc giờ: ngoài giờ bán thì tự hỏi lại mỗi phút để nút đặt mở đúng lúc tới giờ.
  const closed = state.status === "ready" && state.menu.ordering.reason === "closed";
  useEffect(() => {
    if (!closed) return;
    const t = setInterval(() => void load(), 60_000);
    return () => clearInterval(t);
  }, [closed, load]);

  // Đợt giảm toàn menu bắt đầu hoặc hết theo giờ, server không phát sự kiện: hẹn tải lại đúng mốc giá đổi.
  // Dữ liệu mới (tải lại hoặc menu.updated) đổi mốc thì huỷ hẹn cũ và hẹn lại.
  // Chờ đủ 24 giờ mà chưa tới mốc thì lần tải lại cũng hẹn lại, vì menu mới là object mới.
  const readyMenu = state.status === "ready" ? state.menu : null;
  useEffect(() => {
    const changesAt = readyMenu?.price_changes_at;
    if (!changesAt) return;
    const t = setTimeout(() => void load(), priceChangeDelay(changesAt, clockOffset.current, Date.now()));
    return () => clearTimeout(t);
  }, [readyMenu, load]);

  const ready = state.status === "ready";
  const url = ready
    ? wsUrl(`/ws/customer?client_id=${encodeURIComponent(getClientId())}&token=${encodeURIComponent(token)}`)
    : null;

  const socket = useSocket(url, {
    onResync: () => void load(),
    onMessage: (msg) => {
      if (msg.type !== MSG.menuUpdated) return;
      const upd = msg.data as MenuUpdate;
      if (upd.revoked) {
        navigate("/revoked", { replace: true });
        return;
      }
      setState((s) =>
        s.status === "ready"
          ? {
              status: "ready",
              menu: {
                ...s.menu,
                products: upd.products ? orderable(upd.products) : s.menu.products,
                categories: upd.categories ?? s.menu.categories,
                // Bản API chưa có topping gửi products mà không gửi toppings: giữ danh sách đang có.
                toppings: upd.toppings ?? s.menu.toppings,
                ordering: upd.ordering ?? s.menu.ordering,
                campaigns: upd.campaigns ?? s.menu.campaigns,
                menu_discount: upd.menu_discount !== undefined ? upd.menu_discount : s.menu.menu_discount,
                price_changes_at: upd.price_changes_at !== undefined ? upd.price_changes_at : s.menu.price_changes_at,
              },
            }
          : s,
      );
    },
  });

  return { state, reload: load, socket };
}
