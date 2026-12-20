import { addToCart, expect, openCartAndFillPhone, test, uniq } from "./fixtures";

// Ô datetime-local của form nhận giờ Việt Nam ("YYYY-MM-DDTHH:mm"), bất kể múi giờ của máy chạy test.
function vnInput(ms: number) {
  return new Date(ms + 7 * 3_600_000).toISOString().slice(0, 16);
}

// Giảm toàn menu: người bán tạo đợt −5% cho quán → menu khách có banner và giá gạch → giỏ cộng thêm ưu đãi khách chọn
// → đơn và thẻ người bán có dòng tên đợt → người bán tắt đợt thì menu đang mở về giá gốc nhờ menu.updated.
test("giảm toàn menu: tạo đợt, khách thấy giá giảm, cộng với ưu đãi, tắt thì về giá gốc", async ({
  sellerPage: page,
  customerPage,
  seller,
  table,
}) => {
  const name = uniq("Khai trương");
  const offerName = uniq("Giảm 10%");
  let campaignId: string | undefined;

  try {
    // 1. Tạo đợt qua giao diện, chỉ gán cho quán của spec này (DB e2e dùng chung giữa các spec).
    // Bắt đầu lùi một phút để đợt chạy ngay.
    const now = Date.now();
    await page.goto("/seller/campaigns");
    await page.getByRole("link", { name: "Tạo đợt giảm" }).click();
    await page.getByRole("textbox", { name: "Tên đợt" }).fill(name);
    await page.getByRole("button", { name: "5%", exact: true }).click();
    await page.getByRole("button", { name: table.partnerName, exact: true }).click();
    await page.getByLabel("Bắt đầu", { exact: true }).fill(vnInput(now - 60_000));
    await page.getByLabel("Kết thúc", { exact: true }).fill(vnInput(now + 86_400_000));
    await page.getByRole("button", { name: "Lưu", exact: true }).click();
    await expect(page).toHaveURL(/\/seller\/campaigns$/);
    const card = page.getByRole("article", { name, exact: true });
    await expect(card).toContainText("Đang chạy");
    await expect(card).toContainText("−5%");

    // Ưu đãi 10% cả đơn cho cùng quán, tạo qua API: luồng tạo ưu đãi đã có spec riêng.
    campaignId = (await seller.createPercentCampaign(offerName, 10, table.partnerId)).id;

    // 2. Menu khách: banner tên đợt, trà đá 15.000đ gạch ngang cạnh 14.500đ (−5% làm tròn lên 500đ).
    await customerPage.goto(`/t/${table.token}`);
    await expect(customerPage.getByText(`${name} −5% toàn menu`)).toBeVisible();
    await expect(customerPage.locator("s", { hasText: "15.000đ" }).first()).toBeVisible();
    await expect(customerPage.getByText("14.500đ").first()).toBeVisible();

    // 3. Giỏ: Giá gốc 15.000đ, dòng tên đợt −500đ; chọn thêm ưu đãi 10% trên giá bán: −1.450đ, tổng 13.050đ.
    await addToCart(customerPage, table.tea.name);
    const sheet = await openCartAndFillPhone(customerPage);
    const total = sheet.getByText("Tổng", { exact: true }).locator("xpath=following-sibling::*[1]");
    await expect(sheet.getByText("Giá gốc").locator("xpath=following-sibling::*[1]")).toHaveText("15.000đ");
    await expect(sheet.getByText(`${name} −5%`).locator("xpath=following-sibling::*[1]")).toHaveText("−500đ");
    await expect(total).toHaveText("14.500đ");
    const offer = sheet.getByRole("radio", { name: new RegExp(offerName) });
    await expect(offer).toContainText("−1.450đ");
    await offer.click();
    await expect(offer).toHaveAttribute("aria-checked", "true");
    await expect(total).toHaveText("13.050đ");

    // 4. Đặt đơn: trang đơn có Giá gốc, dòng tên đợt và dòng ưu đãi.
    await sheet.getByRole("button", { name: "Đặt nước" }).click();
    await customerPage.waitForURL(/\/o\/[0-9a-f-]{36}$/);
    await expect(customerPage.getByText("Giá gốc")).toBeVisible();
    await expect(customerPage.getByText(`${name} −5%`)).toBeVisible();
    await expect(customerPage.getByText(`Ưu đãi ${offerName}`)).toBeVisible();
    await expect(customerPage.getByText("13.050đ").first()).toBeVisible();

    // 5. Thẻ đơn người bán: chip tên đợt và tổng khách trả.
    await page.goto("/seller");
    const order = page.getByRole("article").filter({ hasText: table.partnerName });
    await expect(order).toContainText(`${name} −5%: −500đ`);
    await expect(order).toContainText("13.050đ");

    // 6. Khách mở lại menu (trang vẫn mở); người bán tắt đợt thì banner và giá gạch biến mất trong 5 giây.
    await customerPage.goto(`/t/${table.token}`);
    const banner = customerPage.getByText(`${name} −5% toàn menu`);
    await expect(banner).toBeVisible();

    await page.goto("/seller/campaigns");
    const sw = page.getByRole("switch", { name: `Bật ${name}` });
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await expect(banner).toBeHidden({ timeout: 5000 });
    await expect(customerPage.locator("s", { hasText: "15.000đ" })).toHaveCount(0);
  } finally {
    // Dọn để quán dùng chung không còn đợt/ưu đãi khi spec khác chạy lại cùng DB.
    if (campaignId) await seller.deleteCampaign(campaignId);
    for (const d of (await seller.menuDiscounts()).filter((x) => x.name === name)) await seller.deleteMenuDiscount(d.id);
  }
});
