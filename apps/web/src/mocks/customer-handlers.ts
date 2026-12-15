import { http, HttpResponse } from "msw";
import type { CreateOrderBody } from "@/features/customer-menu/api";
import type { PublicOrder, SellerOrder } from "@/shared/api/orders";
import { db, mockMenu, MOCK_TOKEN, vietqrView } from "./db";

const err = (status: number, code: string, message: string, details?: Record<string, unknown>) =>
  HttpResponse.json({ error: { code, message, details } }, { status });

// Mock coi Zalo luôn gửi được: có SĐT là khách nhận tin.
function publicView(o: SellerOrder): PublicOrder {
  const { customer_phone, customer_name: _n, customer_address: _ad, commission_rate: _r, commission_amount: _a, partner_id: _pi, qr_token: _q, ...pub } = o;
  delete (pub as { client_id?: string }).client_id;
  return {
    ...pub,
    eta_minutes: (o as SellerOrder & { eta_minutes?: number }).eta_minutes ?? db.settings.eta_minutes,
    notify_zalo: customer_phone !== null,
    transfer_available: bankConfigured(),
  };
}

const bankConfigured = () => Boolean(db.settings.bank_bin && db.settings.bank_account);
const isOpenStatus = (s: string) => s === "sent" || s === "accepted" || s === "delivering";


