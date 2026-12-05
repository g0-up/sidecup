import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { createMemoryRouter, RouterProvider } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MOCK_MENU_ID, resetAdminMock } from "@/mocks/admin-handlers";
import { server } from "@/test/msw-server";
import { withQuery } from "@/test/render";
import type { MenuInput } from "../api";
import { Component as MenuDetailPage } from "./detail";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

function renderDetail(id = MOCK_MENU_ID) {
  const router = createMemoryRouter([{ path: "/seller/menus/:id", element: <MenuDetailPage /> }], {
    initialEntries: [`/seller/menus/${id}`],
  });
  render(withQuery(<RouterProvider router={router} />));
  return router;
}

function capturePut() {
  const sent: MenuInput[] = [];
  server.use(
    http.put("/api/seller/menus/:id", async ({ request }) => {
      sent.push((await request.json()) as MenuInput);
      return HttpResponse.json({ error: { code: "INTERNAL", message: "Lỗi thử" } }, { status: 500 });
    }),
  );
  return sent;
}

describe("Trang sửa menu", () => {
  beforeEach(() => resetAdminMock());

  it("bỏ tích thì khoá ô giá và bỏ món khỏi menu; ô giá trống gửi null", async () => {
    const sent = capturePut();
    renderDetail();

    const bacXiu = await screen.findByRole("checkbox", { name: "Bạc xỉu" });
    expect(bacXiu).toBeChecked();
    // Loại món và dung tích đọc kèm, để hai món cùng tên không bị nhầm.
    expect(bacXiu).toHaveAccessibleDescription("Lạnh · 500ml");
    expect(screen.getByLabelText("Giá menu Bạc xỉu")).toHaveAccessibleDescription("Lạnh · 500ml");
    await userEvent.click(bacXiu);
    expect(screen.getByLabelText("Giá menu Bạc xỉu")).toBeDisabled();

    await userEvent.type(screen.getByLabelText("Giá menu Cà phê sữa đá"), "20000");
    await userEvent.click(screen.getByRole("button", { name: "Lưu menu" }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].name).toBe("Menu chung");
    expect(sent[0].items).toEqual(
      expect.arrayContaining([
        { product_id: "p-cfsd", price: 20000 },
        { product_id: "p-nuoc", price: null },
      ]),
    );
    expect(sent[0].items.map((i) => i.product_id)).not.toContain("p-bacxiu");
  });

  it("món của menu chưa có trong danh mục đã tải thì lưu vẫn giữ, không bỏ ngầm", async () => {
    const sent = capturePut();
    const { products } = (await (await fetch("/api/seller/products")).json()) as { products: { id: string }[] };
    server.use(
      http.get("/api/seller/products", () => HttpResponse.json({ products: products.filter((p) => p.id !== "p-nuoc") })),
    );
    renderDetail();

    await userEvent.click(await screen.findByRole("checkbox", { name: "Bạc xỉu" }));
    expect(screen.queryByRole("checkbox", { name: "Nước suối" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Lưu menu" }));

    await waitFor(() => expect(sent).toHaveLength(1));
    const ids = sent[0].items.map((i) => i.product_id);
    expect(ids).toContain("p-nuoc");
    expect(ids).not.toContain("p-bacxiu");
  });

  it("món hết vẫn hiện nhãn Hết món và tích được", async () => {
    const sent = capturePut();
    renderDetail();

    const traDao = await screen.findByRole("checkbox", { name: "Trà đào cam sả" });
    const row = traDao.closest("tr");
    expect(row && within(row).getByText("Hết món")).toBeInTheDocument();
    await userEvent.click(traDao);
    expect(traDao).not.toBeChecked();
    await userEvent.click(traDao);
    await userEvent.click(screen.getByRole("button", { name: "Lưu menu" }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].items.map((i) => i.product_id)).toContain("p-tradao");
  });

  it("giá không hợp lệ báo dưới ô và không gửi", async () => {
    const sent = capturePut();
    renderDetail();

    await userEvent.type(await screen.findByLabelText("Giá menu Nước suối"), "10000001");
    await userEvent.click(screen.getByRole("button", { name: "Lưu menu" }));

    expect(await screen.findByText("Giá phải từ 0 đến 10.000.000")).toBeInTheDocument();
    expect(screen.getByLabelText("Giá menu Nước suối")).toHaveAttribute("aria-invalid", "true");
    expect(sent).toHaveLength(0);
  });

  it("lưu thành công giữ giá riêng vừa nhập", async () => {
    renderDetail();

    await userEvent.type(await screen.findByLabelText("Giá menu Nước suối"), "12000");
    await userEvent.click(screen.getByRole("button", { name: "Lưu menu" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Lưu menu" })).toBeEnabled());
    expect(await screen.findByLabelText("Giá menu Nước suối")).toHaveValue("12000");
  });

  it("menu không tồn tại thì báo, không có nút thử lại", async () => {
    renderDetail("00000000-0000-4000-9000-00000000dead");

    expect(await screen.findByText("Không tìm thấy menu")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
  });

  it("nhân bản điền sẵn tên bản sao, trùng tên báo ngay trong hộp, xong thì mở menu mới", async () => {
    const router = renderDetail();

    await userEvent.click(await screen.findByRole("button", { name: /Nhân bản/ }));
    const dialog = await screen.findByRole("dialog");
    const name = within(dialog).getByLabelText("Tên menu");
    expect(name).toHaveValue("Menu chung (bản sao)");

    await userEvent.clear(name);
    await userEvent.type(name, "menu CHUNG");
    await userEvent.click(within(dialog).getByRole("button", { name: "Nhân bản" }));
    expect(await within(dialog).findByText("Đã có menu tên này")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    await userEvent.clear(name);
    await userEvent.type(name, "Menu tối");
    await userEvent.click(within(dialog).getByRole("button", { name: "Nhân bản" }));

    await waitFor(() => expect(router.state.location.pathname).not.toBe(`/seller/menus/${MOCK_MENU_ID}`));
    expect(await screen.findByRole("heading", { name: "Menu tối" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    // Bản sao có đủ món của menu gốc, chưa có quán nào dùng.
    expect(await screen.findByRole("checkbox", { name: "Bạc xỉu" })).toBeChecked();
    expect(screen.getByText(/Chưa quán nào dùng menu này/)).toBeInTheDocument();
  });
});
