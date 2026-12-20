import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { db, MOCK_TOKEN } from "@/mocks/db";
import type { PaymentPreference, SellerOrder } from "@/shared/api/orders";
import type { OrderStatus } from "@/shared/lib/order-status";
import { server } from "@/test/msw-server";
import { renderRoutes, SilentSocket, stubWebSocket } from "@/test/render";
import * as orderPage from "./page";

function seedOrder(
  status: OrderStatus,
  opts: { phone?: string | null; ageSec?: number; preference?: PaymentPreference | null } = {},
): SellerOrder {
  const created = new Date(Date.now() - (opts.ageSec ?? 5) * 1000).toISOString();
  const order: SellerOrder = {
    id: "o-1",
    code: "AB12CD",
    status,
    items: [{ product_id: "p-cfsd", name: "Cà phê sữa đá", unit_price: 25000, qty: 1, sweet: "medium", ice: "normal", temperature: "cold", line_total: 25000 }],
    note: null,
    total: 25000,
    subtotal: 25000,
    discount_total: 0,
    campaign_name: null,
    partner_name: "Quán test",
    table_label: "Bàn 1",
    cancel_reason: null,
    payment_method: null,
    payment_preference: opts.preference ?? null,
    created_at: created,
    accepted_at: status === "sent" ? null : created,
    delivering_at: null,
    paid_at: null,
    closed_at: null,
    updated_at: created,
    partner_id: "partner-1",
    qr_token: MOCK_TOKEN,
    menu_path: `/t/${MOCK_TOKEN}`,
    customer_phone: opts.phone ?? null,
    customer_name: null,
    customer_address: null,
    commission_rate: null,
    commission_amount: null,
  };
  db.orders.push(order);
  return order;
}

function renderOrder(id = "o-1") {
  return renderRoutes(
    [
      { path: "/o/:id", Component: orderPage.Component },
      { path: "/t/:token", element: <p>Trang menu</p> },
    ],
    `/o/${id}`,
  );
}

const robots = () => document.head.querySelector('meta[name="robots"]');

