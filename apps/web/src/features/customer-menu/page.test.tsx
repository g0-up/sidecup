import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, mockMenu, MOCK_TOKEN, MOCK_TOPPING_ALOE, MOCK_TOPPING_PEARL } from "@/mocks/db";
import { renderRoutes, SilentSocket, stubWebSocket } from "@/test/render";
import { server } from "@/test/msw-server";
import * as menuPage from "./page";
import * as revokedPage from "./revoked-page";

function renderMenu() {
  return renderRoutes(
    [
      { path: "/t/:token", Component: menuPage.Component },
      { path: "/o/:id", element: <p>Trang đơn</p> },
      { path: "/revoked", Component: revokedPage.Component },
    ],
    `/t/${MOCK_TOKEN}`,
  );
}

type User = ReturnType<typeof userEvent.setup>;

// tapAdd: bấm + trên dòng loại của món; món nằm ở nhiều mục thì có nhiều nút, bấm nút đầu. Món có độ ngọt, đá
// hoặc topping thì bảng chọn mở ra, món chưa vào giỏ.
async function tapAdd(user: User, name: string, kind: "lạnh" | "nóng" = "lạnh") {
  await user.click((await screen.findAllByRole("button", { name: `Thêm 1 ${name} ${kind}` }))[0]);
}

// confirmOptions: bấm "Thêm vào giỏ" trong bảng chọn đang mở, giữ nguyên những gì đang chọn, rồi chờ bảng đóng.
async function confirmOptions(user: User) {
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /^Thêm vào giỏ/ }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
}

// addOne: thêm một đồ uống với lựa chọn mặc định: bấm + rồi bấm "Thêm vào giỏ" trong bảng chọn.
async function addOne(user: User, name: string, kind: "lạnh" | "nóng" = "lạnh") {
  await tapAdd(user, name, kind);
  await confirmOptions(user);
}

const variantOf = (id: string, t: "cold" | "hot") => db.products.find((p) => p.id === id)!.variants.find((v) => v.temperature === t)!;
// Tên các thẻ món trong một danh sách, theo thứ tự hiện.
const names = (list: HTMLElement) => within(list).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
// Tên các mục danh mục trên trang, theo thứ tự hiện.
const sectionNames = () => screen.queryAllByRole("region").map((r) => within(r).getByRole("heading", { level: 2 }).textContent);

async function lastSocket() {
  await waitFor(() => expect(SilentSocket.instances.length).toBeGreaterThan(0));
  return SilentSocket.instances[SilentSocket.instances.length - 1];
}

function recordOrders() {
  const bodies: { items: Record<string, unknown>[] }[] = [];
  server.events.on("request:start", async ({ request }) => {
    if (request.method === "POST") bodies.push((await request.clone().json()) as (typeof bodies)[number]);
  });
  return bodies;
}

// SĐT bắt buộc khi đặt: các test không nói về SĐT dùng số đã lưu từ lần đặt trước.
const SAVED_PHONE = "0901234567";

