import type { Locator, Page } from "@playwright/test";
import { addToCart, addWithToppings, expect, openCartAndFillPhone, optionsSheet, test, tick, uniq } from "./fixtures";

// Trà đá của fixture giá 15.000đ; topping A 7.000đ, topping B 5.000đ.
// A có `sort` nhỏ hơn B nên bảng chọn và dòng đơn luôn ghi A trước B.
const PRICE_A = 7000;
const PRICE_B = 5000;

// Bảng topping dùng chung toàn hệ thống và Chromium, WebKit chạy nối tiếp trên cùng một DB:
// mỗi tên topping là duy nhất, và test nào tạo thì lưu trữ lại sau khi chạy, kể cả khi đỏ giữa chừng.
let created: string[] = [];
function toppingName(prefix: string) {
  const name = uniq(prefix);
  created.push(name);
  return name;
}

test.afterEach(async ({ seller }) => {
  const names = created;
  created = [];
  if (names.length === 0) return;
  for (const t of await seller.toppings()) {
    if (names.includes(t.name)) await seller.archiveTopping(t.id);
  }
});

// Menu.updated tới trang khách qua WebSocket (≤ 2s); polling dự phòng 15s vẫn nằm trong thời gian chờ này.
const LIVE = { timeout: 20_000 };

const cartSheet = (page: Page) => page.getByRole("dialog", { name: "Giỏ của bạn" });
// Dòng giỏ theo đúng câu topping của nó ("A ×2 + B" và "A ×2 + B ×2" là hai câu khác nhau).
const cartLine = (page: Page, toppings: string) =>
  cartSheet(page).getByRole("listitem").filter({ has: page.getByText(toppings, { exact: true }) });
const cartTotal = (page: Page) => cartSheet(page).getByText("Tổng").locator("xpath=following-sibling::*[1]");
const plusOf = (page: Page, productName: string) =>
  page.getByRole("button", { name: `Thêm 1 ${productName} lạnh`, exact: true }).first();

