import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { db, mockMenu, MOCK_TOKEN } from "@/mocks/db";
import { renderRoutes, stubWebSocket } from "@/test/render";
import { server } from "@/test/msw-server";
import { formatEnds } from "./format-ends";
import { MAX_PRICE_WAIT_MS, priceChangeDelay } from "./hooks/use-menu";
import * as menuPage from "./page";

function renderMenu() {
  return renderRoutes(
    [
      { path: "/t/:token", Component: menuPage.Component },
      { path: "/o/:id", element: <p>Trang đơn</p> },
    ],
    `/t/${MOCK_TOKEN}`,
  );
}

type User = ReturnType<typeof userEvent.setup>;

// addColdCoffee: thêm một Cà phê sữa lạnh với lựa chọn mặc định.
async function addColdCoffee(user: User) {
  await user.click((await screen.findAllByRole("button", { name: "Thêm 1 Cà phê sữa lạnh" }))[0]);
  await user.click(within(await screen.findByRole("dialog")).getByRole("button", { name: /^Thêm vào giỏ/ }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
}

function orderBodies() {
  const bodies: Record<string, unknown>[] = [];
  server.events.on("request:start", async ({ request }) => {
    if (request.method === "POST" && request.url.endsWith("/orders")) bodies.push((await request.clone().json()) as Record<string, unknown>);
  });
  return bodies;
}

const ENDS_AT = "2026-12-31T15:00:00Z";
// Cà phê sữa lạnh 25.000đ, giảm 10% còn 22.500đ.
const opening = { name: "Khai trương", percent: 10, ends_at: ENDS_AT };

describe("giảm giá toàn menu trên trang khách", () => {
  beforeEach(() => {
    stubWebSocket();
    localStorage.setItem("sc_phone", "0901234567");
  });
  afterEach(() => {
    vi.restoreAllMocks();
    server.events.removeAllListeners();
  });

  it("không có đợt giảm: không có dải báo, không giá gạch, giỏ không có dòng Giá gốc và đơn vẫn gửi expected_total", async () => {
    const bodies = orderBodies();
    const user = userEvent.setup();
    const { router } = renderMenu();
    expect(await screen.findByRole("heading", { name: "Bàn 1" })).toBeInTheDocument();
    expect(screen.queryByText(/toàn menu/)).not.toBeInTheDocument();
    expect(document.querySelector("s")).toBeNull();

    await addColdCoffee(user);
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 1 món/ }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).queryByText("Giá gốc")).not.toBeInTheDocument();
    expect(within(sheet).queryByText(/Bạn tiết kiệm/)).not.toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
    expect(bodies[0]).toMatchObject({ expected_total: 25000 });
    expect(bodies[0]).not.toHaveProperty("campaign_id");
  });

  it("có đợt giảm: dải báo kèm giờ kết thúc, nhãn −10% trên món, giá gạch; giỏ ghi Giá gốc, dòng giảm và số tiết kiệm", async () => {
    db.menuDiscount = opening;
    const bodies = orderBodies();
    const user = userEvent.setup();
    const { router } = renderMenu();
    expect(await screen.findByText(`Khai trương −10% toàn menu · đến ${formatEnds(ENDS_AT)}`)).toBeInTheDocument();
    expect(formatEnds(ENDS_AT)).toBe("22:00 31/12");
    expect(screen.getAllByText("−10%").length).toBeGreaterThan(0);
    const struck = screen.getAllByText("25.000đ", { selector: "s" });
    expect(struck.length).toBeGreaterThan(0);
    expect(struck[0].nextSibling).toHaveTextContent("22.500đ");

    await addColdCoffee(user);
    await addColdCoffee(user);
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 2 món/ }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("Giá gốc").nextSibling).toHaveTextContent("50.000đ");
    expect(within(sheet).getByText("Khai trương −10%").nextSibling).toHaveTextContent("−5.000đ");
    expect(within(sheet).getByText("Tổng").nextSibling).toHaveTextContent("45.000đ");
    expect(within(sheet).getByText("Bạn tiết kiệm 5.000đ")).toBeInTheDocument();

    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
    expect(bodies[0]).toMatchObject({ expected_total: 45000 });
    expect(db.orders[0]).toMatchObject({
      total: 45000,
      subtotal: 45000,
      menu_discount: { name: "Khai trương", percent: 10, amount: 5000 },
    });
    expect(db.orders[0].items[0]).toMatchObject({ unit_price: 22500, list_price: 25000, line_total: 45000 });
  });

  it("giá vừa đổi lúc đặt (không có ưu đãi): báo Giá vừa thay đổi, không tạo đơn, tải lại menu và giỏ lấy giá mới", async () => {
    const user = userEvent.setup();
    const { router } = renderMenu();
    await addColdCoffee(user);
    await addColdCoffee(user);
    await user.click(screen.getByRole("button", { name: /Xem giỏ · 2 món/ }));
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByText("Tổng").nextSibling).toHaveTextContent("50.000đ");

    // Đợt giảm bắt đầu khi giỏ đang mở; trang chưa nhận tin đổi menu nên vẫn gửi tổng cũ.
    db.menuDiscount = opening;
    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    expect(await within(sheet).findByRole("alert")).toHaveTextContent("Giá vừa thay đổi, vui lòng xem lại giỏ hàng");
    expect(db.orders).toHaveLength(0);
    expect(sessionStorage.getItem(`sc_idem_${MOCK_TOKEN}`)).not.toBeNull();

    await waitFor(() => expect(within(sheet).getByText("Tổng").nextSibling).toHaveTextContent("45.000đ"));
    expect(within(sheet).getByText("Giá gốc").nextSibling).toHaveTextContent("50.000đ");
    await user.click(within(sheet).getByRole("button", { name: "Đặt nước" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/o\//));
    expect(db.orders[0].total).toBe(45000);
  });

  it("đến giờ giá đổi thì tự tải lại menu", async () => {
    let loads = 0;
    server.use(
      http.get("/api/t/:token", ({ request }) => {
        loads++;
        const menu = mockMenu(request.headers.get("X-Client-Id") ?? "");
        // Lần đầu: đợt giảm vừa hết giờ (đã qua), trang hẹn tải lại sau mức chờ tối thiểu.
        return HttpResponse.json(
          loads === 1
            ? { ...menu, menu_discount: opening, price_changes_at: new Date(Date.now() - 1000).toISOString() }
            : menu,
        );
      }),
    );
    renderMenu();
    expect(await screen.findByText(/Khai trương −10% toàn menu/)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/Khai trương −10% toàn menu/)).not.toBeInTheDocument(), { timeout: 4000 });
    expect(loads).toBe(2);
  });
});

describe("priceChangeDelay", () => {
  const now = Date.parse("2026-12-20T10:00:00Z");

  it("chờ tới giờ đổi giá theo đồng hồ máy chủ, cộng một giây dư", () => {
    expect(priceChangeDelay("2026-12-20T10:05:00Z", 0, now)).toBe(5 * 60_000 + 1000);
    // Máy khách chậm 30 giây so với máy chủ thì chờ ít hơn 30 giây.
    expect(priceChangeDelay("2026-12-20T10:05:00Z", 30_000, now)).toBe(5 * 60_000 - 30_000 + 1000);
  });

  it("giờ đã qua thì chờ tối thiểu một giây; xa quá thì chỉ chờ tối đa một ngày", () => {
    expect(priceChangeDelay("2026-12-20T09:00:00Z", 0, now)).toBe(1000);
    expect(priceChangeDelay("2027-01-20T10:00:00Z", 0, now)).toBe(MAX_PRICE_WAIT_MS);
  });
});
