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

// Món ở nhiều danh mục hiện ở mỗi mục; bấm ở mục nào cũng như nhau. temp chọn Lạnh/Nóng của thẻ ghép.
async function addToCart(user: ReturnType<typeof userEvent.setup>, name: string, temp?: "Lạnh" | "Nóng") {
  await user.click((await screen.findAllByRole("button", { name: new RegExp(name) }))[0]);
  const dialog = await screen.findByRole("dialog");
  if (temp) await user.click(within(dialog).getByRole("button", { name: new RegExp(`^${temp}`) }));
  await user.click(within(dialog).getByRole("button", { name: /Thêm vào giỏ/ }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
}

describe("trang menu khách", () => {
  beforeEach(() => stubWebSocket());

  it("hiện bàn, ETA, món hết bị mờ và chân trang người bán", async () => {
    renderMenu();
    expect(await screen.findByRole("heading", { name: "Bàn 1" })).toBeInTheDocument();
    expect(screen.getByText(/Giao trong khoảng 7 phút/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Trà đào cam sả/ })).toBeDisabled();
    expect(screen.getByText(/pha và giao, không phải của quán/)).toBeInTheDocument();
  });

  it("đặt đơn: gửi Idempotency-Key, xoá giỏ, lưu SĐT và chuyển sang trang đơn", async () => {
    const user = userEvent.setup();
    const keys: string[] = [];
    server.events.on("request:start", ({ request }) => {
      if (request.method === "POST") keys.push(request.headers.get("Idempotency-Key") ?? "");
    });
    const { router } = renderMenu();
    await addToCart(user, "Cà phê sữa đá");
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
    await addToCart(user, "Cà phê sữa đá");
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
    await addToCart(user, "Bạc xỉu");
    await user.click(screen.getByRole("button", { name: /Xem giỏ/ }));
    let sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByLabelText(/Số điện thoại/)).toHaveValue("0901234567");
    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
    expect(db.orders[0].customer_phone).toBe("0901234567");
    expect(localStorage.getItem("sc_phone")).toBe("0901234567");

    await act(() => router.navigate(`/t/${MOCK_TOKEN}`));
    await addToCart(user, "Bạc xỉu");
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
    await addToCart(user, "Bạc xỉu");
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

  it("món hết giữa chừng: đánh dấu Hết món, khoá nút đặt, giữ giỏ", async () => {
    const user = userEvent.setup();
    renderMenu();
    await addToCart(user, "Bạc xỉu");
    db.products.find((p) => p.id === "p-bacxiu")!.available = false;
    await user.click(screen.getByRole("button", { name: /Xem giỏ/ }));
    const sheet = await screen.findByRole("dialog");
    await user.type(within(sheet).getByLabelText(/Số điện thoại/), "0901234567");
    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    expect(await within(sheet).findByText("Hết món")).toBeInTheDocument();
    expect(within(sheet).getByRole("button", { name: "Đặt nước" })).toBeDisabled();
    expect(db.orders).toHaveLength(0);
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

  it("thêm món: báo qua vùng role=status; tiêu đề tab theo bàn và có noindex", async () => {
    const user = userEvent.setup();
    renderMenu();
    await screen.findByRole("heading", { name: "Bàn 1" });
    expect(document.title).toBe("Bàn 1 · Quán test — Gọi nước");
    expect(document.head.querySelector('meta[name="robots"]')).toHaveAttribute("content", "noindex, nofollow");

    await addToCart(user, "Cà phê sữa đá");
    expect(screen.getByText("Đã thêm Cà phê sữa đá (lạnh) vào giỏ, giỏ có 1 ly")).toHaveAttribute("role", "status");
    // Thêm đúng món đó lần nữa ngay sau: chữ phải đổi thì trình đọc màn hình mới đọc lại.
    await addToCart(user, "Cà phê sữa đá");
    expect(screen.getByText("Đã thêm Cà phê sữa đá (lạnh) vào giỏ, giỏ có 2 ly")).toHaveAttribute("role", "status");
  });

  it("SĐT sai báo lỗi khi rời ô, không chờ gõ đủ 10 số", async () => {
    const user = userEvent.setup();
    renderMenu();
    await addToCart(user, "Bạc xỉu");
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

  describe("danh mục và tìm món", () => {
    afterEach(() => vi.restoreAllMocks());

    it("dòng giỏ ghi loại món và dung tích để phân biệt món cùng tên; món của cặp tô màu cả loại và dung tích", async () => {
      const user = userEvent.setup();
      renderMenu();
      await addToCart(user, "Cacao bạc hà", "Nóng");
      await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 ly/ }));
      const sheet = await screen.findByRole("dialog");
      const group = within(sheet).getByRole("group", { name: "Số ly Cacao bạc hà Nóng · 360ml" });
      const line = group.closest("li")!;
      const badge = within(line).getByText("Nóng · 360ml");
      expect(badge).toHaveClass("text-temp-hot", "font-semibold");
      expect(badge.parentElement).toHaveTextContent("Nóng · 360ml · Ngọt vừa");
    });

    it("món không thuộc cặp giữ dòng giỏ như cũ, không tô màu", async () => {
      const user = userEvent.setup();
      renderMenu();
      await addToCart(user, "Bạc xỉu");
      await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 ly/ }));
      const sheet = await screen.findByRole("dialog");
      expect(within(sheet).getByText("Lạnh · 500ml · Ngọt vừa · Đá bình thường")).toBeInTheDocument();
    });

    const listOf = (heading: string) => screen.getByRole("list", { name: heading });
    const names = (list: HTMLElement) =>
      within(list)
        .getAllByRole("button")
        .map((b) => b.querySelector(".font-medium")?.textContent);

    it("chia mục theo danh mục, món ở hai danh mục hiện ở cả hai, món chưa có danh mục vào Khác", async () => {
      renderMenu();
      await screen.findByRole("heading", { name: "Bàn 1" });

      const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
      expect(headings).toEqual(["Bán chạy", "Cà phê", "Trà", "Khác"]);
      expect(names(listOf("Bán chạy"))).toEqual(["Cà phê sữa đá"]);
      expect(names(listOf("Cà phê"))).toEqual(["Cà phê sữa đá", "Bạc xỉu"]);
      expect(names(listOf("Khác"))).toEqual(["Cacao bạc hà", "Nước suối"]);
      expect(screen.queryByRole("list", { name: "Menu" })).not.toBeInTheDocument();
    });

    it("hiện loại món và dung tích dưới tên", async () => {
      renderMenu();
      const bacxiu = await screen.findByRole("button", { name: /Bạc xỉu/ });
      expect(bacxiu).toHaveTextContent("Lạnh · 500ml");
      expect(screen.getByRole("button", { name: /Nước suối/ })).toHaveTextContent("Lạnh");
    });

    it("tìm không dấu ra danh sách phẳng không trùng; xoá ô tìm thì về lại các mục", async () => {
      const user = userEvent.setup();
      renderMenu();
      const search = await screen.findByRole("searchbox", { name: "Tìm món" });

      await user.type(search, "ca phe");
      const flat = screen.getByRole("list", { name: "Menu" });
      expect(names(flat)).toEqual(["Cà phê sữa đá"]);
      expect(screen.queryByRole("navigation", { name: "Danh mục" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();

      await user.clear(search);
      await user.type(search, "ca cao");
      expect(names(screen.getByRole("list", { name: "Menu" }))).toEqual(["Cacao bạc hà"]);

      await user.clear(search);
      await user.type(search, "nóng");
      expect(names(screen.getByRole("list", { name: "Menu" }))).toEqual(["Cacao bạc hà"]);

      await user.type(search, "xyz");
      expect(screen.getByText("Không tìm thấy món phù hợp")).toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Xoá tìm kiếm" }));
      expect(search).toHaveValue("");
      expect(screen.getByRole("navigation", { name: "Danh mục" })).toBeInTheDocument();
      expect(screen.getAllByRole("heading", { level: 2 })).toHaveLength(4);
    });

    it("bấm chip cuộn tới mục và đánh dấu chip đang chọn", async () => {
      const scrolled: Element[] = [];
      const scroll = vi.spyOn(Element.prototype, "scrollIntoView").mockImplementation(function (this: Element) {
        scrolled.push(this);
      });
      const user = userEvent.setup();
      renderMenu();
      const bar = await screen.findByRole("navigation", { name: "Danh mục" });
      const tea = within(bar).getByRole("button", { name: "Trà" });
      expect(within(bar).getByRole("button", { name: "Bán chạy" })).toHaveAttribute("aria-current", "true");

      await user.click(tea);
      expect(scroll).toHaveBeenCalledWith({ block: "start" });
      expect(scrolled.at(-1)).toBe(screen.getByRole("heading", { level: 2, name: "Trà" }));
      expect(tea).toHaveAttribute("aria-current", "true");
    });

    it("chưa có danh mục nào thì một danh sách không tiêu đề, không có thanh chip", async () => {
      for (const p of db.products) p.category_ids = [];
      renderMenu();
      expect(await screen.findByRole("list", { name: "Menu" })).toBeInTheDocument();
      expect(screen.queryByRole("navigation", { name: "Danh mục" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { level: 2 })).not.toBeInTheDocument();
    });
  });

  describe("cặp lạnh/nóng", () => {
    afterEach(() => {
      vi.useRealTimers();
      server.events.removeAllListeners();
    });

    const cacao = (id: string) => db.products.find((p) => p.id === id)!;

    it("một thẻ cho cả cặp; sheet mặc định Lạnh, đổi Nóng thì ẩn Đá, đổi giá và đặt đúng món nóng", async () => {
      const user = userEvent.setup();
      const bodies: { items: { product_id: string; ice?: string }[] }[] = [];
      server.events.on("request:start", async ({ request }) => {
        if (request.method === "POST") bodies.push((await request.clone().json()) as (typeof bodies)[number]);
      });
      const { router } = renderMenu();
      const cards = await screen.findAllByRole("button", { name: /^Cacao bạc hà/ });
      expect(cards).toHaveLength(1);
      expect(cards[0]).toHaveTextContent("❄️ 500ml · 🔥 360ml");
      expect(cards[0]).toHaveTextContent("từ 30.000đ");

      await user.click(cards[0]);
      const dialog = await screen.findByRole("dialog");
      const cold = within(dialog).getByRole("button", { name: /^Lạnh · 500ml/ });
      const hot = within(dialog).getByRole("button", { name: /^Nóng · 360ml/ });
      expect(cold).toHaveAttribute("aria-pressed", "true");
      expect(cold).toHaveClass("text-temp-cold", "border-2", "font-bold");
      expect(hot).toHaveAttribute("aria-pressed", "false");
      expect(hot).not.toHaveClass("border-2");
      expect(within(dialog).getByRole("group", { name: "Đá" })).toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: /Thêm vào giỏ · 35.000đ/ })).toBeInTheDocument();

      await user.click(within(dialog).getByRole("button", { name: "Ít ngọt" }));
      await user.click(hot);
      expect(hot).toHaveAttribute("aria-pressed", "true");
      expect(hot).toHaveClass("text-temp-hot");
      // Độ ngọt và Đá giữ nền navy, không đổi màu theo loại.
      expect(within(dialog).getByRole("button", { name: /Ít ngọt/ })).toHaveClass("bg-primary");
      expect(within(dialog).getByRole("button", { name: /Ít ngọt/ })).not.toHaveClass("text-temp-hot");
      expect(within(dialog).getByRole("button", { name: /Ít ngọt/ })).toHaveAttribute("aria-pressed", "true");
      expect(within(dialog).queryByRole("group", { name: "Đá" })).not.toBeInTheDocument();
      expect(within(dialog).getByText(/Nóng · 360ml · 30.000đ \/ ly/)).toBeInTheDocument();
      await user.click(within(dialog).getByRole("button", { name: /Thêm vào giỏ · 30.000đ/ }));

      await user.click(await screen.findByRole("button", { name: /Xem giỏ · 1 ly/ }));
      await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Đặt nước" }));
      await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
      expect(bodies[0].items).toEqual([{ product_id: "p-cacao", qty: 1, sweet: "less" }]);
    });

    it("Lạnh hết thì chọn sẵn Nóng, ô Lạnh bị khoá và ghi Hết", async () => {
      cacao("p-cacao-da").available = false;
      const user = userEvent.setup();
      renderMenu();
      const card = await screen.findByRole("button", { name: /^Cacao bạc hà/ });
      expect(card).toHaveTextContent("30.000đ");
      expect(card).not.toHaveTextContent("từ");
      await user.click(card);
      const dialog = await screen.findByRole("dialog");
      expect(within(dialog).getByRole("button", { name: /^Nóng · 360ml/ })).toHaveAttribute("aria-pressed", "true");
      const cold = within(dialog).getByRole("button", { name: "Lạnh · 500ml, Hết" });
      expect(cold).toBeDisabled();
      expect(cold).toHaveClass("border-dashed");
    });

    it("hết cả hai thì thẻ ghi Hết món và bị khoá", async () => {
      cacao("p-cacao-da").available = false;
      cacao("p-cacao").available = false;
      renderMenu();
      const card = await screen.findByRole("button", { name: /^Cacao bạc hà/ });
      expect(card).toHaveTextContent("Hết món");
      expect(card).toBeDisabled();
    });

    it("toast nhìn thấy được ghi loại món, tắt sau 3 giây; lời báo cũng kèm loại món", async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
      renderMenu();
      await addToCart(user, "Cacao bạc hà", "Nóng");
      const toast = screen.getByText("Đã thêm 1 Cacao bạc hà (nóng · 360ml)");
      expect(toast).toHaveAttribute("aria-hidden", "true");
      expect(screen.getByText("Đã thêm Cacao bạc hà (nóng · 360ml) vào giỏ, giỏ có 1 ly")).toHaveAttribute("role", "status");
      act(() => vi.advanceTimersByTime(3000));
      expect(screen.queryByText("Đã thêm 1 Cacao bạc hà (nóng · 360ml)")).not.toBeInTheDocument();
    });

    it("sheet đang mở theo menu.updated: món đang chọn vừa hết thì về món còn bán", async () => {
      const user = userEvent.setup();
      renderMenu();
      await user.click(await screen.findByRole("button", { name: /^Cacao bạc hà/ }));
      const dialog = await screen.findByRole("dialog");
      await user.click(within(dialog).getByRole("button", { name: /^Nóng · 360ml/ }));
      await waitFor(() => expect(SilentSocket.instances.length).toBeGreaterThan(0));
      const ws = SilentSocket.instances[SilentSocket.instances.length - 1];
      cacao("p-cacao").available = false;
      act(() => ws.emit("menu.updated", { products: db.products }));

      await waitFor(() =>
        expect(within(dialog).getByRole("button", { name: "Nóng · 360ml, Hết" })).toBeDisabled(),
      );
      expect(within(dialog).getByRole("button", { name: /^Lạnh · 500ml/ })).toHaveAttribute("aria-pressed", "true");
      expect(within(dialog).getByRole("button", { name: /Thêm vào giỏ · 35.000đ/ })).toBeInTheDocument();
    });

    it("bỏ ghép qua menu.updated tách thành hai thẻ; dòng giỏ cũ vẫn đặt được", async () => {
      const user = userEvent.setup();
      const { router } = renderMenu();
      await addToCart(user, "Cacao bạc hà");
      await waitFor(() => expect(SilentSocket.instances.length).toBeGreaterThan(0));
      const ws = SilentSocket.instances[SilentSocket.instances.length - 1];
      for (const p of db.products) p.group_id = null;
      act(() => ws.emit("menu.updated", { products: db.products }));

      await waitFor(() => expect(screen.getAllByRole("button", { name: /^Cacao bạc hà/ })).toHaveLength(2));
      await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 ly/ }));
      const sheet = await screen.findByRole("dialog");
      expect(within(sheet).getByText("Lạnh · 500ml · Ngọt vừa · Đá bình thường")).toBeInTheDocument();
      await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
      await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
      expect(db.orders[0].items.map((i) => i.product_id)).toEqual(["p-cacao-da"]);
    });
  });
});
