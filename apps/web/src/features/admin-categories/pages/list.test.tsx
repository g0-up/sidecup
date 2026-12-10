import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminMock } from "@/mocks/admin-handlers";
import { withQuery } from "@/test/render";
import { Component as CategoryListPage } from "./list";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const rowOf = async (name: string) => (await screen.findByRole("cell", { name })).closest("tr")!;

describe("Danh mục", () => {
  beforeEach(() => resetAdminMock());

  it("liệt kê theo thứ tự kèm số món", async () => {
    render(withQuery(<CategoryListPage />));

    const coffee = await rowOf("Cà phê");
    expect(coffee).toHaveTextContent(/Cà phê\s*(Thứ tự )?1\s*2( món)?/);
    const names = screen.getAllByRole("row").slice(1).map((r) => within(r).getAllByRole("cell")[0].textContent);
    expect(names).toEqual(["Bán chạy", "Cà phê", "Trà", "Đồ ăn"]);
  });

  it("thêm danh mục; trùng tên thì báo lỗi ngay trong hộp thoại", async () => {
    render(withQuery(<CategoryListPage />));

    await userEvent.click(await screen.findByRole("button", { name: /Thêm danh mục/ }));
    let dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
    expect(await within(dialog).findByText("Nhập tên danh mục")).toBeInTheDocument();

    await userEvent.type(within(dialog).getByLabelText("Tên danh mục"), "trà");
    await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
    expect(await within(dialog).findByText("Đã có danh mục tên này")).toBeInTheDocument();

    await userEvent.clear(within(dialog).getByLabelText("Tên danh mục"));
    await userEvent.type(within(dialog).getByLabelText("Tên danh mục"), "  Đá xay ");
    await userEvent.clear(within(dialog).getByLabelText("Thứ tự"));
    await userEvent.type(within(dialog).getByLabelText("Thứ tự"), "5");
    await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await rowOf("Đá xay")).toHaveTextContent(/5\s*0/);

    await userEvent.click(screen.getByRole("button", { name: "Sửa Đá xay" }));
    dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByLabelText("Tên danh mục")).toHaveValue("Đá xay");
    expect(within(dialog).getByLabelText("Thứ tự")).toHaveValue(5);
  });

  it("xoá cần xác nhận và nói rõ món vẫn còn", async () => {
    render(withQuery(<CategoryListPage />));

    await userEvent.click(await screen.findByRole("button", { name: "Xoá Cà phê" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Xoá danh mục Cà phê?");
    expect(confirm).toHaveTextContent("Các món vẫn còn, chỉ bỏ khỏi danh mục này.");
    await userEvent.click(within(confirm).getByRole("button", { name: "Giữ lại" }));
    expect(screen.getByRole("cell", { name: "Cà phê" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Xoá Cà phê" }));
    await userEvent.click(await screen.findByRole("button", { name: "Xoá danh mục" }));
    await waitFor(() => expect(screen.queryByRole("cell", { name: "Cà phê" })).not.toBeInTheDocument());
    expect(screen.getByRole("cell", { name: "Trà" })).toBeInTheDocument();
  });
});
