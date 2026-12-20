// Dữ liệu giả trong bộ nhớ cho MSW (dev khi chưa chạy API, và test). Hình dạng khớp hợp đồng API.
import type {
  CampaignSummary,
  Menu,
  MenuCategory,
  MenuDiscount,
  MenuProduct,
  MenuTopping,
  MenuVariant,
} from "@/features/customer-menu/api";
import type { SellerOrder } from "@/shared/api/orders";
import type { Settings } from "@/shared/api/settings";
import type { ZaloLinkState, ZaloStatus } from "@/shared/api/zalo";

export const MOCK_TOKEN = "DEVTEST001";

// Ưu đãi giả: giảm `percent` % tiền món (giá món × số lượng) trên từng dòng; tiền topping không giảm, như API.
export interface MockCampaign extends CampaignSummary {
  percent: number;
}

export interface MockDb {
  // topping_ids của món là các topping người bán đã gắn; menu khách chỉ trả những cái còn trong `toppings`.
  products: MenuProduct[];
  // Topping đang bật, theo thứ tự hiện cho khách. Test giả "quán vừa tắt topping" bằng cách bỏ nó khỏi đây.
  toppings: MenuTopping[];
  // Ưu đãi đang chạy; mặc định không có, test cần báo giá có ưu đãi thì thêm vào.
  campaigns: MockCampaign[];
  // Đợt giảm toàn menu đang chạy; mặc định không có. price_changes_at của menu là ends_at của đợt.
  menuDiscount: MenuDiscount | null;
  // Danh mục toàn cục theo thứ tự người bán đặt (sort tăng dần).
  categories: (MenuCategory & { sort: number })[];
  orders: SellerOrder[];
  settings: Settings;
  revokedTokens: Set<string>;
  idempotency: Map<string, string>;
  zalo: ZaloStatus;
  zaloLinks: Map<string, ZaloLinkState>;
}

export const CAT_HOT_PICK = "c-banchay";
export const CAT_COFFEE = "c-caphe";
export const CAT_TEA = "c-tra";
export const CAT_FOOD = "c-doan";

export const MOCK_TOPPING_PEARL = "00000000-0000-4000-c000-000000000001";
export const MOCK_TOPPING_WHITE_PEARL = "00000000-0000-4000-c000-000000000002";
export const MOCK_TOPPING_ALOE = "00000000-0000-4000-c000-000000000003";
export const MOCK_TOPPING_POPPING = "00000000-0000-4000-c000-000000000004";

const drink: Omit<MenuProduct, "id" | "name" | "variants"> = {
  image_url: null,
  has_sweet: true,
  category_ids: [],
  topping_ids: [],
};

// Một loại của món; mặc định ly lạnh 500 ml có đá, đang bán.
const cold = (price: number, extra: Partial<MenuVariant> = {}): MenuVariant => ({
  temperature: "cold",
  volume_ml: 500,
  price,
  available: true,
  has_ice: true,
  ...extra,
});
const hot = (price: number, extra: Partial<MenuVariant> = {}): MenuVariant => ({
  temperature: "hot",
  volume_ml: 360,
  price,
  available: true,
  has_ice: false,
  ...extra,
});

function fresh(): MockDb {
  return {
    // Danh mục món của người bán; giá loại là giá ở Bảng giá (menu chung không đặt giá riêng).
    products: [
      { ...drink, id: "p-cfsd", name: "Cà phê sữa", variants: [cold(25000), hot(22000)], category_ids: [CAT_HOT_PICK, CAT_COFFEE] },
      { ...drink, id: "p-bacxiu", name: "Bạc xỉu", variants: [cold(29000)], category_ids: [CAT_COFFEE] },
      // Không danh mục: khách thấy trong nhóm "Khác".
      // Món duy nhất gắn topping: bảng chọn của món này có thêm phần topping.
      {
        ...drink,
        id: "p-cacao",
        name: "Cacao bạc hà",
        variants: [cold(35000), hot(30000)],
        topping_ids: [MOCK_TOPPING_PEARL, MOCK_TOPPING_WHITE_PEARL, MOCK_TOPPING_ALOE, MOCK_TOPPING_POPPING],
      },
      // Dữ liệu cũ chưa ghi dung tích, không có đá.
      { ...drink, id: "p-nuoc", name: "Nước suối", has_sweet: false, variants: [cold(10000, { volume_ml: null, has_ice: false })] },
      { ...drink, id: "p-tradao", name: "Trà đào cam sả", variants: [cold(35000, { available: false })], category_ids: [CAT_TEA] },
      // Đồ ăn: một loại "none", chỉ có giá; không độ ngọt, không đá.
      {
        ...drink,
        id: "p-banhmi",
        name: "Bánh mì",
        has_sweet: false,
        variants: [{ temperature: "none", volume_ml: null, price: 30000, available: true, has_ice: false }],
        category_ids: [CAT_FOOD],
      },
    ],
    toppings: [
      { id: MOCK_TOPPING_PEARL, name: "Trân châu đen", price: 7000, image_url: null },
      { id: MOCK_TOPPING_WHITE_PEARL, name: "Trân châu trắng", price: 7000, image_url: null },
      { id: MOCK_TOPPING_ALOE, name: "Nha đam", price: 5000, image_url: null },
      { id: MOCK_TOPPING_POPPING, name: "Hạt nổ củ năng", price: 10000, image_url: null },
    ],
    campaigns: [],
    menuDiscount: null,
    categories: [
      { id: CAT_HOT_PICK, name: "Bán chạy", sort: 0 },
      { id: CAT_COFFEE, name: "Cà phê", sort: 1 },
      { id: CAT_TEA, name: "Trà", sort: 2 },
      { id: CAT_FOOD, name: "Đồ ăn", sort: 3 },
    ],
    orders: [],
    settings: {
      accepting_orders: true,
      eta_minutes: 7,
      bank_bin: "970415",
      bank_account: "0123456789",
      bank_account_name: "NGUYEN VAN A",
      updated_at: new Date().toISOString(),
    },
    revokedTokens: new Set(),
    idempotency: new Map(),
    zalo: { configured: true, linked: false, status: "", display_name: "", linked_at: null },
    zaloLinks: new Map(),
  };
}

