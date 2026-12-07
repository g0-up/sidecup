import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, MOCK_TOKEN } from "@/mocks/db";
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

// addOne: bấm + trên dòng loại của món; món nằm ở nhiều mục thì có nhiều nút, bấm nút đầu.
async function addOne(user: User, name: string, kind: "lạnh" | "nóng" = "lạnh") {
  await user.click((await screen.findAllByRole("button", { name: `Thêm 1 ${name} ${kind}` }))[0]);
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

describe("trang menu khách", () => {
  beforeEach(() => stubWebSocket());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    server.events.removeAllListeners();
  });

  it("hiện bàn, ETA, các mục danh mục, nút Danh mục ghi mục đầu và chân trang người bán", async () => {
    renderMenu();
    expect(await screen.findByRole("heading", { name: "Bàn 1" })).toBeInTheDocument();
    expect(screen.getByText(/Giao trong khoảng 7 phút/)).toBeInTheDocument();
    expect(sectionNames()).toEqual(["Bán chạy", "Cà phê", "Trà", "Khác"]);
    expect(screen.getByRole("button", { name: "Danh mục: Bán chạy" })).toHaveAttribute("aria-haspopup", "dialog");
    expect(screen.getByRole("searchbox", { name: "Tìm món" })).toHaveAttribute("placeholder", "Tìm món…");
    expect(screen.getByText(/pha và giao, không phải của quán/)).toBeInTheDocument();
  });

  it("đặt đơn: gửi Idempotency-Key, xoá giỏ, lưu SĐT và chuyển sang trang đơn", async () => {
    const user = userEvent.setup();
    const keys: string[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.method === "POST") keys.push(request.headers.get("Idempotency-Key") ?? "");
    });
    const { router } = renderMenu();
    await addOne(user, "Cà phê sữa");
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 ly/ }));
    const sheet = await screen.findByRole("dialog");
    const submit = within(sheet).getByRole("button", { name: "Đặt nước" });
    const phone = within(sheet).getByLabelText(/Số điện thoại/);
    await user.type(phone, "0901");
    expect(submit).toBeDisabled();
    expect(within(sheet).getByText("Sửa số điện thoại hoặc bỏ trống để đặt")).toBeInTheDocument();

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

  it("bỏ trống SĐT vẫn đặt được và không gửi field phone", async () => {
    const user = userEvent.setup();
    const bodies: Record<string, unknown>[] = [];
    server.events.on("request:start", async ({ request }) => {
      if (request.method === "POST") bodies.push((await request.clone().json()) as Record<string, unknown>);
    });
    const { router } = renderMenu();
    await addOne(user, "Cà phê sữa");
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 ly/ }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByLabelText(/Số điện thoại/)).toHaveValue("");
    expect(within(sheet).getByText(/Bỏ trống nếu không cần/)).toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));

    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
    expect(db.orders[0].customer_phone).toBeNull();
    expect(bodies[0]).not.toHaveProperty("phone");
    server.events.removeAllListeners();
  });

  it("SĐT đã lưu được điền sẵn và giữ nguyên; chỉ xoá khi khách tự xoá ô", async () => {
    localStorage.setItem("sc_phone", "0901234567");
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
    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    await waitFor(() => expect(db.orders).toHaveLength(2));
    expect(db.orders[1].customer_phone).toBeNull();
    expect(localStorage.getItem("sc_phone")).toBe("");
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
    expect(document.title).toBe("Không tìm thấy mã");
  });

  it("409 PRODUCT_UNAVAILABLE chỉ bỏ đúng loại vừa hết, giữ loại kia của món", async () => {
    const user = userEvent.setup();
    renderMenu();
    await addOne(user, "Cà phê sữa", "lạnh");
    await addOne(user, "Cà phê sữa", "nóng");
    variantOf("p-cfsd", "cold").available = false;
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 2 ly/ }));
    const sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));

    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Có món vừa hết");
    expect(within(sheet).queryByRole("group", { name: /Số ly Cà phê sữa Lạnh/ })).not.toBeInTheDocument();
    expect(within(sheet).getByRole("group", { name: "Số ly Cà phê sữa Nóng · 360ml" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Xem giỏ · 1 ly/ })).toBeInTheDocument();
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
      expect(sectionNames()).toEqual(["Bán chạy", "Cà phê", "Trà", "Khác"]);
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
      expect(rows.map((r) => r.textContent)).toEqual(["Bán chạy1 món", "Cà phê2 món", "Trà1 món", "Khác2 món"]);
      expect(within(sheet).getByRole("button", { name: /^Bán chạy/ })).toHaveAttribute("aria-current", "true");
      expect(within(sheet).getByRole("button", { name: /^Trà/ })).not.toHaveAttribute("aria-current");

      await user.click(within(sheet).getByRole("button", { name: /^Trà/ }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      const tea = screen.getByRole("heading", { level: 2, name: "Trà" });
      expect(scrolled).toEqual([tea]);
      expect(tea).toHaveFocus();
      expect(screen.getByRole("button", { name: "Danh mục: Trà" })).toBeInTheDocument();
    });

    it("mỗi loại một dòng: giá, + − và số ly; loại hết gạch chữ, ghi Hết, không có nút thêm", async () => {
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

    it("bấm + hiện toast và lời báo kèm loại, số ly trên nút; − bớt và báo lại", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderMenu();
      await addOne(user, "Cà phê sữa");
      const toast = screen.getByText("Đã thêm 1 Cà phê sữa (lạnh · 500ml)");
      expect(toast).toHaveAttribute("aria-hidden", "true");
      expect(screen.getByText("Đã thêm Cà phê sữa (lạnh · 500ml) vào giỏ, giỏ có 1 ly")).toHaveAttribute("role", "status");
      // Thêm đúng loại đó lần nữa ngay sau: chữ phải đổi thì trình đọc màn hình mới đọc lại.
      await addOne(user, "Cà phê sữa");
      expect(screen.getByText("Đã thêm Cà phê sữa (lạnh · 500ml) vào giỏ, giỏ có 2 ly")).toHaveAttribute("role", "status");

      const row = screen.getAllByRole("button", { name: "Thêm 1 Cà phê sữa lạnh" })[0].parentElement!;
      expect(row).toHaveTextContent("2");
      expect(screen.getByRole("button", { name: /Xem giỏ · 2 ly/ })).toBeInTheDocument();

      await user.click(within(row).getByRole("button", { name: "Bớt 1 Cà phê sữa lạnh" }));
      expect(screen.getByText("Đã bớt 1 Cà phê sữa (lạnh · 500ml), giỏ có 1 ly")).toHaveAttribute("role", "status");
      await user.click(within(row).getByRole("button", { name: "Bớt 1 Cà phê sữa lạnh" }));
      expect(screen.queryByRole("button", { name: "Bớt 1 Cà phê sữa lạnh" })).not.toBeInTheDocument();
      // Ly cuối: focus sang nút + cùng dòng, không rơi về đầu trang.
      expect(within(row).getByRole("button", { name: "Thêm 1 Cà phê sữa lạnh" })).toHaveFocus();
      expect(screen.queryByRole("button", { name: /Xem giỏ/ })).not.toBeInTheDocument();

      act(() => vi.advanceTimersByTime(3000));
      expect(screen.queryByText("Đã thêm 1 Cà phê sữa (lạnh · 500ml)")).not.toBeInTheDocument();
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
      expect(sectionNames()).toEqual(["Bán chạy", "Cà phê", "Trà", "Khác"]);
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
      expect(names(await screen.findByRole("list", { name: "Tất cả món" }))).toHaveLength(5);
      expect(sectionNames()).toEqual([]);
      expect(screen.queryByRole("button", { name: /^Danh mục/ })).not.toBeInTheDocument();
    });

    it("món không có loại nào không hiện và không được đếm", async () => {
      db.products.push({ id: "p-loi", name: "Món lỗi", image_url: null, has_sweet: true, category_ids: [], variants: [] });
      const user = userEvent.setup();
      renderMenu();
      await user.click(await screen.findByRole("button", { name: "Danh mục: Bán chạy" }));
      expect(within(screen.getByRole("dialog")).getByRole("button", { name: /^Khác/ })).toHaveTextContent("Khác2 món");
      expect(screen.queryByRole("heading", { level: 3, name: "Món lỗi" })).not.toBeInTheDocument();
    });
  });

  describe("giỏ", () => {
    it("dòng giỏ ghi loại màu theo loại; ly nóng không có Đá", async () => {
      const user = userEvent.setup();
      renderMenu();
      await addOne(user, "Cacao bạc hà", "nóng");
      await addOne(user, "Cacao bạc hà", "lạnh");
      await user.click(screen.getByRole("button", { name: /Xem giỏ · 2 ly/ }));
      const sheet = await screen.findByRole("dialog");
      expect(within(sheet).getByText('Chỉnh độ ngọt, đá cho từng dòng. Mặc định là "Vừa".')).toBeInTheDocument();

      const hot = within(sheet).getByRole("group", { name: "Số ly Cacao bạc hà Nóng · 360ml" }).closest("li")!;
      expect(within(hot).getByText("Nóng · 360ml").closest("p")).toHaveClass("text-temp-hot");
      expect(within(hot).getByRole("group", { name: "Độ ngọt Cacao bạc hà Nóng · 360ml" })).toBeInTheDocument();
      expect(within(hot).queryByRole("group", { name: /^Đá/ })).not.toBeInTheDocument();

      const cold = within(sheet).getByRole("group", { name: "Số ly Cacao bạc hà Lạnh · 500ml" }).closest("li")!;
      expect(within(cold).getByText("Lạnh · 500ml").closest("p")).toHaveClass("text-temp-cold");
      const ice = within(cold).getByRole("group", { name: "Đá Cacao bạc hà Lạnh · 500ml" });
      expect(within(ice).getByRole("button", { name: "Đá bình thường" })).toHaveAttribute("aria-pressed", "true");
    });

    it("đổi độ ngọt trong giỏ; đơn gửi loại và độ ngọt đã chọn", async () => {
      const user = userEvent.setup();
      const bodies = recordOrders();
      const { router } = renderMenu();
      await addOne(user, "Cà phê sữa", "nóng");
      await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 ly/ }));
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

    it("Tách 1 ly rồi đổi tuỳ chọn thành dòng riêng; đổi lại trùng thì gộp và giữ focus ở dòng còn lại", async () => {
      const user = userEvent.setup();
      const bodies = recordOrders();
      const { router } = renderMenu();
      await addOne(user, "Bạc xỉu");
      await addOne(user, "Bạc xỉu");
      await user.click(screen.getByRole("button", { name: /Xem giỏ · 2 ly/ }));
      const sheet = await screen.findByRole("dialog");
      await user.click(within(sheet).getByRole("button", { name: /Tách 1 ly để chọn khác/ }));

      const lines = () => within(sheet).getAllByRole("group", { name: /^Số ly Bạc xỉu/ }).map((g) => g.closest("li")!);
      expect(lines()).toHaveLength(2);
      expect(within(lines()[1]).getByRole("button", { name: "Vừa" })).toHaveFocus();
      await user.click(within(lines()[1]).getByRole("button", { name: "Không đá" }));
      expect(within(lines()[1]).getByRole("button", { name: "Không đá" })).toHaveFocus();
      expect(within(sheet).queryByRole("button", { name: /Tách 1 ly/ })).not.toBeInTheDocument();

      // Đổi lại đá bình thường: trùng dòng đầu nên gộp thành 2 ly, focus về nút đó của dòng còn lại.
      await user.click(within(lines()[1]).getByRole("button", { name: "Đá bình thường" }));
      expect(lines()).toHaveLength(1);
      expect(within(lines()[0]).getByRole("button", { name: "Đá bình thường" })).toHaveFocus();
      expect(within(lines()[0]).getByRole("group", { name: /^Số ly/ })).toHaveTextContent("2");

      await user.click(within(sheet).getByRole("button", { name: /Tách 1 ly để chọn khác/ }));
      await user.click(within(lines()[1]).getByRole("button", { name: "Ngọt" }));
      await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
      await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
      expect(bodies[0].items).toEqual([
        { product_id: "p-bacxiu", temperature: "cold", qty: 1, sweet: "medium", ice: "normal" },
        { product_id: "p-bacxiu", temperature: "cold", qty: 1, sweet: "sweet", ice: "normal" },
      ]);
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
