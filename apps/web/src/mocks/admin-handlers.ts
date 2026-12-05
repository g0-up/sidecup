import { http, HttpResponse, type HttpHandler } from "msw";
import type { Category, CategoryInput } from "@/features/admin-categories/api";
import { MENU_PRICE_MAX, type MenuDetail, type MenuInput, type MenuItemInput, type MenuSummary } from "@/features/admin-menus/api";
import type { Partner, PartnerInput, QrCode } from "@/features/admin-partners/api";
import type { Product, ProductInput } from "@/features/admin-products/api";
import type { Adjustment, AdjustmentInput, CommissionLine, FunnelLine } from "@/features/admin-reports/api";
import { addDays, todayISO } from "@/features/admin-reports/period";
import { formatVND } from "@/shared/lib/money";
import { db, MOCK_TOKEN } from "./db";

// Endpoint quản trị (món, menu, quán, bàn/QR, báo cáo) cho MSW. State riêng của file này; món khởi tạo từ db.products (chỉ đọc).

const err = (status: number, code: string, message: string, details?: Record<string, unknown>) =>
  HttpResponse.json({ error: { code, message, details } }, { status });

const invalid = (fields: Record<string, string>) => err(422, "VALIDATION", "Dữ liệu chưa hợp lệ", { fields });

type MockMenu = Omit<MenuDetail, "partners">;

interface AdminState {
  // menu_ids của món suy ra từ menus lúc trả về, như API; paired_product_id suy ra từ group_id.
  products: (Omit<Product, "menu_ids" | "paired_product_id"> & { group_id: string | null })[];
  // product_count suy ra từ category_ids của món lúc trả về.
  categories: Omit<Category, "product_count">[];
  menus: MockMenu[];
  partners: Partner[];
  qrcodes: (QrCode & { partner_id: string })[];
  adjustments: Adjustment[];
}

const MOCK_PARTNER_ID = "00000000-0000-4000-8000-000000000001";
export const MOCK_MENU_ID = "00000000-0000-4000-9000-000000000001";

function fresh(): AdminState {
  const now = new Date().toISOString();
  return {
    products: db.products.map((p, i) => ({ ...p, sort: (i + 1) * 10, created_at: now, updated_at: now })),
    categories: db.categories.map((c) => ({ ...c, created_at: now, updated_at: now })),
    menus: [
      {
        id: MOCK_MENU_ID,
        name: "Menu chung",
        items: db.products.map((p) => ({ product_id: p.id, price: null })),
        created_at: now,
        updated_at: now,
      },
    ],
    partners: [
      {
        id: MOCK_PARTNER_ID,
        name: "Quán test",
        commission_rate: 0.1,
        payout_period: "week",
        open_hours: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "00:00", to: "23:59" }],
        active: true,
        menu_id: MOCK_MENU_ID,
        created_at: now,
        updated_at: now,
      },
    ],
    qrcodes: [
      {
        partner_id: MOCK_PARTNER_ID,
        token: MOCK_TOKEN,
        url: `${location.origin}/t/${MOCK_TOKEN}`,
        table_label: "Bàn 1",
        active: true,
        created_at: now,
        revoked_at: null,
      },
    ],
    adjustments: [],
  };
}

let state = fresh();

export function resetAdminMock() {
  state = fresh();
}

const newId = () => crypto.randomUUID();
const newToken = () => Math.random().toString(36).slice(2, 12).toUpperCase().padEnd(10, "X");
const view = ({ partner_id: _p, ...q }: AdminState["qrcodes"][number]): QrCode => q;

const byCategoryOrder = (a: { sort: number; name: string }, b: { sort: number; name: string }) =>
  a.sort - b.sort || a.name.localeCompare(b.name, "vi");

const productView = ({ group_id, ...p }: AdminState["products"][number]): Product => ({
  ...p,
  paired_product_id: (group_id && state.products.find((x) => x.id !== p.id && x.group_id === group_id)?.id) || null,
  menu_ids: state.menus.filter((m) => m.items.some((i) => i.product_id === p.id)).map((m) => m.id),
  category_ids: state.categories
    .filter((c) => p.category_ids.includes(c.id))
    .sort(byCategoryOrder)
    .map((c) => c.id),
});