export let db: MockDb = fresh();

export function resetMockDb() {
  db = fresh();
}

// choosableToppings: topping khách chọn được cho món (đã gắn và đang bật), theo thứ tự hiện.
export function choosableToppings(p: MenuProduct): MenuTopping[] {
  return db.toppings.filter((t) => p.topping_ids.includes(t.id));
}

// Như SoldPrice của API: giảm percent%, làm tròn lên bội số 500đ, không vượt giá gốc.
export function soldPrice(list: number, percent: number): number {
  return Math.min(Math.ceil((list * (100 - percent)) / 50000) * 500, list);
}

// pricedVariant: giá loại món theo đợt giảm đang chạy; list_price chỉ có khi giá thật sự đổi, như API.
export function pricedVariant(v: MenuVariant): MenuVariant {
  const md = db.menuDiscount;
  if (!md) return v;
  const sold = soldPrice(v.price, md.percent);
  return sold === v.price ? v : { ...v, price: sold, list_price: v.price };
}

export function mockMenu(clientId: string): Menu {
  const today = new Date().toDateString();
  // Như API: món chỉ kèm mã topping đang bật, và menu chỉ trả topping của ít nhất một món.
  const products = db.products.map((p) => ({
    ...p,
    topping_ids: choosableToppings(p).map((t) => t.id),
    variants: p.variants.map(pricedVariant),
  }));
  const used = new Set(products.flatMap((p) => p.topping_ids));
  return {
    partner: { name: "Quán test" },
    table_label: "Bàn 1",
    eta_minutes: db.settings.eta_minutes,
    ordering: db.settings.accepting_orders
      ? { enabled: true, reason: null, hours_today: ["00:00–23:59"] }
      : { enabled: false, reason: "paused", hours_today: ["00:00–23:59"] },
    products,
    categories: menuCategories(db.products),
    toppings: db.toppings.filter((t) => used.has(t.id)),
    campaigns: db.campaigns.map(({ id, name, description }) => ({ id, name, description })),
    menu_discount: db.menuDiscount,
    price_changes_at: db.menuDiscount?.ends_at ?? null,
    my_orders: db.orders
      .filter((o) => (o as SellerOrder & { client_id?: string }).client_id === clientId && new Date(o.created_at).toDateString() === today)
      .slice(-5)
      .reverse()
      .map((o) => ({ id: o.id, code: o.code, status: o.status })),
    server_time: new Date().toISOString(),
  };
}

// menuCategories: như API, chỉ trả danh mục có món trong menu, theo thứ tự danh mục.
export function menuCategories(products: MenuProduct[]): MenuCategory[] {
  const used = new Set(products.flatMap((p) => p.category_ids));
  return db.categories.filter((c) => used.has(c.id)).map(({ id, name }) => ({ id, name }));
}

// vietqrView: như API, khách và người bán nhận cùng một mã cho một đơn.
export function vietqrView(o: SellerOrder) {
  return {
    payload: "00020101021238540010A00000072701240006970415011001234567890208QRIBFTTA53037045405" + o.total + "5802VN6304ABCD",
    amount: o.total,
    purpose: o.code,
    bank_bin: db.settings.bank_bin,
    bank_account: db.settings.bank_account,
    bank_account_name: db.settings.bank_account_name,
  };
}
