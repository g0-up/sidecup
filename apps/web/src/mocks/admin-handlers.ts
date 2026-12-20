import { http, HttpResponse, type HttpHandler } from "msw";
import type { Campaign, CampaignInput, CampaignStatus } from "@/features/admin-campaigns/api";
import type { Category, CategoryInput } from "@/features/admin-categories/api";
import type { MenuDiscount, MenuDiscountInput, MenuDiscountStatus } from "@/features/admin-menu-discounts/api";
import { formatVNShort } from "@/features/admin-menu-discounts/draft";
import { MENU_PRICE_MAX, type MenuDetail, type MenuInput, type MenuItemInput, type MenuSummary } from "@/features/admin-menus/api";
import type { Partner, PartnerInput, QrCode } from "@/features/admin-partners/api";
import type { Product, ProductInput, ProductKind, Variant, VariantInput } from "@/features/admin-products/api";
import type { Sale, SaleInput } from "@/features/admin-sales/api";
import type { Topping, ToppingInput } from "@/features/admin-toppings/api";
import type { VariantKey } from "@/shared/lib/product-badge";
import type {
  Adjustment,
  AdjustmentInput,
  CommissionLine,
  FunnelLine,
  SaleCommissionLine,
  SaleCommissionPartner,
} from "@/features/admin-reports/api";
import { addDays, todayISO } from "@/features/admin-reports/period";
import { formatVND } from "@/shared/lib/money";
import { db, MOCK_TOKEN, MOCK_TOPPING_ALOE, MOCK_TOPPING_PEARL, MOCK_TOPPING_POPPING, MOCK_TOPPING_WHITE_PEARL } from "./db";

// Endpoint quản trị (món, topping, menu, quán, bàn/QR, báo cáo) cho MSW. State riêng của file này; món khởi tạo từ db.products (chỉ đọc).

const err = (status: number, code: string, message: string, details?: Record<string, unknown>) =>
  HttpResponse.json({ error: { code, message, details } }, { status });

const invalid = (fields: Record<string, string>) => err(422, "VALIDATION", "Dữ liệu chưa hợp lệ", { fields });

type MockMenu = Omit<MenuDetail, "partners">;
type StoredPartner = Omit<Partner, "sale_name" | "sale_active">;

interface AdminState {
  // menu_ids của món suy ra từ menus lúc trả về, như API.
  products: Omit<Product, "menu_ids">[];
  // product_count suy ra từ category_ids của món lúc trả về.
  categories: Omit<Category, "product_count">[];
  // product_count suy ra từ topping_ids của món lúc trả về; topping đã lưu trữ bị bỏ khỏi danh sách.
  toppings: Omit<Topping, "product_count">[];
  menus: MockMenu[];
  // sale_name/sale_active suy ra từ sales lúc trả về, như API.
  partners: StoredPartner[];
  // partners của sale suy ra từ quán lúc trả về.
  sales: Omit<Sale, "partners">[];
  qrcodes: (QrCode & { partner_id: string })[];
  // status suy ra lúc trả về, như API.
  campaigns: Omit<Campaign, "status">[];
  // Đợt giảm toàn menu chưa xoá; status suy ra lúc trả về, như API.
  menuDiscounts: Omit<MenuDiscount, "status">[];
  adjustments: Adjustment[];
  // Đơn đã thu tiền cho báo cáo hoa hồng: số liệu sale chốt lúc thu tiền, không đổi khi quán đổi sale.
  paidOrders: PaidOrder[];
}

interface PaidOrder {
  code: string;
  partner_id: string;
  total: number;
  menu_discount: number; // giảm toàn menu đã trừ trong total
  paid_day: string; // YYYY-MM-DD giờ Việt Nam
  sale_id: string | null;
  sale_commission_rate: number | null;
}

export const MOCK_PARTNER_ID = "00000000-0000-4000-8000-000000000001";
export const MOCK_SALE_ID = "00000000-0000-4000-a000-000000000001";
export const MOCK_SALE_OFF_ID = "00000000-0000-4000-a000-000000000002";
export const MOCK_MENU_ID = "00000000-0000-4000-9000-000000000001";
export { MOCK_TOPPING_ALOE, MOCK_TOPPING_PEARL, MOCK_TOPPING_POPPING, MOCK_TOPPING_WHITE_PEARL };
export const MOCK_MENU_DISCOUNT_ID = "00000000-0000-4000-c000-000000000001";
export const MOCK_MENU_DISCOUNT_OFF_ID = "00000000-0000-4000-c000-000000000002";
const MOCK_PARTNER_MAY = "00000000-0000-4000-8000-000000000002";
const MOCK_PARTNER_SAN = "00000000-0000-4000-8000-000000000003";

