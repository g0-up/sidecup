import { expect, placeOrder, test } from "./fixtures";

test("giá menu: người bán đặt giá riêng, khách thấy và trả đúng giá đó", async ({ sellerPage, customerPage, seller, table }) => {
  await sellerPage.goto(`/seller/menus/${table.menuId}`);
  await sellerPage.getByLabel(`Giá menu ${table.tea.name}`).fill("20000");
  await sellerPage.getByRole("button", { name: "Lưu menu" }).click();
  await expect(sellerPage.getByText("Đã lưu menu")).toBeVisible();

  await customerPage.goto(`/t/${table.token}`);
  await expect(customerPage.getByRole("button", { name: new RegExp(table.tea.name) })).toContainText("20.000đ");

  await placeOrder(customerPage, table);
  const [order] = await seller.ordersOf(table.partnerId);
  expect(order.total).toBe(20000);
});

test("nhân bản menu, bỏ món ở bản sao, đổi quán sang bản sao: khách đang mở trang thấy ngay", async ({
  sellerPage,
  customerPage,
  seller,
  table,
}) => {
  await customerPage.goto(`/t/${table.token}`);
  await expect(customerPage.getByRole("button", { name: new RegExp(table.water.name) })).toBeVisible();

  await sellerPage.goto("/seller/menus");
  await sellerPage.getByRole("button", { name: `Nhân bản ${table.menuName}` }).click();
  const dialog = sellerPage.getByRole("dialog");
  const copyName = `${table.menuName} (bản sao)`;
  await expect(dialog.getByLabel("Tên menu")).toHaveValue(copyName);
  await dialog.getByRole("button", { name: "Nhân bản" }).click();
  await sellerPage.waitForURL((url) => /\/seller\/menus\/[0-9a-f-]{36}$/.test(url.pathname) && !url.pathname.endsWith(table.menuId));
  const copyId = sellerPage.url().split("/seller/menus/")[1];

  await expect(sellerPage.getByRole("heading", { name: copyName })).toBeVisible();
  const water = sellerPage.getByRole("checkbox", { name: table.water.name });
  await expect(water).toBeChecked();
  await water.click();
  await sellerPage.getByRole("button", { name: "Lưu menu" }).click();
  await expect(sellerPage.getByText("Đã lưu menu")).toBeVisible();

  // Gán bản sao cho quán trong form sửa quán.
  await sellerPage.goto(`/seller/partners/${table.partnerId}`);
  await sellerPage.getByRole("button", { name: "Sửa quán" }).click();
  await sellerPage.getByRole("combobox", { name: "Menu" }).click();
  await sellerPage.getByRole("option", { name: copyName }).click();
  await sellerPage.getByRole("button", { name: "Lưu", exact: true }).click();
  await expect(sellerPage.getByRole("dialog")).toBeHidden();
  await sellerPage.getByRole("tab", { name: "Thông tin" }).click();
  await expect(sellerPage.getByRole("link", { name: copyName })).toBeVisible();

  // menu.updated qua WebSocket (≤ 2s); fallback polling 15s vẫn nằm trong timeout.
  await expect(customerPage.getByRole("button", { name: new RegExp(table.water.name) })).toBeHidden({ timeout: 20_000 });
  await expect(customerPage.getByRole("button", { name: new RegExp(table.tea.name) })).toBeVisible();

  // Bản sao đang có quán dùng thì không xoá được; menu gốc đã rảnh thì xoá được.
  const inUse = await seller.deleteMenu(copyId);
  expect(inUse.status()).toBe(409);
  expect(await inUse.text()).toContain("MENU_IN_USE");

  await sellerPage.goto("/seller/menus");
  await expect(sellerPage.getByRole("button", { name: `Xoá ${copyName}` })).toBeDisabled();
  await sellerPage.getByRole("button", { name: `Xoá ${table.menuName}`, exact: true }).click();
  await sellerPage.getByRole("button", { name: "Xoá menu" }).click();
  await expect(sellerPage.getByRole("link", { name: table.menuName, exact: true })).toBeHidden();
});
