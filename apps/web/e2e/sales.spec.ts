import { expect, placeOrder, test, uniq } from "./fixtures";

// Sale: tạo trên trang Sale → gán cho quán 5% → đơn thu tiền chốt hoa hồng sale → báo cáo theo sale
// → điều chỉnh cho sale → tắt sale thì quán được ngừng hợp tác.
test("sale: gán quán, chốt hoa hồng khi thu tiền, báo cáo và điều chỉnh, tắt sale mở khoá quán", async ({
  sellerPage: page,
  customerPage,
  seller,
  table,
}) => {
  const saleName = uniq("Sale E2E");

  // 1. Tạo sale qua giao diện.
  await page.goto("/seller/sales");
  await page.getByRole("button", { name: /Thêm sale/ }).click();
  const saleDialog = page.getByRole("dialog");
  await saleDialog.getByLabel("Tên sale").fill(saleName);
  await saleDialog.getByRole("button", { name: "Lưu" }).click();
  await expect(saleDialog).toBeHidden();
  await expect(page.getByRole("row", { name: new RegExp(saleName) })).toContainText("Đang hoạt động");

  // 2. Gán sale cho quán với 5%.
  await page.goto(`/seller/partners/${table.partnerId}`);
  await page.getByRole("button", { name: "Sửa quán" }).click();
  const form = page.getByRole("dialog");
  await form.getByRole("combobox", { name: "Sale" }).click();
  await page.getByRole("option", { name: saleName, exact: true }).click();
  await form.getByLabel("% cho sale").fill("5");

  // 3. Quán đang gán sale hoạt động thì không tắt được.
  await expect(form.getByRole("switch", { name: /Đang hợp tác/ })).toBeDisabled();
  await expect(form.getByText(`Quán đang gán cho sale ${saleName}.`, { exact: false })).toBeVisible();
  await form.getByRole("button", { name: "Lưu" }).click();
  await expect(form).toBeHidden();

  await page.goto("/seller/partners");
  await expect(page.getByRole("row", { name: new RegExp(table.partnerName) })).toContainText(`${saleName} · 5%`);

  // 4. Khách đặt, người bán nhận → mang ra → thu tiền.
  const id = await placeOrder(customerPage, table);
  await seller.transition(id, "sent", "accepted");
  await seller.transition(id, "accepted", "delivering");
  await seller.transition(id, "delivering", "paid", { payment_method: "cash" });

  // 5. Báo cáo theo sale: 1 đơn, 5% của 15.000đ = 750đ, mở ra thấy quán ở 5%.
  await page.goto("/seller/reports");
  await page.getByRole("button", { name: "Theo sale" }).click();
  await expect(page).toHaveURL(/view=sale/);
  await page.locator("#report-sale").click();
  await page.getByRole("option", { name: saleName, exact: true }).click();
  const row = page.getByRole("row", { name: new RegExp(saleName) });
  await expect(row).toContainText("15.000đ");
  await expect(page.getByTestId("sale-commission-total-net")).toHaveText(/750đ/);
  await row.getByRole("button", { name: `Xem 1 quán của ${saleName}` }).click();
  await expect(page.getByRole("row", { name: new RegExp(table.partnerName) })).toContainText("5% tại quán");

  // 6. Điều chỉnh -1.000đ cho sale: phải trả giảm 1.000đ.
  const adjForm = page.locator("form").filter({ has: page.getByRole("button", { name: "Ghi điều chỉnh" }) });
  await expect(adjForm.getByRole("combobox", { name: "Sale" })).toHaveText(saleName);
  await adjForm.getByLabel(/Số tiền/).fill("-1000");
  await adjForm.getByLabel("Lý do").fill("Khách trả lại ly");
  await adjForm.getByRole("button", { name: "Ghi điều chỉnh" }).click();
  await expect(page.getByTestId("sale-commission-total-net")).toHaveText(/-250đ/);

  const report = await seller.saleCommission((await seller.saleByName(saleName)).id);
  expect(report.rows[0]).toMatchObject({ paid_count: 1, revenue: 15000, commission: 750, adjustments_total: -1000, net: -250 });

  // 7. Tắt sale → quán được ngừng hợp tác.
  await page.goto("/seller/sales");
  await page.getByRole("button", { name: saleName, exact: true }).click();
  const editSale = page.getByRole("dialog");
  await editSale.getByRole("switch", { name: "Đang hoạt động" }).click();
  await editSale.getByRole("button", { name: "Lưu" }).click();
  await expect(editSale).toBeHidden();
  await expect(page.getByRole("row", { name: new RegExp(saleName) })).toContainText("Đã tắt");

  await page.goto(`/seller/partners/${table.partnerId}`);
  await page.getByRole("button", { name: "Sửa quán" }).click();
  const off = page.getByRole("dialog");
  const active = off.getByRole("switch", { name: /Đang hợp tác/ });
  await expect(active).toBeEnabled();
  await active.click();
  await off.getByRole("button", { name: "Lưu" }).click();
  await expect(off).toBeHidden();
  await expect(page.getByText("Ngừng", { exact: true })).toBeVisible();
});

test("sale đã tắt lúc thu tiền thì đơn không tính hoa hồng sale", async ({ customerPage, seller, table }) => {
  const sale = await seller.createSale(uniq("Sale E2E tắt"), "week");
  await seller.assignSale(table.partnerId, sale.id, 0.05);
  const id = await placeOrder(customerPage, table);
  await seller.transition(id, "sent", "accepted");
  await seller.transition(id, "accepted", "delivering");
  await seller.setSaleActive(sale.id, false);
  await seller.transition(id, "delivering", "paid", { payment_method: "cash" });

  // Sale đã tắt, không có đơn nào chốt cho sale: lọc đúng sale vẫn trả về dòng 0đ.
  const report = await seller.saleCommission(sale.id);
  expect(report.rows[0]).toMatchObject({ paid_count: 0, commission: 0, net: 0 });
  // Hoa hồng của quán vẫn tính như cũ.
  const partner = await seller.commission(table.partnerId);
  expect(partner.rows[0]).toMatchObject({ paid_count: 1, commission: 2250 });
});