function fresh(): AdminState {
  const now = new Date().toISOString();
  return {
    products: db.products.map((p, i) => ({
      ...p,
      kind: p.variants.some((v) => v.temperature === "none") ? "food" : "drink",
      sort: (i + 1) * 10,
      variants: p.variants.map((v) => ({ ...v })),
      // Cà phê sữa gắn sẵn hai topping (một đang tắt) để form món có cả ô đã chọn và chưa chọn.
      topping_ids: p.id === "p-cfsd" ? [MOCK_TOPPING_PEARL, MOCK_TOPPING_ALOE] : [],
    })),
    categories: db.categories.map((c) => ({ ...c, created_at: now, updated_at: now })),
    toppings: [
      toppingSeed(MOCK_TOPPING_PEARL, "Trân châu đen", 7000, 10),
      toppingSeed(MOCK_TOPPING_WHITE_PEARL, "Trân châu trắng", 7000, 20),
      { ...toppingSeed(MOCK_TOPPING_ALOE, "Nha đam", 5000, 30), active: false },
      toppingSeed(MOCK_TOPPING_POPPING, "Hạt nổ củ năng", 10000, 40),
    ],
    menus: [
      {
        id: MOCK_MENU_ID,
        name: "Menu chung",
        items: db.products.map((p) => ({ product_id: p.id, cold_price: null, hot_price: null, price: null })),
        created_at: now,
        updated_at: now,
      },
    ],
    // Đủ các trạng thái sale: hai quán cùng một sale với % khác nhau, một quán gán sale đã tắt.
    partners: [
      partnerSeed(MOCK_PARTNER_ID, "Quán test", { sale_id: MOCK_SALE_ID, sale_commission_rate: 0.05 }, now),
      partnerSeed(MOCK_PARTNER_MAY, "Quán Mây", { sale_id: MOCK_SALE_ID, sale_commission_rate: 0.04 }, now),
      partnerSeed(MOCK_PARTNER_SAN, "Sân Thượng", { sale_id: MOCK_SALE_OFF_ID, sale_commission_rate: 0.03 }, now),
    ],
    sales: [
      { id: MOCK_SALE_ID, name: "Anh Tuấn", payout_period: "month", active: true, created_at: now, updated_at: now },
      { id: MOCK_SALE_OFF_ID, name: "Chị Hạnh", payout_period: "week", active: false, created_at: now, updated_at: now },
    ],
    // Một ưu đãi đang chạy có giới hạn mỗi ngày, một ưu đãi đang tắt.
    campaigns: [
      campaignSeed("00000000-0000-4000-b000-000000000001", now, {
        name: "Mua 2 tặng 1 cà phê",
        kind: "buy_get",
        config: {
          buy: { group: { category_ids: [db.categories[1].id] }, qty: 2 },
          get: { group: { category_ids: [db.categories[1].id] }, qty: 1 },
          adjustment: { type: "free" },
          repeat: true,
        },
        limits: [{ kind: "daily", max: 50 }],
        usage: { total: 112, today: 18 },
      }),
      campaignSeed("00000000-0000-4000-b000-000000000002", now, {
        name: "Giảm 10% cả đơn",
        active: false,
        kind: "order_discount",
        config: { type: "percent", value: 10, max_amount: 20000 },
        conditions: [{ kind: "min_subtotal", amount: 50000 }],
      }),
    ],
    // Một đợt đang chạy ở Quán test và một đợt đang tắt trùng giờ với nó (bật lại thì báo trùng).
    menuDiscounts: [
      menuDiscountSeed(MOCK_MENU_DISCOUNT_ID, now, { name: "Khai trương", percent: 5, starts: -1, ends: 72 }),
      menuDiscountSeed(MOCK_MENU_DISCOUNT_OFF_ID, now, { name: "Cuối tuần", percent: 10, starts: 24, ends: 48, active: false }),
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
    // Hôm nay: Quán test từng thuộc Chị Hạnh (đơn TST-0002) trước khi chuyển sang Anh Tuấn ⇒ "Đã chuyển".
    paidOrders: [
      { ...paidSeed("MAY-1042", MOCK_PARTNER_MAY, 85_000, MOCK_SALE_ID, 0.04), menu_discount: 9_500 },
      paidSeed("MAY-1043", MOCK_PARTNER_MAY, 120_000, MOCK_SALE_ID, 0.04),
      paidSeed("TST-0001", MOCK_PARTNER_ID, 64_000, MOCK_SALE_ID, 0.05),
      paidSeed("TST-0002", MOCK_PARTNER_ID, 45_000, MOCK_SALE_OFF_ID, 0.035),
      paidSeed("SAN-0044", MOCK_PARTNER_SAN, 99_000, MOCK_SALE_OFF_ID, 0.03),
      paidSeed("SAN-0045", MOCK_PARTNER_SAN, 30_000, null, null),
    ],
  };
}

function toppingSeed(id: string, name: string, price: number, sort: number): Omit<Topping, "product_count"> {
  return { id, name, price, image_url: null, active: true, sort };
}

function paidSeed(code: string, partner_id: string, total: number, sale_id: string | null, rate: number | null): PaidOrder {
  return { code, partner_id, total, menu_discount: 0, paid_day: todayISO(), sale_id, sale_commission_rate: rate };
}

function partnerSeed(
  id: string,
  name: string,
  sale: Pick<Partner, "sale_id" | "sale_commission_rate">,
  now: string,
): StoredPartner {
  return {
    id,
    name,
    commission_rate: 0.1,
    payout_period: "week",
    open_hours: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "00:00", to: "23:59" }],
    active: true,
    menu_id: MOCK_MENU_ID,
    ...sale,
    created_at: now,
    updated_at: now,
  };
}

function campaignSeed(id: string, now: string, x: Partial<Omit<Campaign, "status">>): Omit<Campaign, "status"> {
  return {
    id,
    name: "",
    description: "",
    active: true,
    kind: "order_discount",
    config_version: 1,
    config: null,
    conditions: [],
    limits: [],
    starts_at: null,
    ends_at: null,
    schedule: [],
    partner_ids: [MOCK_PARTNER_ID, MOCK_PARTNER_MAY, MOCK_PARTNER_SAN],
    usage: { total: 0, today: 0 },
    created_at: now,
    updated_at: now,
    ...x,
  };
}

