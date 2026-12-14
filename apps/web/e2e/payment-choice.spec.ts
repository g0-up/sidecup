import { expect, placeOrder, test } from "./fixtures";

// Trả lại tài khoản ngân hàng như trước khi chạy, để không xoá cấu hình thật của stack dev.
let before: { bin: string; account: string; name: string };
test.beforeEach(async ({ seller }) => {
  before = await seller.bank();
});
test.afterEach(async ({ seller }) => {
  await seller.setBank(before.bin, before.account, before.name);
});

// Khách chọn chuyển khoản ngay sau khi đặt → người bán thấy lựa chọn → mã hiện khi quán nhận đơn
// → lựa chọn giữ nguyên sau khi tải lại → người bán xác nhận đã nhận tiền.
test("khách chọn chuyển khoản: mã hiện khi quán nhận đơn, người bán xác nhận đã nhận tiền", async ({
  customerPage,
  sellerPage,
  seller,
  table,
}) => {
  await seller.setBank("970415", "0123456789", "NGUYEN VAN A");
  await sellerPage.goto("/seller");
  await expect(sellerPage.getByRole("region", { name: "Đã gửi" })).toBeVisible();

  await placeOrder(customerPage, table);
  const code = (await customerPage.getByText(/^Đơn #/).textContent())!.replace("Đơn #", "").trim();
  const choices = customerPage.getByRole("radiogroup", { name: "Bạn muốn trả tiền thế nào?" });
  await choices.getByRole("radio", { name: /Chuyển khoản ngay/ }).click();
  await customerPage.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await expect(customerPage.getByText(/Mã chuyển khoản sẽ hiện ngay khi quán nhận đơn/)).toBeVisible();
  await expect(choices).toHaveCount(0);

  const card = sellerPage.getByRole("article").filter({ hasText: table.partnerName });
  await expect(card.getByText("Khách chọn chuyển khoản")).toBeVisible();
  await card.getByRole("button", { name: "Nhận đơn" }).click();

  // Mã hiện qua realtime, không tải lại trang khách.
  const details = customerPage.getByRole("region", { name: "Thông tin chuyển khoản" });
  await expect(details.getByText("0123456789")).toBeVisible();
  await expect(details.getByRole("definition").filter({ hasText: code })).toHaveText(code);
  await expect(details.getByRole("img", { name: "Mã VietQR" })).toBeVisible();

  await customerPage.reload();
  await expect(details.getByText("0123456789")).toBeVisible();
  await expect(customerPage.getByRole("radiogroup")).toHaveCount(0);

  await card.getByRole("button", { name: "Mang ra bàn" }).click();
  await expect(card.getByRole("button").first()).toHaveText("Chuyển khoản");
  await card.getByRole("button", { name: "Chuyển khoản" }).click();
  const dialog = sellerPage.getByRole("dialog");
  await expect(dialog.getByText(/Khách đã chọn chuyển khoản trước/)).toBeVisible();
  await dialog.getByRole("button", { name: "Đã nhận tiền" }).click();

  await expect(customerPage.getByText("Đã thanh toán · Chuyển khoản")).toBeVisible();
});

test("quán chưa cài ngân hàng: khách không có lựa chọn, chỉ trả khi nhận", async ({ customerPage, seller, table }) => {
  await seller.setBank("", "");
  await placeOrder(customerPage, table);
  await expect(customerPage.getByText("Trả tiền khi nhận nước: tiền mặt hoặc chuyển khoản")).toBeVisible();
  await expect(customerPage.getByRole("radiogroup")).toHaveCount(0);
});
