import { http, HttpResponse } from "msw";
import type { SellerOrder } from "@/shared/api/orders";
import type { SettingsUpdate } from "@/shared/api/settings";
import type { ZaloLinkState } from "@/shared/api/zalo";
import { todayISO } from "@/features/admin-reports/period";
import { db, vietqrView } from "./db";

const err = (status: number, code: string, message: string, details?: Record<string, unknown>) =>
  HttpResponse.json({ error: { code, message, details } }, { status });

let loggedIn = false;

export function setMockLoggedIn(v: boolean) {
  loggedIn = v;
}

const OPEN = ["sent", "accepted", "delivering"];

const HISTORY_PAGE_SIZE = 100;

// historyPage mô phỏng chế độ from–to của API: ngày đặt theo giờ Việt Nam, mới nhất trước, con trỏ "created_at,id".
function historyPage(url: URL) {
  const from = url.searchParams.get("from") ?? "";
  const to = url.searchParams.get("to") ?? "";
  if (!from || !to || to < from) return err(422, "VALIDATION", "Dữ liệu chưa hợp lệ", { fields: { to: "Ngày kết thúc phải sau ngày bắt đầu" } });
  const status = url.searchParams.get("status");
  const partnerId = url.searchParams.get("partner_id");
  const cursor = url.searchParams.get("cursor");
  const key = (o: SellerOrder) => `${o.created_at},${o.id}`;
  const list = (db.orders as SellerOrder[])
    .filter((o) => {
      const day = todayISO(new Date(o.created_at));
      return day >= from && day <= to && (!status || o.status === status) && (!partnerId || o.partner_id === partnerId);
    })
    .sort((a, b) => (key(a) < key(b) ? 1 : -1))
    .filter((o) => !cursor || key(o) < cursor);
  const page = list.slice(0, HISTORY_PAGE_SIZE);
  const next = list.length > HISTORY_PAGE_SIZE ? key(page[page.length - 1]) : null;
  return HttpResponse.json({ orders: page, next_cursor: next, server_time: new Date().toISOString() });
}

// Ảnh PNG 1x1 thay cho mã QR thật của Zalo.
const MOCK_QR_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

// Mỗi lần poll tiến một bước như người bán đang quét mã thật.
const NEXT_LINK_STATE: Partial<Record<ZaloLinkState, ZaloLinkState>> = {
  pending: "qr_ready",
  qr_ready: "scanned",
  scanned: "linked",
};

const guard = () => (loggedIn ? null : err(401, "UNAUTHENTICATED", "Phiên đăng nhập đã hết, vui lòng đăng nhập lại"));

