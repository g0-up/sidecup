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

  it("mỗi loại có ô giá riêng, gợi ý giá ở Bảng giá; bỏ tích thì khoá ô và bỏ món khỏi menu", async () => {
    const sent = capturePut();
    renderDetail();

    const cfs = await screen.findByRole("textbox", { name: "Giá menu Cà phê sữa lạnh" });
    expect(cfs).toHaveAttribute("placeholder", "25000");
    expect(cfs).toHaveAccessibleDescription("Bảng giá 25.000đ · 500ml");
    const cfsHot = screen.getByRole("textbox", { name: "Giá menu Cà phê sữa nóng" });
    expect(cfsHot).toHaveAttribute("placeholder", "22000");
    // Món chỉ có loại lạnh: không có ô giá nóng.
    expect(screen.queryByRole("textbox", { name: "Giá menu Bạc xỉu nóng" })).not.toBeInTheDocument();
    const bacXiu = screen.getByRole("checkbox", { name: "Bạc xỉu" });
    expect(within(bacXiu.closest("tr")!).getByText("Chưa có loại nóng")).toBeInTheDocument();
    expect(bacXiu).toBeChecked();
    await userEvent.click(bacXiu);
    expect(screen.getByRole("textbox", { name: "Giá menu Bạc xỉu lạnh" })).toBeDisabled();

    await userEvent.type(cfs, "20000");
    await userEvent.type(screen.getByRole("textbox", { name: "Giá menu Cacao bạc hà nóng" }), "28000");
    await userEvent.click(screen.getByRole("button", { name: "Lưu menu" }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].name).toBe("Menu chung");
    expect(sent[0].items).toEqual(
      expect.arrayContaining([
        { product_id: "p-cfsd", cold_price: 20000, hot_price: null, price: null },
        { product_id: "p-cacao", cold_price: null, hot_price: 28000, price: null },
        { product_id: "p-nuoc", cold_price: null, hot_price: null, price: null },
      ]),
    );
    expect(sent[0].items.map((i) => i.product_id)).not.toContain("p-bacxiu");
  });

  it("món chưa có loại ghi Chưa có loại, không có ô giá nhưng vẫn tích được", async () => {
    const sent = capturePut();
    const { products } = (await (await fetch("/api/seller/products")).json()) as { products: object[] };
    const bare = {
      id: "p-moi",
      name: "Trà tắc",
      kind: "drink",
      image_url: null,
      has_sweet: true,
      sort: 100,
      menu_ids: [],
      category_ids: [],
      variants: [],
    };
    server.use(http.get("/api/seller/products", () => HttpResponse.json({ products: [...products, bare] })));
    renderDetail();

    const box = await screen.findByRole("checkbox", { name: "Trà tắc" });
    expect(box).not.toBeChecked();
    expect(box).toHaveAccessibleDescription("Chưa có loại");
    expect(screen.queryByRole("textbox", { name: /Giá menu Trà tắc/ })).not.toBeInTheDocument();
    await userEvent.click(box);
    await userEvent.click(screen.getByRole("button", { name: "Lưu menu" }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].items).toContainEqual({ product_id: "p-moi", cold_price: null, hot_price: null, price: null });
  });

  it("đồ ăn có một ô Giá riêng, gửi qua trường price", async () => {
    const sent = capturePut();
    renderDetail();

    const food = await screen.findByRole("textbox", { name: "Giá riêng Bánh mì" });
    expect(food).toHaveAttribute("placeholder", "30000");
    expect(screen.queryByRole("textbox", { name: /Giá menu Bánh mì/ })).not.toBeInTheDocument();
    await userEvent.type(food, "28000");
    await userEvent.click(screen.getByRole("button", { name: "Lưu menu" }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].items).toContainEqual({ product_id: "p-banhmi", cold_price: null, hot_price: null, price: 28000 });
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

  it("loại đang hết vẫn hiện nhãn Hết và món tích được", async () => {
    const sent = capturePut();
    renderDetail();

    const traDao = await screen.findByRole("checkbox", { name: "Trà đào cam sả" });
    const row = traDao.closest("tr");
    expect(row && within(row).getByText("Hết")).toBeInTheDocument();
    await userEvent.click(traDao);
    expect(traDao).not.toBeChecked();
    await userEvent.click(traDao);
    await userEvent.click(screen.getByRole("button", { name: "Lưu menu" }));

    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].items.map((i) => i.product_id)).toContain("p-tradao");
  });

  it("giá không hợp lệ báo dưới đúng ô và không gửi", async () => {
    const sent = capturePut();
    renderDetail();

    await userEvent.type(await screen.findByRole("textbox", { name: "Giá menu Cacao bạc hà nóng" }), "10000001");
    await userEvent.click(screen.getByRole("button", { name: "Lưu menu" }));

    expect(await screen.findByText("Giá phải từ 0 đến 10.000.000")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Giá menu Cacao bạc hà nóng" })).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByRole("textbox", { name: "Giá menu Cacao bạc hà lạnh" })).toHaveAttribute("aria-invalid", "false");
    expect(sent).toHaveLength(0);
  });

  it("lưu thành công giữ giá riêng vừa nhập", async () => {
    renderDetail();

    await userEvent.type(await screen.findByRole("textbox", { name: "Giá menu Nước suối lạnh" }), "12000");
    await userEvent.click(screen.getByRole("button", { name: "Lưu menu" }));

    await waitFor(() => expect(screen.getByRole("button", { name: "Lưu menu" })).toBeEnabled());
    expect(await screen.findByRole("textbox", { name: "Giá menu Nước suối lạnh" })).toHaveValue("12000");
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
