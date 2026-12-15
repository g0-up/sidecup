import { acceptOrder, expect, placeOrder, test } from "./fixtures";

// Trả lại tài khoản ngân hàng như trước khi chạy, để không xoá cấu hình thật của stack dev.
let before: { bin: string; account: string; name: string };
test.beforeEach(async ({ seller }) => {
  before = await seller.bank();
});
test.afterEach(async ({ seller }) => {
  await seller.setBank(before.bin, before.account, before.name);
});

// Quán nhận đơn → khách mới được hỏi cách trả → chọn chuyển khoản thì thấy mã ngay, người bán thấy lựa chọn
// → lựa chọn giữ nguyên sau khi tải lại → người bán xem lại mã rồi bấm Đã giao.
test("khách chọn chuyển khoản sau khi quán nhận đơn: mã hiện ngay, Đã giao ghi chuyển khoản", async ({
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
  await expect(customerPage.getByRole("heading", { level: 1, name: "Đã gửi đơn, chờ quán xác nhận" })).toBeVisible();
  await expect(choices).toHaveCount(0);

  const card = sellerPage.getByRole("article").filter({ hasText: table.partnerName });
  await acceptOrder(sellerPage, card);

  // Nhóm chọn hiện qua realtime, không tải lại trang khách; chọn xong là thấy mã.
  await choices.getByRole("radio", { name: /Chuyển khoản ngay/ }).click();
  await customerPage.getByRole("button", { name: "Xác nhận", exact: true }).click();
  await expect(choices).toHaveCount(0);
  await expect(card.getByText("Khách chọn chuyển khoản")).toBeVisible();
  const details = customerPage.getByRole("region", { name: "Thông tin chuyển khoản" });
  await expect(details.getByText("0123456789")).toBeVisible();
  await expect(details.getByRole("definition").filter({ hasText: code })).toHaveText(code);
  await expect(details.getByRole("img", { name: "Mã VietQR" })).toBeVisible();

  await customerPage.reload();
  await expect(details.getByText("0123456789")).toBeVisible();
  await expect(customerPage.getByRole("radiogroup")).toHaveCount(0);

  await card.getByRole("button", { name: "Mang ra bàn" }).click();
  await card.getByRole("button", { name: "Xem mã QR" }).click();
  const dialog = sellerPage.getByRole("dialog");
  await expect(dialog.getByText(/Khách đã chọn chuyển khoản trước/)).toBeVisible();
  await expect(dialog.getByRole("img", { name: "Mã VietQR" })).toBeVisible();
  await dialog.getByRole("button", { name: "Đóng" }).first().click();
  // Xem mã không đóng đơn: thẻ vẫn ở bước mang ra.
  await expect(customerPage.getByRole("heading", { level: 1, name: "Nước đang được mang ra bàn" })).toBeVisible();
  await card.getByRole("button", { name: "Đã giao" }).click();

  await expect(customerPage.getByText("Đã thanh toán · Chuyển khoản")).toBeVisible();
});

test("quán chưa cài ngân hàng: khách không có lựa chọn, chỉ trả khi nhận", async ({ customerPage, seller, table }) => {
  await seller.setBank("", "");
  await placeOrder(customerPage, table);
  await expect(customerPage.getByText("Trả tiền khi nhận nước: tiền mặt hoặc chuyển khoản")).toBeVisible();
  await expect(customerPage.getByRole("radiogroup")).toHaveCount(0);
});