async function createToppingInUI(page: Page, name: string, price: number, sort: number) {
  await page.getByRole("button", { name: "Thêm topping" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Thêm topping" });
  await dialog.getByLabel("Tên topping").fill(name);
  await dialog.getByLabel("Giá (đồng)").fill(String(price));
  await dialog.getByLabel("Thứ tự").fill(String(sort));
  await dialog.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(toppingRow(page, name)).toBeVisible();
}

const toppingRow = (page: Page, name: string) =>
  page.getByRole("list", { name: "Danh sách topping" }).getByRole("listitem").filter({ hasText: name });

async function openProductForm(page: Page, productName: string): Promise<Locator> {
  await page.goto("/seller/products");
  await page.getByRole("button", { name: `Chi tiết ${productName}`, exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Chi tiết món" });
  await expect(dialog).toBeVisible();
  return dialog;
}

test("topping: người bán tạo và gắn qua giao diện, khách chọn, đơn khớp ở khách và người bán, lưu trữ không đổi đơn cũ", async ({
  sellerPage,
  customerPage,
  seller,
  table,
}) => {
  const a = toppingName("Trân châu đen");
  const b = toppingName("Nha đam");
  const tea = table.tea.name;

  // Khách mở menu trước khi món có topping.
  await customerPage.goto(`/t/${table.token}`);
  await expect(plusOf(customerPage, tea)).toBeVisible();

  // 1. Người bán tạo hai topping ở trang Topping rồi gắn cả hai trong form của món trà.
  await sellerPage.goto("/seller/toppings");
  await createToppingInUI(sellerPage, a, PRICE_A, 1);
  await createToppingInUI(sellerPage, b, PRICE_B, 2);
  await expect(toppingRow(sellerPage, a)).toContainText("7.000đ · Gắn với 0 món");

  const form = await openProductForm(sellerPage, tea);
  await form.getByLabel(`${a} · 7.000đ`, { exact: true }).check();
  await form.getByLabel(`${b} · 5.000đ`, { exact: true }).check();
  await form.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(form).toBeHidden();

  // 2. Trang khách đang mở nhận topping mà không tải lại: bảng chọn của trà mở ra với độ ngọt và đá, và topping
  // hiện ngay trong bảng đang mở khi menu mới tới.
  const picker = optionsSheet(customerPage, tea);
  await plusOf(customerPage, tea).click();
  await expect(picker).toBeVisible();
  const plusA = picker.getByRole("button", { name: `Thêm 1 ${a}`, exact: true });
  await expect(plusA).toBeVisible(LIVE);

  // 3. Độ ngọt và đá tích sẵn mức mặc định; tích Ít ngọt và Không đá. Chọn A ×2 và B ×1: nút thêm ghi giá một
  // món 15.000 + 14.000 + 5.000 (độ ngọt và đá không đổi giá).
  await expect(picker.getByText("Chọn độ ngọt, đá, topping cho 1 món.")).toBeVisible();
  await expect(picker.getByRole("radio", { name: "Vừa", exact: true })).toBeChecked();
  await expect(picker.getByRole("radio", { name: "Đá bình thường", exact: true })).toBeChecked();
  await tick(picker, "Ít ngọt");
  await tick(picker, "Không đá");
  await expect(picker.getByRole("radio", { name: "Vừa", exact: true })).not.toBeChecked();
  await plusA.click();
  await plusA.click();
  await picker.getByRole("button", { name: `Thêm 1 ${b}`, exact: true }).click();
  await expect(picker.getByRole("button", { name: /^Thêm vào giỏ/ })).toHaveText("Thêm vào giỏ · 34.000đ");
  await picker.getByRole("button", { name: /^Thêm vào giỏ/ }).click();
  await expect(picker).toBeHidden();

  // 4. Tăng dòng lên 2 món: câu topping thêm "mỗi món:", tổng (15.000 + 19.000) × 2.
  const sheet = await openCartAndFillPhone(customerPage);
  await cartLine(customerPage, `${a} ×2 + ${b}`).getByRole("button", { name: "Thêm một món" }).click();
  const perItem = `mỗi món: ${a} ×2 + ${b}`;
  await expect(cartLine(customerPage, perItem)).toContainText("68.000đ");
  await expect(cartTotal(customerPage)).toHaveText("68.000đ");

  // 5. Đặt đơn: trang đơn của khách hiện cùng câu topping và cùng tổng.
  await sheet.getByRole("button", { name: "Đặt nước" }).click();
  await customerPage.waitForURL(/\/o\/[0-9a-f-]{36}$/);
  const orderUrl = customerPage.url();
  const orderLine = customerPage.getByRole("listitem").filter({ hasText: `2 × ${tea}` });
  await expect(orderLine.getByText(perItem, { exact: true })).toBeVisible();
  await expect(orderLine).toContainText("68.000đ");

  // Đơn ghi giá món riêng, tiền topping chỉ nằm trong tiền dòng.
  const [order] = await seller.ordersOf(table.partnerId);
  expect(order.total).toBe(68000);
  expect(order.items).toHaveLength(1);
  expect(order.items[0]).toMatchObject({ qty: 2, unit_price: 15000, line_total: 68000, sweet: "less", ice: "none" });
  expect(order.items[0].toppings?.map((t) => [t.name, t.price, t.qty])).toEqual([
    [a, PRICE_A, 2],
    [b, PRICE_B, 1],
  ]);

  // 6. Thẻ đơn của người bán hiện cùng câu topping và cùng tổng.
  await sellerPage.goto("/seller");
  const card = sellerPage.getByRole("article").filter({ hasText: table.partnerName });
  await expect(card.getByText(perItem, { exact: true })).toBeVisible();
  await expect(card).toContainText("68.000đ");

  // 7. Người bán lưu trữ A: mất khỏi trang Topping và form món.
  await sellerPage.goto("/seller/toppings");
  await expect(toppingRow(sellerPage, a)).toContainText("Gắn với 1 món");
  await sellerPage.getByRole("button", { name: `Lưu trữ ${a}`, exact: true }).click();
  const confirm = sellerPage.getByRole("alertdialog", { name: `Lưu trữ ${a}?` });
  await confirm.getByRole("button", { name: "Lưu trữ", exact: true }).click();
  await expect(confirm).toBeHidden();
  await expect(toppingRow(sellerPage, a)).toHaveCount(0);
  await expect(toppingRow(sellerPage, b)).toBeVisible();

  const formAgain = await openProductForm(sellerPage, tea);
  await expect(formAgain.getByLabel(`${b} · 5.000đ`, { exact: true })).toBeChecked();
  await expect(formAgain.getByText(a)).toHaveCount(0);

  // 8. Bảng chọn của khách chỉ còn B.
  await customerPage.goto(`/t/${table.token}`);
  await plusOf(customerPage, tea).click();
  await expect(picker.getByRole("button", { name: `Thêm 1 ${b}`, exact: true })).toBeVisible();
  await expect(picker.getByText(a)).toHaveCount(0);

  // 9. Đơn đã đặt vẫn hiện tên topping đã lưu trữ và số tiền cũ.
  await customerPage.goto(orderUrl);
  await expect(orderLine.getByText(perItem, { exact: true })).toBeVisible();
  await expect(orderLine).toContainText("68.000đ");
});

test("topping: cùng món cùng topping thì gộp dòng, khác số lượng topping thì tách dòng, món không có gì để chọn vào giỏ ngay", async ({
  customerPage,
  seller,
  table,
}) => {
  const a = toppingName("Trân châu đen");
  const b = toppingName("Nha đam");
  const tea = table.tea.name;
  const idA = await seller.createTopping(a, PRICE_A, 1);
  const idB = await seller.createTopping(b, PRICE_B, 2);
  await seller.linkToppings(table.tea.id, [idA, idB]);

  await customerPage.goto(`/t/${table.token}`);
  await addWithToppings(customerPage, tea, [
    [a, 2],
    [b, 1],
  ]);
  // Lần hai cùng topping và số lượng: gộp vào dòng cũ.
  await addWithToppings(customerPage, tea, [
    [a, 2],
    [b, 1],
  ]);
  // B ×2: thành dòng riêng.
  await addWithToppings(customerPage, tea, [
    [a, 2],
    [b, 2],
  ]);
  // Nước suối không có độ ngọt, đá hay topping: bấm + là vào giỏ, không có bảng chọn nào mở.
  await customerPage.getByRole("button", { name: `Thêm 1 ${table.water.name} lạnh`, exact: true }).first().click();
  await expect(customerPage.getByRole("button", { name: /^Xem giỏ · 4 món/ })).toBeVisible();
  await expect(optionsSheet(customerPage, table.water.name)).toHaveCount(0);

  const sheet = await openCartAndFillPhone(customerPage);
  const merged = cartLine(customerPage, `mỗi món: ${a} ×2 + ${b}`);
  await expect(merged).toHaveCount(1);
  await expect(merged.getByRole("group", { name: /^Số món/ })).toContainText("2");
  await expect(merged).toContainText("68.000đ");
  const split = cartLine(customerPage, `${a} ×2 + ${b} ×2`);
  await expect(split).toHaveCount(1);
  await expect(split).toContainText("39.000đ");
  // 68.000 + 39.000 + nước suối 10.000.
  await expect(cartTotal(customerPage)).toHaveText("117.000đ");

  // Máy chủ gộp và tính tiền giống giỏ.
  await sheet.getByRole("button", { name: "Đặt nước" }).click();
  await customerPage.waitForURL(/\/o\/[0-9a-f-]{36}$/);
  const [order] = await seller.ordersOf(table.partnerId);
  expect(order.total).toBe(117000);
  expect(order.items.map((i) => [i.product_id, i.qty, i.line_total]).sort((x, y) => Number(y[2]) - Number(x[2]))).toEqual([
    [table.tea.id, 2, 68000],
    [table.tea.id, 1, 39000],
    [table.water.id, 1, 10000],
  ]);
});

test("topping: người bán tắt thì giỏ đang mở bỏ topping đó, báo tên và tính lại tiền; bật lại thì chọn được", async ({
  customerPage,
  seller,
  table,
}) => {
  const a = toppingName("Trân châu đen");
  const b = toppingName("Nha đam");
  const tea = table.tea.name;
  const idA = await seller.createTopping(a, PRICE_A, 1);
  const idB = await seller.createTopping(b, PRICE_B, 2);
  await seller.linkToppings(table.tea.id, [idA, idB]);

  await customerPage.goto(`/t/${table.token}`);
  await addWithToppings(customerPage, tea, [
    [a, 2],
    [b, 1],
  ]);
  await customerPage.getByRole("button", { name: /Xem giỏ/ }).click();
  const sheet = cartSheet(customerPage);
  await cartLine(customerPage, `${a} ×2 + ${b}`).getByRole("button", { name: "Thêm một món" }).click();
  await expect(cartTotal(customerPage)).toHaveText("68.000đ");

  // Tắt B: lời báo hiện ngay trong giỏ đang mở (3 giây), dòng mất B, tổng còn (15.000 + 14.000) × 2.
  await seller.setToppingActive(idB, false);
  await expect(sheet.getByText(`Quán vừa hết ${b}, đã bỏ khỏi giỏ`)).toBeVisible(LIVE);
  await expect(cartLine(customerPage, `mỗi món: ${a} ×2`)).toHaveCount(1);
  await expect(sheet.getByText(b)).toHaveCount(0);
  await expect(cartTotal(customerPage)).toHaveText("58.000đ");

  // Bảng chọn không còn B.
  await sheet.getByRole("button", { name: "Đóng" }).click();
  await expect(sheet).toBeHidden();
  await plusOf(customerPage, tea).click();
  const picker = optionsSheet(customerPage, tea);
  await expect(picker.getByRole("button", { name: `Thêm 1 ${a}`, exact: true })).toBeVisible();
  await expect(picker.getByText(b)).toHaveCount(0);

  // Bật lại: B hiện lại trong bảng chọn đang mở.
  await seller.setToppingActive(idB, true);
  await expect(picker.getByRole("button", { name: `Thêm 1 ${b}`, exact: true })).toBeVisible(LIVE);
});

test("topping: ưu đãi giảm 100% giá món vẫn thu đủ tiền topping trên từng dòng", async ({
  sellerPage: page,
  customerPage,
  seller,
  table,
}) => {
  const a = toppingName("Trân châu đen");
  const b = toppingName("Nha đam");
  const tea = table.tea.name;
  const idA = await seller.createTopping(a, PRICE_A, 1);
  const idB = await seller.createTopping(b, PRICE_B, 2);
  await seller.linkToppings(table.tea.id, [idA, idB]);

  // Ưu đãi "Giảm giá món" 100% chỉ trên món trà, chỉ gán cho quán của spec này.
  const name = uniq("Trà 0đ");
  await page.goto("/seller/campaigns");
  await page.getByRole("button", { name: "Tạo ưu đãi" }).first().click();
  await page.getByRole("button", { name: /^Giảm giá món/ }).click();
  await page.getByRole("button", { name: "Chọn món", exact: true }).click();
  await page.getByRole("list", { name: "Món được giảm: Chọn món" }).getByLabel(tea, { exact: true }).check();
  await page.getByRole("button", { name: "Giảm %" }).click();
  await expect(page.getByRole("button", { name: "Giảm %" })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Mức giảm").fill("100");
  await page.getByRole("textbox", { name: "Tên hiện cho khách" }).fill(name);
  await page.getByLabel(table.partnerName, { exact: true }).check();
  await page.getByRole("checkbox", { name: "Bật ngay sau khi lưu" }).check();
  await page.getByRole("button", { name: "Tạo ưu đãi" }).click();
  await expect(page).toHaveURL(/\/seller\/campaigns$/);
  const campaign = page.getByRole("article").filter({ has: page.getByRole("heading", { name, exact: true }) });
  await expect(campaign).toContainText("Đang chạy");

  // Hai dòng cùng món trà, khác topping: trà + A (22.000đ) và trà + B ×2 (25.000đ). Thêm một nước suối 10.000đ
  // không được giảm: đơn có ưu đãi phải trả ít nhất 10.000đ tiền món, thiếu dòng này thì phần giảm của dòng trà
  // cuối bị cắt bớt.
  await customerPage.goto(`/t/${table.token}`);
  await addWithToppings(customerPage, tea, [[a, 1]]);
  await addWithToppings(customerPage, tea, [[b, 2]]);
  await addToCart(customerPage, table.water.name);
  const sheet = await openCartAndFillPhone(customerPage);
  const offer = sheet.getByRole("radio", { name: new RegExp(name) });
  await expect(offer).toContainText("−30.000đ");
  await offer.click();
  await expect(offer).toHaveAttribute("aria-checked", "true");

  // Mỗi dòng giảm đúng 15.000đ tiền trà; tiền topping (7.000đ và 10.000đ) còn nguyên.
  const lineA = cartLine(customerPage, a);
  await expect(lineA.locator("s")).toHaveText("22.000đ");
  await expect(lineA.locator("b")).toHaveText("7.000đ");
  await expect(lineA).toContainText("−15.000đ");
  const lineB = cartLine(customerPage, `${b} ×2`);
  await expect(lineB.locator("s")).toHaveText("25.000đ");
  await expect(lineB.locator("b")).toHaveText("10.000đ");
  await expect(lineB).toContainText("−15.000đ");
  // 57.000đ trước giảm, trừ 30.000đ tiền trà: còn 17.000đ topping và 10.000đ nước suối.
  await expect(cartTotal(customerPage)).toHaveText("27.000đ");

  // Trang đơn khớp giỏ: từng dòng, dòng ưu đãi và tổng.
  await sheet.getByRole("button", { name: "Đặt nước" }).click();
  await customerPage.waitForURL(/\/o\/[0-9a-f-]{36}$/);
  const orderA = customerPage.getByRole("listitem").filter({ has: customerPage.getByText(a, { exact: true }) });
  await expect(orderA.locator("s")).toHaveText("22.000đ");
  await expect(orderA.locator("b")).toHaveText("7.000đ");
  const orderB = customerPage.getByRole("listitem").filter({ has: customerPage.getByText(`${b} ×2`, { exact: true }) });
  await expect(orderB.locator("s")).toHaveText("25.000đ");
  await expect(orderB.locator("b")).toHaveText("10.000đ");
  await expect(customerPage.getByText(`Ưu đãi ${name}`)).toBeVisible();
  await expect(customerPage.getByText("−30.000đ").first()).toBeVisible();

  const [order] = await seller.ordersOf(table.partnerId);
  expect(order.total).toBe(27000);

  // Tắt ưu đãi để không còn chạy sau test (quán của spec này cũng không dùng lại).
  const sw = campaign.getByRole("switch", { name: `Bật ${name}` });
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
});
