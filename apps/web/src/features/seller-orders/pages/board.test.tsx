import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { Outlet } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
import { db } from "@/mocks/db";
import { setMockLoggedIn } from "@/mocks/seller-handlers";
import type { SellerOrder } from "@/shared/api/orders";
import { Toaster } from "@/shared/ui/sonner";
import { server } from "@/test/msw-server";
import { renderRoutes, SilentSocket, stubWebSocket, withQuery } from "@/test/render";
import { SellerBoardProvider } from "../board-context";
import * as board from "./board";

function seed(id: string, status: SellerOrder["status"], code: string): SellerOrder {
  const now = new Date().toISOString();
  const o: SellerOrder = {
    id,
    code,
    status,
    items: [{ product_id: "p-cfsd", name: "Cà phê sữa đá", unit_price: 25000, qty: 2, sweet: "less", ice: "normal", line_total: 50000 }],
    note: "ít đá",
    total: 50000,
    subtotal: 50000,
    discount_total: 0,
    campaign_name: null,
    partner_name: "Quán test",
    table_label: "Bàn 3",
    cancel_reason: null,
    payment_method: null,
    payment_preference: null,
    created_at: now,
    accepted_at: null,
    delivering_at: null,
    paid_at: null,
    closed_at: null,
    updated_at: now,
    partner_id: "p1",
    qr_token: "DEVTEST001",
    menu_path: "/t/DEVTEST001",
    customer_phone: "0901234567",
    customer_name: null,
    customer_address: null,
    commission_rate: null,
    commission_amount: null,
  };
  db.orders.push(o);
  return o;
}

function renderBoard() {
  return renderRoutes(
    [
      {
        path: "/seller",
        element: withQuery(
          <SellerBoardProvider>
            <Outlet />
            <Toaster />
          </SellerBoardProvider>,
        ),
        children: [{ index: true, Component: board.Component }],
      },
    ],
    "/seller",
  );
}

