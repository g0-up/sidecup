import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { createMemoryRouter, RouterProvider } from "react-router";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MOCK_PARTNER_ID, resetAdminMock } from "@/mocks/admin-handlers";
import { db } from "@/mocks/db";
import { server } from "@/test/msw-server";
import { withQuery } from "@/test/render";
import { campaignsRoutes as routes } from "../routes";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const SEED_ID = "00000000-0000-4000-b000-000000000001";

function renderAt(path: string) {
  const router = createMemoryRouter(
    routes.map((r) => ({ ...r, path: `/seller/${r.path}` })),
    { initialEntries: [path] },
  );
  render(withQuery(<RouterProvider router={router} />));
  return router;
}

// Ghi lại body gửi lên rồi để mock xử lý tiếp như thường.
function captureBody(method: "post" | "put", path: string) {
  const bodies: unknown[] = [];
  server.use(
    http[method](path, async ({ request }) => {
      bodies.push(await request.clone().json());
    }),
  );
  return bodies;
}

describe("Trang tạo/sửa ưu đãi", () => {
  beforeEach(() => {
    resetAdminMock();
    vi.mocked(toast.success).mockClear();
  });

  it("tạo Giảm giá cả đơn 10%: body đúng JSON server nhận", async () => {
    const bodies = captureBody("post", "/api/seller/campaigns");
    const router = renderAt("/seller/campaigns/new");
    await userEvent.click(await screen.findByRole("button", { name: /Giảm giá cả đơn/ }));
    // Bấm gợi ý tên thay vì gõ.
    await userEvent.click(screen.getByRole("button", { name: "Giảm 10% cả đơn" }));
    await userEvent.click(screen.getByRole("button", { name: "Chọn tất cả quán" }));
    await userEvent.click(screen.getByRole("button", { name: "Tạo ưu đãi" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/seller/campaigns"));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toEqual({
      name: "Giảm 10% cả đơn",
      description: "",
      active: true,
      kind: "order_discount",
      config: { type: "percent", value: 10 },
      conditions: [],
      limits: [],
      starts_at: null,
      ends_at: null,
      schedule: [],
      partner_ids: expect.arrayContaining([MOCK_PARTNER_ID]),
    });
    expect((bodies[0] as { partner_ids: string[] }).partner_ids).toHaveLength(3);
    expect(toast.success).toHaveBeenCalledWith('Đã tạo "Giảm 10% cả đơn"');
    // Mock có sẵn một ưu đãi cùng tên (server không bắt tên duy nhất).
    await waitFor(() => expect(screen.getAllByRole("heading", { name: "Giảm 10% cả đơn" })).toHaveLength(2));
  });

  it("mua 2 tặng 1: báo thiếu nhóm món, chọn danh mục rồi gửi đủ điều kiện, giới hạn và khung giờ", async () => {
    const bodies = captureBody("post", "/api/seller/campaigns");
    renderAt("/seller/campaigns/new");
    await userEvent.click(await screen.findByRole("button", { name: /Mua X tặng Y/ }));
    await userEvent.type(screen.getByRole("textbox", { name: "Tên hiện cho khách" }), "Mua 2 tặng 1 cà phê");
    await userEvent.click(screen.getByLabelText("Quán test"));
    await userEvent.click(screen.getByRole("button", { name: "Tạo ưu đãi" }));

    expect(await screen.findByText("Chọn ít nhất một món hoặc danh mục")).toBeInTheDocument();
    expect(screen.getByText("Còn ô cần sửa")).toBeInTheDocument();
    expect(bodies).toHaveLength(0);

    const coffee = db.categories.find((c) => c.name === "Cà phê")!;
    await userEvent.click(within(screen.getByRole("group", { name: "Khách mua" })).getByLabelText("Cà phê"));
    await userEvent.type(screen.getByLabelText(/Đơn tối thiểu/), "50000");
    await userEvent.type(screen.getByLabelText(/Số lượt mỗi ngày/), "30");
    const windowOnly = screen.getByRole("button", { name: "Chỉ trong khung giờ" });
    await userEvent.click(windowOnly);
    expect(windowOnly).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(screen.getByRole("button", { name: "Tạo ưu đãi" }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({
      kind: "buy_get",
      config: {
        buy: { group: { category_ids: [coffee.id] }, qty: 2 },
        get: { group: { category_ids: [coffee.id] }, qty: 1 },
        adjustment: { type: "free" },
        repeat: true,
      },
      conditions: [{ kind: "min_subtotal", amount: 50000 }],
      limits: [{ kind: "daily", max: 30 }],
      schedule: [{ days: [1, 2, 3, 4, 5], from: "10:30", to: "14:00" }],
      partner_ids: [MOCK_PARTNER_ID],
    });
  });

  it("sửa: không có thẻ chọn kiểu, không đổi kiểu được, lưu bằng PUT", async () => {
    const bodies = captureBody("put", `/api/seller/campaigns/${SEED_ID}`);
    const router = renderAt(`/seller/campaigns/${SEED_ID}`);
    expect(await screen.findByRole("heading", { name: "Sửa ưu đãi" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Đổi kiểu" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Giảm giá cả đơn/ })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Tên hiện cho khách" })).toHaveValue("Mua 2 tặng 1 cà phê");

    await userEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/seller/campaigns"));
    expect(bodies[0]).toMatchObject({ kind: "buy_get", limits: [{ kind: "daily", max: 50 }] });
    expect(toast.success).toHaveBeenCalledWith('Đã lưu "Mua 2 tặng 1 cà phê"');
  });

  it("ngày không đọc được (năm 5 chữ số) báo lỗi ở ô, trang không sập và không gửi", async () => {
    const bodies = captureBody("put", `/api/seller/campaigns/${SEED_ID}`);
    renderAt(`/seller/campaigns/${SEED_ID}`);
    const start = await screen.findByLabelText(/^Bắt đầu/);
    expect(start).toHaveAttribute("max", "9999-12-31T23:59");
    // Chuẩn HTML cho năm từ 4 chữ số trở lên; Date của JS không đọc được năm 5 chữ số.
    fireEvent.change(start, { target: { value: "20261-12-11T10:00" } });
    expect(await screen.findByRole("heading", { name: "Tóm tắt" })).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    expect(await screen.findByText("Ngày không hợp lệ")).toBeInTheDocument();
    expect(bodies).toHaveLength(0);
  });

  it("lỗi 422 của server hiện đúng ô; lỗi không có ô hiện ở đầu form", async () => {
    server.use(
      http.put(`/api/seller/campaigns/${SEED_ID}`, () =>
        HttpResponse.json(
          {
            error: {
              code: "VALIDATION",
              message: "Dữ liệu chưa hợp lệ",
              details: { fields: { name: "Tên quá dài", "limits[0].max": "Quá lớn", "config.buy.qty": "Từ 1 đến 10", foo: "Lỗi lạ" } },
            },
          },
          { status: 422 },
        ),
      ),
    );
    renderAt(`/seller/campaigns/${SEED_ID}`);
    await userEvent.click(await screen.findByRole("button", { name: "Lưu thay đổi" }));

    expect(await screen.findByText("Tên quá dài")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Tên hiện cho khách" })).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Quá lớn")).toBeInTheDocument();
    expect(screen.getByText("Từ 1 đến 10")).toBeInTheDocument();
    const alert = screen.getAllByRole("alert").find((a) => a.textContent?.includes("Chưa lưu được"))!;
    expect(alert).toHaveTextContent("Lỗi lạ");
  });
});

describe("Danh sách ưu đãi", () => {
  beforeEach(() => resetAdminMock());

  it("hiện trạng thái, lượt dùng; bật/tắt và lọc theo trạng thái", async () => {
    renderAt("/seller/campaigns");
    const card = (await screen.findByRole("heading", { name: "Mua 2 tặng 1 cà phê" })).closest("article")!;
    expect(card).toHaveTextContent(/Đang chạy.*Mua X tặng Y/);
    expect(card).toHaveTextContent("Mua 2 Cà phê, tặng 1 Cà phê (món rẻ nhất)");
    expect(within(card).getByRole("progressbar", { name: "Lượt dùng hôm nay" })).toHaveAttribute("aria-valuenow", "18");

    await userEvent.click(screen.getByRole("button", { name: /^Đang tắt/ }));
    expect(screen.queryByRole("heading", { name: "Mua 2 tặng 1 cà phê" })).not.toBeInTheDocument();
    const off = screen.getByRole("heading", { name: "Giảm 10% cả đơn" }).closest("article")!;
    await userEvent.click(within(off).getByRole("switch", { name: "Bật Giảm 10% cả đơn" }));
    // Bật xong không còn ưu đãi tắt: bộ lọc quay về Tất cả.
    await waitFor(() => expect(screen.getByRole("button", { name: /^Tất cả/ })).toHaveAttribute("aria-pressed", "true"));
    expect(screen.getAllByText("Đang chạy").length).toBeGreaterThanOrEqual(2);
  });

  it("lưu, tắt ở danh sách rồi mở lại trang sửa: form đọc trạng thái tắt mới", async () => {
    const bodies = captureBody("put", `/api/seller/campaigns/${SEED_ID}`);
    renderAt(`/seller/campaigns/${SEED_ID}`);
    await userEvent.click(await screen.findByRole("button", { name: "Lưu thay đổi" }));
    const sw = await screen.findByRole("switch", { name: "Bật Mua 2 tặng 1 cà phê" });
    await userEvent.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "false"));

    const card = screen.getByRole("heading", { name: "Mua 2 tặng 1 cà phê" }).closest("article")!;
    await userEvent.click(within(card).getByRole("button", { name: "Sửa" }));
    expect(await screen.findByRole("checkbox", { name: "Bật ngay sau khi lưu" })).toHaveAttribute("aria-checked", "false");
    await userEvent.click(screen.getByRole("button", { name: "Lưu thay đổi" }));
    await waitFor(() => expect(bodies).toHaveLength(2));
    expect(bodies[1]).toMatchObject({ active: false });
  });

  it("loại web chưa biết vẫn hiện, không sửa được nhưng xoá được", async () => {
    server.use(
      http.get("/api/seller/campaigns", () =>
        HttpResponse.json({
          campaigns: [
            {
              id: "x1",
              name: "Kiểu mới",
              description: "",
              kind: "future_kind",
              status: "running",
              active: true,
              config_version: 1,
              config: {},
              conditions: [],
              limits: [],
              starts_at: null,
              ends_at: null,
              schedule: [],
              partner_ids: [MOCK_PARTNER_ID],
              usage: { total: 0, today: 0 },
              created_at: "2026-12-11T00:00:00Z",
              updated_at: "2026-12-11T00:00:00Z",
            },
          ],
        }),
      ),
    );
    renderAt("/seller/campaigns");
    const card = (await screen.findByRole("heading", { name: "Kiểu mới" })).closest("article")!;
    expect(card).toHaveTextContent("future_kind");
    expect(within(card).getByRole("button", { name: /Sửa/ })).toBeDisabled();
    await userEvent.click(within(card).getByRole("button", { name: "Xoá Kiểu mới" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent('Xoá "Kiểu mới"?');
  });
});
