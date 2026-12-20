import { http, HttpResponse } from "msw";
import type { CreateOrderBody } from "@/features/customer-menu/api";
import { menuLineDiscount, type PublicOrder, type SellerOrder } from "@/shared/api/orders";
import { MAX_TOPPING_QTY, toppingSignature } from "@/features/customer-menu/cart";
import { choosableToppings, db, mockMenu, MOCK_TOKEN, pricedVariant, vietqrView, type MockCampaign } from "./db";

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

type Line = CreateOrderBody["items"][number];
type Item = SellerOrder["items"][number];

// priceLines: như MergeLines của API. Kiểm món, loại và topping, gán tuỳ chọn mặc định, gộp dòng cùng
// (món, loại, ngọt, đá, bộ topping kèm số lượng) theo lần xuất hiện đầu, và tính
// line_total = (giá món + tiền topping của một món) × số lượng. Lỗi trả theo thứ tự của API.
function priceLines(lines: Line[]): { items: Item[]; subtotal: number } | { error: ReturnType<typeof err> } {
  // Dòng ghi loại thì tra đúng loại đó; món chỉ có một loại thì được bỏ trống loại.
  const resolve = (l: Line) => {
    const p = db.products.find((x) => x.id === l.product_id);
    const v = l.temperature
      ? p?.variants.find((x) => x.temperature === l.temperature)
      : p?.variants.length === 1
        ? p.variants[0]
        : undefined;
    return p && v?.available ? { p, v: pricedVariant(v) } : null;
  };
  const rejected = lines.filter((l) => !resolve(l));
  if (rejected.length > 0) {
    return {
      error: err(409, "PRODUCT_UNAVAILABLE", "Có món vừa hết, vui lòng bỏ khỏi giỏ", {
        product_ids: [...new Set(rejected.map((l) => l.product_id))],
        items: rejected.map((l) => ({ product_id: l.product_id, temperature: l.temperature ?? null })),
      }),
    };
  }
  const badToppings: { product_id: string; temperature: string | null; topping_id: string }[] = [];
  const fields: Record<string, string> = {};
  const items: (Item & { key: string })[] = [];
  lines.forEach((l, i) => {
    const { p, v } = resolve(l)!;
    const choosable = choosableToppings(p);
    // Mã trùng trong một dòng được cộng số lượng rồi mới kiểm trần và so khoá gộp.
    const qtyOf = new Map<string, number>();
    (l.toppings ?? []).forEach((t, j) => {
      if (!choosable.some((c) => c.id === t.id)) {
        badToppings.push({ product_id: p.id, temperature: l.temperature ?? null, topping_id: t.id });
        return;
      }
      const qty = (qtyOf.get(t.id) ?? 0) + t.qty;
      qtyOf.set(t.id, qty);
      if (!Number.isInteger(t.qty) || t.qty < 1 || qty > MAX_TOPPING_QTY) {
        fields[`items[${i}].toppings[${j}].qty`] = `Mỗi topping tối đa ${MAX_TOPPING_QTY} phần cho một món`;
      }
    });
    const toppings = choosable.flatMap(({ id, name, price }) => (qtyOf.has(id) ? [{ id, name, price, qty: qtyOf.get(id)! }] : []));
    const sweet = p.has_sweet ? (l.sweet ?? "medium") : null;
    const ice = v.has_ice ? (l.ice ?? "normal") : null;
    const key = [p.id, v.temperature, sweet, ice, toppingSignature(toppings)].join("|");
    const same = items.find((x) => x.key === key);
    if (same) {
      same.qty += l.qty;
      return;
    }
    items.push({
      key,
      product_id: p.id,
      name: p.name,
      unit_price: v.price,
      ...(v.list_price && { list_price: v.list_price }),
      qty: l.qty,
      sweet,
      ice,
      // Ghi lại loại món và dung tích lúc đặt, như API; dòng đồ ăn không có loại.
      ...(v.temperature !== "none" && { temperature: v.temperature }),
      // API bỏ khoá khi món không có dung tích hoặc dòng không có topping (omitempty).
      ...(v.volume_ml != null && { volume_ml: v.volume_ml }),
      ...(toppings.length > 0 && { toppings }),
      line_total: 0,
    });
  });
  if (badToppings.length > 0) {
    return {
      error: err(409, "TOPPING_UNAVAILABLE", "Có topping vừa hết, vui lòng xem lại giỏ", {
        topping_ids: [...new Set(badToppings.map((b) => b.topping_id))],
        items: badToppings,
      }),
    };
  }
  if (Object.keys(fields).length > 0) return { error: err(422, "VALIDATION", "Dữ liệu chưa hợp lệ", { fields }) };
  const priced = items.map(({ key: _k, ...it }) => ({
    ...it,
    line_total: (it.unit_price + (it.toppings ?? []).reduce((s, t) => s + t.price * t.qty, 0)) * it.qty,
  }));
  return { items: priced, subtotal: priced.reduce((s, it) => s + it.line_total, 0) };
}