describe("bảng đơn người bán", () => {
  beforeEach(() => {
    stubWebSocket();
    setMockLoggedIn(true);
  });

  it("chia đơn theo cột, hiện SĐT dạng tel: và ghi chú", async () => {
    seed("a", "sent", "AAA111");
    seed("b", "delivering", "BBB222");
    renderBoard();
    const sent = await screen.findByRole("region", { name: "Đã gửi" });
    expect(within(sent).getByText("#AAA111")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Đang mang ra" })).getByText("#BBB222")).toBeInTheDocument();
    expect(within(sent).getByRole("link", { name: /0901234567/ })).toHaveAttribute("href", "tel:0901234567");
    expect(within(sent).getByText(/ít đá/)).toBeInTheDocument();
    expect(within(sent).queryByText("Mới")).not.toBeInTheDocument();
  });

  it("dòng món ghi loại món và dung tích lúc đặt", async () => {
    const o = seed("h", "sent", "HOT360");
    o.items.push({
      product_id: "p-cacao",
      name: "Cacao bạc hà",
      unit_price: 30000,
      qty: 1,
      sweet: "less",
      ice: null,
      temperature: "hot",
      volume_ml: 360,
      line_total: 30000,
    });
    renderBoard();
    const card = await screen.findByRole("article", { name: "Đơn HOT360" });
    expect(card).toHaveTextContent(/Cacao bạc hà.*Nóng · 360ml · Ít ngọt/);
  });

  it("đơn có giảm toàn menu: dòng món gạch giá gốc và có nhãn tên đợt kèm số tiền giảm; đơn cũ thì không", async () => {
    const o = seed("m", "sent", "MENU10");
    Object.assign(o.items[0], { unit_price: 22500, list_price: 25000, line_total: 45000 });
    Object.assign(o, { subtotal: 45000, total: 45000, menu_discount: { name: "Khai trương", percent: 10, amount: 5000 } });
    seed("n", "sent", "PLAIN1");
    renderBoard();
    const card = await screen.findByRole("article", { name: "Đơn MENU10" });
    expect(card.querySelector("li s")).toHaveTextContent("50.000đ");
    expect(within(card).getByText("Khai trương −10%: \u22125.000đ")).toBeInTheDocument();
    const plain = screen.getByRole("article", { name: "Đơn PLAIN1" });
    expect(plain.querySelector("s")).toBeNull();
    expect(plain).not.toHaveTextContent("Khai trương");
  });

  it("mỗi dòng món ghi thành tiền; dòng đồ ăn không ghi loại hay ml", async () => {
    const o = seed("f", "sent", "FOOD01");
    o.items.push({ product_id: "p-banhmi", name: "Bánh mì", unit_price: 30000, qty: 3, sweet: null, ice: null, line_total: 90000 });
    o.total = 140000;
    renderBoard();
    const card = await screen.findByRole("article", { name: "Đơn FOOD01" });
    const lines = within(card).getAllByRole("listitem");
    expect(lines[0]).toHaveTextContent(/Cà phê sữa đá.*50\.000đ$/);
    expect(lines[1]).toHaveTextContent(/^3\s*×\s*Bánh mì\s*90\.000đ$/);
    expect(within(card).getByText("140.000đ")).toBeInTheDocument();
  });

  it("đơn khách bỏ trống SĐT vẫn hiện đủ, không có link gọi", async () => {
    seed("a", "sent", "AAA111").customer_phone = null;
    renderBoard();
    const sent = await screen.findByRole("region", { name: "Đã gửi" });
    const card = within(sent).getByRole("article", { name: "Đơn AAA111" });
    expect(within(card).getByText(/Cà phê sữa đá/)).toBeInTheDocument();
    // Thành tiền của dòng và tổng đơn đều 50.000đ.
    expect(within(card).getAllByText("50.000đ")).toHaveLength(2);
    expect(card.querySelector('a[href^="tel:"]')).toBeNull();
    expect(within(card).getByRole("button", { name: /Nhận đơn/ })).toBeInTheDocument();
  });

  it("order.created qua WebSocket thêm thẻ mới có nhãn Mới", async () => {
    renderBoard();
    await screen.findByRole("region", { name: "Đã gửi" });
    await waitFor(() => expect(SilentSocket.instances.length).toBeGreaterThan(0));
    const ws = SilentSocket.instances[SilentSocket.instances.length - 1];
    const o = seed("c", "sent", "CCC333");
    act(() => ws.emit("order.created", o));
    const card = await screen.findByRole("article", { name: "Đơn CCC333" });
    expect(within(card).getByText("Mới")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Đã xem 1 đơn mới/ })).toBeInTheDocument();
  });

  it("thẻ đơn hiện tên và địa chỉ khách khi có", async () => {
    Object.assign(seed("n", "sent", "NAM111"), { customer_name: "Chị Lan", customer_address: "Toà 21 Bv 108" });
    seed("m", "sent", "NAM222");
    renderBoard();
    const card = await screen.findByRole("article", { name: "Đơn NAM111" });
    expect(within(card).getByText("Chị Lan")).toBeInTheDocument();
    expect(within(card).getByText("Toà 21 Bv 108")).toBeInTheDocument();
    const bare = screen.getByRole("article", { name: "Đơn NAM222" });
    expect(within(bare).queryByText("Tên khách")).not.toBeInTheDocument();
    expect(within(bare).queryByText("Địa chỉ")).not.toBeInTheDocument();
  });

  it("khách chọn cách trả qua WebSocket: thẻ đổi nhãn, nút bước cuối giữ nguyên", async () => {
    const o = seed("p", "delivering", "PAY111");
    renderBoard();
    const card = await screen.findByRole("article", { name: "Đơn PAY111" });
    expect(within(card).queryByText("Khách chọn chuyển khoản")).not.toBeInTheDocument();
    const buttons = () => within(card).getAllByRole("button").map((b) => b.textContent?.trim());
    expect(buttons()).toEqual(["Đã giao", "Không gặp khách", "Xem mã QR"]);
    await waitFor(() => expect(SilentSocket.instances.length).toBeGreaterThan(0));
    const ws = SilentSocket.instances[SilentSocket.instances.length - 1];

    act(() => ws.emit("order.updated", { ...o, payment_preference: "transfer", updated_at: new Date(Date.now() + 1000).toISOString() }));
    expect(await within(card).findByText("Khách chọn chuyển khoản")).toBeInTheDocument();
    expect(within(card).getByText(/Đối chiếu 50\.000đ nội dung/)).toHaveTextContent("PAY111");
    expect(buttons()).toEqual(["Đã giao", "Không gặp khách", "Xem mã QR"]);
    expect(within(card).getByRole("button", { name: "Đã giao" })).toHaveAttribute("data-variant", "default");
  });

  it("Đã giao: đóng đơn, cách thu ghi theo lựa chọn của khách", async () => {
    const user = userEvent.setup();
    seed("g1", "delivering", "GIA111").payment_preference = "transfer";
    seed("g2", "delivering", "GIA222");
    renderBoard();
    await user.click(within(await screen.findByRole("article", { name: "Đơn GIA111" })).getByRole("button", { name: "Đã giao" }));
    await waitFor(() => expect(db.orders.find((x) => x.id === "g1")).toMatchObject({ status: "paid", payment_method: "transfer" }));
    await user.click(within(screen.getByRole("article", { name: "Đơn GIA222" })).getByRole("button", { name: "Đã giao" }));
    await waitFor(() => expect(db.orders.find((x) => x.id === "g2")).toMatchObject({ status: "paid", payment_method: "cash" }));
  });

  it("Xem mã QR chỉ mở mã chuyển khoản, không đổi trạng thái đơn", async () => {
    const user = userEvent.setup();
    seed("q", "delivering", "QRR111");
    renderBoard();
    const card = await screen.findByRole("article", { name: "Đơn QRR111" });
    await user.click(within(card).getByRole("button", { name: "Xem mã QR" }));
    const dialog = await screen.findByRole("dialog", { name: /Mã chuyển khoản · #QRR111/ });
    expect(within(dialog).queryByRole("button", { name: /Đã nhận tiền/ })).not.toBeInTheDocument();
    // Nút "Đóng" ở chân hộp thoại, đứng trước dấu X ở góc.
    await user.click(within(dialog).getAllByRole("button", { name: "Đóng" })[0]);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(db.orders.find((x) => x.id === "q")!.status).toBe("delivering");
  });

  it("nhận đơn hỏi số phút: điền sẵn theo cài đặt, gửi số phút người bán chọn", async () => {
    const user = userEvent.setup();
    seed("t", "sent", "ETA111");
    renderBoard();
    const card = await screen.findByRole("article", { name: "Đơn ETA111" });
    await user.click(within(card).getByRole("button", { name: "Nhận đơn" }));
    const dialog = await screen.findByRole("dialog", { name: /Nhận đơn · #ETA111/ });
    const input = within(dialog).getByRole("spinbutton", { name: "Số phút" });
    await waitFor(() => expect(input).toHaveValue(db.settings.eta_minutes));
    expect(db.orders.find((x) => x.id === "t")!.status).toBe("sent");

    await user.clear(input);
    await user.type(input, "0");
    expect(within(dialog).getByText("Nhập số phút từ 1 tới 60")).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Nhận đơn" })).toBeDisabled();
    await user.clear(input);
    await user.type(input, "61");
    expect(within(dialog).getByRole("button", { name: "Nhận đơn" })).toBeDisabled();

    await user.click(within(dialog).getByRole("button", { name: "15 phút" }));
    expect(input).toHaveValue(15);
    await user.click(within(dialog).getByRole("button", { name: "Nhận đơn" }));
    await waitFor(() => expect(db.orders.find((x) => x.id === "t")).toMatchObject({ status: "accepted", eta_minutes: 15 }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });

  it("nhận đơn rồi Quay lại: đơn vẫn chờ nhận", async () => {
    const user = userEvent.setup();
    seed("u", "sent", "ETA222");
    renderBoard();
    const card = await screen.findByRole("article", { name: "Đơn ETA222" });
    await user.click(within(card).getByRole("button", { name: "Nhận đơn" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Quay lại" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(db.orders.find((x) => x.id === "u")!.status).toBe("sent");
  });

  it("nhận đơn thành công chuyển thẻ sang cột Đang pha", async () => {
    const user = userEvent.setup();
    seed("d", "sent", "DDD444");
    renderBoard();
    const card = await screen.findByRole("article", { name: "Đơn DDD444" });
    await user.click(within(card).getByRole("button", { name: "Nhận đơn" }));
    await user.click(await within(await screen.findByRole("dialog")).findByRole("button", { name: "Nhận đơn" }));
    await waitFor(() =>
      expect(within(screen.getByRole("region", { name: "Đang pha" })).getByText("#DDD444")).toBeInTheDocument(),
    );
  });

  it("409 khi tab khác đã nhận: báo đơn đã đổi và tải lại đúng đơn", async () => {
    const user = userEvent.setup();
    const o = seed("e", "sent", "EEE555");
    renderBoard();
    const card = await screen.findByRole("article", { name: "Đơn EEE555" });
    o.status = "accepted";
    o.updated_at = new Date(Date.now() + 1000).toISOString();
    await user.click(within(card).getByRole("button", { name: "Nhận đơn" }));
    const accept = within(await screen.findByRole("dialog")).getByRole("button", { name: "Nhận đơn" });
    await waitFor(() => expect(accept).toBeEnabled());
    await user.click(accept);
    expect(await screen.findByText("Đơn đã đổi trạng thái")).toBeInTheDocument();
    await waitFor(() =>
      expect(within(screen.getByRole("region", { name: "Đang pha" })).getByText("#EEE555")).toBeInTheDocument(),
    );
  });

  it("từ chối cần xác nhận hai bước", async () => {
    const user = userEvent.setup();
    seed("f", "sent", "FFF666");
    renderBoard();
    const card = await screen.findByRole("article", { name: "Đơn FFF666" });
    await user.click(within(card).getByRole("button", { name: "Từ chối" }));
    const dialog = await screen.findByRole("alertdialog");
    expect(db.orders.find((x) => x.id === "f")!.status).toBe("sent");
    await user.click(within(dialog).getByRole("button", { name: "Xác nhận" }));
    await waitFor(() => expect(db.orders.find((x) => x.id === "f")!.status).toBe("rejected"));
  });

  it("từ chối rồi Quay lại: focus trở về nút Từ chối", async () => {
    const user = userEvent.setup();
    seed("f", "sent", "FFF666");
    renderBoard();
    const card = await screen.findByRole("article", { name: "Đơn FFF666" });
    const reject = within(card).getByRole("button", { name: "Từ chối" });
    await user.click(reject);
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByRole("button", { name: "Quay lại" })).toHaveFocus();
    await user.click(within(dialog).getByRole("button", { name: "Quay lại" }));
    await waitFor(() => expect(reject).toHaveFocus());
  });

  it("bộ chọn cột: mặc định Đã gửi, chấm báo đơn trễ, chọn cột khác thì đổi cột hiện", async () => {
    const user = userEvent.setup();
    seed("h", "sent", "HHH888").created_at = new Date(Date.now() - 120_000).toISOString();
    seed("i", "accepted", "III999");
    renderBoard();
    const picker = await screen.findByRole("group", { name: "Chọn cột" });
    const sentBtn = within(picker).getByRole("button", { name: /^Đã gửi \(1\)/ });
    const brewBtn = within(picker).getByRole("button", { name: /^Đang pha \(1\)/ });
    expect(sentBtn).toHaveAttribute("aria-pressed", "true");
    expect(sentBtn).toHaveAccessibleName(/có đơn cần xử lý$/);
    expect(brewBtn).not.toHaveAccessibleName(/có đơn cần xử lý/);
    expect(screen.getByRole("region", { name: "Đang pha" })).toHaveClass("hidden");

    await user.click(brewBtn);
    expect(brewBtn).toHaveAttribute("aria-pressed", "true");
    expect(sentBtn).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("region", { name: "Đang pha" })).not.toHaveClass("hidden");
    expect(screen.getByRole("region", { name: "Đã gửi" })).toHaveClass("hidden");
  });

  it("resync khi nối lại: đơn mới trong lúc mất kết nối hiện kèm Mới, đơn đã đóng rời bảng", async () => {
    const closing = seed("g", "accepted", "GGG777");
    renderBoard();
    await screen.findByRole("article", { name: "Đơn GGG777" });
    await waitFor(() => expect(SilentSocket.instances.length).toBeGreaterThan(0));

    // Trong lúc mất kết nối: đơn g đã được giao xong ở máy khác, khách đặt đơn h.
    Object.assign(closing, { status: "paid", closed_at: new Date().toISOString(), updated_at: new Date().toISOString() });
    seed("h", "sent", "HHH888");
    const ws = SilentSocket.instances[SilentSocket.instances.length - 1];
    act(() => ws.onopen?.());

    const fresh = await screen.findByRole("article", { name: "Đơn HHH888" });
    expect(within(fresh).getByText("Mới")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("article", { name: "Đơn GGG777" })).not.toBeInTheDocument());
  });

  it("tải lần đầu lỗi thì hiện nút thử lại và tự hồi phục", async () => {
    const user = userEvent.setup();
    setMockLoggedIn(false);
    renderBoard();
    expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được đơn");
    setMockLoggedIn(true);
    seed("i", "sent", "III999");
    await user.click(screen.getByRole("button", { name: "Thử lại ngay" }));
    expect(await screen.findByRole("article", { name: "Đơn III999" })).toBeInTheDocument();
  });

  describe("tab Tất cả đơn", () => {
    async function openHistory() {
      const user = userEvent.setup();
      renderBoard();
      await user.click(await screen.findByRole("tab", { name: "Tất cả đơn" }));
      return user;
    }

    it("mặc định hiện mọi đơn hôm nay, kể cả đơn đã đóng, có link tới chi tiết", async () => {
      seed("h1", "sent", "HIS001");
      seed("h2", "rejected", "HIS002");
      const old = seed("h3", "paid", "HIS003");
      old.created_at = new Date(Date.now() - 86_400_000).toISOString();
      await openHistory();
      const link = await screen.findByRole("link", { name: "#HIS001" });
      expect(link).toHaveAttribute("href", "/seller/orders/h1");
      expect(screen.getByText("Đã từ chối")).toBeInTheDocument();
      expect(screen.queryByText("#HIS003")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Kỳ sau" })).toBeDisabled();
    });

    it("Kỳ trước chuyển sang hôm qua, Kỳ sau quay lại", async () => {
      seed("h1", "paid", "HIS001");
      seed("h2", "paid", "HIS002").created_at = new Date(Date.now() - 86_400_000).toISOString();
      const user = await openHistory();
      await screen.findByText("#HIS001");
      await user.click(screen.getByRole("button", { name: "Kỳ trước" }));
      expect(await screen.findByText("#HIS002")).toBeInTheDocument();
      expect(screen.queryByText("#HIS001")).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Kỳ sau" }));
      expect(await screen.findByText("#HIS001")).toBeInTheDocument();
    });

    it("lọc theo trạng thái, không còn đơn thì báo trống", async () => {
      seed("h1", "paid", "HIS001");
      seed("h2", "rejected", "HIS002");
      const user = await openHistory();
      await screen.findByText("#HIS001");
      await user.click(screen.getByRole("combobox", { name: "Trạng thái" }));
      await user.click(await screen.findByRole("option", { name: "Đã từ chối" }));
      await waitFor(() => expect(screen.queryByText("#HIS001")).not.toBeInTheDocument());
      expect(screen.getByText("#HIS002")).toBeInTheDocument();
      await user.click(screen.getByRole("combobox", { name: "Trạng thái" }));
      await user.click(await screen.findByRole("option", { name: "Không gặp khách" }));
      expect(await screen.findByText("Không có đơn trong khoảng này")).toBeInTheDocument();
    });

    it("Tải thêm nối trang sau vào cuối danh sách", async () => {
      for (let i = 0; i < 105; i++) seed(`h${String(i).padStart(3, "0")}`, "paid", `P${String(i).padStart(5, "0")}`);
      const user = await openHistory();
      expect(await screen.findByText("Đã hiện 100 đơn")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Tải thêm" }));
      expect(await screen.findByText("105 đơn")).toBeInTheDocument();
      expect(screen.getByText("#P00000")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Tải thêm" })).not.toBeInTheDocument();
    });

    it("trạng thái đổi qua WebSocket hiện ngay, đơn mới làm mới danh sách", async () => {
      const o = seed("h1", "sent", "HIS001");
      await openHistory();
      await screen.findByText("#HIS001");
      await waitFor(() => expect(SilentSocket.instances.length).toBeGreaterThan(0));
      const ws = SilentSocket.instances[SilentSocket.instances.length - 1];
      act(() => ws.emit("order.updated", { ...o, status: "accepted", updated_at: new Date(Date.now() + 1000).toISOString() }));
      expect(await screen.findByText("Đang pha")).toBeInTheDocument();
      const fresh = seed("h2", "sent", "HIS002");
      act(() => ws.emit("order.created", fresh));
      expect(await screen.findByText("#HIS002")).toBeInTheDocument();
    });

    it("lỗi tải thì báo lỗi và Thử lại tải được", async () => {
      seed("h1", "paid", "HIS001");
      const user = userEvent.setup();
      renderBoard();
      const tab = await screen.findByRole("tab", { name: "Tất cả đơn" });
      server.use(
        http.get("/api/seller/orders", () => HttpResponse.json({ error: { code: "INTERNAL", message: "Máy chủ lỗi" } }, { status: 500 }), {
          once: true,
        }),
      );
      await user.click(tab);
      expect(await screen.findByRole("alert")).toHaveTextContent("Không tải được đơn: Máy chủ lỗi");
      await user.click(screen.getByRole("button", { name: "Thử lại" }));
      expect(await screen.findByText("#HIS001")).toBeInTheDocument();
    });
  });
});