describe("trang menu khách", () => {
  beforeEach(() => {
    stubWebSocket();
    localStorage.setItem("sc_phone", SAVED_PHONE);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    server.events.removeAllListeners();
  });

  it("hiện bàn, dòng chế biến khi gọi thay cho thời gian giao dự kiến, các mục danh mục và nút Danh mục ghi mục đầu", async () => {
    renderMenu();
    expect(await screen.findByRole("heading", { name: "Bàn 1" })).toBeInTheDocument();
    expect(screen.getByText("Chế biến khi bạn gọi - Phục vụ ngay khi món vừa xong")).toBeInTheDocument();
    expect(screen.queryByText(/Giao trong khoảng/)).not.toBeInTheDocument();
    expect(sectionNames()).toEqual(["Bán chạy", "Cà phê", "Trà", "Đồ ăn", "Khác"]);
    expect(screen.getByRole("button", { name: "Danh mục: Bán chạy" })).toHaveAttribute("aria-haspopup", "dialog");
    expect(screen.getByRole("searchbox", { name: "Tìm món" })).toHaveAttribute("placeholder", "Tìm món…");
  });

  it("giỏ có ô Tên rồi Địa chỉ rồi Số điện thoại; tên và địa chỉ không bắt buộc, gửi kèm đơn và nhớ cho lần sau", async () => {
    const user = userEvent.setup();
    const bodies = recordOrders() as unknown as Record<string, unknown>[];
    const { router } = renderMenu();
    await addOne(user, "Cà phê sữa");
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 món/ }));
    const sheet = await screen.findByRole("dialog");
    const name = within(sheet).getByLabelText(/^Tên/);
    const address = within(sheet).getByLabelText(/^Địa chỉ/);
    const phone = within(sheet).getByLabelText("Số điện thoại");
    expect(name).not.toBeRequired();
    expect(address).not.toBeRequired();
    expect(address).toHaveAttribute("placeholder", "Toà 21 Bv 108, Số 11 Hàn Thuyên...");
    expect(name.compareDocumentPosition(address) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(address.compareDocumentPosition(phone) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // Bỏ trống cả hai vẫn đặt được.
    expect(within(sheet).getByRole("button", { name: "Đặt nước" })).toBeEnabled();

    await user.type(name, "  Chị Lan ");
    await user.type(address, "Toà 21 Bv 108");
    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
    expect(bodies[0]).toMatchObject({ name: "Chị Lan", address: "Toà 21 Bv 108", phone: SAVED_PHONE });
    expect(db.orders[0]).toMatchObject({ customer_name: "Chị Lan", customer_address: "Toà 21 Bv 108" });
    expect(localStorage.getItem("sc_name")).toBe("Chị Lan");
    expect(localStorage.getItem("sc_address")).toBe("Toà 21 Bv 108");
  });

  it("bỏ trống tên và địa chỉ: đơn không gửi hai trường này", async () => {
    const user = userEvent.setup();
    const bodies = recordOrders() as unknown as Record<string, unknown>[];
    const { router } = renderMenu();
    await addOne(user, "Cà phê sữa");
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 món/ }));
    await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Đặt nước" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
    expect(bodies[0]).not.toHaveProperty("name");
    expect(bodies[0]).not.toHaveProperty("address");
    expect(db.orders[0]).toMatchObject({ customer_name: null, customer_address: null });
  });

  it("đặt đơn: gửi Idempotency-Key, xoá giỏ, lưu SĐT và chuyển sang trang đơn", async () => {
    localStorage.removeItem("sc_phone");
    const user = userEvent.setup();
    const keys: string[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.method === "POST") keys.push(request.headers.get("Idempotency-Key") ?? "");
    });
    const { router } = renderMenu();
    await addOne(user, "Cà phê sữa");
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 món/ }));
    const sheet = await screen.findByRole("dialog");
    const submit = within(sheet).getByRole("button", { name: "Đặt nước" });
    const phone = within(sheet).getByLabelText(/Số điện thoại/);
    await user.type(phone, "0901");
    expect(submit).toBeDisabled();
    expect(within(sheet).getByText("Sửa số điện thoại để đặt")).toBeInTheDocument();

    await user.type(phone, " 234 567");
    expect(submit).toBeEnabled();
    await user.click(submit);

    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
    expect(db.orders).toHaveLength(1);
    expect(db.orders[0].customer_phone).toBe("0901234567");
    expect(keys).toHaveLength(1);
    expect(sessionStorage.getItem(`sc_idem_${MOCK_TOKEN}`)).toBeNull();
    expect(sessionStorage.getItem(`sc_cart_${MOCK_TOKEN}`)).toBeNull();
    expect(localStorage.getItem("sc_phone")).toBe("0901234567");
    server.events.removeAllListeners();
  });

  it("bỏ trống SĐT thì không đặt được: nút khoá kèm lý do, rời ô thì báo lỗi dưới ô", async () => {
    localStorage.removeItem("sc_phone");
    const user = userEvent.setup();
    const posts: string[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.method === "POST" && request.url.endsWith("/orders")) posts.push(request.url);
    });
    renderMenu();
    await addOne(user, "Cà phê sữa");
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 món/ }));
    const sheet = await screen.findByRole("dialog");
    const phone = within(sheet).getByLabelText("Số điện thoại");
    expect(phone).toHaveValue("");
    expect(phone).toBeRequired();
    expect(sheet.querySelector('label[for="phone"]')).toHaveTextContent(/^Số điện thoại$/);
    expect(within(sheet).getByText("Để quán gọi khi mang nước tới và nhắn Zalo báo trạng thái đơn.")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Đặt nước" })).toBeDisabled();
    expect(within(sheet).getByText("Nhập số điện thoại để đặt")).toBeInTheDocument();
    expect(phone).not.toHaveAttribute("aria-invalid", "true");

    await user.click(phone);
    await user.click(within(sheet).getByLabelText("Ghi chú"));
    expect(within(sheet).getByText("Nhập số điện thoại để quán gọi khi mang nước tới")).toBeInTheDocument();
    expect(phone).toHaveAttribute("aria-invalid", "true");
    expect(posts).toHaveLength(0);
    expect(db.orders).toHaveLength(0);
  });

  it("SĐT đã lưu được điền sẵn và giữ nguyên; khách xoá ô thì không đặt được", async () => {
    const user = userEvent.setup();
    const { router } = renderMenu();
    await addOne(user, "Bạc xỉu");
    await user.click(screen.getByRole("button", { name: /Xem giỏ/ }));
    let sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByLabelText(/Số điện thoại/)).toHaveValue("0901234567");
    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
    expect(db.orders[0].customer_phone).toBe("0901234567");
    expect(localStorage.getItem("sc_phone")).toBe("0901234567");

    await act(() => router.navigate(`/t/${MOCK_TOKEN}`));
    await addOne(user, "Bạc xỉu");
    await user.click(screen.getByRole("button", { name: /Xem giỏ/ }));
    sheet = await screen.findByRole("dialog");
    await user.clear(within(sheet).getByLabelText(/Số điện thoại/));
    expect(within(sheet).getByRole("button", { name: "Đặt nước" })).toBeDisabled();
    expect(within(sheet).getByText("Nhập số điện thoại để đặt")).toBeInTheDocument();
    expect(db.orders).toHaveLength(1);
    expect(localStorage.getItem("sc_phone")).toBe("0901234567");
  });

  it("lỗi mạng giữ nguyên key; bấm lại dùng cùng key nên không trùng đơn", async () => {
    const user = userEvent.setup();
    let calls = 0;
    const keys: string[] = [];
    server.use(
      http.post("/api/t/:token/orders", ({ request }) => {
        keys.push(request.headers.get("Idempotency-Key") ?? "");
        calls++;
        if (calls === 1) return HttpResponse.error();
        return undefined;
      }),
    );
    localStorage.removeItem("sc_phone");
    renderMenu();
    await addOne(user, "Bạc xỉu");
    await user.click(screen.getByRole("button", { name: /Xem giỏ/ }));
    const sheet = await screen.findByRole("dialog");
    await user.type(within(sheet).getByLabelText(/Số điện thoại/), "0901234567");
    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Mất kết nối");
    expect(sessionStorage.getItem(`sc_idem_${MOCK_TOKEN}`)).toBe(keys[0]);

    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    await waitFor(() => expect(db.orders).toHaveLength(1));
    expect(keys[1]).toBe(keys[0]);
  });

  it("mã đã thu hồi → trang Mã này không còn dùng", async () => {
    db.revokedTokens.add(MOCK_TOKEN);
    renderMenu();
    expect(await screen.findByRole("heading", { name: "Mã này không còn dùng" })).toBeInTheDocument();
  });

  it("tạm ngưng: hiện banner và khoá đặt", async () => {
    db.settings.accepting_orders = false;
    renderMenu();
    expect(await screen.findByText(/Quán tạm ngưng nhận đơn/)).toHaveAttribute("role", "status");
  });

  it("SĐT sai báo lỗi khi rời ô, không chờ gõ đủ 10 số", async () => {
    localStorage.removeItem("sc_phone");
    const user = userEvent.setup();
    renderMenu();
    await addOne(user, "Bạc xỉu");
    await user.click(screen.getByRole("button", { name: /Xem giỏ/ }));
    const sheet = await screen.findByRole("dialog");
    const phone = within(sheet).getByLabelText(/Số điện thoại/);
    await user.type(phone, "123");
    expect(within(sheet).queryByText("Số điện thoại gồm 10 chữ số, bắt đầu bằng 0")).not.toBeInTheDocument();
    await user.click(within(sheet).getByLabelText("Ghi chú"));
    expect(within(sheet).getByText("Số điện thoại gồm 10 chữ số, bắt đầu bằng 0")).toBeInTheDocument();
    expect(phone).toHaveAttribute("aria-invalid", "true");
  });

  it("mã không tồn tại: chỉ cách quét lại mã QR", async () => {
    renderRoutes([{ path: "/t/:token", Component: menuPage.Component }], "/t/KHONGCO");
    expect(await screen.findByRole("heading", { name: "Không tìm thấy mã này" })).toBeInTheDocument();
    expect(screen.getByText("Quét lại mã QR trên bàn")).toBeInTheDocument();
    // Tiêu đề tab đặt trong effect, có thể chạy sau khi heading đã hiện.
    await waitFor(() => expect(document.title).toBe("Không tìm thấy mã"));
  });

  it("409 PRODUCT_UNAVAILABLE chỉ bỏ đúng loại vừa hết, giữ loại kia của món", async () => {
    const user = userEvent.setup();
    renderMenu();
    await addOne(user, "Cà phê sữa", "lạnh");
    await addOne(user, "Cà phê sữa", "nóng");
    variantOf("p-cfsd", "cold").available = false;
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 2 món/ }));
    const sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));

    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Có món vừa hết");
    expect(within(sheet).queryByRole("group", { name: /Số món Cà phê sữa Lạnh/ })).not.toBeInTheDocument();
    expect(within(sheet).getByRole("group", { name: "Số món Cà phê sữa Nóng · 360ml" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Xem giỏ · 1 món/ })).toBeInTheDocument();
    expect(db.orders).toHaveLength(0);
    expect(JSON.parse(sessionStorage.getItem(`sc_cart_${MOCK_TOKEN}`)!)).toHaveLength(1);
  });

  it("loại hết qua menu.updated: dòng giỏ ghi Hết món và khoá nút đặt", async () => {
    const user = userEvent.setup();
    renderMenu();
    await addOne(user, "Bạc xỉu");
    const ws = await lastSocket();
    variantOf("p-bacxiu", "cold").available = false;
    act(() => ws.emit("menu.updated", { products: db.products }));

    await waitFor(() => expect(screen.queryByRole("button", { name: "Thêm 1 Bạc xỉu lạnh" })).not.toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: /Xem giỏ/ }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("Hết món")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Đặt nước" })).toBeDisabled();
    expect(within(sheet).getByText("Bỏ món đã hết khỏi giỏ để đặt")).toBeInTheDocument();
  });

  describe("danh mục, tìm món và nút +/−", () => {
    it("mỗi danh mục một tiêu đề, theo thứ tự người bán, Khác ở cuối; món nhiều danh mục có ở mỗi mục", async () => {
      renderMenu();
      await screen.findByRole("heading", { name: "Bàn 1" });
      expect(sectionNames()).toEqual(["Bán chạy", "Cà phê", "Trà", "Đồ ăn", "Khác"]);
      const list = (name: string) => within(screen.getByRole("region", { name })).getByRole("list", { name });
      expect(names(list("Bán chạy"))).toEqual(["Cà phê sữa"]);
      expect(names(list("Cà phê"))).toEqual(["Cà phê sữa", "Bạc xỉu"]);
      expect(names(list("Trà"))).toEqual(["Trà đào cam sả"]);
      expect(names(list("Khác"))).toEqual(["Cacao bạc hà", "Nước suối"]);
      // Tiêu đề mục chỉ ghi tên, không ghi số món.
      expect(screen.getByRole("heading", { level: 2, name: "Cà phê" })).toHaveTextContent(/^Cà phê$/);
    });

    it("Danh mục mở sheet kèm số món; chọn mục thì đóng sheet, cuộn tới và focus tiêu đề", async () => {
      const scrolled: Element[] = [];
      vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
        scrolled.push(this);
      });
      const user = userEvent.setup();
      renderMenu();
      await user.click(await screen.findByRole("button", { name: "Danh mục: Bán chạy" }));

      const sheet = screen.getByRole("dialog", { name: "Danh mục" });
      const rows = within(sheet).getAllByRole("button").filter((b) => b.textContent !== "");
      expect(rows.map((r) => r.textContent)).toEqual(["Bán chạy1 món", "Cà phê2 món", "Trà1 món", "Đồ ăn1 món", "Khác2 món"]);
      expect(within(sheet).getByRole("button", { name: /^Bán chạy/ })).toHaveAttribute("aria-current", "true");
      expect(within(sheet).getByRole("button", { name: /^Trà/ })).not.toHaveAttribute("aria-current");

      await user.click(within(sheet).getByRole("button", { name: /^Trà/ }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      const tea = screen.getByRole("heading", { level: 2, name: "Trà" });
      expect(scrolled).toEqual([tea]);
      expect(tea).toHaveFocus();
      expect(screen.getByRole("button", { name: "Danh mục: Trà" })).toBeInTheDocument();
    });

    it("mỗi loại một dòng: giá, + − và số món; loại hết gạch chữ, ghi Hết, không có nút thêm", async () => {
      renderMenu();
      await screen.findByRole("heading", { name: "Bàn 1" });
      const list = screen.getByRole("list", { name: "Cà phê" });
      const cfs = within(list).getByRole("heading", { name: "Cà phê sữa" }).closest("li")!;
      expect(cfs).toHaveTextContent("Lạnh500ml25.000đ");
      expect(cfs).toHaveTextContent("Nóng360ml22.000đ");
      expect(within(cfs).queryByRole("button", { name: /^Bớt/ })).not.toBeInTheDocument();

      const tea = within(screen.getByRole("list", { name: "Trà" })).getByRole("heading", { name: "Trà đào cam sả" });
      expect(tea).toHaveClass("text-muted-foreground");
      expect(tea.closest("li")).toHaveTextContent("Hết");
      expect(screen.queryByRole("button", { name: "Thêm 1 Trà đào cam sả lạnh" })).not.toBeInTheDocument();
      // Nước suối không ghi dung tích: dòng chỉ ghi loại.
      const other = screen.getByRole("list", { name: "Khác" });
      expect(within(other).getByRole("heading", { name: "Nước suối" }).closest("li")).toHaveTextContent("Lạnh10.000đ");
    });

    it("bấm + mở bảng chọn, món chưa vào giỏ; thêm xong hiện toast và lời báo kèm loại, số món trên nút; − bớt và báo lại", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderMenu();
      await tapAdd(user, "Cà phê sữa");
      expect(await screen.findByRole("dialog", { name: "Cà phê sữa · Lạnh 500ml" })).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Xem giỏ/ })).not.toBeInTheDocument();
      expect(screen.queryByText(/Đã thêm/)).not.toBeInTheDocument();
      await confirmOptions(user);
      const toast = screen.getByText("Đã thêm 1 Cà phê sữa (lạnh · 500ml)");
      expect(toast).toHaveAttribute("aria-hidden", "true");
      expect(screen.getByText("Đã thêm Cà phê sữa (lạnh · 500ml) vào giỏ, giỏ có 1 món")).toHaveAttribute("role", "status");
      // Thêm đúng loại đó lần nữa ngay sau: chữ phải đổi thì trình đọc màn hình mới đọc lại.
      await addOne(user, "Cà phê sữa");
      expect(screen.getByText("Đã thêm Cà phê sữa (lạnh · 500ml) vào giỏ, giỏ có 2 món")).toHaveAttribute("role", "status");

      const row = screen.getAllByRole("button", { name: "Thêm 1 Cà phê sữa lạnh" })[0].parentElement!;
      expect(row).toHaveTextContent("2");
      expect(screen.getByRole("button", { name: /Xem giỏ · 2 món/ })).toBeInTheDocument();

      await user.click(within(row).getByRole("button", { name: "Bớt 1 Cà phê sữa lạnh" }));
      expect(screen.getByText("Đã bớt 1 Cà phê sữa (lạnh · 500ml), giỏ có 1 món")).toHaveAttribute("role", "status");
      await user.click(within(row).getByRole("button", { name: "Bớt 1 Cà phê sữa lạnh" }));
      expect(screen.queryByRole("button", { name: "Bớt 1 Cà phê sữa lạnh" })).not.toBeInTheDocument();
      // Ly cuối: focus sang nút + cùng dòng, không rơi về đầu trang.
      expect(within(row).getByRole("button", { name: "Thêm 1 Cà phê sữa lạnh" })).toHaveFocus();
      expect(screen.queryByRole("button", { name: /Xem giỏ/ })).not.toBeInTheDocument();

      act(() => vi.advanceTimersByTime(3000));
      expect(screen.queryByText("Đã thêm 1 Cà phê sữa (lạnh · 500ml)")).not.toBeInTheDocument();
    });

    it("đồ ăn: một dòng giá không có Lạnh/Nóng; bấm + báo Đã thêm 1 Bánh mì, giỏ ghi món", async () => {
      const user = userEvent.setup();
      renderMenu();
      const food = within(await screen.findByRole("list", { name: "Đồ ăn" })).getByRole("heading", { name: "Bánh mì" }).closest("li")!;
      expect(food).toHaveTextContent("30.000đ");
      expect(food).not.toHaveTextContent(/Lạnh|Nóng|❄|🔥|ml/);
      await user.click(within(food).getByRole("button", { name: "Thêm 1 Bánh mì" }));
      expect(screen.getByText("Đã thêm 1 Bánh mì")).toBeInTheDocument();
      expect(screen.getByText("Đã thêm Bánh mì vào giỏ, giỏ có 1 món")).toHaveAttribute("role", "status");
      expect(screen.getByRole("button", { name: /Xem giỏ · 1 món/ })).toBeInTheDocument();
      expect(within(food).getByRole("button", { name: "Bớt 1 Bánh mì" })).toBeInTheDocument();
    });

    it("đồ ăn hết ghi Hết, không có nút thêm", async () => {
      db.products.find((p) => p.id === "p-banhmi")!.variants[0].available = false;
      renderMenu();
      const food = within(await screen.findByRole("list", { name: "Đồ ăn" })).getByRole("heading", { name: "Bánh mì" }).closest("li")!;
      expect(food).toHaveTextContent("Hết");
      expect(within(food).queryByRole("button", { name: "Thêm 1 Bánh mì" })).not.toBeInTheDocument();
    });

    it("tìm nóng không ra đồ ăn", async () => {
      const user = userEvent.setup();
      renderMenu();
      await user.type(await screen.findByRole("searchbox", { name: "Tìm món" }), "nóng");
      expect(screen.queryByRole("heading", { level: 3, name: "Bánh mì" })).not.toBeInTheDocument();
      expect(screen.getAllByRole("heading", { level: 3, name: "Cà phê sữa" }).length).toBeGreaterThan(0);
    });

    it("tìm thì ẩn các mục và nút Danh mục, ra kết quả không trùng; xoá chữ hiện lại các mục; ô tìm không bị dựng lại", async () => {
      const user = userEvent.setup();
      renderMenu();
      const search = await screen.findByRole("searchbox", { name: "Tìm món" });

      await user.type(search, "ca phe");
      expect(screen.getByRole("searchbox", { name: "Tìm món" })).toBe(search);
      expect(screen.getByRole("heading", { level: 2, name: "1 món phù hợp" })).toBeInTheDocument();
      expect(names(screen.getByRole("list", { name: "Kết quả tìm" }))).toEqual(["Cà phê sữa"]);
      expect(sectionNames()).toEqual(["1 món phù hợp"]);
      expect(screen.queryByRole("button", { name: /^Danh mục/ })).not.toBeInTheDocument();
      expect(search).toHaveFocus();

      await user.clear(search);
      await user.type(search, "nóng");
      expect(names(screen.getByRole("list", { name: "Kết quả tìm" }))).toEqual(["Cà phê sữa", "Cacao bạc hà"]);

      await user.type(search, "xyz");
      expect(screen.getByText("Không tìm thấy món phù hợp.")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Xoá tìm kiếm" }));
      expect(screen.getByRole("searchbox", { name: "Tìm món" })).toBe(search);
      expect(search).toHaveValue("");
      expect(search).toHaveFocus();
      expect(sectionNames()).toEqual(["Bán chạy", "Cà phê", "Trà", "Đồ ăn", "Khác"]);
      expect(screen.getByRole("button", { name: "Danh mục: Bán chạy" })).toBeInTheDocument();
    });

    it("bắt đầu tìm khi đang cuộn sâu: kéo đầu kết quả lên ngay dưới hàng dính", async () => {
      const user = userEvent.setup();
      renderMenu();
      const search = await screen.findByRole("searchbox", { name: "Tìm món" });
      // Giả lập trang đã cuộn quá đầu menu 400px.
      const rect = vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, -400, 0, 0));
      const scrollBy = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
      try {
        await user.type(search, "tra");
        expect(scrollBy).toHaveBeenCalledWith(0, -400);
        expect(search).toHaveFocus();
      } finally {
        rect.mockRestore();
        scrollBy.mockRestore();
      }
    });

    it("chưa có danh mục nào thì hiện thẳng danh sách, không có tiêu đề mục hay nút Danh mục", async () => {
      for (const p of db.products) p.category_ids = [];
      renderMenu();
      expect(names(await screen.findByRole("list", { name: "Tất cả món" }))).toHaveLength(6);
      expect(sectionNames()).toEqual([]);
      expect(screen.queryByRole("button", { name: /^Danh mục/ })).not.toBeInTheDocument();
    });

    it("món không có loại nào không hiện và không được đếm", async () => {
      db.products.push({ id: "p-loi", name: "Món lỗi", image_url: null, has_sweet: true, category_ids: [], topping_ids: [], variants: [] });
      const user = userEvent.setup();
      renderMenu();
      await user.click(await screen.findByRole("button", { name: "Danh mục: Bán chạy" }));
      expect(within(screen.getByRole("dialog")).getByRole("button", { name: /^Khác/ })).toHaveTextContent("Khác2 món");
      expect(screen.queryByRole("heading", { level: 3, name: "Món lỗi" })).not.toBeInTheDocument();
    });
  });

  describe("bảng chọn độ ngọt, đá khi bấm +", () => {
    it("ô tích sẵn Vừa và Đá bình thường; tích Ít ngọt, Không đá rồi thêm: dòng giỏ và đơn gửi đúng lựa chọn", async () => {
      const user = userEvent.setup();
      const bodies = recordOrders();
      const { router } = renderMenu();
      await tapAdd(user, "Bạc xỉu");
      const picker = await screen.findByRole("dialog", { name: "Bạc xỉu · Lạnh 500ml" });
      expect(picker).toHaveAccessibleDescription("Chọn độ ngọt, đá cho 1 món.");
      expect(within(within(picker).getByRole("group", { name: "Độ ngọt" })).getByRole("radio", { name: "Vừa" })).toBeChecked();
      expect(within(within(picker).getByRole("group", { name: "Đá" })).getByRole("radio", { name: "Đá bình thường" })).toBeChecked();
      await user.click(within(picker).getByRole("radio", { name: "Ít ngọt" }));
      await user.click(within(picker).getByRole("radio", { name: "Không đá" }));
      await confirmOptions(user);
      expect(screen.getByText("Đã thêm 1 Bạc xỉu (lạnh · 500ml)")).toBeInTheDocument();

      // Bấm + lần nữa: bảng mở lại với mức mặc định, không nhớ lựa chọn của món trước; thành một dòng giỏ riêng.
      await tapAdd(user, "Bạc xỉu");
      expect(within(await screen.findByRole("dialog")).getByRole("radio", { name: "Vừa" })).toBeChecked();
      await confirmOptions(user);

      await user.click(screen.getByRole("button", { name: /Xem giỏ · 2 món/ }));
      const sheet = await screen.findByRole("dialog");
      const lines = within(sheet)
        .getAllByRole("group", { name: /^Số món Bạc xỉu/ })
        .map((g) => g.closest("li")!);
      expect(lines).toHaveLength(2);
      for (const name of ["Ít ngọt", "Không đá"]) expect(within(lines[0]).getByRole("button", { name, pressed: true })).toBeInTheDocument();
      for (const name of ["Vừa", "Đá bình thường"]) expect(within(lines[1]).getByRole("button", { name, pressed: true })).toBeInTheDocument();

      await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
      await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
      expect(bodies[0].items).toEqual([
        { product_id: "p-bacxiu", temperature: "cold", qty: 1, sweet: "less", ice: "none" },
        { product_id: "p-bacxiu", temperature: "cold", qty: 1, sweet: "medium", ice: "normal" },
      ]);
    });

    it("loại nóng chỉ có ô độ ngọt; đóng bảng thì không thêm món", async () => {
      const user = userEvent.setup();
      renderMenu();
      await tapAdd(user, "Cà phê sữa", "nóng");
      const picker = await screen.findByRole("dialog", { name: "Cà phê sữa · Nóng 360ml" });
      expect(picker).toHaveAccessibleDescription("Chọn độ ngọt cho 1 món.");
      expect(within(picker).getAllByRole("radio")).toHaveLength(3);
      expect(within(picker).queryByRole("group", { name: "Đá" })).not.toBeInTheDocument();
      await user.click(within(picker).getByRole("button", { name: "Đóng" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(screen.queryByRole("button", { name: /Xem giỏ/ })).not.toBeInTheDocument();
      expect(screen.queryByText(/Đã thêm/)).not.toBeInTheDocument();
    });

    it("món không có gì để chọn (Nước suối) vào giỏ ngay, không mở bảng", async () => {
      const user = userEvent.setup();
      renderMenu();
      await tapAdd(user, "Nước suối");
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Xem giỏ · 1 món/ })).toHaveTextContent("10.000đ");
    });
  });

  describe("giỏ", () => {
    it("dòng giỏ ghi loại màu theo loại; ly nóng không có Đá", async () => {
      const user = userEvent.setup();
      renderMenu();
      await addOne(user, "Cacao bạc hà", "nóng");
      await addOne(user, "Cacao bạc hà", "lạnh");
      await user.click(screen.getByRole("button", { name: /Xem giỏ · 2 món/ }));
      const sheet = await screen.findByRole("dialog");
      expect(within(sheet).getByText('Chỉnh độ ngọt, đá cho từng dòng. Mặc định là "Vừa".')).toBeInTheDocument();

      const hot = within(sheet).getByRole("group", { name: "Số món Cacao bạc hà Nóng · 360ml" }).closest("li")!;
      expect(within(hot).getByText("Nóng · 360ml").closest("p")).toHaveClass("text-temp-hot");
      expect(within(hot).getByRole("group", { name: "Độ ngọt Cacao bạc hà Nóng · 360ml" })).toBeInTheDocument();
      expect(within(hot).queryByRole("group", { name: /^Đá/ })).not.toBeInTheDocument();

      const cold = within(sheet).getByRole("group", { name: "Số món Cacao bạc hà Lạnh · 500ml" }).closest("li")!;
      expect(within(cold).getByText("Lạnh · 500ml").closest("p")).toHaveClass("text-temp-cold");
      const ice = within(cold).getByRole("group", { name: "Đá Cacao bạc hà Lạnh · 500ml" });
      expect(within(ice).getByRole("button", { name: "Đá bình thường" })).toHaveAttribute("aria-pressed", "true");
    });

    it("đổi độ ngọt trong giỏ; đơn gửi loại và độ ngọt đã chọn", async () => {
      const user = userEvent.setup();
      const bodies = recordOrders();
      const { router } = renderMenu();
      await addOne(user, "Cà phê sữa", "nóng");
      await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 món/ }));
      const sheet = await screen.findByRole("dialog");
      const sweet = within(sheet).getByRole("group", { name: "Độ ngọt Cà phê sữa Nóng · 360ml" });
      expect(within(sweet).getByRole("button", { name: "Vừa" })).toHaveAttribute("aria-pressed", "true");
      await user.click(within(sweet).getByRole("button", { name: "Ít ngọt" }));
      expect(
        within(within(sheet).getByRole("group", { name: "Độ ngọt Cà phê sữa Nóng · 360ml" })).getByRole("button", {
          name: "Ít ngọt",
        }),
      ).toHaveFocus();

      await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
      await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
      expect(bodies[0].items).toEqual([{ product_id: "p-cfsd", temperature: "hot", qty: 1, sweet: "less" }]);
      expect(db.orders[0].items[0]).toMatchObject({ temperature: "hot", volume_ml: 360, unit_price: 22000 });
    });

    it("Tách 1 món rồi đổi tuỳ chọn thành dòng riêng; đổi lại trùng thì gộp và giữ focus ở dòng còn lại", async () => {
      const user = userEvent.setup();
      const bodies = recordOrders();
      const { router } = renderMenu();
      await addOne(user, "Bạc xỉu");
      await addOne(user, "Bạc xỉu");
      await user.click(screen.getByRole("button", { name: /Xem giỏ · 2 món/ }));
      const sheet = await screen.findByRole("dialog");
      await user.click(within(sheet).getByRole("button", { name: /Tách 1 món để chọn khác/ }));

      const lines = () => within(sheet).getAllByRole("group", { name: /^Số món Bạc xỉu/ }).map((g) => g.closest("li")!);
      expect(lines()).toHaveLength(2);
      expect(within(lines()[1]).getByRole("button", { name: "Vừa" })).toHaveFocus();
      await user.click(within(lines()[1]).getByRole("button", { name: "Không đá" }));
      expect(within(lines()[1]).getByRole("button", { name: "Không đá" })).toHaveFocus();
      expect(within(sheet).queryByRole("button", { name: /Tách 1 món/ })).not.toBeInTheDocument();

      // Đổi lại đá bình thường: trùng dòng đầu nên gộp thành 2 món, focus về nút đó của dòng còn lại.
      await user.click(within(lines()[1]).getByRole("button", { name: "Đá bình thường" }));
      expect(lines()).toHaveLength(1);
      expect(within(lines()[0]).getByRole("button", { name: "Đá bình thường" })).toHaveFocus();
      expect(within(lines()[0]).getByRole("group", { name: /^Số món/ })).toHaveTextContent("2");

      await user.click(within(sheet).getByRole("button", { name: /Tách 1 món để chọn khác/ }));
      await user.click(within(lines()[1]).getByRole("button", { name: "Ngọt" }));
      await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
      await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
      expect(bodies[0].items).toEqual([
        { product_id: "p-bacxiu", temperature: "cold", qty: 1, sweet: "medium", ice: "normal" },
        { product_id: "p-bacxiu", temperature: "cold", qty: 1, sweet: "sweet", ice: "normal" },
      ]);
    });

    it("giỏ chỉ đồ uống ghi Đặt nước; thêm Bánh mì thì đổi thành Đặt món; dòng đồ ăn gửi loại none", async () => {
      const user = userEvent.setup();
      const bodies = recordOrders();
      const { router } = renderMenu();
      await addOne(user, "Bạc xỉu");
      await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 món/ }));
      let sheet = await screen.findByRole("dialog");
      expect(within(sheet).getByRole("button", { name: "Đặt nước" })).toBeInTheDocument();
      await user.click(within(sheet).getByRole("button", { name: "Đóng" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

      await user.click(screen.getByRole("button", { name: "Thêm 1 Bánh mì" }));
      await user.click(screen.getByRole("button", { name: /Xem giỏ · 2 món/ }));
      sheet = await screen.findByRole("dialog");
      expect(within(sheet).getByText(/Kiểm tra món rồi bấm Đặt món|Chỉnh độ ngọt/)).toBeInTheDocument();
      const food = within(sheet).getByRole("group", { name: "Số món Bánh mì" }).closest("li")!;
      expect(food).not.toHaveTextContent(/Lạnh|Nóng/);
      expect(within(food).queryByRole("group", { name: /^Độ ngọt|^Đá/ })).not.toBeInTheDocument();
      await user.click(within(food).getByRole("button", { name: "Thêm một món" }));
      expect(within(food).queryByRole("button", { name: /Tách 1 món/ })).not.toBeInTheDocument();

      await user.click(within(sheet).getByRole("button", { name: "Đặt món" }));
      await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
      expect(bodies[0].items).toEqual([
        { product_id: "p-bacxiu", temperature: "cold", qty: 1, sweet: "medium", ice: "normal" },
        { product_id: "p-banhmi", temperature: "none", qty: 2 },
      ]);
      expect(db.orders[0].items[1]).toMatchObject({ name: "Bánh mì", qty: 2, unit_price: 30000, line_total: 60000 });
      expect(db.orders[0].items[1]).not.toHaveProperty("temperature");
      expect(db.orders[0].items[1]).not.toHaveProperty("volume_ml");
    });

    it("đủ 50 món thì khoá mọi nút thêm và báo tối đa 50 món mỗi đơn", async () => {
      sessionStorage.setItem(
        `sc_cart_${MOCK_TOKEN}`,
        JSON.stringify([
          { productId: "p-banhmi", temperature: "none", name: "Bánh mì", volumeMl: null, unitPrice: 30000, qty: 30, sweet: null, ice: null },
          { productId: "p-bacxiu", temperature: "cold", name: "Bạc xỉu", volumeMl: 500, unitPrice: 29000, qty: 20, sweet: "medium", ice: "normal" },
        ]),
      );
      const user = userEvent.setup();
      renderMenu();
      await user.click(await screen.findByRole("button", { name: /Xem giỏ · 50 món/ }));
      expect(screen.getAllByRole("button", { name: "Thêm 1 Bánh mì" })[0]).toBeDisabled();
      expect(screen.getAllByRole("button", { name: "Thêm 1 Bạc xỉu lạnh" })[0]).toBeDisabled();
      const sheet = await screen.findByRole("dialog");
      expect(within(sheet).getByRole("status")).toHaveTextContent("Tối đa 50 món mỗi đơn. Đặt đơn này rồi gọi thêm.");
      for (const plus of within(sheet).getAllByRole("button", { name: "Thêm một món" })) expect(plus).toBeDisabled();

      // Bớt một Bạc xỉu thì Bánh mì thêm lại được đúng một món, rồi lại chạm 50.
      const food = within(sheet).getByRole("group", { name: "Số món Bánh mì" });
      const drink = within(sheet).getByRole("group", { name: /^Số món Bạc xỉu/ });
      await user.click(within(drink).getByRole("button", { name: "Bớt một món" }));
      expect(within(sheet).queryByRole("status")).not.toBeInTheDocument();
      await user.click(within(food).getByRole("button", { name: "Thêm một món" }));
      expect(food).toHaveTextContent("31");
      expect(within(food).getByRole("button", { name: "Thêm một món" })).toBeDisabled();
    });

    it("giỏ cũ quá 50 món thì chặn đặt và hướng dẫn bớt món", async () => {
      sessionStorage.setItem(
        `sc_cart_${MOCK_TOKEN}`,
        JSON.stringify([
          { productId: "p-bacxiu", temperature: "cold", name: "Bạc xỉu", volumeMl: 500, unitPrice: 29000, qty: 60, sweet: "medium", ice: "normal" },
        ]),
      );
      const user = userEvent.setup();
      renderMenu();
      await user.click(await screen.findByRole("button", { name: /Xem giỏ · 60 món/ }));
      const sheet = await screen.findByRole("dialog");
      expect(within(sheet).getByRole("button", { name: "Đặt nước" })).toBeDisabled();
      expect(within(sheet).getByText("Bớt còn tối đa 50 món mỗi đơn để đặt")).toBeInTheDocument();
      expect(within(sheet).queryByRole("status")).not.toBeInTheDocument();
      await user.click(within(sheet).getByRole("button", { name: "Bớt một món" }));
      expect(within(sheet).getByRole("group", { name: /^Số món Bạc xỉu/ })).toHaveTextContent("59");
    });

    it("giỏ lưu bởi bản cũ (thiếu loại) bị bỏ khi mở lại trang", async () => {
      sessionStorage.setItem(
        `sc_cart_${MOCK_TOKEN}`,
        JSON.stringify([{ productId: "p-bacxiu", name: "Bạc xỉu", unitPrice: 29000, qty: 1, sweet: "medium", ice: "normal" }]),
      );
      renderMenu();
      await screen.findByRole("heading", { name: "Bàn 1" });
      expect(screen.queryByRole("button", { name: /Xem giỏ/ })).not.toBeInTheDocument();
    });
  });
});