// Phần giảm của ưu đãi giả trên từng dòng đã gộp: tính trên tiền món, bỏ dòng không được giảm.
const campaignLines = (c: MockCampaign, items: Item[]) =>
  items
    .map((it, index) => ({ index, discount: Math.round((it.unit_price * it.qty * c.percent) / 100) }))
    .filter((l) => l.discount > 0);

// Phần giảm toàn menu của các dòng đã tính giá; null khi không dòng nào được giảm, như API.
function menuDiscountOf(items: Item[]) {
  const amount = items.reduce((s, it) => s + menuLineDiscount(it), 0);
  return db.menuDiscount && amount > 0 ? { name: db.menuDiscount.name, percent: db.menuDiscount.percent, amount } : null;
}

export const customerHandlers = [
  http.get("/api/t/:token", ({ params, request }) => {
    if (params.token !== MOCK_TOKEN) return err(404, "QR_NOT_FOUND", "Không tìm thấy mã này");
    if (db.revokedTokens.has(String(params.token))) return err(410, "QR_REVOKED", "Mã này không còn dùng");
    return HttpResponse.json(mockMenu(request.headers.get("X-Client-Id") ?? ""));
  }),

  // Báo giá: mỗi ưu đãi của db.campaigns thành một offer kèm phần giảm từng dòng (index sau khi gộp dòng).
  http.post("/api/t/:token/quote", async ({ request }) => {
    const body = (await request.json()) as { items: Line[] };
    const priced = priceLines(body.items);
    if ("error" in priced) return priced.error;
    const offers = db.campaigns.map((c) => {
      const lines = campaignLines(c, priced.items);
      const discount = lines.reduce((s, l) => s + l.discount, 0);
      return { id: c.id, name: c.name, description: c.description, eligible: true, discount, total: priced.subtotal - discount, lines };
    });
    const md = menuDiscountOf(priced.items);
    return HttpResponse.json({
      subtotal: priced.subtotal,
      list_subtotal: priced.subtotal + (md?.amount ?? 0),
      ...(md && { menu_discount: md }),
      offers,
    });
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
    const priced = priceLines(body.items);
    if ("error" in priced) return priced.error;
    // Ưu đãi của db.campaigns: tính lại như API, lệch expected_total thì không tạo đơn.
    const campaign = db.campaigns.find((c) => c.id === body.campaign_id);
    const discounts = campaign ? campaignLines(campaign, priced.items) : [];
    const discountTotal = discounts.reduce((s, l) => s + l.discount, 0);
    if (campaign && body.expected_total !== priced.subtotal - discountTotal) {
      return err(409, "CAMPAIGN_UNAVAILABLE", "Ưu đãi không còn áp dụng cho đơn này");
    }
    // Như API: không có ưu đãi mà vẫn gửi expected_total thì vẫn so, lệch là giá vừa đổi.
    if (!body.campaign_id && body.expected_total !== undefined && body.expected_total !== priced.subtotal) {
      return err(409, "CAMPAIGN_UNAVAILABLE", "Giá vừa thay đổi, vui lòng xem lại giỏ hàng", {
        reason: "total_changed",
        hint: "Giá vừa thay đổi, vui lòng xem lại giỏ hàng",
      });
    }
    const items = priced.items.map((it, i) => {
      const d = discounts.find((l) => l.index === i);
      return d ? { ...it, discount: d.discount } : it;
    });
    const now = new Date().toISOString();
    const order: SellerOrder & { client_id: string } = {
      id: crypto.randomUUID(),
      code: Math.random().toString(36).slice(2, 8).toUpperCase(),
      status: "sent",
      items,
      note: body.note ?? null,
      total: priced.subtotal - discountTotal,
      subtotal: priced.subtotal,
      discount_total: discountTotal,
      campaign_name: campaign?.name ?? null,
      menu_discount: menuDiscountOf(priced.items),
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