const categoryView = (c: AdminState["categories"][number]): Category => ({
  ...c,
  product_count: state.products.filter((p) => p.category_ids.includes(c.id)).length,
});

// Kiểm như API: tên không trống, tối đa 50 ký tự, không trùng (không phân biệt hoa thường), thứ tự -10000..10000.
function checkCategory(body: CategoryInput, exceptId?: string): CategoryInput | Response {
  const name = body.name?.trim() ?? "";
  if (!name) return invalid({ name: "Không được để trống" });
  if ([...name].length > 50) return invalid({ name: "Tối đa 50 ký tự" });
  const sort = body.sort ?? 0;
  if (!Number.isInteger(sort) || sort < -10000 || sort > 10000) return invalid({ sort: "Thứ tự từ -10000 tới 10000" });
  if (state.categories.some((c) => c.id !== exceptId && c.name.toLowerCase() === name.toLowerCase())) {
    return invalid({ name: "Đã có danh mục tên này" });
  }
  return { name, sort };
}

const categoryNotFound = () => err(404, "CATEGORY_NOT_FOUND", "Không tìm thấy danh mục");

// Kiểm loại món, dung tích và danh mục như API; món nóng luôn lưu không có đá.
function checkProduct(body: ProductInput): Response | null {
  if (!body.name?.trim()) return invalid({ name: "Không được để trống" });
  if (body.temperature !== undefined && body.temperature !== "hot" && body.temperature !== "cold") {
    return invalid({ temperature: "Loại món không hợp lệ" });
  }
  const v = body.volume_ml;
  if (v !== null && v !== undefined && (!Number.isInteger(v) || v < 1 || v > 5000)) {
    return invalid({ volume_ml: "Dung tích từ 1 đến 5000 ml" });
  }
  if (body.category_ids?.some((id) => !state.categories.some((c) => c.id === id))) {
    return invalid({ category_ids: "Có danh mục không tồn tại" });
  }
  return null;
}

function productFields({ menu_ids: _m, paired_product_id: _pair, category_ids, ...body }: ProductInput) {
  const temperature = body.temperature ?? "cold";
  return {
    ...body,
    temperature,
    volume_ml: body.volume_ml ?? null,
    has_ice: body.has_ice && temperature !== "hot",
    ...(category_ids ? { category_ids: [...new Set(category_ids)] } : {}),
  };
}

// Ghép món như API: thiếu field giữ cặp; null bỏ ghép cả hai món; id ghép với món khác loại đó (bỏ cặp cũ).
// Trả lỗi 422/hàm ghi cặp; chỉ ghi sau khi mọi kiểm tra khác đã qua.
function planPair(selfId: string | null, input: ProductInput): Response | ((id: string) => void) {
  const self = selfId ? state.products.find((p) => p.id === selfId) : undefined;
  const prevGroup = self?.group_id ?? null;
  const current = prevGroup ? state.products.find((p) => p.id !== selfId && p.group_id === prevGroup) : undefined;
  const field = input.paired_product_id;
  const want = field === undefined ? (current?.id ?? null) : field;
  const temperature = input.temperature ?? "cold";
  const clear = () => {
    if (prevGroup) for (const p of state.products) if (p.group_id === prevGroup) p.group_id = null;
  };
  if (want === null) return clear;
  const pair = (msg: string) => invalid({ paired_product_id: msg });
  if (want === selfId) return pair("Không thể ghép món với chính nó");
  const other = state.products.find((p) => p.id === want);
  if (!other) return pair("Món ghép không tồn tại");
  const kept = current?.id === want;
  if (other.temperature === temperature) {
    return kept
      ? invalid({ temperature: "Món đang ghép với món khác loại; bỏ ghép trước khi đổi loại" })
      : pair("Chỉ ghép được món nóng với món lạnh");
  }
  if (!kept && other.group_id) return pair("Món này đã ghép với món khác");
  if (kept) return () => {};
  return (id) => {
    clear();
    const group = newId();
    for (const p of state.products) if (p.id === id || p.id === other.id) p.group_id = group;
  };
}

