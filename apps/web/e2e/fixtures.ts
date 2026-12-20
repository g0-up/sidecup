import { test as base, devices, expect, type APIRequestContext, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";

export const SELLER_PASSWORD = process.env.E2E_SELLER_PASSWORD ?? "e2e-password-not-for-production";

// Khung giờ mở cả ngày để spec không phụ thuộc giờ chạy.
const ALL_DAY = [{ days: [1, 2, 3, 4, 5, 6, 7], from: "00:00", to: "23:59" }];

export interface Table {
  partnerId: string;
  partnerName: string;
  menuId: string;
  menuName: string;
  token: string;
  tea: { id: string; name: string; price: number };
  water: { id: string; name: string; price: number };
}

export type Temperature = "cold" | "hot";

export interface VariantInput {
  volume_ml: number;
  price: number;
  has_ice?: boolean;
  available?: boolean;
}

export interface OrderView {
  id: string;
  code: string;
  status: string;
  partner_id: string;
  total: number;
  items: {
    product_id: string;
    qty: number;
    unit_price: number;
    line_total: number;
    sweet: string | null;
    ice: string | null;
    temperature: Temperature | null;
    volume_ml: number | null;
    // Dòng không có topping thì API không trả trường này.
    toppings?: { id: string; name: string; price: number; qty: number }[];
  }[];
}

export function uniq(prefix: string) {
  return `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

async function ok<T>(res: Awaited<ReturnType<APIRequestContext["post"]>>): Promise<T> {
  expect(res.ok(), `${res.url()} → ${res.status()} ${await res.text()}`).toBeTruthy();
  return (await res.json()) as T;
}

// SellerApi dựng dữ liệu cho từng spec qua API người bán (không chạm DB trực tiếp):
// mỗi spec có quán, món, bàn riêng nên chạy lại nhiều lần không đụng nhau.
export class SellerApi {
  constructor(private readonly req: APIRequestContext) {}

  // Món tạo qua API không tự vào menu nào: tạo món (kèm loại lạnh) trước, rồi menu riêng gồm cả hai món, rồi quán dùng menu đó.
  async setupTable(): Promise<Table> {
    const tea = await this.createDrink(uniq("Trà đá"), { cold: { volume_ml: 500, price: 15000, has_ice: true } }, { sort: 1 });
    const water = await this.createDrink(
      uniq("Nước suối"),
      { cold: { volume_ml: 500, price: 10000, has_ice: false } },
      { sort: 2, has_sweet: false },
    );
    const menuName = uniq("Menu E2E");
    const menu = await ok<{ id: string }>(
      await this.req.post("/api/seller/menus", {
        data: { name: menuName, items: [tea, water].map((p) => ({ product_id: p.id, cold_price: null, hot_price: null })) },
      }),
    );
    const partnerName = uniq("Quán E2E");
    const partner = await ok<{ id: string }>(
      await this.req.post("/api/seller/partners", {
        data: { name: partnerName, commission_rate: 0.15, payout_period: "week", open_hours: ALL_DAY, menu_id: menu.id },
      }),
    );
    const qr = await ok<{ token: string }>(
      await this.req.post(`/api/seller/partners/${partner.id}/qrcodes`, { data: { table_label: "Bàn 9" } }),
    );
    return {
      partnerId: partner.id,
      partnerName,
      menuId: menu.id,
      menuName,
      token: qr.token,
      tea: { id: tea.id, name: tea.name, price: 15000 },
      water: { id: water.id, name: water.name, price: 10000 },
    };
  }

  // createDrink tạo món rồi thêm từng loại (lạnh/nóng) như ô ❄️/🔥 của bảng giá.
  async createDrink(
    name: string,
    variants: Partial<Record<Temperature, VariantInput>>,
    opts: { sort?: number; has_sweet?: boolean; category_ids?: string[]; menu_ids?: string[] } = {},
  ) {
    const product = await ok<{ id: string; name: string }>(
      await this.req.post("/api/seller/products", {
        data: {
          name,
          image_url: null,
          has_sweet: opts.has_sweet ?? true,
          sort: opts.sort ?? 0,
          ...(opts.category_ids ? { category_ids: opts.category_ids } : {}),
          ...(opts.menu_ids ? { menu_ids: opts.menu_ids } : {}),
        },
      }),
    );
    for (const t of ["cold", "hot"] as const) {
      const v = variants[t];
      if (v) await this.putVariant(product.id, t, v);
    }
    return product;
  }

  // createFood tạo món kiểu Đồ ăn với một giá (loại "none": không dung tích, không đá).
  async createFood(name: string, price: number, menuIds: string[]) {
    const product = await ok<{ id: string; name: string }>(
      await this.req.post("/api/seller/products", {
        data: { name, image_url: null, kind: "food", sort: 0, menu_ids: menuIds },
      }),
    );
    await ok(await this.req.put(`/api/seller/products/${product.id}/variants/none`, { data: { price } }));
    return product;
  }

  async putVariant(productId: string, temperature: Temperature, v: VariantInput) {
    await ok(
      await this.req.put(`/api/seller/products/${productId}/variants/${temperature}`, {
        data: { volume_ml: v.volume_ml, price: v.price, has_ice: v.has_ice ?? temperature === "cold", available: v.available },
      }),
    );
  }

  // Topping dùng chung toàn hệ thống (không theo quán): spec đặt tên bằng uniq() và lưu trữ khi xong,
  // để lượt chạy sau và engine sau không thấy topping của lượt trước.
  // `sort` quyết định thứ tự topping trong bảng chọn và trong dòng đơn (trùng sort thì theo tên).
  async createTopping(name: string, price: number, sort = 0) {
    const t = await ok<{ id: string }>(await this.req.post("/api/seller/toppings", { data: { name, price, image_url: null, sort } }));
    return t.id;
  }

  async toppings() {
    return (await ok<{ toppings: { id: string; name: string; active: boolean }[] }>(await this.req.get("/api/seller/toppings"))).toppings;
  }

  async setToppingActive(id: string, active: boolean) {
    await ok(await this.req.patch(`/api/seller/toppings/${id}/active`, { data: { active } }));
  }

  // Trả nguyên response, không kiểm kết quả: spec gọi lúc dọn sau test, kể cả khi test đã đỏ giữa chừng.
  async archiveTopping(id: string) {
    return this.req.delete(`/api/seller/toppings/${id}`);
  }

  // linkToppings gắn đúng tập topping này vào món. PUT món thay cả tên, ảnh, độ ngọt, thứ tự nên đọc món hiện tại
  // rồi gửi lại nguyên các trường đó; menu và danh mục không gửi thì API giữ nguyên.
  async linkToppings(productId: string, toppingIds: string[]) {
    const { products } = await ok<{
      products: { id: string; name: string; kind: string; image_url: string | null; has_sweet: boolean; sort: number }[];
    }>(await this.req.get("/api/seller/products"));
    const p = products.find((x) => x.id === productId);
    if (!p) throw new Error(`không thấy món ${productId}`);
    await ok(
      await this.req.put(`/api/seller/products/${productId}`, {
        data: { name: p.name, kind: p.kind, image_url: p.image_url, has_sweet: p.has_sweet, sort: p.sort, topping_ids: toppingIds },
      }),
    );
  }

  async deleteMenu(id: string) {
    return this.req.delete(`/api/seller/menus/${id}`);
  }

  async bank(): Promise<{ bin: string; account: string; name: string }> {
    const st = await ok<{ bank_bin: string; bank_account: string; bank_account_name: string }>(await this.req.get("/api/seller/settings"));
    return { bin: st.bank_bin, account: st.bank_account, name: st.bank_account_name };
  }

  // setBank cài tài khoản nhận chuyển khoản; chuỗi rỗng là gỡ, khách chỉ còn trả khi nhận.
  async setBank(bin: string, account: string, name = "") {
    await ok(await this.req.put("/api/seller/settings", { data: { bank_bin: bin, bank_account: account, bank_account_name: name } }));
  }

  async setAccepting(accepting: boolean) {
    await ok(await this.req.put("/api/seller/settings", { data: { accepting_orders: accepting } }));
  }

  async setVariantAvailable(productId: string, temperature: Temperature | "none", available: boolean) {
    await ok(
      await this.req.patch(`/api/seller/products/${productId}/variants/${temperature}/availability`, { data: { available } }),
    );
  }

  async revoke(token: string) {
    await ok(await this.req.post(`/api/seller/qrcodes/${token}/revoke`));
  }

  // Danh mục là toàn cục: spec tạo bằng tên riêng và xoá khi xong để lần chạy sau không vướng tên trùng.
  async deleteCategory(id: string) {
    return this.req.delete(`/api/seller/categories/${id}`);
  }

  async categoryId(name: string) {
    const { categories } = await ok<{ categories: { id: string; name: string }[] }>(await this.req.get("/api/seller/categories"));
    const c = categories.find((x) => x.name === name);
    if (!c) throw new Error(`không thấy danh mục ${name}`);
    return c.id;
  }

  async ordersOf(partnerId: string) {
    const all = await ok<{ orders: OrderView[] }>(
      await this.req.get("/api/seller/orders"),
    );
    return all.orders.filter((o) => o.partner_id === partnerId);
  }

  async transition(id: string, from: string, to: string, extra: Record<string, string> = {}) {
    return ok(await this.req.post(`/api/seller/orders/${id}/transition`, { data: { to, expected_from: from, ...extra } }));
  }

  async createSale(name: string, payoutPeriod: "week" | "month" = "month") {
    return ok<{ id: string; name: string }>(await this.req.post("/api/seller/sales", { data: { name, payout_period: payoutPeriod } }));
  }

  async setSaleActive(id: string, active: boolean) {
    const sale = await ok<{ name: string; payout_period: string }>(await this.req.get(`/api/seller/sales/${id}`));
    await ok(await this.req.put(`/api/seller/sales/${id}`, { data: { name: sale.name, payout_period: sale.payout_period, active } }));
  }

  async saleByName(name: string) {
    const { sales } = await ok<{ sales: { id: string; name: string; active: boolean }[] }>(await this.req.get("/api/seller/sales"));
    const sale = sales.find((x) => x.name === name);
    if (!sale) throw new Error(`không thấy sale ${name}`);
    return sale;
  }

  // assignSale gán sale cho quán: PUT quán thay toàn bộ nên đọc quán hiện tại rồi chỉ đổi hai trường sale.
  async assignSale(partnerId: string, saleId: string | null, rate: number | null) {
    const p = await ok<Record<string, unknown>>(await this.req.get(`/api/seller/partners/${partnerId}`));
    const body = {
      name: p.name,
      commission_rate: p.commission_rate,
      payout_period: p.payout_period,
      open_hours: p.open_hours,
      active: p.active,
      menu_id: p.menu_id,
      sale_id: saleId,
      sale_commission_rate: rate,
    };
    return ok(await this.req.put(`/api/seller/partners/${partnerId}`, { data: body }));
  }

  async saleCommission(saleId: string) {
    return ok<{
      rows: {
        paid_count: number;
        revenue: number;
        commission: number;
        adjustments_total: number;
        net: number;
        partners: { partner_id: string; paid_count: number; commission: number; assigned: boolean }[];
      }[];
    }>(await this.req.get(`/api/seller/reports/sale-commission?sale_id=${saleId}&period=current`));
  }

  // createPercentCampaign: ưu đãi giảm % cả đơn, đang chạy, chỉ gán cho một quán.
  async createPercentCampaign(name: string, percent: number, partnerId: string) {
    const now = Date.now();
    return ok<{ id: string }>(
      await this.req.post("/api/seller/campaigns", {
        data: {
          name,
          description: "",
          active: true,
          kind: "order_discount",
          config: { type: "percent", value: percent },
          conditions: [],
          limits: [],
          starts_at: new Date(now - 60_000).toISOString(),
          ends_at: new Date(now + 86_400_000).toISOString(),
          schedule: [],
          partner_ids: [partnerId],
        },
      }),
    );
  }

  // Trả nguyên response: spec gọi lúc dọn sau test, kể cả khi test đã đỏ giữa chừng.
  async deleteCampaign(id: string) {
    return this.req.delete(`/api/seller/campaigns/${id}`);
  }

  async menuDiscounts() {
    return (await ok<{ menu_discounts: { id: string; name: string }[] }>(await this.req.get("/api/seller/menu-discounts"))).menu_discounts;
  }

  async deleteMenuDiscount(id: string) {
    return this.req.delete(`/api/seller/menu-discounts/${id}`);
  }

  async commission(partnerId: string) {
    return ok<{ rows: { paid_count: number; revenue: number; commission: number }[] }>(
      await this.req.get(`/api/seller/reports/commission?partner_id=${partnerId}&period=current`),
    );
  }
}

type Fixtures = {
  sellerContext: BrowserContext;
  sellerPage: Page;
  seller: SellerApi;
  customerContext: BrowserContext;
  customerPage: Page;
  table: Table;
};

export const test = base.extend<Fixtures>({
  sellerContext: async ({ browser, baseURL }, use) => {
    // Cookie phiên từ global-setup (đăng nhập một lần cho cả bộ).
    const ctx = await browser.newContext({
      baseURL,
      viewport: { width: 1280, height: 860 },
      locale: "vi-VN",
      storageState: "e2e/.auth/seller.json",
    });
    await use(ctx);
    await ctx.close();
  },
  sellerPage: async ({ sellerContext }, use) => {
    await use(await sellerContext.newPage());
  },
  seller: async ({ sellerContext }, use) => {
    const api = new SellerApi(sellerContext.request);
    await api.setAccepting(true);
    await use(api);
  },
  // Khách trên điện thoại (khung iPhone 13), engine theo project đang chạy.
  customerContext: async ({ browser, baseURL, browserName }, use) => {
    const { viewport, deviceScaleFactor, hasTouch, userAgent } = devices["iPhone 13"];
    const ctx = await browser.newContext({
      baseURL,
      viewport,
      deviceScaleFactor,
      hasTouch,
      isMobile: browserName === "chromium",
      userAgent,
      locale: "vi-VN",
    });
    await use(ctx);
    await ctx.close();
  },
  customerPage: async ({ customerContext }, use) => {
    await use(await customerContext.newPage());
  },
  table: async ({ seller }, use) => {
    await use(await seller.setupTable());
  },
});

export { expect };

// sql chạy một câu lệnh lên DB của stack E2E: qua psql với E2E_DATABASE_URL, hoặc psql trong container postgres.
// Chỉ dùng để dựng tình huống thời gian (đơn đã chờ 70 giây) mà không thêm endpoint test-only vào API.
export function sql(statement: string) {
  const url = process.env.E2E_DATABASE_URL;
  if (url) {
    execFileSync("psql", [url, "-v", "ON_ERROR_STOP=1", "-qc", statement], { stdio: "pipe" });
    return;
  }
  execFileSync(
    "docker",
    ["compose", "-f", "../../infra/docker-compose.yml", "exec", "-T", "postgres", "psql", "-U", "sidecup", "-d", "sidecup", "-v", "ON_ERROR_STOP=1", "-qc", statement],
    { stdio: "pipe" },
  );
}

// ageOrder lùi created_at để đơn `sent` trông như đã chờ `seconds` giây.
export function ageOrder(id: string, seconds: number) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new Error(`id đơn không hợp lệ: ${id}`);
  sql(`UPDATE orders SET created_at = now() - interval '${seconds} seconds' WHERE id = '${id}' AND status = 'sent'`);
}

// addToCart thêm một món với lựa chọn mặc định: bấm + trên dòng loại của món (mặc định Lạnh; đồ ăn là "none",
// nút không ghi loại). Món nằm ở nhiều mục danh mục thì có nhiều nút: bấm nút đầu. Món có độ ngọt, đá hoặc
// topping thì bảng chọn mở ra: bấm "Thêm vào giỏ" để giữ mức tích sẵn; món không có gì để chọn vào giỏ ngay.
export async function addToCart(page: Page, productName: string, temperature: Temperature | "none" = "cold") {
  const word = { cold: " lạnh", hot: " nóng", none: "" }[temperature];
  const plus = page.getByRole("button", { name: `Thêm 1 ${productName}${word}`, exact: true }).first();
  await expect(plus).toBeVisible();
  const added = page.getByRole("button", { name: new RegExp(`^Xem giỏ · ${(await cartCount(page)) + 1} món`) });
  const sheet = optionsSheet(page, productName);
  await plus.click();
  await expect(added.or(sheet)).toBeVisible();
  if (await sheet.isVisible()) {
    await sheet.getByRole("button", { name: /^Thêm vào giỏ/ }).click();
    await expect(sheet).toBeHidden();
  }
  await expect(added).toBeVisible();
}

// optionsSheet: bảng chọn độ ngọt, đá, topping mở ra khi bấm + ở món có gì để chọn; tên bảng bắt đầu bằng tên món.
export function optionsSheet(page: Page, productName: string) {
  return page.getByRole("dialog", { name: productName });
}

// tick: tích một ô độ ngọt hoặc đá trong bảng chọn. Ô radio gốc bị ẩn khỏi mắt, khách bấm vào nhãn của nó.
export async function tick(sheet: Locator, label: string) {
  await sheet.getByText(label, { exact: true }).click();
  await expect(sheet.getByRole("radio", { name: label, exact: true })).toBeChecked();
}

// addWithToppings: bấm + ở món có topping → bấm + từng topping đủ số phần → "Thêm vào giỏ", giữ độ ngọt và đá
// tích sẵn.
export async function addWithToppings(
  page: Page,
  productName: string,
  picks: [topping: string, qty: number][],
  temperature: Temperature | "none" = "cold",
) {
  const word = { cold: " lạnh", hot: " nóng", none: "" }[temperature];
  const before = await cartCount(page);
  await page.getByRole("button", { name: `Thêm 1 ${productName}${word}`, exact: true }).first().click();
  const sheet = optionsSheet(page, productName);
  await expect(sheet).toBeVisible();
  for (const [topping, qty] of picks) {
    const plus = sheet.getByRole("button", { name: `Thêm 1 ${topping}`, exact: true });
    for (let i = 0; i < qty; i++) await plus.click();
  }
  await sheet.getByRole("button", { name: /^Thêm vào giỏ/ }).click();
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: new RegExp(`^Xem giỏ · ${before + 1} món`) })).toBeVisible();
}

export async function cartCount(page: Page) {
  const bar = page.getByRole("button", { name: /^Xem giỏ · \d+ món/ });
  if (!(await bar.isVisible())) return 0;
  return Number((await bar.textContent())?.match(/(\d+) món/)?.[1] ?? 0);
}

// card: thẻ món trên trang khách (mỗi loại một dòng giá với nút +/−).
export function card(page: Page, productName: string) {
  return page.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3, name: productName, exact: true }) });
}

// placeOrder đi đúng luồng của khách: chọn món → giỏ → SĐT → Đặt nước → trang đơn.
export async function openCartAndFillPhone(page: Page, phone = "0901234567") {
  await page.getByRole("button", { name: /Xem giỏ/ }).click();
  const sheet = page.getByRole("dialog", { name: "Giỏ của bạn" });
  await sheet.getByLabel("Số điện thoại").fill(phone);
  return sheet;
}

export async function placeOrder(page: Page, table: Table, who: { name?: string; address?: string } = {}): Promise<string> {
  await page.goto(`/t/${table.token}`);
  await addToCart(page, table.tea.name);
  const sheet = await openCartAndFillPhone(page);
  if (who.name) await sheet.getByLabel(/^Tên/).fill(who.name);
  if (who.address) await sheet.getByLabel(/^Địa chỉ/).fill(who.address);
  await sheet.getByRole("button", { name: "Đặt nước" }).click();
  await page.waitForURL(/\/o\/[0-9a-f-]{36}$/);
  return page.url().split("/o/")[1];
}

// acceptOrder: bấm "Nhận đơn" trên thẻ rồi xác nhận số phút hẹn khách trong hộp thoại.
// Không truyền `minutes` thì giữ số phút điền sẵn theo cài đặt chung.
export async function acceptOrder(sellerPage: Page, card: Locator, minutes?: number) {
  await card.getByRole("button", { name: "Nhận đơn" }).click();
  const dialog = sellerPage.getByRole("dialog", { name: /^Nhận đơn/ });
  const input = dialog.getByRole("spinbutton", { name: "Số phút" });
  await expect(input).not.toHaveValue("");
  if (minutes !== undefined) await input.fill(String(minutes));
  await dialog.getByRole("button", { name: "Nhận đơn" }).click();
  await expect(dialog).toBeHidden();
}
