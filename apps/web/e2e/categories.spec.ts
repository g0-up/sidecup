import { expect, openCartAndFillPhone, test, uniq } from "./fixtures";

// Gõ như khách lười: bỏ dấu, bỏ khoảng trắng.
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, "");

test("danh mục, món nóng có dung tích, tìm món và nhãn trên đơn", async ({ sellerPage, customerPage, seller, table }) => {
  const teaCat = uniq("Trà");
  const newCat = uniq("Món mới");
  const teaName = new RegExp(table.tea.name);

  try {
    // Khách mở menu trước; mọi thay đổi sau đó đến qua menu.updated.
    await customerPage.goto(`/t/${table.token}`);
    await expect(customerPage.getByRole("button", { name: teaName })).toContainText("Lạnh");
    await expect(customerPage.getByRole("navigation", { name: "Danh mục" })).toHaveCount(0);

    await sellerPage.goto("/seller");
    await sellerPage.getByRole("link", { name: "Danh mục" }).first().click();
    await expect(sellerPage).toHaveURL(/\/seller\/categories$/);
    for (const [name, sort] of [
      [teaCat, "1"],
      [newCat, "0"],
    ]) {
      await sellerPage.getByRole("button", { name: /Thêm danh mục/ }).click();
      const dialog = sellerPage.getByRole("dialog");
      await dialog.getByLabel("Tên danh mục").fill(name);
      await dialog.getByLabel("Thứ tự").fill(sort);
      await dialog.getByRole("button", { name: "Lưu" }).click();
      await expect(dialog).toBeHidden();
      await expect(sellerPage.getByRole("cell", { name, exact: true })).toBeVisible();
    }

    await sellerPage.goto("/seller/products");
    await sellerPage.getByRole("button", { name: `Sửa ${table.tea.name}`, exact: true }).click();
    const form = sellerPage.getByRole("dialog");
    await form.getByRole("checkbox", { name: teaCat, exact: true }).click();
    await form.getByRole("checkbox", { name: newCat, exact: true }).click();
    const ice = form.getByRole("checkbox", { name: "Cho chọn đá" });
    await expect(ice).toBeChecked();
    await form.getByRole("radio", { name: "Nóng" }).check();
    await expect(ice).toBeDisabled();
    await expect(ice).not.toBeChecked();
    await form.getByLabel("Dung tích (ml)").fill("360");
    await form.getByRole("button", { name: "Lưu" }).click();
    await expect(form).toBeHidden();

    // Trang khách đang mở cập nhật qua WebSocket (≤ 2s), fallback polling 15s vẫn nằm trong timeout.
    const bar = customerPage.getByRole("navigation", { name: "Danh mục" });
    await expect(bar.getByRole("button")).toHaveText([newCat, teaCat, "Khác"], { timeout: 20_000 });
    for (const cat of [newCat, teaCat]) {
      await expect(customerPage.getByRole("region", { name: cat }).getByRole("button", { name: teaName })).toContainText(
        "Nóng · 360ml",
      );
    }
    await expect(customerPage.getByRole("region", { name: "Khác" }).getByRole("button", { name: new RegExp(table.water.name) })).toBeVisible();

    // Tìm không dấu, không khoảng trắng: một kết quả, không lặp dù món ở hai danh mục.
    const search = customerPage.getByRole("searchbox", { name: "Tìm món" });
    await search.fill(fold(table.tea.name));
    await expect(bar).toBeHidden();
    await expect(customerPage.getByRole("list", { name: "Menu" }).getByRole("button")).toHaveCount(1);
    await expect(customerPage.getByRole("button", { name: teaName })).toHaveCount(1);
    await customerPage.getByRole("button", { name: "Xoá tìm kiếm" }).click();
    await expect(customerPage.getByRole("region", { name: teaCat })).toBeVisible();

    // Đặt món nóng: không có lựa chọn đá; đơn ghi lại loại món và dung tích.
    await customerPage.getByRole("region", { name: teaCat }).getByRole("button", { name: teaName }).click();
    const sheet = customerPage.getByRole("dialog");
    await expect(sheet).toContainText("Nóng · 360ml");
    await expect(sheet.getByRole("group", { name: "Độ ngọt" })).toBeVisible();
    await expect(sheet.getByRole("group", { name: "Đá" })).toHaveCount(0);
    await sheet.getByRole("button", { name: /Thêm vào giỏ/ }).click();
    await expect(sheet).toBeHidden();
    const cart = await openCartAndFillPhone(customerPage);
    await cart.getByRole("button", { name: "Đặt nước" }).click();
    await customerPage.waitForURL(/\/o\/[0-9a-f-]{36}$/);

    const [order] = await seller.ordersOf(table.partnerId);
    expect(order.items[0]).toMatchObject({ product_id: table.tea.id, temperature: "hot", volume_ml: 360, ice: null });
    await sellerPage.goto("/seller");
    await expect(sellerPage.getByRole("article", { name: `Đơn ${order.code}` })).toContainText("Nóng · 360ml");

    // Xoá danh mục: món vẫn còn, khách mất chip đó, món vẫn ở danh mục còn lại.
    await customerPage.goto(`/t/${table.token}`);
    await expect(bar.getByRole("button", { name: newCat })).toBeVisible();
    await sellerPage.goto("/seller/categories");
    await sellerPage.getByRole("button", { name: `Xoá ${newCat}`, exact: true }).click();
    await sellerPage.getByRole("button", { name: "Xoá danh mục" }).click();
    await expect(sellerPage.getByRole("cell", { name: newCat, exact: true })).toBeHidden();

    await expect(bar.getByRole("button")).toHaveText([teaCat, "Khác"], { timeout: 20_000 });
    await expect(customerPage.getByRole("region", { name: teaCat }).getByRole("button", { name: teaName })).toBeVisible();
  } finally {
    for (const name of [teaCat, newCat]) {
      const id = await seller.categoryId(name).catch(() => null);
      if (id) await seller.deleteCategory(id);
    }
  }
});
