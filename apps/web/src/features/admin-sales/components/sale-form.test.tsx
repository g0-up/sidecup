import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminMock } from "@/mocks/admin-handlers";
import { withQuery } from "@/test/render";
import { Component as SaleListPage } from "../pages/list";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

function renderPage() {
  render(
    withQuery(
      <MemoryRouter>
        <SaleListPage />
      </MemoryRouter>,
    ),
  );
}

async function openNew() {
  await userEvent.click(await screen.findByRole("button", { name: /Thêm sale/ }));
  return screen.findByRole("dialog");
}

describe("Form sale", () => {
  beforeEach(() => resetAdminMock());

  it("kiểm tên ở phía client", async () => {
    renderPage();
    const dialog = await openNew();
    await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
    expect(await within(dialog).findByText("Nhập tên sale")).toBeInTheDocument();

    await userEvent.type(within(dialog).getByLabelText("Tên sale"), "a".repeat(101));
    await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
    expect(await within(dialog).findByText("Tên sale tối đa 100 ký tự")).toBeInTheDocument();
  });

  it("tên trùng (không phân biệt hoa thường) báo ngay ở ô tên", async () => {
    renderPage();
    const dialog = await openNew();
    await userEvent.type(within(dialog).getByLabelText("Tên sale"), "anh tuấn");
    await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

    expect(await within(dialog).findByText("Đã có sale tên này")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Tên sale")).toHaveAttribute("aria-invalid", "true");
  });

  it("thêm sale mới, mặc định trả theo tháng và chưa có quán", async () => {
    renderPage();
    const dialog = await openNew();
    expect(within(dialog).getByRole("combobox", { name: "Kỳ trả" })).toHaveTextContent("Theo tháng");
    expect(within(dialog).queryByText("Quán đang phụ trách")).not.toBeInTheDocument();
    await userEvent.type(within(dialog).getByLabelText("Tên sale"), "  Cô Ba  ");
    await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    const row = (await screen.findByRole("button", { name: "Cô Ba" })).closest("tr");
    expect(row).toHaveTextContent(/Đang hoạt động.*Theo tháng.*Chưa có quán/);
  });

  it("sửa sale: xem quán đang gán; tắt sale hiện ghi chú, lưu xong chuyển sang Đã tắt", async () => {
    renderPage();
    const row = (await screen.findByRole("button", { name: "Anh Tuấn" })).closest("tr");
    expect(row).toHaveTextContent(/Quán Mây · 4%.*Quán test · 5%/);
    // Sale đã tắt xếp sau sale đang hoạt động.
    expect(screen.getAllByRole("row").map((r) => r.textContent)).toEqual([
      expect.stringContaining("Sale"),
      expect.stringContaining("Anh Tuấn"),
      expect.stringContaining("Chị Hạnh"),
    ]);

    await userEvent.click(screen.getByRole("button", { name: "Anh Tuấn" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Quán Mây · 4%")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Mở trang Quán" })).toHaveAttribute("href", "/seller/partners");
    expect(within(dialog).queryByText(/Tắt sale: các đơn thu tiền/)).not.toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("switch", { name: "Đang hoạt động" }));
    expect(within(dialog).getByText(/Tắt sale: các đơn thu tiền từ giờ không tính hoa hồng/)).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(screen.getByRole("button", { name: "Anh Tuấn" }).closest("tr")).toHaveTextContent("Đã tắt"));
  });
});