// menuDiscountSeed: starts/ends tính bằng giờ so với lúc tạo state.
function menuDiscountSeed(
  id: string,
  now: string,
  x: { name: string; percent: number; starts: number; ends: number; active?: boolean },
): Omit<MenuDiscount, "status"> {
  const at = (hours: number) => new Date(Date.parse(now) + hours * 3_600_000).toISOString();
  return {
    id,
    name: x.name,
    percent: x.percent,
    starts_at: at(x.starts),
    ends_at: at(x.ends),
    active: x.active ?? true,
    partner_ids: [MOCK_PARTNER_ID],
    created_at: now,
    updated_at: now,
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

// Thứ tự loại như API: lạnh, nóng, rồi loại "none" của đồ ăn.
const VARIANT_KEYS: VariantKey[] = ["cold", "hot", "none"];
const PRICE_FIELD = { cold: "cold_price", hot: "hot_price", none: "price" } as const;

const productView = (p: AdminState["products"][number]): Product => ({
  ...p,
  variants: VARIANT_KEYS.flatMap((t) => p.variants.filter((v) => v.temperature === t)),
  menu_ids: state.menus.filter((m) => m.items.some((i) => i.product_id === p.id)).map((m) => m.id),
  category_ids: state.categories
    .filter((c) => p.category_ids.includes(c.id))
    .sort(byCategoryOrder)
    .map((c) => c.id),
  topping_ids: state.toppings
    .filter((t) => p.topping_ids.includes(t.id))
    .sort(byCategoryOrder)
    .map((t) => t.id),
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

const toppingView = (t: AdminState["toppings"][number]): Topping => ({
  ...t,
  product_count: state.products.filter((p) => p.topping_ids.includes(t.id)).length,
});

// Kiểm như API: tên không trống, tối đa 100 ký tự (tên trùng vẫn được), giá 0..10.000.000, thứ tự -10000..10000,
// ảnh là URL https. Thiếu image_url thì bỏ ảnh.
function checkTopping(body: ToppingInput): ToppingInput | Response {
  const fields: Record<string, string> = {};
  const name = body.name?.trim() ?? "";
  if (!name) fields.name = "Không được để trống";
  else if ([...name].length > 100) fields.name = "Tối đa 100 ký tự";
  const price = body.price ?? 0;
  if (!Number.isInteger(price) || price < 0) fields.price = "Phải lớn hơn hoặc bằng 0";
  else if (price > 10_000_000) fields.price = "Phải nhỏ hơn hoặc bằng 10000000";
  const sort = body.sort ?? 0;
  if (!Number.isInteger(sort) || sort < -10000) fields.sort = "Phải lớn hơn hoặc bằng -10000";
  else if (sort > 10000) fields.sort = "Phải nhỏ hơn hoặc bằng 10000";
  const image_url = body.image_url?.trim() || null;
  if (image_url && !/^https:\/\/\S+$/i.test(image_url)) fields.image_url = "Đường dẫn ảnh phải bắt đầu bằng https://";
  return Object.keys(fields).length > 0 ? invalid(fields) : { name, price, sort, image_url };
}

const toppingNotFound = () => err(404, "TOPPING_NOT_FOUND", "Không tìm thấy topping");

// Kiểm tên, kind, danh mục và topping như API; món đã có loại thì không đổi được đồ uống/đồ ăn.
function checkProduct(body: ProductInput, existing?: AdminState["products"][number]): Response | null {
  const name = body.name?.trim() ?? "";
  if (!name) return invalid({ name: "Không được để trống" });
  if ([...name].length > 100) return invalid({ name: "Tối đa 100 ký tự" });
  if (body.kind !== undefined && body.kind !== "drink" && body.kind !== "food") {
    return invalid({ kind: "Chọn Đồ uống hoặc Đồ ăn" });
  }
  if (existing && body.kind && body.kind !== existing.kind && existing.variants.length > 0) {
    return invalid({ kind: "Bỏ hết loại trước khi đổi Đồ uống/Đồ ăn" });
  }
  if (body.category_ids?.some((id) => !state.categories.some((c) => c.id === id))) {
    return invalid({ category_ids: "Có danh mục không tồn tại" });
  }
  if (body.topping_ids?.some((id) => !state.toppings.some((t) => t.id === id))) {
    return invalid({ topping_ids: "Có topping không tồn tại" });
  }
  return null;
}

// kind: kind đã có của món khi sửa (PUT thiếu kind thì giữ nguyên); đồ ăn không có độ ngọt.
// category_ids và topping_ids: thiếu thì giữ nguyên, [] là bỏ hết.
function productFields({ menu_ids: _m, category_ids, topping_ids, ...body }: ProductInput, kind: ProductKind = "drink") {
  const k = body.kind ?? kind;
  return {
    name: body.name.trim(),
    kind: k,
    image_url: body.image_url ?? null,
    has_sweet: k === "drink" && (body.has_sweet ?? true),
    sort: body.sort ?? 0,
    ...(category_ids ? { category_ids: [...new Set(category_ids)] } : {}),
    ...(topping_ids ? { topping_ids: [...new Set(topping_ids)] } : {}),
  };
}

// Kiểm một loại như API: đồ ăn chỉ có loại "none" (không dung tích, không đá), đồ uống chỉ lạnh/nóng với dung tích
// 1..5000 (bắt buộc); giá 0..10.000.000; loại nóng không có đá.
function checkVariant(
  kind: ProductKind,
  t: VariantKey,
  body: VariantInput,
): Response | Omit<Variant, "temperature" | "available"> {
  if (kind === "food" && t !== "none") return invalid({ temperature: "Đồ ăn chỉ có một giá" });
  if (kind === "drink" && t === "none") return invalid({ temperature: "Đồ uống chỉ có loại lạnh hoặc nóng" });
  const fields: Record<string, string> = {};
  const ml = t === "none" ? null : body.volume_ml;
  if (ml !== null && (typeof ml !== "number" || !Number.isInteger(ml) || ml < 1 || ml > 5000)) {
    fields.volume_ml = "Dung tích từ 1 đến 5000 ml";
  }
  const price = body.price;
  if (typeof price !== "number" || !Number.isInteger(price) || price < 0) fields.price = "Phải lớn hơn hoặc bằng 0";
  else if (price > MENU_PRICE_MAX) fields.price = "Phải nhỏ hơn hoặc bằng 10000000";
  if (Object.keys(fields).length > 0) return invalid(fields);
  return { volume_ml: ml ?? null, price, has_ice: t === "cold" && !!body.has_ice };
}

const isVariantKey = (t: unknown): t is VariantKey => t === "cold" || t === "hot" || t === "none";
const productNotFound = () => err(404, "PRODUCT_NOT_FOUND", "Không tìm thấy món");
const variantNotFound = () => err(404, "VARIANT_NOT_FOUND", "Món chưa có loại này");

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
  const items = new Map<string, MenuItemInput>();
  const badPrice = (v: number | null | undefined) => v != null && (v < 0 || v > MENU_PRICE_MAX);
  for (const it of body.items ?? []) {
    if (badPrice(it.cold_price) || badPrice(it.hot_price) || badPrice(it.price)) {
      return invalid({ items: "Giá phải từ 0 đến 10.000.000" });
    }
    if (!state.products.some((p) => p.id === it.product_id)) return invalid({ items: "Có món không tồn tại" });
    items.set(it.product_id, {
      product_id: it.product_id,
      cold_price: it.cold_price ?? null,
      hot_price: it.hot_price ?? null,
      price: it.price ?? null,
    });
  }
  if (nameTaken(name, exceptId)) return invalid({ name: "Đã có menu tên này" });
  return { name, items: [...items.values()] };
}

const menuNotFound = () => err(404, "MENU_NOT_FOUND", "Không tìm thấy menu");

// Đặt đúng tập menu chứa món; menu giữ lại giữ giá riêng.
function syncProductMenus(productId: string, menuIds: string[] | undefined): Response | null {
  if (menuIds === undefined) return null;
  if (menuIds.some((id) => !state.menus.some((m) => m.id === id))) return invalid({ menu_ids: "Có menu không tồn tại" });
  for (const m of state.menus) {
    const has = m.items.some((i) => i.product_id === productId);
    if (menuIds.includes(m.id) && !has) {
      m.items.push({ product_id: productId, cold_price: null, hot_price: null, price: null });
    }
    if (!menuIds.includes(m.id) && has) m.items = m.items.filter((i) => i.product_id !== productId);
  }
  return null;
}

const partnerView = (p: StoredPartner): Partner => {
  const sale = state.sales.find((x) => x.id === p.sale_id);
  return { ...p, sale_name: sale?.name ?? null, sale_active: sale ? sale.active : null };
};

const saleView = (s: AdminState["sales"][number]): Sale => ({
  ...s,
  partners: state.partners
    .filter((p) => p.sale_id === s.id)
    .sort((a, b) => a.name.localeCompare(b.name, "vi"))
    .map((p) => ({ id: p.id, name: p.name, active: p.active, sale_commission_rate: p.sale_commission_rate ?? 0 })),
});

const saleNotFound = () => err(404, "SALE_NOT_FOUND", "Không tìm thấy sale");

// Kiểm như API: tên không trống, tối đa 100 ký tự, không trùng (không phân biệt hoa thường).
function checkSale(body: SaleInput, exceptId?: string): SaleInput | Response {
  const name = body.name?.trim() ?? "";
  if (!name) return invalid({ name: "Không được để trống" });
  if ([...name].length > 100) return invalid({ name: "Tên sale tối đa 100 ký tự" });
  if (body.payout_period !== "week" && body.payout_period !== "month") {
    return invalid({ payout_period: "Giá trị phải là một trong: week, month" });
  }
  if (state.sales.some((x) => x.id !== exceptId && x.name.toLowerCase() === name.toLowerCase())) {
    return invalid({ name: "Đã có sale tên này" });
  }
  return { name, payout_period: body.payout_period, active: body.active ?? true };
}

// Kiểm gán sale như API: sale và % đi cùng nhau; không gán mới sale đã tắt hay cho quán đã ngừng;
// quán đang hợp tác với sale đang hoạt động thì không ngừng hợp tác được.
function checkPartnerSale(body: PartnerInput, stored: StoredPartner | null): Response | null {
  const saleId = body.sale_id ?? null;
  const rate = body.sale_commission_rate ?? null;
  if (saleId && rate === null) return invalid({ sale_commission_rate: "Nhập % cho sale" });
  if (!saleId && rate !== null) return invalid({ sale_id: "Chọn sale" });
  if (!saleId) return null;
  const sale = state.sales.find((x) => x.id === saleId);
  if (!sale) return invalid({ sale_id: "Sale không tồn tại" });
  const newLink = saleId !== stored?.sale_id;
  if (newLink && !sale.active) return invalid({ sale_id: "Sale đã tắt, chọn sale khác" });
  if (newLink && !body.active) return invalid({ sale_id: "Quán đã ngừng hợp tác, không gán sale được. Bật lại quán trước." });
  if (stored?.active && !body.active && sale.active) {
    return invalid({ active: `Quán đang gán cho sale ${sale.name}. Tắt sale hoặc bỏ chọn sale trước khi ngừng hợp tác.` });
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

function monthRange(which: string): { from: string; to: string } {
  const [y, m] = todayISO().split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 - (which === "previous" ? 1 : 0), 1));
  const last = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0));
  return { from: first.toISOString().slice(0, 10), to: last.toISOString().slice(0, 10) };
}

// Như API: period=current|previous tính theo kỳ trả của từng quán/sale; from/to là khoảng cố định.
function reportRange(url: URL, payout: "week" | "month"): { from: string; to: string } {
  const period = url.searchParams.get("period");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");
  if (!period && from && to) return { from, to };
  return payout === "month" ? monthRange(period ?? "current") : weekRange(period ?? "current");
}

const within = (day: string, r: { from: string; to: string }) => day >= r.from && day <= r.to;
const adjDay = (a: Adjustment) => todayISO(new Date(a.created_at));
// Làm tròn nửa lên như orders.Commission.
const commissionOf = (total: number, rate: number) => Math.floor(total * rate + 0.5);

function commissionRows(url: URL): CommissionLine[] {
  const partnerId = url.searchParams.get("partner_id");
  const partners = state.partners.filter((p) => !partnerId || p.id === partnerId);
  return partners.map((p) => {
    const range = reportRange(url, p.payout_period);
    const paid = state.paidOrders.filter((o) => o.partner_id === p.id && within(o.paid_day, range));
    const commission = paid.reduce((s, o) => s + commissionOf(o.total, p.commission_rate), 0);
    const adj = state.adjustments.filter((a) => a.partner_id === p.id && within(adjDay(a), range));
    const adjustments_total = adj.reduce((s, a) => s + a.amount, 0);
    return {
      partner_id: p.id,
      partner_name: p.name,
      commission_rate: p.commission_rate,
      payout_period: p.payout_period,
      ...range,
      paid_count: paid.length,
      revenue: paid.reduce((s, o) => s + o.total, 0),
      menu_discount_total: paid.reduce((s, o) => s + o.menu_discount, 0),
      menu_discount_count: paid.filter((o) => o.menu_discount > 0).length,
      failed_count: 0,
      commission,
      adjustments_total,
      adjustments_count: adj.length,
      net: commission + adjustments_total,
    };
  });
}

// Như API: mỗi sale một dòng theo kỳ của sale; quán gồm quán có đơn chốt cho sale trong kỳ và quán đang gán.
// Sale đã tắt không có số liệu thì ẩn, trừ khi lọc đúng sale đó.
function saleCommissionRows(url: URL): SaleCommissionLine[] {
  const saleId = url.searchParams.get("sale_id");
  return state.sales
    .filter((x) => !saleId || x.id === saleId)
    .map((x) => {
      const range = reportRange(url, x.payout_period);
      const paid = state.paidOrders.filter((o) => o.sale_id === x.id && within(o.paid_day, range));
      const ids = new Set([...paid.map((o) => o.partner_id), ...state.partners.filter((p) => p.sale_id === x.id).map((p) => p.id)]);
      const partners: SaleCommissionPartner[] = state.partners
        .filter((p) => ids.has(p.id))
        .sort((a, b) => a.name.localeCompare(b.name, "vi"))
        .map((p) => {
          const own = paid.filter((o) => o.partner_id === p.id);
          const assigned = p.sale_id === x.id;
          return {
            partner_id: p.id,
            partner_name: p.name,
            current_rate: assigned ? p.sale_commission_rate : null,
            assigned,
            paid_count: own.length,
            revenue: own.reduce((s, o) => s + o.total, 0),
            commission: own.reduce((s, o) => s + commissionOf(o.total, o.sale_commission_rate ?? 0), 0),
          };
        });
      const adj = state.adjustments.filter((a) => a.sale_id === x.id && within(adjDay(a), range));
      const commission = partners.reduce((s, p) => s + p.commission, 0);
      const adjustments_total = adj.reduce((s, a) => s + a.amount, 0);
      return {
        sale_id: x.id,
        sale_name: x.name,
        payout_period: x.payout_period,
        active: x.active,
        ...range,
        paid_count: paid.length,
        revenue: paid.reduce((s, o) => s + o.total, 0),
        commission,
        adjustments_total,
        adjustments_count: adj.length,
        net: commission + adjustments_total,
        partners,
      };
    })
    .filter((r) => r.active || r.paid_count > 0 || r.adjustments_count > 0 || saleId)
    .sort((a, b) => a.sale_name.localeCompare(b.sale_name, "vi"));
}

export const MOCK_CAMPAIGN_KINDS = ["buy_get", "bundle_price", "item_discount", "order_discount"];

// campaignStatus: cùng thứ tự với API (tắt → hết hạn → sắp chạy → hết lượt → đang chạy).
function campaignStatus(c: Omit<Campaign, "status">, now = Date.now()): CampaignStatus {
  if (!c.active) return "off";
  if (c.ends_at && now >= Date.parse(c.ends_at)) return "expired";
  if (c.starts_at && now < Date.parse(c.starts_at)) return "scheduled";
  if (c.limits.some((l) => (l.kind === "daily" ? c.usage.today : c.usage.total) >= l.max)) return "exhausted";
  return "running";
}

const campaignView = (c: Omit<Campaign, "status">): Campaign => ({ ...c, status: campaignStatus(c) });
const campaignNotFound = () => err(404, "CAMPAIGN_NOT_FOUND", "Không tìm thấy ưu đãi");

// checkCampaign: kiểm tra tối thiểu như API; cấu hình từng loại để server thật kiểm tra.
function checkCampaign(b: CampaignInput): CampaignInput | Response {
  const fields: Record<string, string> = {};
  if (!b.name?.trim()) fields.name = "Không được để trống";
  if (!MOCK_CAMPAIGN_KINDS.includes(b.kind)) fields.kind = "Kiểu ưu đãi không hỗ trợ";
  if (!b.partner_ids?.length) fields.partner_ids = "Chọn ít nhất một quán";
  if (b.starts_at && b.ends_at && b.ends_at <= b.starts_at) fields.ends_at = "Phải sau ngày bắt đầu";
  return Object.keys(fields).length > 0 ? invalid(fields) : { ...b, name: b.name.trim() };
}

type StoredMenuDiscount = AdminState["menuDiscounts"][number];

// menuDiscountStatus: cùng thứ tự với API (tắt đứng trước hết hạn, rồi sắp tới, đang chạy).
function menuDiscountStatus(d: StoredMenuDiscount, now = Date.now()): MenuDiscountStatus {
  if (!d.active) return "off";
  if (now >= Date.parse(d.ends_at)) return "expired";
  if (now < Date.parse(d.starts_at)) return "scheduled";
  return "running";
}

const menuDiscountView = (d: StoredMenuDiscount): MenuDiscount => ({ ...d, status: menuDiscountStatus(d) });
const menuDiscountNotFound = () => err(404, "MENU_DISCOUNT_NOT_FOUND", "Không tìm thấy đợt giảm giá");
const MENU_DISCOUNT_RANK: Record<MenuDiscountStatus, number> = { running: 0, scheduled: 1, off: 2, expired: 3 };

// checkMenuDiscount: kiểm như service.validate và checkPartners của API, cùng thứ tự và cùng câu báo lỗi.
// Hai đợt chạm mốc (một đợt hết đúng lúc đợt kia bắt đầu) không tính là trùng; đợt đang tắt không cần kiểm trùng.
function checkMenuDiscount(b: MenuDiscountInput, selfId: string | null): MenuDiscountInput | Response {
  const name = (b.name ?? "").trim();
  if (!name) return invalid({ name: "Không được để trống" });
  if ([...name].length > 40) return invalid({ name: "Tên đợt tối đa 40 ký tự" });
  if (!Number.isInteger(b.percent) || b.percent < 1 || b.percent > 99) return invalid({ percent: "Mức giảm từ 1% đến 99%" });
  const start = b.starts_at ? Date.parse(b.starts_at) : NaN;
  const end = b.ends_at ? Date.parse(b.ends_at) : NaN;
  if (Number.isNaN(start)) return invalid({ starts_at: "Chọn thời gian bắt đầu" });
  if (Number.isNaN(end)) return invalid({ ends_at: "Chọn thời gian kết thúc" });
  if (start >= end) return invalid({ ends_at: "Thời gian kết thúc phải sau thời gian bắt đầu" });
  const partnerIds = [...new Set(b.partner_ids ?? [])];
  if (partnerIds.length === 0) return invalid({ partner_ids: "Chọn ít nhất một quán" });
  if (partnerIds.some((id) => !state.partners.some((p) => p.id === id))) return invalid({ partner_ids: "Có quán không còn tồn tại" });
  const input = { ...b, name, partner_ids: partnerIds };
  const overlap = b.active ? menuDiscountOverlap(input, selfId) : null;
  return overlap ?? input;
}

function menuDiscountOverlap(b: MenuDiscountInput, selfId: string | null): Response | null {
  const start = Date.parse(b.starts_at);
  const end = Date.parse(b.ends_at);
  for (const o of state.menuDiscounts) {
    if (o.id === selfId || !o.active || !(Date.parse(o.starts_at) < end && start < Date.parse(o.ends_at))) continue;
    const partnerId = b.partner_ids.find((id) => o.partner_ids.includes(id));
    if (!partnerId) continue;
    const partner = state.partners.find((p) => p.id === partnerId)?.name ?? "Quán";
    return invalid({
      partner_ids: `${partner} đã có đợt '${o.name}' (${formatVNShort(o.starts_at)}–${formatVNShort(o.ends_at)}) trùng thời gian`,
    });
  }
  return null;
}

export const adminHandlers: HttpHandler[] = [
  http.get("/api/seller/products", () => HttpResponse.json({ products: state.products.map(productView) })),
  http.post("/api/seller/products", async ({ request }) => {
    const input = (await request.json()) as ProductInput;
    const { menu_ids } = input;
    const bad = checkProduct(input);
    if (bad) return bad;
    if (menu_ids?.some((id) => !state.menus.some((m) => m.id === id))) return invalid({ menu_ids: "Có menu không tồn tại" });
    const p = { id: newId(), category_ids: [], topping_ids: [], variants: [], ...productFields(input) };
    state.products.push(p);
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
    if (!p) return productNotFound();
    const input = (await request.json()) as ProductInput;
    const bad = checkProduct(input, p);
    if (bad) return bad;
    const badMenus = syncProductMenus(p.id, input.menu_ids);
    if (badMenus) return badMenus;
    Object.assign(p, productFields(input, p.kind));
    return HttpResponse.json(productView(p));
  }),
  // Xoá món: món rời Bảng giá và mọi menu (API giữ dòng với archived_at, mock chỉ cần bỏ khỏi danh sách).
  http.delete("/api/seller/products/:id", ({ params }) => {
    const p = state.products.find((x) => x.id === params.id);
    if (!p) return productNotFound();
    state.products = state.products.filter((x) => x.id !== p.id);
    for (const m of state.menus) m.items = m.items.filter((i) => i.product_id !== p.id);
    return new HttpResponse(null, { status: 204 });
  }),
  // Thêm hoặc sửa một loại: 201 khi mới thêm; thiếu available thì loại mới đang bán, loại cũ giữ nguyên.
  http.put("/api/seller/products/:id/variants/:t", async ({ params, request }) => {
    const p = state.products.find((x) => x.id === params.id);
    if (!p) return productNotFound();
    const t = params.t;
    if (!isVariantKey(t)) return invalid({ temperature: "Loại món không hợp lệ" });
    const body = (await request.json()) as VariantInput;
    const ok = checkVariant(p.kind, t, body);
    if (ok instanceof Response) return ok;
    const existing = p.variants.find((v) => v.temperature === t);
    if (existing) {
      Object.assign(existing, ok, body.available === undefined ? {} : { available: body.available });
      return HttpResponse.json(productView(p));
    }
    p.variants.push({ temperature: t, ...ok, available: body.available ?? true });
    return HttpResponse.json(productView(p), { status: 201 });
  }),
  http.patch("/api/seller/products/:id/variants/:t/availability", async ({ params, request }) => {
    const p = state.products.find((x) => x.id === params.id);
    if (!p) return productNotFound();
    const v = p.variants.find((x) => x.temperature === params.t);
    if (!v) return variantNotFound();
    const { available } = (await request.json()) as { available: boolean };
    v.available = available;
    return HttpResponse.json(productView(p));
  }),
  // Bỏ loại: xoá luôn giá menu riêng của loại đó.
  http.delete("/api/seller/products/:id/variants/:t", ({ params }) => {
    const p = state.products.find((x) => x.id === params.id);
    if (!p) return productNotFound();
    const t = params.t;
    if (!isVariantKey(t) || !p.variants.some((v) => v.temperature === t)) return variantNotFound();
    p.variants = p.variants.filter((v) => v.temperature !== t);
    const field = PRICE_FIELD[t];
    for (const m of state.menus) for (const i of m.items) if (i.product_id === p.id) i[field] = null;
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

  http.get("/api/seller/toppings", () =>
    HttpResponse.json({ toppings: [...state.toppings].sort(byCategoryOrder).map(toppingView) }),
  ),
  http.post("/api/seller/toppings", async ({ request }) => {
    const ok = checkTopping((await request.json()) as ToppingInput);
    if (ok instanceof Response) return ok;
    const t = { id: newId(), ...ok, active: true };
    state.toppings.push(t);
    return HttpResponse.json(toppingView(t), { status: 201 });
  }),
  http.put("/api/seller/toppings/:id", async ({ params, request }) => {
    const t = state.toppings.find((x) => x.id === params.id);
    if (!t) return toppingNotFound();
    const ok = checkTopping((await request.json()) as ToppingInput);
    if (ok instanceof Response) return ok;
    Object.assign(t, ok);
    return HttpResponse.json(toppingView(t));
  }),
  http.patch("/api/seller/toppings/:id/active", async ({ params, request }) => {
    const t = state.toppings.find((x) => x.id === params.id);
    if (!t) return toppingNotFound();
    const { active } = (await request.json()) as { active?: boolean };
    if (typeof active !== "boolean") return invalid({ active: "Không được để trống" });
    t.active = active;
    return HttpResponse.json(toppingView(t));
  }),
  // Lưu trữ: topping rời danh sách và mọi món (API giữ dòng với archived_at, mock chỉ cần bỏ khỏi danh sách).
  http.delete("/api/seller/toppings/:id", ({ params }) => {
    if (!state.toppings.some((t) => t.id === params.id)) return toppingNotFound();
    state.toppings = state.toppings.filter((t) => t.id !== params.id);
    for (const p of state.products) p.topping_ids = p.topping_ids.filter((id) => id !== params.id);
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

  http.get("/api/seller/sales", () => {
    const sales = [...state.sales].sort((a, b) => Number(b.active) - Number(a.active) || a.name.localeCompare(b.name, "vi"));
    return HttpResponse.json({ sales: sales.map(saleView) });
  }),
  http.get("/api/seller/sales/:id", ({ params }) => {
    const x = state.sales.find((s) => s.id === params.id);
    return x ? HttpResponse.json(saleView(x)) : saleNotFound();
  }),
  http.post("/api/seller/sales", async ({ request }) => {
    const ok = checkSale((await request.json()) as SaleInput);
    if (ok instanceof Response) return ok;
    const now = new Date().toISOString();
    const x = { id: newId(), ...ok, created_at: now, updated_at: now };
    state.sales.push(x);
    return HttpResponse.json(saleView(x), { status: 201 });
  }),
  http.put("/api/seller/sales/:id", async ({ params, request }) => {
    const x = state.sales.find((s) => s.id === params.id);
    if (!x) return saleNotFound();
    const ok = checkSale((await request.json()) as SaleInput, x.id);
    if (ok instanceof Response) return ok;
    Object.assign(x, ok, { updated_at: new Date().toISOString() });
    return HttpResponse.json(saleView(x));
  }),

  http.get("/api/seller/campaign-kinds", () =>
    HttpResponse.json({ kinds: [...MOCK_CAMPAIGN_KINDS].sort().map((kind) => ({ kind, version: 1 })) }),
  ),
  http.get("/api/seller/campaigns", () => {
    const list = [...state.campaigns].sort((a, b) => b.created_at.localeCompare(a.created_at));
    return HttpResponse.json({ campaigns: list.map(campaignView) });
  }),
  http.get("/api/seller/campaigns/:id", ({ params }) => {
    const c = state.campaigns.find((x) => x.id === params.id);
    return c ? HttpResponse.json(campaignView(c)) : campaignNotFound();
  }),
  http.post("/api/seller/campaigns", async ({ request }) => {
    const ok = checkCampaign((await request.json()) as CampaignInput);
    if (ok instanceof Response) return ok;
    const c = campaignSeed(newId(), new Date().toISOString(), ok);
    state.campaigns.push(c);
    return HttpResponse.json(campaignView(c), { status: 201 });
  }),
  http.put("/api/seller/campaigns/:id", async ({ params, request }) => {
    const c = state.campaigns.find((x) => x.id === params.id);
    if (!c) return campaignNotFound();
    const ok = checkCampaign((await request.json()) as CampaignInput);
    if (ok instanceof Response) return ok;
    if (ok.kind !== c.kind) return invalid({ kind: "Không đổi được kiểu ưu đãi" });
    Object.assign(c, ok, { updated_at: new Date().toISOString() });
    return HttpResponse.json(campaignView(c));
  }),
  http.put("/api/seller/campaigns/:id/active", async ({ params, request }) => {
    const c = state.campaigns.find((x) => x.id === params.id);
    if (!c) return campaignNotFound();
    c.active = ((await request.json()) as { active: boolean }).active;
    return HttpResponse.json(campaignView(c));
  }),
  http.delete("/api/seller/campaigns/:id", ({ params }) => {
    const i = state.campaigns.findIndex((x) => x.id === params.id);
    if (i < 0) return campaignNotFound();
    state.campaigns.splice(i, 1);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get("/api/seller/menu-discounts", () => {
    const list = state.menuDiscounts
      .map(menuDiscountView)
      .sort((a, b) => MENU_DISCOUNT_RANK[a.status] - MENU_DISCOUNT_RANK[b.status] || a.starts_at.localeCompare(b.starts_at));
    return HttpResponse.json({ menu_discounts: list });
  }),
  http.get("/api/seller/menu-discounts/:id", ({ params }) => {
    const d = state.menuDiscounts.find((x) => x.id === params.id);
    return d ? HttpResponse.json(menuDiscountView(d)) : menuDiscountNotFound();
  }),
  http.post("/api/seller/menu-discounts", async ({ request }) => {
    const ok = checkMenuDiscount((await request.json()) as MenuDiscountInput, null);
    if (ok instanceof Response) return ok;
    const now = new Date().toISOString();
    const d: StoredMenuDiscount = { ...ok, id: newId(), created_at: now, updated_at: now };
    state.menuDiscounts.push(d);
    return HttpResponse.json(menuDiscountView(d), { status: 201 });
  }),
  http.put("/api/seller/menu-discounts/:id", async ({ params, request }) => {
    const d = state.menuDiscounts.find((x) => x.id === params.id);
    if (!d) return menuDiscountNotFound();
    const ok = checkMenuDiscount((await request.json()) as MenuDiscountInput, d.id);
    if (ok instanceof Response) return ok;
    Object.assign(d, ok, { updated_at: new Date().toISOString() });
    return HttpResponse.json(menuDiscountView(d));
  }),
  http.put("/api/seller/menu-discounts/:id/active", async ({ params, request }) => {
    const d = state.menuDiscounts.find((x) => x.id === params.id);
    if (!d) return menuDiscountNotFound();
    const { active } = (await request.json()) as { active?: unknown };
    if (typeof active !== "boolean") return invalid({ active: "Bắt buộc" });
    // Bật lại thì kiểm trùng như khi tạo; tắt thì không cần.
    if (active && !d.active) {
      const overlap = menuDiscountOverlap({ ...d, active }, d.id);
      if (overlap) return overlap;
    }
    Object.assign(d, { active, updated_at: new Date().toISOString() });
    return HttpResponse.json(menuDiscountView(d));
  }),
  http.delete("/api/seller/menu-discounts/:id", ({ params }) => {
    const i = state.menuDiscounts.findIndex((x) => x.id === params.id);
    if (i < 0) return menuDiscountNotFound();
    state.menuDiscounts.splice(i, 1);
    return new HttpResponse(null, { status: 204 });
  }),

  http.get("/api/seller/partners", () => HttpResponse.json({ partners: state.partners.map(partnerView) })),
  http.get("/api/seller/partners/:id", ({ params }) => {
    const p = state.partners.find((x) => x.id === params.id);
    return p ? HttpResponse.json(partnerView(p)) : err(404, "PARTNER_NOT_FOUND", "Không tìm thấy quán");
  }),
  http.post("/api/seller/partners", async ({ request }) => {
    const body = (await request.json()) as PartnerInput;
    if (!body.name?.trim()) return invalid({ name: "Không được để trống" });
    const bad = checkPartnerMenu(body) ?? checkPartnerSale(body, null);
    if (bad) return bad;
    const now = new Date().toISOString();
    const p: StoredPartner = {
      id: newId(),
      ...body,
      sale_id: body.sale_id ?? null,
      sale_commission_rate: body.sale_id ? (body.sale_commission_rate ?? null) : null,
      created_at: now,
      updated_at: now,
    };
    state.partners.push(p);
    return HttpResponse.json(partnerView(p), { status: 201 });
  }),
  http.put("/api/seller/partners/:id", async ({ params, request }) => {
    const p = state.partners.find((x) => x.id === params.id);
    if (!p) return err(404, "PARTNER_NOT_FOUND", "Không tìm thấy quán");
    const body = (await request.json()) as PartnerInput;
    if (!body.name?.trim()) return invalid({ name: "Không được để trống" });
    const bad = checkPartnerMenu(body) ?? checkPartnerSale(body, p);
    if (bad) return bad;
    Object.assign(p, body, {
      sale_id: body.sale_id ?? null,
      sale_commission_rate: body.sale_id ? (body.sale_commission_rate ?? null) : null,
      updated_at: new Date().toISOString(),
    });
    return HttpResponse.json(partnerView(p));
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
        menu_discount_total: t.menu_discount_total + r.menu_discount_total,
        menu_discount_count: t.menu_discount_count + r.menu_discount_count,
        failed_count: t.failed_count + r.failed_count,
        commission: t.commission + r.commission,
        adjustments_total: t.adjustments_total + r.adjustments_total,
        net: t.net + r.net,
      }),
      { paid_count: 0, revenue: 0, menu_discount_total: 0, menu_discount_count: 0, failed_count: 0, commission: 0, adjustments_total: 0, net: 0 },
    );
    return HttpResponse.json({ rows, total });
  }),
  http.get("/api/seller/reports/sale-commission", ({ request }) => {
    const url = new URL(request.url);
    const saleId = url.searchParams.get("sale_id");
    if (saleId && !state.sales.some((x) => x.id === saleId)) return saleNotFound();
    const rows = saleCommissionRows(url);
    const total = rows.reduce(
      (t, r) => ({
        paid_count: t.paid_count + r.paid_count,
        revenue: t.revenue + r.revenue,
        commission: t.commission + r.commission,
        adjustments_total: t.adjustments_total + r.adjustments_total,
        net: t.net + r.net,
      }),
      { paid_count: 0, revenue: 0, commission: 0, adjustments_total: 0, net: 0 },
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
      ...(r.menu_discount_total > 0 ? [`Giảm giá toàn menu: −${formatVND(r.menu_discount_total)} (${r.menu_discount_count} đơn)`] : []),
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
    const q = new URL(request.url).searchParams;
    const partnerId = q.get("partner_id");
    const saleId = q.get("sale_id");
    if (partnerId && saleId) return invalid({ partner_id: "Chọn quán hoặc sale" });
    if (q.get("period") && !partnerId && !saleId) return invalid({ partner_id: "Chọn quán hoặc sale khi lọc theo kỳ" });
    const list = state.adjustments.filter((a) => (!partnerId || a.partner_id === partnerId) && (!saleId || a.sale_id === saleId));
    return HttpResponse.json({ adjustments: [...list].reverse() });
  }),
  http.post("/api/seller/adjustments", async ({ request }) => {
    const body = (await request.json()) as AdjustmentInput;
    if (!body.reason?.trim()) return invalid({ reason: "Không được để trống" });
    if (!body.partner_id === !body.sale_id) return invalid({ partner_id: "Chọn quán hoặc sale" });
    const p = body.partner_id ? state.partners.find((x) => x.id === body.partner_id) : undefined;
    const sale = body.sale_id ? state.sales.find((x) => x.id === body.sale_id) : undefined;
    if (body.partner_id && !p) return err(404, "PARTNER_NOT_FOUND", "Không tìm thấy quán");
    if (body.sale_id && !sale) return saleNotFound();
    if (!body.amount) return invalid({ amount: "Không được bằng 0" });
    // Mã đơn của sale phải là đơn đã chốt hoa hồng cho đúng sale đó, như API.
    const code = body.order_code?.trim().toUpperCase() || null;
    const order = code ? state.paidOrders.find((o) => o.code === code) : undefined;
    if (code && sale && !order) return invalid({ order_code: "Không tìm thấy đơn với mã này" });
    if (order && p && order.partner_id !== p.id) return invalid({ order_code: "Đơn này thuộc quán khác" });
    if (order && sale && order.sale_id !== sale.id) return invalid({ order_code: "Đơn này không tính hoa hồng cho sale này" });
    const a: Adjustment = {
      id: newId(),
      partner_id: p?.id ?? null,
      partner_name: p?.name ?? null,
      sale_id: sale?.id ?? null,
      sale_name: sale?.name ?? null,
      order_id: null,
      order_code: code,
      amount: body.amount,
      reason: body.reason.trim(),
      created_by: "seller",
      created_at: new Date().toISOString(),
    };
    state.adjustments.push(a);
    return HttpResponse.json(a, { status: 201 });
  }),
];
