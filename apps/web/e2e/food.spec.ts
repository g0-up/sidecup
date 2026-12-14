import { addToCart, card, expect, openCartAndFillPhone, test, uniq } from "./fixtures";

test("đồ ăn: người bán tạo món một giá, khách đặt cùng nước, đơn và thẻ đơn ghi giá từng dòng", async ({
  sellerPage,
  customerPage,
  seller,
  table,
}) => {
  const name = uniq("Bánh mì E2E");

  // Trang khách mở sẵn: món đồ ăn hiện qua realtime, không cần tải lại.
  await customerPage.goto(`/t/${table.token}`);
  await expect(card(customerPage, table.tea.name)).toBeVisible();

  // Người bán tạo món kiểu Đồ ăn ở dòng "+ Món mới" (món mới vào mọi menu), rồi nhập giá ở ô giá duy nhất.
  await sellerPage.goto("/seller/products");
  const create = sellerPage.getByRole("form", { name: "Món mới" });
  await create.getByLabel("Tên món mới").fill(name);
  await create.getByRole("button", { name: "Đồ ăn", exact: true }).click();
  await create.getByLabel("Danh mục của món mới").selectOption({ label: "Chưa có danh mục" });
  await create.getByRole("button", { name: "+ Tạo" }).click();
  await sellerPage.getByRole("button", { name: `Thêm giá cho ${name}`, exact: true }).click();
  const sheet = sellerPage.getByRole("dialog", { name: `Giá ${name}` });
  await expect(sheet.getByLabel("Dung tích (ml)")).toHaveCount(0);
  await sheet.getByLabel("Giá (đồng)").fill("30000");
  await sheet.getByRole("button", { name: "Thêm", exact: true }).click();
  await expect(sheet).toBeHidden();

  const food = card(customerPage, name);
  await expect(food).toContainText("30.000đ", { timeout: 20_000 });
  await expect(food).not.toContainText(/Lạnh|Nóng|❄|🔥|\d\s?ml/);

  // Giỏ có đồ ăn thì nút gửi ghi "Đặt món".
  await addToCart(customerPage, name, "none");
  await expect(customerPage.getByText(`Đã thêm 1 ${name}`, { exact: true })).toBeVisible();
  await addToCart(customerPage, table.tea.name);
  const cart = await openCartAndFillPhone(customerPage);
  await expect(cart.getByRole("button", { name: "Đặt nước" })).toHaveCount(0);
  await cart.getByRole("button", { name: "Đặt món" }).click();
  await customerPage.waitForURL(/\/o\/[0-9a-f-]{36}$/);

  // Trang đơn khách: giá từng dòng, tổng đúng, mời gọi thêm món.
  await expect(customerPage.getByRole("listitem").filter({ hasText: name })).toContainText("30.000đ");
  await expect(customerPage.getByRole("listitem").filter({ hasText: table.tea.name })).toContainText("15.000đ");
  await expect(customerPage.getByText("45.000đ")).toBeVisible();
  await expect(customerPage.getByRole("link", { name: "Gọi thêm món" }).first()).toBeVisible();

  const [order] = await seller.ordersOf(table.partnerId);
  expect(order.total).toBe(45000);
  const foodLine = order.items.find((i) => i.unit_price === 30000)!;
  expect(foodLine).toMatchObject({ sweet: null, ice: null });
  expect(foodLine.temperature ?? null).toBeNull();
  expect(foodLine.volume_ml ?? null).toBeNull();

  // Thẻ đơn người bán: dòng đồ ăn không ghi loại, mỗi dòng có thành tiền.
  await sellerPage.goto("/seller");
  const article = sellerPage.getByRole("article", { name: `Đơn ${order.code}` });
  const foodItem = article.getByRole("listitem").filter({ hasText: name });
  await expect(foodItem).toHaveText(new RegExp(`^1\\s*×\\s*${name}\\s*30\\.000đ$`));
  const teaItem = article.getByRole("listitem").filter({ hasText: table.tea.name });
  await expect(teaItem).toContainText("Lạnh · 500ml");
  await expect(teaItem).toContainText("15.000đ");
});

test("đồ ăn: giá riêng trong menu, giới hạn 50 món mỗi đơn và hết món", async ({ sellerPage, customerPage, seller, table }) => {
  const name = uniq("Bánh bao E2E");
  const food = await seller.createFood(name, 30000, [table.menuId]);

  // Giá riêng 28.000 ở menu của quán: khách thấy 28.000; xoá giá riêng thì về 30.000.
  await sellerPage.goto(`/seller/menus/${table.menuId}`);
  const priceInput = sellerPage.getByLabel(`Giá riêng ${name}`);
  await priceInput.fill("28000");
  await sellerPage.getByRole("button", { name: "Lưu menu" }).click();
  await expect(sellerPage.getByText("Đã lưu menu")).toBeVisible();
  await customerPage.goto(`/t/${table.token}`);
  await expect(card(customerPage, name)).toContainText("28.000đ");

  await priceInput.fill("");
  await sellerPage.getByRole("button", { name: "Lưu menu" }).click();
  await expect(card(customerPage, name)).toContainText("30.000đ", { timeout: 20_000 });

  // Một dòng 25 món được nhận.
  const res = await customerPage.request.post(`/api/t/${table.token}/orders`, {
    headers: { "Idempotency-Key": crypto.randomUUID(), "X-Client-Id": crypto.randomUUID() },
    data: { items: [{ product_id: food.id, temperature: "none", qty: 25 }], phone: "0901234567" },
  });
  expect(res.status(), await res.text()).toBe(201);
  expect(((await res.json()) as { total: number }).total).toBe(25 * 30000);

  // Giỏ đủ 50 món: mọi nút + khoá, giỏ báo tối đa 50 món mỗi đơn.
  await customerPage.evaluate(
    ([key, lines]) => sessionStorage.setItem(key, lines),
    [
      `sc_cart_${table.token}`,
      JSON.stringify([
        { productId: food.id, temperature: "none", name, volumeMl: null, unitPrice: 30000, qty: 30, sweet: null, ice: null },
        { productId: table.tea.id, temperature: "cold", name: table.tea.name, volumeMl: 500, unitPrice: 15000, qty: 20, sweet: "medium", ice: "normal" },
      ]),
    ] as const,
  );
  await customerPage.reload();
  await expect(customerPage.getByRole("button", { name: /^Xem giỏ · 50 món/ })).toBeVisible();
  await expect(customerPage.getByRole("button", { name: `Thêm 1 ${name}`, exact: true }).first()).toBeDisabled();
  await expect(customerPage.getByRole("button", { name: `Thêm 1 ${table.tea.name} lạnh`, exact: true }).first()).toBeDisabled();
  await customerPage.getByRole("button", { name: /^Xem giỏ/ }).click();
  const cart = customerPage.getByRole("dialog", { name: "Giỏ của bạn" });
  await expect(cart.getByRole("status")).toHaveText("Tối đa 50 món mỗi đơn. Đặt đơn này rồi gọi thêm.");
  for (const plus of await cart.getByRole("button", { name: "Thêm một món" }).all()) await expect(plus).toBeDisabled();
  await cart.getByRole("button", { name: "Đóng" }).click();
  await expect(cart).toBeHidden();

  // Hết món: khách thấy gạch chữ, ghi Hết, không có nút +.
  await seller.setVariantAvailable(food.id, "none", false);
  const row = card(customerPage, name);
  await expect(row).toContainText("Hết", { timeout: 20_000 });
  await expect(row.getByRole("button", { name: `Thêm 1 ${name}`, exact: true })).toHaveCount(0);
});
