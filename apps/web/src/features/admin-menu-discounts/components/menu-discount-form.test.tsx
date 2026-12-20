import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { createMemoryRouter, RouterProvider } from "react-router";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { campaignsRoutes } from "@/features/admin-campaigns/routes";
import { MOCK_MENU_DISCOUNT_ID, MOCK_PARTNER_ID, resetAdminMock } from "@/mocks/admin-handlers";
import { server } from "@/test/msw-server";
import { withQuery } from "@/test/render";
import { toVNInput } from "../draft";
import { menuDiscountsRoutes } from "../routes";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

const NEW_PATH = "/seller/campaigns/menu-discounts/new";
const OVERLAP = /^Quán test đã có đợt 'Khai trương' \(\d{2}\/\d{2} \d{2}:\d{2}–\d{2}\/\d{2} \d{2}:\d{2}\) trùng thời gian$/;

function renderAt(path: string) {
  const router = createMemoryRouter(
    [...campaignsRoutes, ...menuDiscountsRoutes].map((r) => ({ ...r, path: `/seller/${r.path}` })),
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

const partnerChip = (name: string) => within(screen.getByRole("group", { name: "Quán áp dụng" })).getByRole("button", { name });
const setTime = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const saveButton = () => screen.getByRole("button", { name: "Lưu" });

describe("Form đợt giảm toàn menu", () => {
  beforeEach(() => {
    resetAdminMock();
    vi.mocked(toast.success).mockClear();
  });

  it("tạo đợt: nhãn xem trước, bảng giá làm tròn lên 500đ, body gửi giờ Việt Nam", async () => {
    const bodies = captureBody("post", "/api/seller/menu-discounts");
    const router = renderAt(NEW_PATH);
    await userEvent.type(await screen.findByRole("textbox", { name: "Tên đợt" }), "Khai trương");
    expect(screen.getByText("Khai trương −10%")).toBeInTheDocument();
    expect(screen.getByText("11/40")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "5%" }));
    expect(screen.getByRole("button", { name: "5%" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Khai trương −5%")).toBeInTheDocument();
    // Cà phê sữa lạnh 25.000đ −5% = 23.750đ, làm tròn lên 24.000đ.
    const row = (await screen.findByRole("cell", { name: /Cà phê sữa/ })).closest("tr")!;
    expect(row).toHaveTextContent("25.000đ");
    expect(row).toHaveTextContent("24.000đ");
    expect(row).toHaveTextContent("−1.000đ");
    expect(screen.getAllByRole("row")).toHaveLength(4);

    await userEvent.click(partnerChip("Quán Mây"));
    expect(partnerChip("Quán Mây")).toHaveAttribute("aria-pressed", "true");
    setTime(/^Bắt đầu/, "2027-01-10T08:00");
    setTime(/^Kết thúc/, "2027-01-12T22:00");
    await userEvent.click(saveButton());

    await waitFor(() => expect(router.state.location.pathname).toBe("/seller/campaigns"));
    expect(bodies).toEqual([
      {
        name: "Khai trương",
        percent: 5,
        starts_at: "2027-01-10T01:00:00.000Z",
        ends_at: "2027-01-12T15:00:00.000Z",
        active: true,
        partner_ids: [expect.any(String)],
      },
    ]);
    expect((bodies[0] as { partner_ids: string[] }).partner_ids[0]).not.toBe(MOCK_PARTNER_ID);
    expect(toast.success).toHaveBeenCalledWith('Đã tạo "Khai trương"');
    expect(await screen.findAllByRole("heading", { name: "Khai trương" })).toHaveLength(2);
  });

  it("chặn mức giảm ngoài 1–99, giờ kết thúc không sau giờ bắt đầu và chưa chọn quán; sửa xong thì gửi", async () => {
    const bodies = captureBody("post", "/api/seller/menu-discounts");
    renderAt(NEW_PATH);
    await userEvent.type(await screen.findByRole("textbox", { name: "Tên đợt" }), "Xả kho");
    await userEvent.click(screen.getByRole("button", { name: "Khác" }));
    const percent = screen.getByRole("textbox", { name: "Mức giảm khác (%)" });
    expect(percent).toHaveAttribute("inputmode", "numeric");
    await userEvent.clear(percent);
    await userEvent.type(percent, "0");
    setTime(/^Bắt đầu/, "2027-01-10T08:00");
    setTime(/^Kết thúc/, "2027-01-10T08:00");
    await userEvent.click(saveButton());

    expect(await screen.findByText("Mức giảm từ 1% đến 99%")).toBeInTheDocument();
    expect(percent).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Thời gian kết thúc phải sau thời gian bắt đầu")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Kết thúc/)).toHaveAttribute("aria-invalid", "true");
    expect(within(screen.getByRole("group", { name: "Quán áp dụng" })).getByText("Chọn ít nhất một quán")).toBeInTheDocument();
    expect(screen.getByText("Còn ô cần sửa")).toBeInTheDocument();
    expect(bodies).toHaveLength(0);

    // Ô chỉ nhận chữ số, tối đa hai chữ số.
    await userEvent.clear(percent);
    await userEvent.type(percent, "1a00");
    expect(percent).toHaveValue("10");
    await userEvent.clear(percent);
    await userEvent.type(percent, "99");
    setTime(/^Kết thúc/, "2027-01-10T09:00");
    await userEvent.click(partnerChip("Sân Thượng"));
    await userEvent.click(saveButton());
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ name: "Xả kho", percent: 99, ends_at: "2027-01-10T02:00:00.000Z" });
  });

  it("lỗi 422 của server gắn vào đúng ô; lỗi không có ô hiện ở đầu form", async () => {
    server.use(
      http.post("/api/seller/menu-discounts", () =>
        HttpResponse.json(
          {
            error: {
              code: "VALIDATION",
              message: "Dữ liệu chưa hợp lệ",
              details: { fields: { name: "Tên đợt tối đa 40 ký tự", ends_at: "Kết thúc quá xa", foo: "Lỗi lạ" } },
            },
          },
          { status: 422 },
        ),
      ),
    );
    renderAt(NEW_PATH);
    await userEvent.type(await screen.findByRole("textbox", { name: "Tên đợt" }), "Khai trương");
    await userEvent.click(partnerChip("Quán Mây"));
    setTime(/^Kết thúc/, "2099-01-01T08:00");
    await userEvent.click(saveButton());

    expect(await screen.findByText("Tên đợt tối đa 40 ký tự")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Tên đợt" })).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByText("Kết thúc quá xa")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Kết thúc/)).toHaveAttribute("aria-invalid", "true");
    const alert = screen.getAllByRole("alert").find((a) => a.textContent?.includes("Chưa lưu được"))!;
    expect(alert).toHaveTextContent("Lỗi lạ");

    // Sửa một ô thì bỏ lỗi của server.
    await userEvent.type(screen.getByRole("textbox", { name: "Tên đợt" }), "!");
    expect(screen.queryByText("Tên đợt tối đa 40 ký tự")).not.toBeInTheDocument();
  });

  it("trùng giờ với đợt khác cùng quán: hiện đúng câu server trả, ngay dưới mục chọn quán", async () => {
    const router = renderAt(NEW_PATH);
    await userEvent.type(await screen.findByRole("textbox", { name: "Tên đợt" }), "Giờ vàng");
    await userEvent.click(partnerChip("Quán test"));
    // Giờ bắt đầu gợi ý là đầu giờ kế tiếp, nằm trong đợt "Khai trương" đang chạy ở Quán test.
    setTime(/^Kết thúc/, toVNInput(new Date(Date.now() + 3 * 3_600_000).toISOString()));
    await userEvent.click(saveButton());

    const group = screen.getByRole("group", { name: "Quán áp dụng" });
    expect(await within(group).findByText(OVERLAP)).toHaveAttribute("role", "alert");
    expect(router.state.location.pathname).toBe(NEW_PATH);
  });

  it("sửa: nạp đợt có sẵn, Hoàn tác trả về bản đã lưu, lưu bằng PUT", async () => {
    const bodies = captureBody("put", `/api/seller/menu-discounts/${MOCK_MENU_DISCOUNT_ID}`);
    const router = renderAt(`/seller/campaigns/menu-discounts/${MOCK_MENU_DISCOUNT_ID}`);
    expect(await screen.findByRole("heading", { name: "Sửa đợt giảm toàn menu" })).toBeInTheDocument();
    const name = screen.getByRole("textbox", { name: "Tên đợt" });
    expect(name).toHaveValue("Khai trương");
    expect(screen.getByRole("button", { name: "5%" })).toHaveAttribute("aria-pressed", "true");
    expect(partnerChip("Quán test")).toHaveAttribute("aria-pressed", "true");
    const undo = screen.getByRole("button", { name: "Hoàn tác" });
    expect(undo).toBeDisabled();

    await userEvent.type(name, " lớn");
    await userEvent.click(screen.getByRole("button", { name: "20%" }));
    expect(screen.getByText("Khai trương lớn −20%")).toBeInTheDocument();
    await userEvent.click(undo);
    expect(name).toHaveValue("Khai trương");
    expect(screen.getByRole("button", { name: "5%" })).toHaveAttribute("aria-pressed", "true");
    expect(undo).toBeDisabled();

    await userEvent.click(screen.getByRole("button", { name: "15%" }));
    await userEvent.click(saveButton());
    await waitFor(() => expect(router.state.location.pathname).toBe("/seller/campaigns"));
    expect(bodies[0]).toMatchObject({ name: "Khai trương", percent: 15, active: true, partner_ids: [MOCK_PARTNER_ID] });
    expect(toast.success).toHaveBeenCalledWith('Đã lưu "Khai trương"');
  });

  it("mức đã lưu không phải chip thì mở sẵn ô Khác", async () => {
    server.use(
      http.get(`/api/seller/menu-discounts/${MOCK_MENU_DISCOUNT_ID}`, () =>
        HttpResponse.json({
          id: MOCK_MENU_DISCOUNT_ID,
          name: "Tri ân",
          percent: 12,
          starts_at: "2027-01-10T01:00:00Z",
          ends_at: "2027-01-12T01:00:00Z",
          active: true,
          status: "scheduled",
          partner_ids: [MOCK_PARTNER_ID],
          created_at: "2026-12-20T00:00:00Z",
          updated_at: "2026-12-20T00:00:00Z",
        }),
      ),
    );
    renderAt(`/seller/campaigns/menu-discounts/${MOCK_MENU_DISCOUNT_ID}`);
    expect(await screen.findByRole("textbox", { name: "Mức giảm khác (%)" })).toHaveValue("12");
    expect(screen.getByRole("button", { name: "Khác" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText(/^Bắt đầu/)).toHaveValue("2027-01-10T08:00");
    expect(screen.getByLabelText(/^Kết thúc/)).toHaveValue("2027-01-12T08:00");
  });

  it("xoá hỏi lại ngay trong trang; Giữ lại nhận focus, xác nhận thì xoá và về danh sách", async () => {
    const router = renderAt(`/seller/campaigns/menu-discounts/${MOCK_MENU_DISCOUNT_ID}`);
    await userEvent.click(await screen.findByRole("button", { name: "Xoá đợt giảm" }));
    expect(screen.getByText('Xoá đợt "Khai trương"?')).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Giữ lại" })).toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Giữ lại" }));
    expect(screen.queryByText('Xoá đợt "Khai trương"?')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Xoá đợt giảm" }));
    await userEvent.click(screen.getByRole("button", { name: "Xoá đợt" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/seller/campaigns"));
    expect(toast.success).toHaveBeenCalledWith('Đã xoá "Khai trương"');
    expect(await screen.findByRole("heading", { name: "Cuối tuần" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Khai trương" })).not.toBeInTheDocument();
  });
});

describe("Mục Giảm giá toàn menu trên trang Ưu đãi", () => {
  beforeEach(() => {
    resetAdminMock();
    vi.mocked(toast.success).mockClear();
  });

  it("thẻ hiện tên, −%, thời gian, quán và trạng thái; đợt đang chạy đứng trước", async () => {
    renderAt("/seller/campaigns");
    const section = await screen.findByRole("region", { name: "Giảm giá toàn menu" });
    const running = (await within(section).findByRole("heading", { name: "Khai trương" })).closest("article")!;
    expect(running).toHaveTextContent(/Đang chạy.*−5%.*Khai trương/);
    expect(running).toHaveTextContent(/\d{2}\/\d{2} \d{2}:\d{2} – \d{2}\/\d{2} \d{2}:\d{2}/);
    expect(running).toHaveTextContent("Quán test");
    const off = within(section).getByRole("heading", { name: "Cuối tuần" }).closest("article")!;
    expect(off).toHaveTextContent(/Đã tắt.*−10%/);
    const headings = within(section).getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(["Khai trương", "Cuối tuần"]);
    expect(within(running).getByRole("link", { name: "Sửa Khai trương" })).toHaveAttribute(
      "href",
      `/seller/campaigns/menu-discounts/${MOCK_MENU_DISCOUNT_ID}`,
    );
  });

  it("bật lại đợt trùng giờ: lỗi của server hiện ngay dưới thẻ, công tắc giữ tắt", async () => {
    renderAt("/seller/campaigns");
    const sw = await screen.findByRole("switch", { name: "Bật Cuối tuần" });
    await userEvent.click(sw);
    const alert = await screen.findByText(OVERLAP);
    expect(alert).toHaveAttribute("role", "alert");
    expect(alert.previousElementSibling).toContainElement(sw);
    expect(sw).toHaveAttribute("aria-checked", "false");
    expect(sw).toHaveAccessibleDescription(OVERLAP);
  });

  it("tắt đợt đang chạy bằng công tắc", async () => {
    renderAt("/seller/campaigns");
    const sw = await screen.findByRole("switch", { name: "Bật Khai trương" });
    await userEvent.click(sw);
    await waitFor(() => expect(sw).toHaveAttribute("aria-checked", "false"));
    expect(toast.success).toHaveBeenCalledWith('Đã tắt "Khai trương"');
    expect(sw.closest("article")).toHaveTextContent("Đã tắt");
  });
});
