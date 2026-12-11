import { addToCart, expect, openCartAndFillPhone, test, uniq } from "./fixtures";

// Ưu đãi: người bán tạo "Giảm 10% cả đơn" cho quán → khách chọn trong giỏ → đơn và thẻ người bán có dòng giảm
// → người bán tắt thì ưu đãi biến mất khỏi giỏ đang mở nhờ menu.updated.
test("ưu đãi: tạo, khách chọn, đơn và thẻ có dòng giảm, tắt thì biến mất", async ({
  sellerPage: page,
  customerPage,
  table,
}) => {
  const name = uniq("Giảm 10%");

  // 1. Tạo ưu đãi qua giao diện, chỉ gán cho quán của spec này (DB e2e dùng chung giữa các spec).
  await page.goto("/seller/campaigns");
  await page.getByRole("button", { name: "Tạo ưu đãi" }).first().click();
  await page.getByRole("button", { name: /^Giảm giá cả đơn/ }).click();
  await page.getByRole("button", { name: "Giảm %" }).click();
  await expect(page.getByRole("button", { name: "Giảm %" })).toHaveAttribute("aria-pressed", "true");
  await page.getByLabel("Mức giảm").fill("10");
  await page.getByRole("textbox", { name: "Tên hiện cho khách" }).fill(name);
  await page.getByLabel(table.partnerName, { exact: true }).check();
  await page.getByRole("checkbox", { name: "Bật ngay sau khi lưu" }).check();
  await page.getByRole("button", { name: "Tạo ưu đãi" }).click();
  await expect(page).toHaveURL(/\/seller\/campaigns$/);
  const campaign = page.getByRole("article").filter({ has: page.getByRole("heading", { name, exact: true }) });
  await expect(campaign).toContainText("Đang chạy");

  // 2. Khách thêm 1 trà đá (15.000đ), mở giỏ, chọn ưu đãi: giảm 1.500đ, tổng 13.500đ.
  await customerPage.goto(`/t/${table.token}`);
  await addToCart(customerPage, table.tea.name);
  const sheet = await openCartAndFillPhone(customerPage);
  const offer = sheet.getByRole("radio", { name: new RegExp(name) });
  await expect(offer).toContainText("−1.500đ");
  await offer.click();
  await expect(offer).toHaveAttribute("aria-checked", "true");
  await expect(sheet.getByText(`Ưu đãi ${name}`)).toBeVisible();
  await expect(sheet.getByText("Tổng").locator("xpath=following-sibling::*[1]")).toHaveText("13.500đ");

  // 3. Đặt đơn: trang đơn có dòng ưu đãi.
  await sheet.getByRole("button", { name: "Đặt nước" }).click();
  await customerPage.waitForURL(/\/o\/[0-9a-f-]{36}$/);
  await expect(customerPage.getByText(`Ưu đãi ${name}`)).toBeVisible();
  await expect(customerPage.getByText("−1.500đ").first()).toBeVisible();

  // 4. Thẻ đơn của người bán có nhãn giảm; tổng là số khách phải trả (VietQR dùng chính tổng này).
  await page.goto("/seller");
  const card = page.getByRole("article").filter({ hasText: table.partnerName });
  await expect(card).toContainText("Ưu đãi −1.500đ");
  await expect(card).toContainText("13.500đ");

  // 5. Khách mở giỏ lại (trang vẫn mở); người bán tắt ưu đãi thì thẻ biến mất trong 5 giây.
  await customerPage.goto(`/t/${table.token}`);
  await addToCart(customerPage, table.tea.name);
  await customerPage.getByRole("button", { name: /Xem giỏ/ }).click();
  const again = customerPage.getByRole("dialog", { name: "Giỏ của bạn" }).getByRole("radio", { name: new RegExp(name) });
  await expect(again).toBeVisible();

  await page.goto("/seller/campaigns");
  const sw = campaign.getByRole("switch", { name: `Bật ${name}` });
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
  await expect(again).toBeHidden({ timeout: 5000 });
});
