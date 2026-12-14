import { addToCart, expect, test } from "./fixtures";

test("bỏ trống SĐT thì không đặt được; nhập số thì đặt được và người bán có link gọi", async ({
  customerPage,
  sellerPage,
  table,
}) => {
  await sellerPage.goto("/seller");
  await expect(sellerPage.getByRole("region", { name: "Đã gửi" })).toBeVisible();

  await customerPage.goto(`/t/${table.token}`);
  await addToCart(customerPage, table.tea.name);
  await customerPage.getByRole("button", { name: /Xem giỏ/ }).click();
  const sheet = customerPage.getByRole("dialog", { name: "Giỏ của bạn" });
  const phone = sheet.getByLabel("Số điện thoại");
  const submit = sheet.getByRole("button", { name: "Đặt nước" });
  await expect(phone).toHaveValue("");
  await expect(submit).toBeDisabled();
  await expect(sheet.getByText("Nhập số điện thoại để đặt")).toBeVisible();

  await phone.fill("0901234567");
  await submit.click();
  await customerPage.waitForURL(/\/o\/[0-9a-f-]{36}$/);

  const card = sellerPage.getByRole("article").filter({ hasText: table.partnerName });
  await expect(card).toBeVisible();
  await expect(card.locator('a[href^="tel:"]')).toHaveCount(1);
});