export const sellerHandlers = [
  http.post("/api/seller/login", async ({ request }) => {
    const { password } = (await request.json()) as { password: string };
    if (password !== "password") return err(401, "INVALID_PASSWORD", "Mật khẩu không đúng");
    loggedIn = true;
    return HttpResponse.json({ authenticated: true, expires_at: new Date(Date.now() + 30 * 86400_000).toISOString() });
  }),
  http.post("/api/seller/logout", () => {
    loggedIn = false;
    return new HttpResponse(null, { status: 204 });
  }),
  http.get("/api/seller/me", () => guard() ?? HttpResponse.json({ authenticated: true, expires_at: new Date().toISOString() })),

  http.get("/api/seller/orders", ({ request }) => {
    const g = guard();
    if (g) return g;
    const url = new URL(request.url);
    if (url.searchParams.has("from") || url.searchParams.has("to")) return historyPage(url);
    const scope = url.searchParams.get("scope");
    const after = url.searchParams.get("updated_after");
    let list = db.orders as SellerOrder[];
    if (scope === "open") list = list.filter((o) => OPEN.includes(o.status));
    if (scope === "closed") list = list.filter((o) => !OPEN.includes(o.status));
    if (after) list = list.filter((o) => Date.parse(o.updated_at) > Date.parse(after));
    return HttpResponse.json({ orders: list, server_time: new Date().toISOString() });
  }),
  http.get("/api/seller/orders/:id", ({ params }) => {
    const o = db.orders.find((x) => x.id === params.id);
    return o ? HttpResponse.json({ ...o, server_time: new Date().toISOString() }) : err(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn");
  }),
  http.post("/api/seller/orders/:id/transition", async ({ params, request }) => {
    const o = db.orders.find((x) => x.id === params.id);
    if (!o) return err(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn");
    const body = (await request.json()) as { to: string; expected_from: string; eta_minutes?: number };
    if (o.status !== body.expected_from) {
      return err(409, "INVALID_TRANSITION", "Đơn đã đổi trạng thái, vui lòng xem lại", { current_status: o.status });
    }
    if (body.eta_minutes !== undefined) {
      if (body.to !== "accepted") {
        return err(422, "VALIDATION", "Dữ liệu chưa hợp lệ", { fields: { eta_minutes: "Chỉ hẹn số phút khi nhận đơn" } });
      }
      if (!Number.isInteger(body.eta_minutes) || body.eta_minutes < 1 || body.eta_minutes > 60) {
        return err(422, "VALIDATION", "Dữ liệu chưa hợp lệ", { fields: { eta_minutes: "Nhập số phút từ 1 tới 60" } });
      }
    }
    const now = new Date().toISOString();
    Object.assign(o, { status: body.to, updated_at: now });
    // Như API: nhận đơn ghi số phút hẹn (thiếu thì lấy cài đặt chung); cách thu ghi theo lựa chọn của khách.
    if (body.to === "accepted") Object.assign(o, { accepted_at: now, eta_minutes: body.eta_minutes ?? db.settings.eta_minutes });
    if (body.to === "paid") {
      Object.assign(o, { payment_method: o.payment_preference === "transfer" ? "transfer" : "cash", paid_at: now, closed_at: now });
    }
    return HttpResponse.json({ ...o, server_time: now });
  }),
  http.get("/api/seller/orders/:id/vietqr", ({ params }) => {
    const o = db.orders.find((x) => x.id === params.id);
    if (!o) return err(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn");
    return HttpResponse.json(vietqrView(o));
  }),

  http.get("/api/seller/settings", () => guard() ?? HttpResponse.json(db.settings)),
  http.put("/api/seller/settings", async ({ request }) => {
    const body = (await request.json()) as SettingsUpdate;
    db.settings = { ...db.settings, ...body, updated_at: new Date().toISOString() };
    return HttpResponse.json(db.settings);
  }),
  http.get("/api/seller/zalo", () => guard() ?? HttpResponse.json(db.zalo)),
  http.delete("/api/seller/zalo", () => {
    const g = guard();
    if (g) return g;
    if (!db.zalo.configured) return err(503, "ZALO_NOT_CONFIGURED", "Chưa cấu hình Zalo trên máy chủ");
    db.zalo = { ...db.zalo, linked: false, status: "", display_name: "", linked_at: null };
    return new HttpResponse(null, { status: 204 });
  }),
  http.post("/api/seller/zalo/link", async ({ request }) => {
    const g = guard();
    if (g) return g;
    if (!db.zalo.configured) return err(503, "ZALO_NOT_CONFIGURED", "Chưa cấu hình Zalo trên máy chủ");
    const body = (await request.json()) as { consent_version?: string };
    if (!body.consent_version) {
      return err(422, "VALIDATION", "Dữ liệu chưa hợp lệ", { fields: { consent_version: "Bắt buộc" } });
    }
    const id = crypto.randomUUID();
    db.zaloLinks.set(id, "pending");
    return HttpResponse.json({ link_id: id }, { status: 202 });
  }),
  http.get("/api/seller/zalo/link/:id", ({ params }) => {
    const g = guard();
    if (g) return g;
    const id = String(params.id);
    const state = db.zaloLinks.get(id);
    if (!state) return err(404, "ZALO_LINK_NOT_FOUND", "Không tìm thấy phiên quét mã");
    const next = NEXT_LINK_STATE[state] ?? state;
    db.zaloLinks.set(id, next);
    if (next === "linked") {
      db.zalo = { configured: true, linked: true, status: "linked", display_name: "Quán Test", linked_at: new Date().toISOString() };
    }
    return HttpResponse.json({
      link_id: id,
      state: next,
      ...(next === "qr_ready" ? { qr_png_base64: MOCK_QR_PNG } : {}),
      ...(next === "linked" ? { display_name: "Quán Test" } : {}),
    });
  }),
  http.delete("/api/seller/zalo/link/:id", ({ params }) => {
    const g = guard();
    if (g) return g;
    if (!db.zalo.configured) return err(503, "ZALO_NOT_CONFIGURED", "Chưa cấu hình Zalo trên máy chủ");
    db.zaloLinks.delete(String(params.id));
    return new HttpResponse(null, { status: 204 });
  }),
  http.get("/api/seller/notifier/status", () =>
    HttpResponse.json({ healthy: true, last_seen_at: new Date().toISOString(), session_ok: true, message: "", failed_last_hour: 0 }),
  ),
];
