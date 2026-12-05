import { expect, openCartAndFillPhone, test, uniq } from "./fixtures";

// Gõ như khách lười: bỏ dấu, bỏ khoảng trắng.
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, "");

test("ghép món lạnh với món nóng: một thẻ, chọn Lạnh/Nóng, đơn ghi đúng từng món", async ({
  sellerPage,
  customerPage,
  seller,
  table,
}) => {
  const tea = table.tea;
  // Món lạnh có dung tích; món nóng tên khác, cùng menu.
  await seller.saveProduct(tea.id, {
    name: tea.name,
    price: tea.price,
    image_url: null,
    has_sweet: true,
    has_ice: true,
    sort: 1,
    temperature: "cold",
    volume_ml: 500,
  });
  const hot = await seller.saveProduct(null, {
    name: uniq("Trà nóng"),
    price: 20000,
    image_url: null,
    has_sweet: true,
    has_ice: false,
    sort: 3,
    temperature: "hot",
    volume_ml: 360,
    menu_ids: [table.menuId],
  });
  const teaName = new RegExp(`^${tea.name}`);
  const hotName = new RegExp(`^${hot.name}`);

  // Khách mở menu trước khi ghép: hai thẻ riêng.
  await customerPage.goto(`/t/${table.token}`);
  await expect(customerPage.getByRole("button", { name: teaName })).toBeVisible();
  await expect(customerPage.getByRole("button", { name: hotName })).toBeVisible();

  // Người bán ghép món lạnh với món nóng trong form.
  await sellerPage.goto("/seller/products");
  await sellerPage.getByRole("button", { name: `Sửa ${tea.name}`, exact: true }).click();
  const form = sellerPage.getByRole("dialog");
  await form.getByLabel("Ghép với món nóng").selectOption({ label: `${hot.name} · Nóng · 360ml` });
  await form.getByRole("button", { name: "Lưu" }).click();
  await expect(form).toBeHidden();
  await expect(sellerPage.getByText(`Ghép với: ${hot.name} (nóng)`)).toBeVisible();

  // Trang khách đang mở cập nhật qua menu.updated (≤ 2s), fallback polling 15s vẫn nằm trong timeout.
  await expect(customerPage.getByRole("button", { name: hotName })).toHaveCount(0, { timeout: 20_000 });
  const card = customerPage.getByRole("button", { name: teaName });
  await expect(card).toHaveCount(1);
  await expect(card).toContainText("❄️ 500ml · 🔥 360ml");

  // Tìm theo tên món nóng ra đúng một thẻ của cặp.
  const search = customerPage.getByRole("searchbox", { name: "Tìm món" });
  await search.fill(fold(hot.name));
  await expect(customerPage.getByRole("list", { name: "Menu" }).getByRole("button")).toHaveCount(1);
  await expect(customerPage.getByRole("button", { name: teaName })).toHaveCount(1);
  await customerPage.getByRole("button", { name: "Xoá tìm kiếm" }).click();

  // Chọn Nóng: nhóm Đá biến mất; toast ghi loại món.
  await card.click();
  const sheet = customerPage.getByRole("dialog");
  await expect(sheet.getByRole("button", { name: /^Lạnh · 500ml/ })).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("button", { name: /^Nóng · 360ml/ }).click();
  await expect(sheet.getByRole("group", { name: "Đá" })).toHaveCount(0);
  await sheet.getByRole("button", { name: /Thêm vào giỏ/ }).click();
  await expect(sheet).toBeHidden();
  await expect(customerPage.getByText(`Đã thêm 1 ${hot.name} (nóng · 360ml)`, { exact: true })).toBeVisible();

  // Mở lại: Lạnh được chọn sẵn.
  await card.click();
  await expect(sheet.getByRole("button", { name: /^Lạnh · 500ml/ })).toHaveAttribute("aria-pressed", "true");
  await expect(sheet.getByRole("group", { name: "Đá" })).toBeVisible();
  await sheet.getByRole("button", { name: /Thêm vào giỏ/ }).click();
  await expect(sheet).toBeHidden();

  const cart = await openCartAndFillPhone(customerPage);
  await cart.getByRole("button", { name: "Đặt nước" }).click();
  await customerPage.waitForURL(/\/o\/[0-9a-f-]{36}$/);

  const [order] = await seller.ordersOf(table.partnerId);
  expect(order.items).toHaveLength(2);
  expect(order.items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ product_id: hot.id, temperature: "hot", volume_ml: 360, ice: null }),
      expect.objectContaining({ product_id: tea.id, temperature: "cold", volume_ml: 500 }),
    ]),
  );
  await sellerPage.goto("/seller");
  const article = sellerPage.getByRole("article", { name: `Đơn ${order.code}` });
  await expect(article).toContainText("Nóng · 360ml");
  await expect(article).toContainText("Lạnh · 500ml");
});