export const customerHandlers = [
  http.get("/api/t/:token", ({ params, request }) => {
    if (params.token !== MOCK_TOKEN) return err(404, "QR_NOT_FOUND", "Không tìm thấy mã này");
    if (db.revokedTokens.has(String(params.token))) return err(410, "QR_REVOKED", "Mã này không còn dùng");
    return HttpResponse.json(mockMenu(request.headers.get("X-Client-Id") ?? ""));
  }),

  // Báo giá: mock không có ưu đãi; test cần ưu đãi thì ghi đè bằng server.use.
  http.post("/api/t/:token/quote", async ({ request }) => {
    const body = (await request.json()) as { items: CreateOrderBody["items"] };
    const price = (l: CreateOrderBody["items"][number]) =>
      db.products.find((p) => p.id === l.product_id)?.variants.find((v) => v.temperature === l.temperature)?.price ?? 0;
    return HttpResponse.json({ subtotal: body.items.reduce((s, l) => s + price(l) * l.qty, 0), offers: [] });
  }),

  http.post("/api/t/:token/orders", async ({ params, request }) => {
    const key = request.headers.get("Idempotency-Key");
    const clientId = request.headers.get("X-Client-Id") ?? "";
    if (!key) return err(400, "IDEMPOTENCY_KEY_REQUIRED", "Thiếu mã chống trùng đơn");
    const existing = db.idempotency.get(key);
    if (existing) {
      const o = db.orders.find((x) => x.id === existing)!;
      return HttpResponse.json({ ...publicView(o), server_time: new Date().toISOString() }, { status: 200 });
    }
    if (db.revokedTokens.has(String(params.token))) return err(409, "QR_REVOKED", "Mã này không còn dùng");
    if (!db.settings.accepting_orders) return err(409, "PAUSED", "Quán tạm ngưng nhận đơn");
    const body = (await request.json()) as CreateOrderBody;
    if ([...(body.name?.trim() ?? "")].length > 60) {
      return err(422, "VALIDATION", "Dữ liệu chưa hợp lệ", { fields: { name: "Tên tối đa 60 ký tự" } });
    }
    if ([...(body.address?.trim() ?? "")].length > 200) {
      return err(422, "VALIDATION", "Dữ liệu chưa hợp lệ", { fields: { address: "Địa chỉ tối đa 200 ký tự" } });
    }
    if (!body.phone?.trim()) {
      return err(422, "VALIDATION", "Dữ liệu chưa hợp lệ", { fields: { phone: "Nhập số điện thoại để quán gọi khi mang nước tới" } });
    }
    if (!/^0\d{9}$/.test(body.phone)) {
      return err(422, "VALIDATION", "Dữ liệu chưa hợp lệ", { fields: { phone: "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0" } });
    }
    // Như API: dòng ghi loại thì tra đúng loại đó; món chỉ có một loại thì được bỏ trống loại.
    const resolve = (l: CreateOrderBody["items"][number]) => {
      const p = db.products.find((x) => x.id === l.product_id);
      const v = l.temperature
        ? p?.variants.find((x) => x.temperature === l.temperature)
        : p?.variants.length === 1
          ? p.variants[0]
          : undefined;
      return p && v?.available ? { p, v } : null;
    };
    const rejected = body.items.filter((l) => !resolve(l));
    if (rejected.length > 0) {
      return err(409, "PRODUCT_UNAVAILABLE", "Có món vừa hết, vui lòng bỏ khỏi giỏ", {
        product_ids: [...new Set(rejected.map((l) => l.product_id))],
        items: rejected.map((l) => ({ product_id: l.product_id, temperature: l.temperature ?? null })),
      });
    }
    const now = new Date().toISOString();
    const items = body.items.map((l) => {
      const { p, v } = resolve(l)!;
      return {
        product_id: p.id,
        name: p.name,
        unit_price: v.price,
        qty: l.qty,
        sweet: p.has_sweet ? (l.sweet ?? "medium") : null,
        ice: v.has_ice ? (l.ice ?? "normal") : null,
        // Ghi lại loại món và dung tích lúc đặt, như API; dòng đồ ăn không có loại.
        ...(v.temperature !== "none" && { temperature: v.temperature }),
        // API bỏ khoá khi món không có dung tích (omitempty).
        ...(v.volume_ml != null && { volume_ml: v.volume_ml }),
        line_total: v.price * l.qty,
      };
    });
    const order: SellerOrder & { client_id: string } = {
      id: crypto.randomUUID(),
      code: Math.random().toString(36).slice(2, 8).toUpperCase(),
      status: "sent",
      items,
      note: body.note ?? null,
      total: items.reduce((s, i) => s + i.line_total, 0),
      subtotal: items.reduce((s, i) => s + i.line_total, 0),
      discount_total: 0,
      campaign_name: null,
      partner_name: "Quán test",
      table_label: "Bàn 1",
      cancel_reason: null,
      payment_method: null,
      payment_preference: null,
      created_at: now,
      accepted_at: null,
      delivering_at: null,
      paid_at: null,
      closed_at: null,
      updated_at: now,
      partner_id: "partner-1",
      qr_token: String(params.token),
      menu_path: `/t/${encodeURIComponent(String(params.token))}`,
      customer_phone: body.phone || null,
      customer_name: body.name?.trim() || null,
      customer_address: body.address?.trim() || null,
      commission_rate: null,
      commission_amount: null,
      client_id: clientId,
    };
    db.orders.push(order);
    db.idempotency.set(key, order.id);
    return HttpResponse.json({ ...publicView(order), server_time: now }, { status: 201 });
  }),

  http.get("/api/orders/:id", ({ params }) => {
    const o = db.orders.find((x) => x.id === params.id);
    if (!o) return err(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn");
    return HttpResponse.json({ ...publicView(o), server_time: new Date().toISOString() });
  }),

  http.post("/api/orders/:id/cancel", ({ params }) => {
    const o = db.orders.find((x) => x.id === params.id);
    if (!o) return err(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn");
    if (o.status !== "sent") {
      return err(409, "INVALID_TRANSITION", "Đơn đã đổi trạng thái", { current_status: o.status });
    }
    const now = new Date().toISOString();
    Object.assign(o, { status: "cancelled", cancel_reason: "customer", closed_at: now, updated_at: now });
    return HttpResponse.json({ ...publicView(o), server_time: now });
  }),

  http.post("/api/orders/:id/payment-preference", async ({ params, request }) => {
    const o = db.orders.find((x) => x.id === params.id);
    if (!o) return err(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn");
    const owner = (o as SellerOrder & { client_id?: string }).client_id;
    if (owner && owner !== request.headers.get("X-Client-Id")) {
      return err(403, "NOT_OWNER", "Bạn chỉ chọn cách trả cho đơn đặt từ máy này");
    }
    const { preference } = (await request.json()) as { preference?: string };
    if (preference !== "cod" && preference !== "transfer") {
      return err(422, "VALIDATION", "Dữ liệu chưa hợp lệ", { fields: { preference: "Giá trị không hợp lệ" } });
    }
    if (o.payment_preference) {
      return err(409, "PAYMENT_ALREADY_CHOSEN", "Bạn đã chọn cách trả cho đơn này rồi", { payment_preference: o.payment_preference });
    }
    if (!isOpenStatus(o.status)) {
      return err(409, "INVALID_TRANSITION", "Đơn đã đổi trạng thái", { current_status: o.status });
    }
    if (o.status === "sent") return err(409, "ORDER_NOT_ACCEPTED", "Chờ quán nhận đơn rồi chọn cách trả");
    if (preference === "transfer" && !bankConfigured()) {
      return err(409, "BANK_NOT_CONFIGURED", "Chưa cài đặt tài khoản ngân hàng để nhận chuyển khoản");
    }
    const now = new Date().toISOString();
    Object.assign(o, { payment_preference: preference, updated_at: now });
    return HttpResponse.json({ ...publicView(o), server_time: now });
  }),

  http.get("/api/orders/:id/vietqr", ({ params }) => {
    const o = db.orders.find((x) => x.id === params.id);
    if (!o) return err(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn");
    if (o.payment_preference !== "transfer" || (o.status !== "accepted" && o.status !== "delivering")) {
      return err(409, "VIETQR_NOT_READY", "Mã chuyển khoản hiện khi quán nhận đơn", { current_status: o.status });
    }
    if (!bankConfigured()) return err(409, "BANK_NOT_CONFIGURED", "Chưa cài đặt tài khoản ngân hàng để nhận chuyển khoản");
    return HttpResponse.json(vietqrView(o));
  }),
];
