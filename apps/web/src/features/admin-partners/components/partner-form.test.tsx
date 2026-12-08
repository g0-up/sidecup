import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOCK_MENU_ID, MOCK_PARTNER_ID, MOCK_SALE_ID, MOCK_SALE_OFF_ID, resetAdminMock } from "@/mocks/admin-handlers";
import { server } from "@/test/msw-server";
import type { Partner, PartnerInput } from "../api";
import { PartnerFormDialog } from "./partner-form";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

// Khớp mock: "Quán test" đang hợp tác, gán sale Anh Tuấn (đang hoạt động) 5%.
const linked: Partner = {
  id: MOCK_PARTNER_ID,
  name: "Quán test",
  commission_rate: 0.1,
  payout_period: "week",
  open_hours: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "00:00", to: "23:59" }],
  active: true,
  menu_id: MOCK_MENU_ID,
  sale_id: MOCK_SALE_ID,
  sale_commission_rate: 0.05,
  sale_name: "Anh Tuấn",
  sale_active: true,
  created_at: "",
  updated_at: "",
};

function renderForm(onSaved = vi.fn(), target: Partner | "new" = "new") {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={qc}>
      <MemoryRouter>
        <PartnerFormDialog target={target} onClose={() => {}} onSaved={onSaved} />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return onSaved;
}