describe("ưu đãi trong giỏ", () => {
  beforeEach(() => {
    stubWebSocket();
    localStorage.setItem("sc_phone", SAVED_PHONE);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    server.events.removeAllListeners();
  });

  const campaign = { id: "c-15k", name: "Giảm 15k", description: "Đơn từ 50.000đ" };
  // withOffer: menu có một ưu đãi; báo giá trả ưu đãi đó đủ điều kiện, giảm 15.000đ trên cả đơn.
  function withOffer() {
    server.use(
      http.get("/api/t/:token", ({ request }) =>
        HttpResponse.json({ ...mockMenu(request.headers.get("X-Client-Id") ?? ""), campaigns: [campaign] }),
      ),
      http.post("/api/t/:token/quote", () =>
        HttpResponse.json({
          subtotal: 50000,
          offers: [{ ...campaign, eligible: true, discount: 15000, total: 35000, lines: [] }],
        }),
      ),
    );
  }
  function orderBodies() {
    const bodies: Record<string, unknown>[] = [];
    server.events.on("request:start", async ({ request }) => {
      if (request.method === "POST" && request.url.endsWith("/orders")) bodies.push((await request.clone().json()) as Record<string, unknown>);
    });
    return bodies;
  }

  it("ưu đãi đủ điều kiện: thanh giỏ mời áp dụng; chọn thì tổng giảm 15.000đ và đơn gửi campaign_id, expected_total", async () => {
    withOffer();
    const bodies = orderBodies();
    const user = userEvent.setup();
    const { router } = renderMenu();
    expect(await screen.findByText("Ưu đãi hôm nay · chọn trong giỏ")).toBeInTheDocument();
    await addOne(user, "Cà phê sữa");
    await addOne(user, "Cà phê sữa");
    expect(await screen.findByText("Có ưu đãi \u221215.000đ · mở giỏ để áp dụng")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Xem giỏ · 2 món/ }));
    const sheet = await screen.findByRole("dialog");
    const offer = within(sheet).getByRole("radio", { name: /Giảm 15k/ });
    expect(offer).toHaveAttribute("aria-checked", "false");
    await user.click(offer);
    expect(offer).toHaveAttribute("aria-checked", "true");
    expect(within(sheet).getByRole("status")).toHaveTextContent('Đã áp dụng "Giảm 15k" · tiết kiệm \u221215.000đ');
    expect(within(sheet).getByText("Tạm tính").nextSibling).toHaveTextContent("50.000đ");
    expect(within(sheet).getByText("Tổng").nextSibling).toHaveTextContent("35.000đ");

    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).toMatchObject({ campaign_id: "c-15k", expected_total: 35000 });
  });

  it("ưu đãi chưa đủ điều kiện: thẻ mờ kèm câu gợi ý, bấm không chọn được và đơn không gửi campaign_id", async () => {
    server.use(
      http.get("/api/t/:token", ({ request }) =>
        HttpResponse.json({ ...mockMenu(request.headers.get("X-Client-Id") ?? ""), campaigns: [campaign] }),
      ),
      http.post("/api/t/:token/quote", () =>
        HttpResponse.json({
          subtotal: 25000,
          offers: [
            {
              ...campaign,
              eligible: false,
              reason: "not_eligible",
              hint: "Mua thêm 25.000đ để dùng ưu đãi",
              discount: 0,
              total: 25000,
              lines: [],
            },
          ],
        }),
      ),
    );
    const bodies = orderBodies();
    const user = userEvent.setup();
    const { router } = renderMenu();
    await addOne(user, "Cà phê sữa");
    await user.click(await screen.findByRole("button", { name: /Xem giỏ · 1 món/ }));
    const sheet = await screen.findByRole("dialog");
    expect(await within(sheet).findByText("Mua thêm 25.000đ để dùng ưu đãi")).toBeInTheDocument();
    const offer = within(sheet).getByRole("radio", { name: /Giảm 15k/ });
    expect(offer).toHaveAttribute("aria-disabled", "true");
    await user.click(offer);
    expect(offer).toHaveAttribute("aria-checked", "false");

    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toHaveProperty("campaign_id");
  });

  it("tính ưu đãi lỗi: thẻ chưa chọn được; bấm Thử lại thì tính lại và áp dụng được", async () => {
    withOffer();
    let fail = true;
    server.use(
      http.post("/api/t/:token/quote", () =>
        fail
          ? HttpResponse.json({ error: { code: "INTERNAL", message: "Lỗi" } }, { status: 500 })
          : HttpResponse.json({
              subtotal: 50000,
              offers: [{ ...campaign, eligible: true, discount: 15000, total: 35000, lines: [] }],
            }),
      ),
    );
    const user = userEvent.setup();
    renderMenu();
    await addOne(user, "Cà phê sữa");
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 món/ }));
    const sheet = await screen.findByRole("dialog");
    const retry = await within(sheet).findByRole("button", { name: "Thử lại" });
    expect(within(sheet).getByRole("radio", { name: /Giảm 15k/ })).toHaveAttribute("aria-disabled", "true");

    fail = false;
    await user.click(retry);
    const offer = await within(sheet).findByRole("radio", { name: /Giảm 15k.*\u221215\.000đ/ });
    expect(offer).not.toHaveAttribute("aria-disabled");
    await user.click(offer);
    expect(within(sheet).getByText("Tổng").nextSibling).toHaveTextContent("35.000đ");
  });

  it("menu không có ưu đãi thì không gọi báo giá và không hiện mục Ưu đãi", async () => {
    const urls: string[] = [];
    server.events.on("request:start", ({ request }) => {
      urls.push(request.url);
    });
    const user = userEvent.setup();
    renderMenu();
    await addOne(user, "Cà phê sữa");
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 món/ }));
    const sheet = await screen.findByRole("dialog");
    await new Promise((r) => setTimeout(r, 400));
    expect(urls.filter((u) => u.endsWith("/quote"))).toHaveLength(0);
    expect(within(sheet).queryByRole("radiogroup")).not.toBeInTheDocument();
    expect(screen.queryByText("Ưu đãi hôm nay · chọn trong giỏ")).not.toBeInTheDocument();
  });

  it("409 CAMPAIGN_UNAVAILABLE hết lượt: báo câu gợi ý, bỏ chọn ưu đãi, giữ key và không tạo đơn", async () => {
    withOffer();
    server.use(
      http.post("/api/t/:token/orders", () =>
        HttpResponse.json(
          {
            error: {
              code: "CAMPAIGN_UNAVAILABLE",
              message: "Ưu đãi không còn áp dụng",
              details: { reason: "limit_reached", hint: "Ưu đãi đã hết lượt hôm nay" },
            },
          },
          { status: 409 },
        ),
      ),
    );
    const user = userEvent.setup();
    renderMenu();
    await addOne(user, "Cà phê sữa");
    await addOne(user, "Cà phê sữa");
    await user.click(await screen.findByRole("button", { name: /Xem giỏ · 2 món/ }));
    const sheet = await screen.findByRole("dialog");
    await user.click(await within(sheet).findByRole("radio", { name: /Giảm 15k/ }));
    await user.click(await within(sheet).findByRole("button", { name: "Đặt nước" }));

    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Ưu đãi đã hết lượt hôm nay");
    expect(within(sheet).getByRole("radio", { name: /Giảm 15k/ })).toHaveAttribute("aria-checked", "false");
    expect(sessionStorage.getItem(`sc_idem_${MOCK_TOKEN}`)).not.toBeNull();
    expect(db.orders).toHaveLength(0);
  });
});