function menuDetail(m: MockMenu): MenuDetail {
  const order = (id: string) => state.products.find((p) => p.id === id);
  const items = [...m.items].sort((a, b) => {
    const pa = order(a.product_id);
    const pb = order(b.product_id);
    return (pa?.sort ?? 0) - (pb?.sort ?? 0) || (pa?.name ?? "").localeCompare(pb?.name ?? "", "vi");
  });
  const partners = state.partners.filter((p) => p.menu_id === m.id).map((p) => ({ id: p.id, name: p.name }));
  return { ...m, items, partners };
}

const nameTaken = (name: string, exceptId?: string) =>
  state.menus.some((m) => m.id !== exceptId && m.name.toLowerCase() === name.toLowerCase());

// Kiểm như API: tên không trống, không trùng (không phân biệt hoa thường), món có thật, giá 0..10.000.000; món trùng giữ dòng sau.
function checkMenu(body: MenuInput, exceptId?: string): { name: string; items: MenuItemInput[] } | Response {
  const name = body.name?.trim() ?? "";
  if (!name) return invalid({ name: "Không được để trống" });
  const items = new Map<string, number | null>();
  for (const it of body.items ?? []) {
    if (it.price !== null && (it.price < 0 || it.price > MENU_PRICE_MAX)) return invalid({ items: "Giá phải từ 0 đến 10.000.000" });
    if (!state.products.some((p) => p.id === it.product_id)) return invalid({ items: "Có món không tồn tại" });
    items.set(it.product_id, it.price);
  }
  if (nameTaken(name, exceptId)) return invalid({ name: "Đã có menu tên này" });
  return { name, items: [...items].map(([product_id, price]) => ({ product_id, price })) };
}

const menuNotFound = () => err(404, "MENU_NOT_FOUND", "Không tìm thấy menu");

// Đặt đúng tập menu chứa món; menu giữ lại giữ giá riêng.
function syncProductMenus(productId: string, menuIds: string[] | undefined): Response | null {
  if (menuIds === undefined) return null;
  if (menuIds.some((id) => !state.menus.some((m) => m.id === id))) return invalid({ menu_ids: "Có menu không tồn tại" });
  for (const m of state.menus) {
    const has = m.items.some((i) => i.product_id === productId);
    if (menuIds.includes(m.id) && !has) m.items.push({ product_id: productId, price: null });
    if (!menuIds.includes(m.id) && has) m.items = m.items.filter((i) => i.product_id !== productId);
  }
  return null;
}

function checkPartnerMenu(body: PartnerInput): Response | null {
  if (!body.menu_id) return invalid({ menu_id: "Chọn menu cho quán" });
  if (!state.menus.some((m) => m.id === body.menu_id)) return invalid({ menu_id: "Menu không tồn tại" });
  return null;
}

function weekRange(which: string): { from: string; to: string } {
  const today = todayISO();
  const iso = new Date(`${today}T00:00:00Z`).getUTCDay() || 7;
  const from = addDays(today, -(iso - 1) - (which === "previous" ? 7 : 0));
  return { from, to: addDays(from, 6) };
}

function commissionRows(url: URL): CommissionLine[] {
  const partnerId = url.searchParams.get("partner_id");
  const period = url.searchParams.get("period");
  const partners = state.partners.filter((p) => !partnerId || p.id === partnerId);
  return partners.map((p) => {
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const range = !period && from && to ? { from, to } : weekRange(period ?? "current");
    const adj = state.adjustments.filter((a) => a.partner_id === p.id);
    const adjustments_total = adj.reduce((s, a) => s + a.amount, 0);
    return {
      partner_id: p.id,
      partner_name: p.name,
      commission_rate: p.commission_rate,
      payout_period: p.payout_period,
      ...range,
      paid_count: 0,
      revenue: 0,
      failed_count: 0,
      commission: 0,
      adjustments_total,
      adjustments_count: adj.length,
      net: adjustments_total,
    };
  });
}

