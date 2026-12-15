import { expect, placeOrder, test } from "./fixtures";

test("người bán từ chối (xác nhận hai bước) → khách thấy lời xin lỗi món tạm hết", async ({ customerPage, sellerPage, table }) => {
  await sellerPage.goto("/seller");
  await placeOrder(customerPage, table);

  const card = sellerPage.getByRole("article").filter({ hasText: table.partnerName });
  await card.getByRole("button", { name: "Từ chối" }).click();
  const confirm = sellerPage.getByRole("alertdialog");
  await expect(confirm).toContainText("Từ chối đơn này?");
  await confirm.getByRole("button", { name: "Xác nhận" }).click();

  await expect(card).toBeHidden();
  await expect(customerPage.getByText("Xin lỗi quý khách, món đang tạm hết")).toBeVisible();
  await expect(customerPage.getByText("Tiện xin phép liên hệ trực tiếp với quý khách trong 5 phút để đổi món")).toBeVisible();
});