describe("topping", () => {
  beforeEach(() => {
    stubWebSocket();
    localStorage.setItem("sc_phone", SAVED_PHONE);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    server.events.removeAllListeners();
  });

  const GONE = "Quán vừa hết Nha đam, đã bỏ khỏi giỏ";
  // pick: bấm + của một topping trong bảng chọn đang mở, `times` lần.
  async function pick(user: User, name: string, times = 1) {
    const plus = within(await screen.findByRole("dialog")).getByRole("button", { name: `Thêm 1 ${name}` });
    for (let i = 0; i < times; i++) await user.click(plus);
  }
  // turnOff: người bán tắt một topping; menu.updated mang danh sách mới tới khách như API.
  function turnOff(id: string) {
    db.toppings = db.toppings.filter((t) => t.id !== id);
    const { products, toppings } = mockMenu("");
    return { products, toppings };
  }
  const cartLines = (sheet: HTMLElement) =>
    within(sheet)
      .getAllByRole("group", { name: /^Số món Cacao bạc hà/ })
      .map((g) => g.closest("li")!);
  function orderBodies() {
    const bodies: { items: Record<string, unknown>[]; expected_total?: number }[] = [];
    server.events.on("request:start", async ({ request }) => {
      if (request.method === "POST" && request.url.endsWith("/orders")) bodies.push((await request.clone().json()) as (typeof bodies)[number]);
    });
    return bodies;
  }

  it("món có topping: bấm + mở bảng chọn; dòng giỏ ghi topping, tổng gồm tiền topping, đơn gửi mã và số lượng", async () => {
    // Ví dụ nghiệm thu: món 25.000đ + Trân châu đen ×2 + Nha đam, 2 ly là 88.000đ.
    variantOf("p-cacao", "cold").price = 25000;
    const bodies = orderBodies();
    const user = userEvent.setup();
    const { router } = renderMenu();
    await tapAdd(user, "Cacao bạc hà");
    const picker = await screen.findByRole("dialog", { name: "Cacao bạc hà · Lạnh 500ml" });
    // Chưa bấm "Thêm vào giỏ" thì món chưa vào giỏ.
    expect(screen.queryByRole("button", { name: /Xem giỏ/ })).not.toBeInTheDocument();
    expect(within(picker).getByRole("button", { name: /^Thêm vào giỏ/ })).toHaveTextContent("Thêm vào giỏ · 25.000đ");
    await pick(user, "Trân châu đen", 2);
    await pick(user, "Nha đam");
    expect(within(picker).getByRole("button", { name: /^Thêm vào giỏ/ })).toHaveTextContent("Thêm vào giỏ · 44.000đ");
    await confirmOptions(user);
    expect(screen.getByText("Đã thêm 1 Cacao bạc hà (lạnh · 500ml)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Xem giỏ · 1 món/ })).toHaveTextContent("44.000đ");

    // Ly thứ hai cùng topping, chọn theo thứ tự khác: gộp vào dòng cũ. Ly thứ ba không topping: dòng riêng.
    await tapAdd(user, "Cacao bạc hà");
    await pick(user, "Nha đam");
    await pick(user, "Trân châu đen", 2);
    await confirmOptions(user);
    await tapAdd(user, "Cacao bạc hà");
    await confirmOptions(user);
    expect(screen.getByRole("button", { name: /Xem giỏ · 3 món/ })).toHaveTextContent("113.000đ");

    await user.click(screen.getByRole("button", { name: /Xem giỏ · 3 món/ }));
    const sheet = await screen.findByRole("dialog");
    const [withToppings, plain] = cartLines(sheet);
    expect(withToppings).toHaveTextContent("mỗi món: Trân châu đen ×2 + Nha đam");
    expect(withToppings).toHaveTextContent("88.000đ");
    expect(plain).not.toHaveTextContent(/Trân châu|Nha đam|mỗi món/);
    expect(plain).toHaveTextContent("25.000đ");
    expect(within(sheet).getByText("Tổng").nextSibling).toHaveTextContent("113.000đ");

    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
    expect(bodies[0].items).toEqual([
      {
        product_id: "p-cacao",
        temperature: "cold",
        qty: 2,
        sweet: "medium",
        ice: "normal",
        toppings: [
          { id: MOCK_TOPPING_PEARL, qty: 2 },
          { id: MOCK_TOPPING_ALOE, qty: 1 },
        ],
      },
      { product_id: "p-cacao", temperature: "cold", qty: 1, sweet: "medium", ice: "normal" },
    ]);
    expect(db.orders[0]).toMatchObject({ total: 113000, subtotal: 113000 });
    expect(db.orders[0].items[0]).toMatchObject({
      unit_price: 25000,
      qty: 2,
      line_total: 88000,
      toppings: [
        { id: MOCK_TOPPING_PEARL, name: "Trân châu đen", price: 7000, qty: 2 },
        { id: MOCK_TOPPING_ALOE, name: "Nha đam", price: 5000, qty: 1 },
      ],
    });
    expect(db.orders[0].items[1]).not.toHaveProperty("toppings");
  });

  it("bảng chọn nạp hỏng (rớt mạng): báo một dòng, món chưa vào giỏ; bấm + lại thì mở được", async () => {
    vi.doMock("./components/options-sheet", () => {
      throw new Error("rớt mạng");
    });
    const user = userEvent.setup();
    renderMenu();
    try {
      await tapAdd(user, "Cacao bạc hà");
      expect((await screen.findAllByText("Chưa tải được bảng chọn, bạn bấm lại nhé")).length).toBeGreaterThan(0);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Xem giỏ/ })).not.toBeInTheDocument();
    } finally {
      vi.doUnmock("./components/options-sheet");
    }
    await tapAdd(user, "Cacao bạc hà");
    expect(await screen.findByRole("dialog", { name: /Cacao bạc hà/ })).toBeInTheDocument();
  });

  it("món không gắn topping, hoặc topping của món đang tắt hết: bảng chọn chỉ có độ ngọt và đá", async () => {
    db.toppings = [];
    const user = userEvent.setup();
    renderMenu();
    for (const name of ["Cà phê sữa", "Cacao bạc hà"]) {
      await tapAdd(user, name);
      const picker = await screen.findByRole("dialog", { name: new RegExp(name) });
      expect(picker).toHaveAccessibleDescription("Chọn độ ngọt, đá cho 1 món.");
      expect(within(picker).queryByRole("list", { name: "Topping" })).not.toBeInTheDocument();
      expect(within(picker).queryByText(/Quán vừa hết topping/)).not.toBeInTheDocument();
      await confirmOptions(user);
    }
    expect(screen.getByRole("button", { name: /Xem giỏ · 2 món/ })).toHaveTextContent("60.000đ");
  });

  it("menu của bản API chưa có topping (thiếu toppings và topping_ids) vẫn hiện và thêm được món", async () => {
    server.use(
      http.get("/api/t/:token", ({ request }) => {
        const { toppings: _t, ...menu } = mockMenu(request.headers.get("X-Client-Id") ?? "");
        return HttpResponse.json({ ...menu, products: menu.products.map(({ topping_ids: _ids, ...p }) => p) });
      }),
    );
    const user = userEvent.setup();
    renderMenu();
    await tapAdd(user, "Cacao bạc hà");
    expect(within(await screen.findByRole("dialog")).queryByRole("list", { name: "Topping" })).not.toBeInTheDocument();
    await confirmOptions(user);
    expect(screen.getByRole("button", { name: /Xem giỏ · 1 món/ })).toHaveTextContent("35.000đ");
    // menu.updated của bản cũ cũng không có hai khoá này.
    const ws = await lastSocket();
    act(() => ws.emit("menu.updated", { products: db.products.map(({ topping_ids: _ids, ...p }) => p) }));
    await addOne(user, "Cacao bạc hà");
    expect(screen.getByRole("button", { name: /Xem giỏ · 2 món/ })).toHaveTextContent("70.000đ");
  });

  it("quán tắt topping đang có trong giỏ: bỏ khỏi dòng, tổng giảm và báo một dòng; món vẫn ở giỏ", async () => {
    const user = userEvent.setup();
    renderMenu();
    await tapAdd(user, "Cacao bạc hà");
    await pick(user, "Trân châu đen");
    await pick(user, "Nha đam");
    await confirmOptions(user);
    expect(screen.getByRole("button", { name: /Xem giỏ · 1 món/ })).toHaveTextContent("47.000đ");

    const ws = await lastSocket();
    act(() => ws.emit("menu.updated", turnOff(MOCK_TOPPING_ALOE)));
    await waitFor(() => expect(screen.getByRole("button", { name: /Xem giỏ · 1 món/ })).toHaveTextContent("42.000đ"));
    const said = screen.getAllByText(GONE);
    expect(said.some((el) => el.getAttribute("role") === "status")).toBe(true);
    expect(said.some((el) => el.getAttribute("aria-hidden") === "true")).toBe(true);

    await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 món/ }));
    const sheet = await screen.findByRole("dialog");
    const [line] = cartLines(sheet);
    expect(line).toHaveTextContent("Trân châu đen");
    expect(line).not.toHaveTextContent("Nha đam");
    // Bảng chọn mở lại không còn topping vừa tắt.
    await user.click(within(sheet).getByRole("button", { name: "Đóng" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await tapAdd(user, "Cacao bạc hà");
    const picker = await screen.findByRole("dialog", { name: /Cacao bạc hà/ });
    expect(within(picker).queryByRole("button", { name: "Thêm 1 Nha đam" })).not.toBeInTheDocument();
    expect(within(picker).getByRole("button", { name: "Thêm 1 Trân châu đen" })).toBeInTheDocument();
  });

  it("quán tắt topping khi giỏ đang mở: lời báo hiện ngay trong giỏ", async () => {
    const user = userEvent.setup();
    renderMenu();
    await tapAdd(user, "Cacao bạc hà");
    await pick(user, "Nha đam", 2);
    await confirmOptions(user);
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 món/ }));
    const sheet = await screen.findByRole("dialog");
    expect(cartLines(sheet)[0]).toHaveTextContent("Nha đam ×2");
    expect(within(sheet).getByText("Tổng").nextSibling).toHaveTextContent("45.000đ");

    const ws = await lastSocket();
    act(() => ws.emit("menu.updated", turnOff(MOCK_TOPPING_ALOE)));
    expect(await within(sheet).findByRole("status")).toHaveTextContent(GONE);
    expect(cartLines(sheet)[0]).not.toHaveTextContent("Nha đam");
    expect(within(sheet).getByText("Tổng").nextSibling).toHaveTextContent("35.000đ");
    expect(within(sheet).getByRole("button", { name: "Đặt nước" })).toBeEnabled();
  });

  it("quán tắt topping khi bảng chọn đang mở: lựa chọn bị bỏ, giá tính lại và báo trong bảng", async () => {
    const user = userEvent.setup();
    renderMenu();
    await tapAdd(user, "Cacao bạc hà");
    await pick(user, "Nha đam");
    await pick(user, "Trân châu đen");
    const picker = await screen.findByRole("dialog");
    expect(within(picker).getByRole("button", { name: /^Thêm vào giỏ/ })).toHaveTextContent("47.000đ");

    const ws = await lastSocket();
    act(() => ws.emit("menu.updated", turnOff(MOCK_TOPPING_ALOE)));
    expect(await within(picker).findByRole("status")).toHaveTextContent(GONE);
    expect(within(picker).queryByText("Nha đam")).not.toBeInTheDocument();
    expect(within(picker).getByRole("button", { name: /^Thêm vào giỏ/ })).toHaveTextContent("Thêm vào giỏ · 42.000đ");
    await confirmOptions(user);
    expect(screen.getByRole("button", { name: /Xem giỏ · 1 món/ })).toHaveTextContent("42.000đ");
  });

  it("loại của món hết khi bảng chọn đang mở thì bảng đóng, không thêm gì vào giỏ", async () => {
    const user = userEvent.setup();
    renderMenu();
    await tapAdd(user, "Cacao bạc hà");
    await pick(user, "Nha đam");
    const ws = await lastSocket();
    variantOf("p-cacao", "cold").available = false;
    act(() => ws.emit("menu.updated", { products: mockMenu("").products, toppings: mockMenu("").toppings }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /Xem giỏ/ })).not.toBeInTheDocument();
  });

  it("409 TOPPING_UNAVAILABLE khi realtime chưa kịp báo: bỏ topping khỏi giỏ, giữ key, không tạo đơn; đặt lại thì được", async () => {
    const user = userEvent.setup();
    const { router } = renderMenu();
    await tapAdd(user, "Cacao bạc hà");
    await pick(user, "Nha đam");
    await pick(user, "Trân châu đen");
    await confirmOptions(user);
    // Người bán tắt Nha đam nhưng trang chưa nhận menu.updated.
    db.toppings = db.toppings.filter((t) => t.id !== MOCK_TOPPING_ALOE);
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 món/ }));
    const sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));

    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Có topping vừa hết, vui lòng xem lại giỏ");
    expect(db.orders).toHaveLength(0);
    const key = sessionStorage.getItem(`sc_idem_${MOCK_TOKEN}`);
    expect(key).not.toBeNull();
    await waitFor(() => expect(cartLines(sheet)[0]).not.toHaveTextContent("Nha đam"));
    expect(cartLines(sheet)[0]).toHaveTextContent("Trân châu đen");
    expect(within(sheet).getByText("Tổng").nextSibling).toHaveTextContent("42.000đ");

    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
    expect(db.orders).toHaveLength(1);
    expect(db.orders[0]).toMatchObject({ total: 42000 });
    expect(db.idempotency.get(key!)).toBe(db.orders[0].id);
  });

  it("ưu đãi giảm 100% giá món vẫn thu đủ tiền topping; phần giảm nằm đúng dòng của báo giá", async () => {
    db.campaigns = [{ id: "c-free", name: "Tặng món", description: "", percent: 100 }];
    const bodies = orderBodies();
    const user = userEvent.setup();
    const { router } = renderMenu();
    // Hai dòng cùng món, khác topping.
    await tapAdd(user, "Cacao bạc hà");
    await pick(user, "Trân châu đen", 2);
    await confirmOptions(user);
    await tapAdd(user, "Cacao bạc hà");
    await confirmOptions(user);
    // Chờ báo giá về rồi mới chọn được ưu đãi.
    expect(await screen.findByText("Có ưu đãi \u221270.000đ · mở giỏ để áp dụng")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 2 món/ }));
    const sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("radio", { name: /Tặng món/ }));

    const [withToppings, plain] = cartLines(sheet);
    // Dòng có topping: 49.000đ, giảm 35.000đ tiền món, còn 14.000đ tiền topping.
    expect(withToppings.querySelector("s")).toHaveTextContent("49.000đ");
    expect(withToppings.querySelector("b")).toHaveTextContent("14.000đ");
    expect(plain.querySelector("s")).toHaveTextContent("35.000đ");
    expect(plain.querySelector("b")).toHaveTextContent("0đ");
    expect(within(sheet).getByText("Tạm tính").nextSibling).toHaveTextContent("84.000đ");
    expect(within(sheet).getByText("Tổng").nextSibling).toHaveTextContent("14.000đ");

    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
    expect(bodies[0]).toMatchObject({ campaign_id: "c-free", expected_total: 14000 });
    expect(db.orders[0]).toMatchObject({ subtotal: 84000, discount_total: 70000, total: 14000 });
    expect(db.orders[0].items[0]).toMatchObject({ line_total: 49000, discount: 35000 });
  });

  it("báo giá chỉ giảm dòng không topping: dòng có topping cùng món không bị gạch giá", async () => {
    const offer = { id: "c-one", name: "Giảm một dòng", description: "" };
    server.use(
      http.get("/api/t/:token", ({ request }) =>
        HttpResponse.json({ ...mockMenu(request.headers.get("X-Client-Id") ?? ""), campaigns: [offer] }),
      ),
      // index là vị trí dòng sau khi API gộp: 0 là dòng có topping, 1 là dòng không topping.
      http.post("/api/t/:token/quote", () =>
        HttpResponse.json({
          subtotal: 77000,
          offers: [{ ...offer, eligible: true, discount: 10000, total: 67000, lines: [{ index: 1, discount: 10000 }] }],
        }),
      ),
    );
    const user = userEvent.setup();
    renderMenu();
    await tapAdd(user, "Cacao bạc hà");
    await pick(user, "Trân châu đen");
    await confirmOptions(user);
    await tapAdd(user, "Cacao bạc hà");
    await confirmOptions(user);
    expect(await screen.findByText("Có ưu đãi \u221210.000đ · mở giỏ để áp dụng")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 2 món/ }));
    const sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("radio", { name: /Giảm một dòng/ }));

    const [withToppings, plain] = cartLines(sheet);
    expect(withToppings.querySelector("s")).toBeNull();
    expect(withToppings).toHaveTextContent("42.000đ");
    expect(plain.querySelector("s")).toHaveTextContent("35.000đ");
    expect(plain.querySelector("b")).toHaveTextContent("25.000đ");
    expect(within(sheet).getByText("Tổng").nextSibling).toHaveTextContent("67.000đ");
  });
});