export const adminHandlers: HttpHandler[] = [
  http.get("/api/seller/products", () => HttpResponse.json({ products: state.products.map(productView) })),
  http.post("/api/seller/products", async ({ request }) => {
    const input = (await request.json()) as ProductInput;
    const { menu_ids } = input;
    const bad = checkProduct(input);
    if (bad) return bad;
    if (menu_ids?.some((id) => !state.menus.some((m) => m.id === id))) return invalid({ menu_ids: "Có menu không tồn tại" });
    const writePair = planPair(null, input);
    if (writePair instanceof Response) return writePair;
    const now = new Date().toISOString();
    const p = {
      id: newId(),
      available: true,
      category_ids: [],
      group_id: null,
      ...productFields(input),
      created_at: now,
      updated_at: now,
    };
    state.products.push(p);
    writePair(p.id);
    syncProductMenus(p.id, menu_ids);
    return HttpResponse.json(productView(p), { status: 201 });
  }),
  // Ảnh tải lên: dev mock không có kho ảnh nên trả về một ảnh mẫu https.
  http.post("/api/seller/products/images", async ({ request }) => {
    const file = (await request.formData()).get("file");
    if (!(file instanceof Blob) || file.size === 0) return invalid({ file: "Chọn ảnh" });
    return HttpResponse.json({ url: `https://picsum.photos/seed/${newId()}/600/600.webp` }, { status: 201 });
  }),
  http.put("/api/seller/products/:id", async ({ params, request }) => {
    const p = state.products.find((x) => x.id === params.id);
    if (!p) return err(404, "PRODUCT_NOT_FOUND", "Không tìm thấy món");
    const input = (await request.json()) as ProductInput;
    const bad = checkProduct(input);
    if (bad) return bad;
    const writePair = planPair(p.id, input);
    if (writePair instanceof Response) return writePair;
    const badMenus = syncProductMenus(p.id, input.menu_ids);
    if (badMenus) return badMenus;
    Object.assign(p, productFields(input), { updated_at: new Date().toISOString() });
    writePair(p.id);
    return HttpResponse.json(productView(p));
  }),
  http.patch("/api/seller/products/:id/availability", async ({ params, request }) => {
    const p = state.products.find((x) => x.id === params.id);
    if (!p) return err(404, "PRODUCT_NOT_FOUND", "Không tìm thấy món");
    const { available } = (await request.json()) as { available: boolean };
    Object.assign(p, { available, updated_at: new Date().toISOString() });
    return HttpResponse.json(productView(p));
  }),

  http.get("/api/seller/categories", () =>
    HttpResponse.json({ categories: [...state.categories].sort(byCategoryOrder).map(categoryView) }),
  ),
  http.post("/api/seller/categories", async ({ request }) => {
    const ok = checkCategory((await request.json()) as CategoryInput);
    if (ok instanceof Response) return ok;
    const now = new Date().toISOString();
    const c = { id: newId(), ...ok, created_at: now, updated_at: now };
    state.categories.push(c);
    return HttpResponse.json(categoryView(c), { status: 201 });
  }),
  http.put("/api/seller/categories/:id", async ({ params, request }) => {
    const c = state.categories.find((x) => x.id === params.id);
    if (!c) return categoryNotFound();
    const ok = checkCategory((await request.json()) as CategoryInput, c.id);
    if (ok instanceof Response) return ok;
    Object.assign(c, ok, { updated_at: new Date().toISOString() });
    return HttpResponse.json(categoryView(c));
  }),
  // Xoá danh mục không xoá món, chỉ bỏ món khỏi danh mục đó.
  http.delete("/api/seller/categories/:id", ({ params }) => {
    if (!state.categories.some((c) => c.id === params.id)) return categoryNotFound();
    state.categories = state.categories.filter((c) => c.id !== params.id);
    for (const p of state.products) p.category_ids = p.category_ids.filter((id) => id !== params.id);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get("/api/seller/menus", () => {
    const menus: MenuSummary[] = state.menus
      .map((m) => ({
        id: m.id,
        name: m.name,
        item_count: m.items.length,
        partner_count: state.partners.filter((p) => p.menu_id === m.id).length,
        created_at: m.created_at,
        updated_at: m.updated_at,
      }))
      .sort((a, b) => a.name.localeCompare(b.name, "vi"));
    return HttpResponse.json({ menus });
  }),
  http.get("/api/seller/menus/:id", ({ params }) => {
    const m = state.menus.find((x) => x.id === params.id);
    return m ? HttpResponse.json(menuDetail(m)) : menuNotFound();
  }),
  http.post("/api/seller/menus", async ({ request }) => {
    const ok = checkMenu((await request.json()) as MenuInput);
    if (ok instanceof Response) return ok;
    const now = new Date().toISOString();
    const m: MockMenu = { id: newId(), ...ok, created_at: now, updated_at: now };
    state.menus.push(m);
    return HttpResponse.json(menuDetail(m), { status: 201 });
  }),
  http.put("/api/seller/menus/:id", async ({ params, request }) => {
    const m = state.menus.find((x) => x.id === params.id);
    if (!m) return menuNotFound();
    const ok = checkMenu((await request.json()) as MenuInput, m.id);
    if (ok instanceof Response) return ok;
    Object.assign(m, ok, { updated_at: new Date().toISOString() });
    return HttpResponse.json(menuDetail(m));
  }),
  http.delete("/api/seller/menus/:id", ({ params }) => {
    const m = state.menus.find((x) => x.id === params.id);
    if (!m) return menuNotFound();
    if (state.partners.some((p) => p.menu_id === m.id)) {
      return err(409, "MENU_IN_USE", "Menu đang được quán dùng, đổi menu cho quán trước");
    }
    state.menus = state.menus.filter((x) => x.id !== m.id);
    return new HttpResponse(null, { status: 204 });
  }),
  http.post("/api/seller/menus/:id/duplicate", async ({ params, request }) => {
    const src = state.menus.find((x) => x.id === params.id);
    if (!src) return menuNotFound();
    const { name } = (await request.json()) as { name: string };
    const ok = checkMenu({ name, items: src.items });
    if (ok instanceof Response) return ok;
    const now = new Date().toISOString();
    const m: MockMenu = { id: newId(), ...ok, created_at: now, updated_at: now };
    state.menus.push(m);
    return HttpResponse.json(menuDetail(m), { status: 201 });
  }),

  http.get("/api/seller/partners", () => HttpResponse.json({ partners: state.partners })),
  http.get("/api/seller/partners/:id", ({ params }) => {
    const p = state.partners.find((x) => x.id === params.id);
    return p ? HttpResponse.json(p) : err(404, "PARTNER_NOT_FOUND", "Không tìm thấy quán");
  }),
  http.post("/api/seller/partners", async ({ request }) => {
    const body = (await request.json()) as PartnerInput;
    if (!body.name?.trim()) return invalid({ name: "Không được để trống" });
    const bad = checkPartnerMenu(body);
    if (bad) return bad;
    const now = new Date().toISOString();
    const p: Partner = { id: newId(), ...body, created_at: now, updated_at: now };
    state.partners.push(p);
    return HttpResponse.json(p, { status: 201 });
  }),
  http.put("/api/seller/partners/:id", async ({ params, request }) => {
    const p = state.partners.find((x) => x.id === params.id);
    if (!p) return err(404, "PARTNER_NOT_FOUND", "Không tìm thấy quán");
    const body = (await request.json()) as PartnerInput;
    if (!body.name?.trim()) return invalid({ name: "Không được để trống" });
    const bad = checkPartnerMenu(body);
    if (bad) return bad;
    Object.assign(p, body, { updated_at: new Date().toISOString() });
    return HttpResponse.json(p);
  }),

  http.get("/api/seller/partners/:id/qrcodes", ({ params }) => {
    if (!state.partners.some((p) => p.id === params.id)) return err(404, "PARTNER_NOT_FOUND", "Không tìm thấy quán");
    const list = state.qrcodes.filter((q) => q.partner_id === params.id).sort((a, b) => Number(b.active) - Number(a.active));
    return HttpResponse.json({ qrcodes: list.map(view) });
  }),
  http.post("/api/seller/partners/:id/qrcodes", async ({ params, request }) => {
    if (!state.partners.some((p) => p.id === params.id)) return err(404, "PARTNER_NOT_FOUND", "Không tìm thấy quán");
    const { table_label } = (await request.json()) as { table_label: string };
    if (!table_label?.trim()) return invalid({ table_label: "Không được để trống" });
    const token = newToken();
    const q = {
      partner_id: String(params.id),
      token,
      url: `${location.origin}/t/${token}`,
      table_label: table_label.trim(),
      active: true,
      created_at: new Date().toISOString(),
      revoked_at: null,
    };
    state.qrcodes.push(q);
    return HttpResponse.json(view(q), { status: 201 });
  }),
  http.post("/api/seller/qrcodes/:token/revoke", ({ params }) => {
    const q = state.qrcodes.find((x) => x.token === params.token);
    if (!q) return err(404, "QR_NOT_FOUND", "Không tìm thấy mã QR");
    q.active = false;
    q.revoked_at ??= new Date().toISOString();
    return HttpResponse.json(view(q));
  }),

  http.get("/api/seller/reports/commission", ({ request }) => {
    const rows = commissionRows(new URL(request.url));
    const total = rows.reduce(
      (t, r) => ({
        paid_count: t.paid_count + r.paid_count,
        revenue: t.revenue + r.revenue,
        failed_count: t.failed_count + r.failed_count,
        commission: t.commission + r.commission,
        adjustments_total: t.adjustments_total + r.adjustments_total,
        net: t.net + r.net,
      }),
      { paid_count: 0, revenue: 0, failed_count: 0, commission: 0, adjustments_total: 0, net: 0 },
    );
    return HttpResponse.json({ rows, total });
  }),
  http.get("/api/seller/reports/commission/export", ({ request }) => {
    const url = new URL(request.url);
    if (!url.searchParams.get("partner_id")) return invalid({ partner_id: "Chọn một quán để xuất báo cáo" });
    const [r] = commissionRows(url);
    if (!r) return err(404, "PARTNER_NOT_FOUND", "Không tìm thấy quán");
    const text = [
      `Hoa hồng ${r.partner_name}: ${r.from} – ${r.to}`,
      `Đơn thu tiền: ${r.paid_count}`,
      `Doanh thu: ${formatVND(r.revenue)}`,
      `Hoa hồng: ${formatVND(r.commission)}`,
      `Điều chỉnh: ${formatVND(r.adjustments_total)}`,
      `Phải trả: ${formatVND(r.net)}`,
    ].join("\n");
    return new HttpResponse(text, { headers: { "Content-Type": "text/plain; charset=utf-8" } });
  }),
  http.get("/api/seller/reports/funnel", ({ request }) => {
    const url = new URL(request.url);
    const to = url.searchParams.get("to") || todayISO();
    const from = url.searchParams.get("from") || addDays(to, -6);
    const partnerId = url.searchParams.get("partner_id");
    const rows: FunnelLine[] = [];
    for (const p of state.partners.filter((x) => !partnerId || x.id === partnerId)) {
      for (let d = from; d <= to; d = addDays(d, 1)) {
        rows.push({ partner_id: p.id, partner_name: p.name, day: d, views: 0, orders: 0, paid: 0 });
      }
    }
    return HttpResponse.json({ from, to, rows });
  }),
  http.get("/api/seller/adjustments", ({ request }) => {
    const partnerId = new URL(request.url).searchParams.get("partner_id");
    const list = state.adjustments.filter((a) => !partnerId || a.partner_id === partnerId);
    return HttpResponse.json({ adjustments: [...list].reverse() });
  }),
  http.post("/api/seller/adjustments", async ({ request }) => {
    const body = (await request.json()) as AdjustmentInput;
    const p = state.partners.find((x) => x.id === body.partner_id);
    if (!p) return err(404, "PARTNER_NOT_FOUND", "Không tìm thấy quán");
    if (!body.amount) return invalid({ amount: "Không được bằng 0" });
    if (!body.reason?.trim()) return invalid({ reason: "Không được để trống" });
    const a: Adjustment = {
      id: newId(),
      partner_id: p.id,
      partner_name: p.name,
      order_id: null,
      order_code: body.order_code?.toUpperCase() || null,
      amount: body.amount,
      reason: body.reason.trim(),
      created_by: "seller",
      created_at: new Date().toISOString(),
    };
    state.adjustments.push(a);
    return HttpResponse.json(a, { status: 201 });
  }),
];
