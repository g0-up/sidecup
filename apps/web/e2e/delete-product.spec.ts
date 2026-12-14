import { card, expect, placeOrder, test } from "./fixtures";

test("xoá món: món biến khỏi Bảng giá và trang khách, đơn cũ vẫn giữ tên món", async ({
  sellerPage,
  customerPage,
  table,
}) => {
  // Khách đặt một ly trước khi món bị xoá.
  const orderId = await placeOrder(customerPage, table);

  // Người bán xoá món ở Chi tiết, có bước xác nhận.
  await sellerPage.goto("/seller/products");
  await sellerPage.getByRole("button", { name: `Chi tiết ${table.tea.name}`, exact: true }).first().click();
  const dialog = sellerPage.getByRole("dialog");
  await dialog.getByRole("button", { name: "Xoá món" }).click();
  await expect(dialog.getByText(`Xoá ${table.tea.name}?`)).toBeVisible();
  await dialog.getByRole("button", { name: "Xoá món" }).click();
  await expect(dialog).toBeHidden();
  await expect(sellerPage.getByRole("button", { name: `Chi tiết ${table.tea.name}`, exact: true })).toHaveCount(0);

  // Tải lại vẫn không thấy: món đã rời danh sách ở phía máy chủ.
  await sellerPage.reload();
  await expect(sellerPage.getByRole("button", { name: `Chi tiết ${table.water.name}`, exact: true }).first()).toBeVisible();
  await expect(sellerPage.getByRole("button", { name: `Chi tiết ${table.tea.name}`, exact: true })).toHaveCount(0);

  // Khách mở lại trang bàn: chỉ còn món kia.
  await customerPage.goto(`/t/${table.token}`);
  await expect(card(customerPage, table.water.name)).toBeVisible();
  await expect(card(customerPage, table.tea.name)).toHaveCount(0);

  // Đơn đã đặt giữ nguyên tên món.
  await customerPage.goto(`/o/${orderId}`);
  await expect(customerPage.getByText(table.tea.name).first()).toBeVisible();
});
