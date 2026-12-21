import { addToCart, card, expect, openCartAndFillPhone, test, uniq } from "./fixtures";

test("danh mục: mỗi danh mục một mục trên trang, cột Danh mục nhảy tới mục, tìm trên mọi món, đặt món nóng", async ({
  sellerPage,
  customerPage,
  seller,
  table,
}) => {
  const teaCat = uniq("Trà");
  const newCat = uniq("Món mới");
  const tea = table.tea.name;
  const headings = customerPage.locator('h2[id^="sec-"]');
  const sidebar = customerPage.getByRole("navigation", { name: "Danh mục" });
  const search = customerPage.getByRole("searchbox", { name: "Tìm món" });

  try {
    await seller.putVariant(table.tea.id, "hot", { volume_ml: 360, price: 12000 });
    // Khách mở menu trước; chưa có danh mục thì hiện thẳng danh sách, không có tiêu đề mục hay cột Danh mục.
    await customerPage.goto(`/t/${table.token}`);
    await expect(card(customerPage, tea)).toContainText(/Nóng\s*360ml/);
    await expect(headings).toHaveCount(0);
    await expect(sidebar).toHaveCount(0);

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
    await sellerPage.getByRole("button", { name: `Chi tiết ${tea}`, exact: true }).click();
    const form = sellerPage.getByRole("dialog");
    await form.getByRole("checkbox", { name: teaCat, exact: true }).click();
    await form.getByRole("checkbox", { name: newCat, exact: true }).click();
    await form.getByRole("button", { name: "Lưu" }).click();
    await expect(form).toBeHidden();

    // Trang khách đang mở cập nhật qua WebSocket (≤ 2s), fallback polling 15s vẫn nằm trong timeout.
    // Mục theo thứ tự người bán đặt, "Khác" cuối; món ở hai danh mục có mặt ở cả hai mục.
    await expect(headings).toHaveText([newCat, teaCat, "Khác"], { timeout: 20_000 });
    const section = (name: string) => customerPage.getByRole("region", { name, exact: true });
    await expect(section(newCat).getByRole("heading", { level: 3 })).toHaveText([tea]);
    await expect(section(teaCat).getByRole("heading", { level: 3 })).toHaveText([tea]);
    await expect(sidebar.getByRole("button")).toHaveText([newCat, teaCat, "Khác"]);
    await expect(sidebar.getByRole("button", { name: newCat, exact: true })).toHaveAttribute("aria-current", "true");

    // Chạm mục ở cột Danh mục: tiêu đề mục lên ngay dưới hàng dính, nhận focus, mục đó được đánh dấu.
    await sidebar.getByRole("button", { name: teaCat, exact: true }).click();
    const teaHeading = headings.filter({ hasText: teaCat });
    await expect(teaHeading).toBeFocused();
    await expect(teaHeading).toBeInViewport();
    await expect(sidebar.getByRole("button", { name: teaCat, exact: true })).toHaveAttribute("aria-current", "true");
    const stickyBottom = await search.evaluate((el) => el.closest(".sticky")!.getBoundingClientRect().bottom);
    await expect.poll(async () => (await teaHeading.boundingBox())!.y).toBeGreaterThanOrEqual(stickyBottom - 1);

    // Tìm không dấu: các mục và cột Danh mục ẩn, ra một kết quả dù món ở hai danh mục; xoá chữ thì các mục quay lại.
    await search.fill("nong");
    await expect(customerPage.getByRole("list", { name: "Kết quả tìm" }).getByRole("heading", { level: 3 })).toHaveText([tea]);
    await expect(headings).toHaveCount(0);
    await expect(sidebar).toHaveCount(0);
    await customerPage.getByRole("button", { name: "Xoá tìm kiếm" }).click();
    await expect(headings).toHaveText([newCat, teaCat, "Khác"]);
    await expect(search).toBeFocused();

    // Đặt ly nóng từ mục danh mục: đơn ghi loại và dung tích, không có đá.
    await addToCart(customerPage, tea, "hot");
    const cart = await openCartAndFillPhone(customerPage);
    await expect(cart.getByRole("group", { name: `Đá ${tea} Nóng · 360ml` })).toHaveCount(0);
    await cart.getByRole("button", { name: "Đặt nước" }).click();
    await customerPage.waitForURL(/\/o\/[0-9a-f-]{36}$/);

    const [order] = await seller.ordersOf(table.partnerId);
    expect(order.items[0]).toMatchObject({ product_id: table.tea.id, temperature: "hot", volume_ml: 360, ice: null });
    await sellerPage.goto("/seller");
    await expect(sellerPage.getByRole("article", { name: `Đơn ${order.code}` })).toContainText("Nóng · 360ml");

    // Xoá danh mục: món vẫn còn, khách mất mục đó, món vẫn ở mục còn lại.
    await customerPage.goto(`/t/${table.token}`);
    await expect(headings).toHaveText([newCat, teaCat, "Khác"]);
    await sellerPage.goto("/seller/categories");
    await sellerPage.getByRole("button", { name: `Xoá ${newCat}`, exact: true }).click();
    await sellerPage.getByRole("button", { name: "Xoá danh mục" }).click();
    await expect(sellerPage.getByRole("cell", { name: newCat, exact: true })).toBeHidden();

    await expect(headings).toHaveText([teaCat, "Khác"], { timeout: 20_000 });
    await expect(section(teaCat).getByRole("heading", { level: 3 })).toHaveText([tea]);
  } finally {
    for (const name of [teaCat, newCat]) {
      const id = await seller.categoryId(name).catch(() => null);
      if (id) await seller.deleteCategory(id);
    }
  }
});
