import { addToCart, card, expect, openCartAndFillPhone, optionsSheet, test, tick, uniq } from "./fixtures";

test("món có loại lạnh và nóng: tạo ở Bảng giá, khách thêm từng loại, đơn ghi đúng loại và tuỳ chọn", async ({
  sellerPage,
  customerPage,
  seller,
  table,
}) => {
  const name = uniq("Cà phê sữa");

  // Người bán tạo món ở dòng "+ Món mới" (món mới vào mọi menu), rồi thêm ô ❄️ và 🔥.
  await sellerPage.goto("/seller/products");
  const create = sellerPage.getByRole("form", { name: "Món mới" });
  await create.getByLabel("Tên món mới").fill(name);
  await create.getByLabel("Danh mục của món mới").selectOption({ label: "Chưa có danh mục" });
  await create.getByRole("button", { name: "+ Tạo" }).click();
  for (const [word, ml, price] of [
    ["lạnh", "500", "25000"],
    ["nóng", "360", "22000"],
  ]) {
    await sellerPage.getByRole("button", { name: `Thêm loại ${word} cho ${name}`, exact: true }).click();
    const sheet = sellerPage.getByRole("dialog");
    await sheet.getByLabel("Dung tích (ml)").fill(ml);
    await sheet.getByLabel("Giá (đồng)").fill(price);
    await sheet.getByRole("button", { name: "Thêm", exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(sellerPage.getByRole("button", { name: new RegExp(`^Sửa ${name} ${word}:.*${ml}ml$`) })).toContainText(`${ml}ml`);
  }

  // Khách thấy một thẻ với hai dòng loại; thêm một ly mỗi loại.
  await customerPage.goto(`/t/${table.token}`);
  const drink = card(customerPage, name);
  await expect(drink).toContainText("25.000đ");
  await expect(drink).toContainText("22.000đ");
  await addToCart(customerPage, name, "cold");
  await expect(customerPage.getByText(`Đã thêm 1 ${name} (lạnh · 500ml)`, { exact: true })).toBeVisible();

  // Ly nóng: chọn Ít ngọt ở bảng chọn khi bấm +; ly nóng không có lựa chọn đá.
  const picker = optionsSheet(customerPage, name);
  await customerPage.getByRole("button", { name: `Thêm 1 ${name} nóng`, exact: true }).click();
  await expect(picker).toBeVisible();
  await expect(picker.getByRole("group", { name: "Đá" })).toHaveCount(0);
  await tick(picker, "Ít ngọt");
  await picker.getByRole("button", { name: /^Thêm vào giỏ/ }).click();
  await expect(picker).toBeHidden();

  // Giỏ chỉ ghi lại ngọt, đá đã chọn, không cho đổi.
  const cart = await openCartAndFillPhone(customerPage);
  await expect(cart.getByText("Ít ngọt", { exact: true })).toBeVisible();
  await expect(cart.getByText("Ngọt vừa · Đá bình thường", { exact: true })).toBeVisible();
  await expect(cart.getByRole("group", { name: /^Độ ngọt|^Đá/ })).toHaveCount(0);
  await cart.getByRole("button", { name: "Đặt nước" }).click();
  await customerPage.waitForURL(/\/o\/[0-9a-f-]{36}$/);

  const [order] = await seller.ordersOf(table.partnerId);
  expect(order.items).toHaveLength(2);
  expect(order.items).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ temperature: "cold", volume_ml: 500, unit_price: 25000, sweet: "medium", ice: "normal" }),
      expect.objectContaining({ temperature: "hot", volume_ml: 360, unit_price: 22000, sweet: "less", ice: null }),
    ]),
  );
  expect(order.total).toBe(47000);
  await sellerPage.goto("/seller");
  const article = sellerPage.getByRole("article", { name: `Đơn ${order.code}` });
  await expect(article).toContainText("Lạnh · 500ml · Ngọt vừa · Đá bình thường");
  await expect(article).toContainText("Nóng · 360ml · Ít ngọt");

  // Giá menu riêng cho loại nóng chỉ đổi giá ly nóng.
  await sellerPage.goto(`/seller/menus/${table.menuId}`);
  await sellerPage.getByLabel(`Giá menu ${name} nóng`).fill("20000");
  await sellerPage.getByRole("button", { name: "Lưu menu" }).click();
  await expect(sellerPage.getByText("Đã lưu menu")).toBeVisible();

  await customerPage.goto(`/t/${table.token}`);
  await expect(drink).toContainText("20.000đ");
  await expect(drink).toContainText("25.000đ");
  await expect(drink).not.toContainText("22.000đ");
});