describe("trang đơn khách", () => {
  beforeEach(() => stubWebSocket());

  it("đơn đang chạy: câu trạng thái là H1, link gọi thêm về menu của bàn là nút phụ", async () => {
    seedOrder("sent");
    renderOrder();
    expect(await screen.findByRole("heading", { level: 1, name: "Đã gửi đơn, chờ quán xác nhận" })).toBeInTheDocument();
    expect(screen.getByText("Đơn #AB12CD")).toBeInTheDocument();
    const reorder = screen.getByRole("link", { name: "Gọi thêm nước" });
    expect(reorder).toHaveAttribute("href", `/t/${MOCK_TOKEN}`);
    expect(reorder).toHaveAttribute("data-variant", "outline");
  });

  it("đơn có đồ ăn: dòng đồ ăn không ghi loại, link ghi Gọi thêm món", async () => {
    const order = seedOrder("sent");
    order.items.push({ product_id: "p-banhmi", name: "Bánh mì", unit_price: 30000, qty: 2, sweet: null, ice: null, line_total: 60000 });
    order.total = 85000;
    renderOrder();
    expect(await screen.findByRole("link", { name: "Gọi thêm món" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Gọi thêm nước" })).not.toBeInTheDocument();
    const food = screen.getByText(/Bánh mì/).closest("li")!;
    expect(food).not.toHaveTextContent(/Lạnh|Nóng/);
  });

  it("dòng có topping ghi topping dưới tuỳ chọn; từ 2 món ghi mỗi món; ưu đãi giảm hết giá món vẫn còn tiền topping", async () => {
    const order = seedOrder("sent");
    order.items = [
      {
        product_id: "p-trasua",
        name: "Trà sữa",
        unit_price: 25000,
        qty: 2,
        sweet: "medium",
        ice: "normal",
        temperature: "cold",
        toppings: [
          { id: "t-pearl", name: "Trân châu đen", price: 7000, qty: 2 },
          { id: "t-aloe", name: "Nha đam", price: 5000, qty: 1 },
        ],
        line_total: 88000,
        discount: 50000,
      },
      { product_id: "p-com", name: "Cơm gà", unit_price: 45000, qty: 1, sweet: null, ice: null, toppings: [{ id: "t-rice", name: "Cơm", price: 0, qty: 1 }], line_total: 45000 },
      // Đơn đặt trước khi có topping: dòng không có khoá toppings.
      { product_id: "p-cfsd", name: "Cà phê sữa đá", unit_price: 25000, qty: 1, sweet: "medium", ice: "normal", temperature: "cold", line_total: 25000 },
    ];
    Object.assign(order, { subtotal: 158000, discount_total: 50000, total: 108000, campaign_name: "Tặng món" });
    renderOrder();
    const tea = (await screen.findByText("2 × Trà sữa")).closest("li")!;
    expect(tea).toHaveTextContent("mỗi món: Trân châu đen ×2 + Nha đam");
    expect(tea.querySelector("s")).toHaveTextContent("88.000đ");
    expect(tea.querySelector("b")).toHaveTextContent("38.000đ");
    const rice = screen.getByText("1 × Cơm gà").closest("li")!;
    expect(within(rice).getByText("Cơm")).toBeInTheDocument();
    expect(rice).not.toHaveTextContent("mỗi món");
    expect(screen.getByText("1 × Cà phê sữa đá").closest("li")).not.toHaveTextContent(/Trân châu|mỗi món/);
    expect(screen.getByText("Tổng").nextSibling).toHaveTextContent("108.000đ");
  });

  it("đơn có giảm toàn menu và ưu đãi: dòng gạch giá gốc, khối tổng ghi Giá gốc, dòng giảm toàn menu rồi Ưu đãi", async () => {
    const order = seedOrder("sent");
    order.items = [
      { product_id: "p-cfsd", name: "Cà phê sữa đá", unit_price: 22500, list_price: 25000, qty: 2, sweet: "medium", ice: "normal", temperature: "cold", line_total: 45000, discount: 4500 },
      { product_id: "p-bacxiu", name: "Bạc xỉu", unit_price: 26500, list_price: 29000, qty: 1, sweet: "medium", ice: "normal", temperature: "cold", line_total: 26500 },
    ];
    Object.assign(order, {
      subtotal: 71500,
      discount_total: 4500,
      total: 67000,
      campaign_name: "Giảm 10%",
      menu_discount: { name: "Khai trương", percent: 10, amount: 7500 },
    });
    renderOrder();
    const coffee = (await screen.findByText("2 × Cà phê sữa đá")).closest("li")!;
    expect(coffee.querySelector("s")).toHaveTextContent("50.000đ");
    expect(coffee.querySelector("b")).toHaveTextContent("40.500đ");
    const bacxiu = screen.getByText("1 × Bạc xỉu").closest("li")!;
    expect(bacxiu.querySelector("s")).toHaveTextContent("29.000đ");
    expect(bacxiu.querySelector("b")).toHaveTextContent("26.500đ");
    expect(screen.getByText("Giá gốc").nextSibling).toHaveTextContent("79.000đ");
    expect(screen.getByText("Khai trương −10%").nextSibling).toHaveTextContent("\u22127.500đ");
    expect(screen.getByText("Ưu đãi Giảm 10%").nextSibling).toHaveTextContent("\u22124.500đ");
    expect(screen.queryByText("Tạm tính")).not.toBeInTheDocument();
    expect(screen.getByText("Tổng").nextSibling).toHaveTextContent("67.000đ");
  });

  it("đơn cũ không có giảm toàn menu: không có dòng Giá gốc hay giá gạch", async () => {
    seedOrder("sent");
    renderOrder();
    const coffee = (await screen.findByText("1 × Cà phê sữa đá")).closest("li")!;
    expect(coffee.querySelector("s")).toBeNull();
    expect(screen.queryByText("Giá gốc")).not.toBeInTheDocument();
    expect(screen.queryByText(/toàn menu|−10%/)).not.toBeInTheDocument();
  });

  it("đơn đã nhận nước: gọi thêm là nút chính duy nhất", async () => {
    seedOrder("paid");
    renderOrder();
    expect(await screen.findByRole("heading", { level: 1, name: "Cảm ơn bạn! Chúc ngon miệng" })).toBeInTheDocument();
    const links = screen.getAllByRole("link", { name: "Gọi thêm nước" });
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("data-variant", "cta");
    await userEvent.setup().click(links[0]);
    expect(await screen.findByText("Trang menu")).toBeInTheDocument();
  });

  it("dòng trấn an theo notify_zalo", async () => {
    seedOrder("accepted", { phone: "0901234567" });
    const { unmount } = renderOrder();
    expect(await screen.findByText(/Bạn sẽ nhận tin Zalo khi trạng thái đổi/)).toBeInTheDocument();
    expect(screen.queryByText("Giữ trang này mở để theo dõi đơn.")).not.toBeInTheDocument();
    unmount();

    db.orders[0].customer_phone = null;
    renderOrder();
    expect(await screen.findByText("Giữ trang này mở để theo dõi đơn.")).toBeInTheDocument();
    expect(screen.queryByText(/nhận tin Zalo/)).not.toBeInTheDocument();
  });

  it("huỷ cần hai lần bấm; tiêu đề tab và noindex theo trạng thái", async () => {
    const user = userEvent.setup();
    seedOrder("sent", { ageSec: 70 });
    renderOrder();
    const prompt = await screen.findByRole("alert");
    await waitFor(() => expect(document.title).toBe("Đơn #AB12CD · Đã gửi"));
    expect(robots()).toHaveAttribute("content", "noindex, nofollow");

    await user.click(within(prompt).getByRole("button", { name: "Huỷ đơn" }));
    expect(db.orders[0].status).toBe("sent");
    await user.click(within(prompt).getByRole("button", { name: "Không huỷ" }));
    await user.click(within(prompt).getByRole("button", { name: "Huỷ đơn" }));
    await user.click(within(prompt).getByRole("button", { name: "Xác nhận huỷ" }));

    expect(await screen.findByText("Bạn đã huỷ đơn")).toBeInTheDocument();
    expect(db.orders[0].status).toBe("cancelled");
    expect(document.title).toBe("Đơn #AB12CD · Đã huỷ");
    expect(screen.getByRole("link", { name: "Gọi thêm nước" })).toHaveAttribute("data-variant", "cta");
  });

  it("chạm đúp hay Enter hai lần vào Huỷ đơn không huỷ đơn", async () => {
    const user = userEvent.setup();
    seedOrder("sent", { ageSec: 70 });
    renderOrder();
    const prompt = await screen.findByRole("alert");

    // Trước đây nút thứ hai được tái dùng, cú chạm thứ hai rơi đúng vào "Xác nhận huỷ".
    await user.dblClick(within(prompt).getByRole("button", { name: "Huỷ đơn" }));
    expect(db.orders[0].status).toBe("sent");
    await user.click(within(prompt).getByRole("button", { name: "Không huỷ" }));

    within(prompt).getByRole("button", { name: "Huỷ đơn" }).focus();
    await user.keyboard("{Enter}");
    expect(within(prompt).getByRole("button", { name: "Không huỷ" })).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(within(prompt).getByRole("button", { name: "Huỷ đơn" })).toBeInTheDocument();
    expect(db.orders[0].status).toBe("sent");
  });

  it("không tìm thấy đơn: chỉ cách quét lại mã QR", async () => {
    renderOrder("missing");
    expect(await screen.findByRole("heading", { name: "Không tìm thấy đơn" })).toBeInTheDocument();
    expect(screen.getByText("Quét mã QR trên bàn để đặt lại")).toBeInTheDocument();
    expect(document.title).toBe("Không tìm thấy đơn");
    expect(screen.queryByRole("button", { name: "Thử lại" })).not.toBeInTheDocument();
  });

  describe("chọn cách trả", () => {
    it("đơn chờ quán nhận: chưa hỏi cách trả", async () => {
      seedOrder("sent", { preference: "transfer" });
      renderOrder();
      expect(await screen.findByRole("heading", { name: "Đã gửi đơn, chờ quán xác nhận" })).toBeInTheDocument();
      expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
      expect(screen.queryByRole("region", { name: "Thông tin chuyển khoản" })).not.toBeInTheDocument();
    });

    it("chọn chuyển khoản rồi xác nhận: gửi đúng lựa chọn, nhóm chọn biến mất, mã hiện ngay", async () => {
      const user = userEvent.setup();
      let body: unknown;
      const onRequest = ({ request }: { request: Request }) => {
        if (request.url.endsWith("/payment-preference")) void request.clone().json().then((b) => (body = b));
      };
      server.events.on("request:start", onRequest);
      onTestFinished(() => server.events.removeListener("request:start", onRequest));
      seedOrder("accepted");
      renderOrder();

      const group = await screen.findByRole("radiogroup", { name: "Bạn muốn trả tiền thế nào?" });
      const confirm = screen.getByRole("button", { name: "Xác nhận" });
      expect(confirm).toBeDisabled();
      expect(within(group).getAllByRole("radio").every((r) => r.getAttribute("aria-checked") === "false")).toBe(true);
      expect(screen.getByText("Chọn xong không đổi được")).toBeInTheDocument();

      await user.click(within(group).getByRole("radio", { name: /Chuyển khoản ngay/ }));
      expect(within(group).getByRole("radio", { name: /Chuyển khoản ngay/ })).toHaveAttribute("aria-checked", "true");
      await user.click(confirm);

      expect(await screen.findByRole("region", { name: "Thông tin chuyển khoản" })).toBeInTheDocument();
      expect(body).toEqual({ preference: "transfer" });
      expect(db.orders[0].payment_preference).toBe("transfer");
      expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Xác nhận" })).not.toBeInTheDocument();
    });

    it("mở đơn trên trình duyệt khác máy đặt: 403 thì bỏ nhóm chọn, nhắc trả khi nhận", async () => {
      const user = userEvent.setup();
      seedOrder("accepted");
      (db.orders[0] as unknown as { client_id: string }).client_id = "00000000-0000-4000-8000-000000000099";
      renderOrder();
      const group = await screen.findByRole("radiogroup");
      await user.click(within(group).getByRole("radio", { name: /Chuyển khoản ngay/ }));
      await user.click(screen.getByRole("button", { name: "Xác nhận" }));
      expect(await screen.findByText(/Chỉ máy đã đặt đơn mới chọn được cách trả/)).toBeInTheDocument();
      expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
      expect(db.orders[0].payment_preference).toBeNull();
    });

    it("chọn trả khi nhận: chỉ còn dòng nhắc trả khi nhận", async () => {
      const user = userEvent.setup();
      seedOrder("accepted");
      renderOrder();
      await user.click(await screen.findByRole("radio", { name: /Trả khi nhận nước/ }));
      await user.click(screen.getByRole("button", { name: "Xác nhận" }));
      expect(await screen.findByText("Bạn trả khi nhận nước: tiền mặt hoặc chuyển khoản")).toBeInTheDocument();
      expect(db.orders[0].payment_preference).toBe("cod");
    });

    it("đã chọn ở máy khác (409): tải lại đơn và hiện lựa chọn đã lưu", async () => {
      const user = userEvent.setup();
      seedOrder("accepted");
      renderOrder();
      await user.click(await screen.findByRole("radio", { name: /Chuyển khoản ngay/ }));
      db.orders[0].payment_preference = "cod";
      await user.click(screen.getByRole("button", { name: "Xác nhận" }));
      expect(await screen.findByText("Bạn trả khi nhận nước: tiền mặt hoặc chuyển khoản")).toBeInTheDocument();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("quán chưa cài ngân hàng: không có nhóm chọn, giữ câu trả khi nhận", async () => {
      db.settings.bank_account = "";
      seedOrder("sent");
      renderOrder();
      expect(await screen.findByText("Trả tiền khi nhận nước: tiền mặt hoặc chuyển khoản")).toBeInTheDocument();
      expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
    });

    it("quán đã nhận đơn chuyển khoản: hiện mã, số tài khoản và nút chép", async () => {
      const user = userEvent.setup();
      const writeText = vi.fn().mockResolvedValue(undefined);
      Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
      seedOrder("accepted", { preference: "transfer" });
      renderOrder();

      const details = await screen.findByRole("region", { name: "Thông tin chuyển khoản" });
      expect(within(details).getByRole("img", { name: "Mã VietQR" })).toBeInTheDocument();
      expect(within(details).getByText("0123456789")).toBeInTheDocument();
      expect(within(details).getByText("NGUYEN VAN A")).toBeInTheDocument();
      expect(within(details).getByText(/VietinBank/)).toBeInTheDocument();
      expect(within(details).getByRole("button", { name: "Lưu ảnh mã QR" })).toBeInTheDocument();

      await user.click(within(details).getByRole("button", { name: "Chép số tài khoản" }));
      expect(writeText).toHaveBeenCalledWith("0123456789");
      expect(within(details).getByRole("button", { name: "Chép số tài khoản" })).toHaveTextContent("Đã chép");
      await user.click(within(details).getByRole("button", { name: "Chép nội dung chuyển khoản" }));
      expect(writeText).toHaveBeenLastCalledWith("AB12CD");
    });

    it("quán nhận đơn qua realtime: nhóm chọn cách trả hiện ra không cần tải lại", async () => {
      const order = seedOrder("sent");
      renderOrder();
      expect(await screen.findByRole("heading", { name: "Đã gửi đơn, chờ quán xác nhận" })).toBeInTheDocument();
      expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();

      const now = new Date().toISOString();
      Object.assign(order, { status: "accepted", accepted_at: now, updated_at: now });
      const { customer_phone: _p, customer_name: _n, customer_address: _ad, commission_rate: _r, commission_amount: _a, partner_id: _pi, qr_token: _q, ...pub } = order;
      act(() => SilentSocket.instances.at(-1)?.emit("order.updated", { ...pub, eta_minutes: 7, notify_zalo: false, transfer_available: true }));

      expect(await screen.findByRole("radiogroup", { name: "Bạn muốn trả tiền thế nào?" })).toBeInTheDocument();
    });

    it("phản hồi chọn cách trả về sau tin quán mang nước ra: giữ trạng thái mới, vẫn hiện mã", async () => {
      const user = userEvent.setup();
      const order = seedOrder("accepted");
      server.use(
        http.post("/api/orders/:id/payment-preference", () => {
          const { customer_phone: _p, customer_name: _n, customer_address: _ad, commission_rate: _r, commission_amount: _a, partner_id: _pi, qr_token: _q, ...stale } = {
            ...order,
            payment_preference: "transfer" as const,
            updated_at: new Date(Date.now() - 1000).toISOString(),
          };
          // Quán mang nước ra và tin realtime tới trước phản hồi của lần chọn.
          const now = new Date().toISOString();
          Object.assign(order, { status: "delivering", payment_preference: "transfer", delivering_at: now, updated_at: now });
          const { customer_phone: _p2, customer_name: _n2, customer_address: _ad2, commission_rate: _r2, commission_amount: _a2, partner_id: _pi2, qr_token: _q2, ...fresh } = order;
          act(() =>
            SilentSocket.instances.at(-1)?.emit("order.updated", { ...fresh, eta_minutes: 7, notify_zalo: false, transfer_available: true }),
          );
          return HttpResponse.json({ ...stale, eta_minutes: 7, notify_zalo: false, transfer_available: true, server_time: now });
        }),
      );
      renderOrder();
      const group = await screen.findByRole("radiogroup");
      await user.click(within(group).getByRole("radio", { name: /Chuyển khoản ngay/ }));
      await user.click(screen.getByRole("button", { name: "Xác nhận" }));

      expect(await screen.findByRole("region", { name: "Thông tin chuyển khoản" })).toBeInTheDocument();
      expect(screen.getByRole("heading", { name: "Nước đang được mang ra bàn" })).toBeInTheDocument();
    });

    it("chưa lấy được mã: báo khách trả khi nhận, không hiện lỗi kỹ thuật", async () => {
      server.use(
        http.get("/api/orders/:id/vietqr", () =>
          HttpResponse.json({ error: { code: "BANK_NOT_CONFIGURED", message: "x" } }, { status: 409 }),
        ),
      );
      seedOrder("delivering", { preference: "transfer" });
      renderOrder();
      expect(await screen.findByText("Chưa lấy được mã, vui lòng trả khi nhận nước")).toBeInTheDocument();
    });

    it("đơn không giao được sau khi đã hiện mã: nhắc người bán sẽ hoàn tiền", async () => {
      seedOrder("failed", { preference: "transfer" });
      renderOrder();
      expect(await screen.findByText(/người bán sẽ liên hệ để hoàn tiền/)).toBeInTheDocument();
    });

    it("đơn đã thu tiền: ghi cách đã trả", async () => {
      const order = seedOrder("paid", { preference: "transfer" });
      order.payment_method = "transfer";
      renderOrder();
      expect(await screen.findByText("Đã thanh toán · Chuyển khoản")).toBeInTheDocument();
    });
  });
});
