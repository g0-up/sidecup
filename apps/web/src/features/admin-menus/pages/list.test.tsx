import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminMock } from "@/mocks/admin-handlers";
import { withQuery } from "@/test/render";
import { Component as MenuListPage } from "./list";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

function renderList() {
  const router = createMemoryRouter(
    [
      { path: "/seller/menus", element: <MenuListPage /> },
      { path: "/seller/menus/:id", element: <p>Trang menu</p> },
    ],
    { initialEntries: ["/seller/menus"] },
  );
  render(withQuery(<RouterProvider router={router} />));
  return router;
}

describe("Danh sách menu", () => {
  beforeEach(() => resetAdminMock());

  it("menu đang có quán dùng thì không xoá được", async () => {
    renderList();

    expect(await screen.findByRole("button", { name: "Xoá Menu chung" })).toBeDisabled();
  });

  it("tạo menu rỗng rồi mở trang sửa; xoá được menu chưa có quán", async () => {
    const router = renderList();

    await userEvent.click(await screen.findByRole("button", { name: /Thêm menu/ }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByRole("button", { name: "Tạo menu" }));
    expect(await within(dialog).findByText("Nhập tên menu")).toBeInTheDocument();

    await userEvent.type(within(dialog).getByLabelText("Tên menu"), "  Menu sáng  ");
    await userEvent.click(within(dialog).getByRole("button", { name: "Tạo menu" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/seller\/menus\/[0-9a-f-]{36}$/));

    await router.navigate("/seller/menus");
    const row = (await screen.findByRole("link", { name: "Menu sáng" })).closest("tr");
    expect(row).not.toBeNull();
    expect(row).toHaveTextContent(/0 món.*0 quán/);

    await userEvent.click(screen.getByRole("button", { name: "Xoá Menu sáng" }));
    await userEvent.click(await screen.findByRole("button", { name: "Xoá menu" }));
    await waitFor(() => expect(screen.queryByRole("link", { name: "Menu sáng" })).not.toBeInTheDocument());
    expect(screen.getByRole("link", { name: "Menu chung" })).toBeInTheDocument();
  });
});