describe("PartnerFormDialog", () => {
  beforeEach(() => {
    resetAdminMock();
  });
  afterEach(() => vi.unstubAllGlobals());

  it("báo lỗi theo từng khung giờ ở phía client", async () => {
    renderForm();
    await userEvent.type(screen.getByLabelText("Tên quán"), "Quán Cô Ba");
    await userEvent.click(screen.getByRole("button", { name: /Thêm khung giờ/ }));
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));

    expect(await screen.findByText("Chọn ít nhất một thứ")).toBeInTheDocument();
  });

  it("báo khi xoá hết khung giờ", async () => {
    renderForm();
    await userEvent.type(screen.getByLabelText("Tên quán"), "Quán Cô Ba");
    await userEvent.click(screen.getByRole("button", { name: "Xoá khung 1" }));
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));

    expect(await screen.findByText("Cần ít nhất một khung giờ bán")).toBeInTheDocument();
  });

  it("gửi tỷ lệ hoa hồng dạng 0..1 và hiện lỗi 422 của open_hours", async () => {
    let sent: PartnerInput | null = null;
    server.use(
      http.post("/api/seller/partners", async ({ request }) => {
        sent = (await request.json()) as PartnerInput;
        return HttpResponse.json(
          { error: { code: "VALIDATION", message: "Dữ liệu chưa hợp lệ", details: { fields: { open_hours: "Khung 1: thứ bị lặp" } } } },
          { status: 422 },
        );
      }),
    );
    renderForm();
    // Chỉ có "Menu chung" nên quán mới chọn sẵn menu đó.
    await waitFor(() => expect(screen.getByLabelText("Menu")).toHaveTextContent("Menu chung"));
    await userEvent.type(screen.getByLabelText("Tên quán"), "Quán Cô Ba");
    await userEvent.clear(screen.getByLabelText("Hoa hồng (%)"));
    await userEvent.type(screen.getByLabelText("Hoa hồng (%)"), "12.5");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));

    expect(await screen.findByText("Khung 1: thứ bị lặp")).toBeInTheDocument();
    await waitFor(() => expect(sent).not.toBeNull());
    expect(sent).toMatchObject({
      name: "Quán Cô Ba",
      commission_rate: 0.125,
      payout_period: "week",
      active: true,
      open_hours: [{ days: [1, 2, 3, 4, 5, 6, 7], from: "11:00", to: "13:30" }],
      menu_id: MOCK_MENU_ID,
    });
    expect(sent).not.toHaveProperty("hidden_product_ids");
  });

  it("không có menu thì báo chọn menu và không gửi", async () => {
    let posted = false;
    server.use(
      http.get("/api/seller/menus", () => HttpResponse.json({ menus: [] })),
      http.post("/api/seller/partners", () => {
        posted = true;
        return HttpResponse.json({}, { status: 201 });
      }),
    );
    renderForm();
    await waitFor(() => expect(screen.getByLabelText("Menu")).not.toBeDisabled());
    await userEvent.type(screen.getByLabelText("Tên quán"), "Quán Cô Ba");
    await userEvent.click(screen.getByRole("button", { name: "Lưu" }));

    expect(await screen.findByText("Chọn menu", { selector: "[role=alert]" })).toBeInTheDocument();
    expect(posted).toBe(false);
    expect(screen.getByRole("link", { name: "Quản lý menu" })).toHaveAttribute("href", "/seller/menus");
  });

  describe("sale phụ trách", () => {
    const saleSelect = () => screen.getByRole("combobox", { name: "Sale" });
    const activeSwitch = () => screen.getByRole("switch", { name: /Đang hợp tác/ });
    const options = async () => {
      await userEvent.click(saleSelect());
      return (await screen.findAllByRole("option")).map((o) => o.textContent);
    };

    it("ô % chỉ hiện khi đã chọn sale; không chọn sale thì gửi null", async () => {
      const sent: PartnerInput[] = [];
      server.use(
        http.post("/api/seller/partners", async ({ request }) => {
          sent.push((await request.json()) as PartnerInput);
          return HttpResponse.json({ error: { code: "VALIDATION", message: "x", details: { fields: { name: "Thử lại" } } } }, { status: 422 });
        }),
      );
      renderForm();
      await waitFor(() => expect(screen.getByLabelText("Menu")).toHaveTextContent("Menu chung"));
      await waitFor(() => expect(saleSelect()).not.toBeDisabled());
      expect(saleSelect()).toHaveTextContent("Không có sale");
      expect(screen.queryByLabelText("% cho sale")).not.toBeInTheDocument();
      await userEvent.type(screen.getByLabelText("Tên quán"), "Quán Cô Ba");
      await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0]).toMatchObject({ sale_id: null, sale_commission_rate: null });

      // Sale đã tắt không có trong danh sách chọn của quán mới.
      expect(await options()).toEqual(["Không có sale", "Anh Tuấn"]);
      await userEvent.click(screen.getByRole("option", { name: "Anh Tuấn" }));
      await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
      expect(await screen.findByText("Nhập % cho sale")).toBeInTheDocument();
      expect(sent).toHaveLength(1);

      await userEvent.type(screen.getByLabelText("% cho sale"), "4.5");
      await userEvent.click(screen.getByRole("button", { name: "Lưu" }));
      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent[1]).toMatchObject({ sale_id: MOCK_SALE_ID, sale_commission_rate: 0.045 });

      await userEvent.click(saleSelect());
      await userEvent.click(await screen.findByRole("option", { name: "Không có sale" }));
      expect(screen.queryByLabelText("% cho sale")).not.toBeInTheDocument();
    });

    it("quán gán sale đang hoạt động thì khoá công tắc; chọn “Không có sale” mở khoá ngay", async () => {
      renderForm(vi.fn(), linked);
      expect(saleSelect()).toHaveTextContent("Anh Tuấn");
      expect(screen.getByLabelText("% cho sale")).toHaveValue(5);
      expect(activeSwitch()).toBeDisabled();
      expect(screen.getByText(/Quán đang gán cho sale Anh Tuấn\. Tắt sale hoặc chọn “Không có sale”/)).toBeInTheDocument();
      expect(screen.getByRole("link", { name: "Mở trang Sale" })).toHaveAttribute("href", "/seller/sales");

      await waitFor(() => expect(saleSelect()).not.toBeDisabled());
      await userEvent.click(saleSelect());
      await userEvent.click(await screen.findByRole("option", { name: "Không có sale" }));
      expect(activeSwitch()).toBeEnabled();
      expect(screen.queryByText(/Quán đang gán cho sale/)).not.toBeInTheDocument();
      expect(screen.queryByLabelText("% cho sale")).not.toBeInTheDocument();
    });

    it("quán đang gán sale đã tắt: vẫn giữ được, công tắc không khoá", async () => {
      renderForm(vi.fn(), { ...linked, sale_id: MOCK_SALE_OFF_ID, sale_name: "Chị Hạnh", sale_active: false });
      await waitFor(() => expect(saleSelect()).not.toBeDisabled());
      expect(saleSelect()).toHaveTextContent("Chị Hạnh (đã tắt)");
      expect(activeSwitch()).toBeEnabled();
      expect(await options()).toEqual(["Không có sale", "Anh Tuấn", "Chị Hạnh (đã tắt)"]);

      // % là của từng cặp sale–quán: đổi sang sale khác thì phải nhập lại, quay về sale cũ thì lấy lại % đã lưu.
      await userEvent.click(screen.getByRole("option", { name: "Anh Tuấn" }));
      expect(screen.getByLabelText("% cho sale")).toHaveValue(null);
      await userEvent.click(saleSelect());
      await userEvent.click(await screen.findByRole("option", { name: "Chị Hạnh (đã tắt)" }));
      expect(screen.getByLabelText("% cho sale")).toHaveValue(5);
    });

    it("quán đã ngừng hợp tác không gán được sale mới", async () => {
      renderForm();
      await waitFor(() => expect(saleSelect()).not.toBeDisabled());
      await userEvent.click(saleSelect());
      await userEvent.click(await screen.findByRole("option", { name: "Anh Tuấn" }));
      expect(screen.getByLabelText("% cho sale")).toBeInTheDocument();

      // Tắt quán sau khi chọn sale: ô Sale trở về “Không có sale”.
      await userEvent.click(activeSwitch());
      expect(saleSelect()).toHaveTextContent("Không có sale");
      expect(screen.queryByLabelText("% cho sale")).not.toBeInTheDocument();
      expect(screen.getByText("Quán đã ngừng hợp tác: bật lại quán để gán sale.")).toBeInTheDocument();
      expect(await options()).toEqual(["Không có sale"]);
    });
  });
});
