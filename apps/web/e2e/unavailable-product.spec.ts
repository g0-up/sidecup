import { addToCart, expect, openCartAndFillPhone, test } from "./fixtures";

test("một loại hết khi đang trong giỏ: chỉ dòng loại đó báo Hết món, nút đặt khoá tới khi bỏ dòng", async ({
  customerPage,
  seller,
  table,
}) => {
  await seller.putVariant(table.tea.id, "hot", { volume_ml: 360, price: 12000 });
  await customerPage.goto(`/t/${table.token}`);
  await addToCart(customerPage, table.tea.name, "cold");
  await addToCart(customerPage, table.tea.name, "hot");
  await addToCart(customerPage, table.water.name);
  const sheet = await openCartAndFillPhone(customerPage);
  const submit = sheet.getByRole("button", { name: "Đặt nước" });
  await expect(submit).toBeEnabled();

  await seller.setVariantAvailable(table.tea.id, "cold", false);

  // menu.updated qua WebSocket (≤ 2s); fallback polling 15s vẫn nằm trong timeout.
  const out = sheet.getByRole("listitem").filter({ hasText: "Hết món" });
  await expect(out).toHaveCount(1, { timeout: 20_000 });
  await expect(out).toContainText("Lạnh · 500ml");
  await expect(submit).toBeDisabled();
  await expect(sheet.getByText("Bỏ món đã hết khỏi giỏ để đặt")).toBeVisible();

  await out.getByRole("button", { name: "Bỏ" }).click();
  await expect(submit).toBeEnabled();
  await submit.click();
  await customerPage.waitForURL(/\/o\//);

  const [order] = await seller.ordersOf(table.partnerId);
  expect(order.items.map((i) => [i.product_id, i.temperature])).toEqual(
    expect.arrayContaining([
      [table.tea.id, "hot"],
      [table.water.id, "cold"],
    ]),
  );
  expect(order.items).toHaveLength(2);
  await seller.setVariantAvailable(table.tea.id, "cold", true);
});
