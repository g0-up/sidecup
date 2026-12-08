import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { resetAdminMock } from "@/mocks/admin-handlers";
import { renderRoutes, withQuery } from "@/test/render";
import { Component as ReportsPage } from "./page";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

function renderPage(path = "/reports") {
  return renderRoutes([{ path: "/reports", element: withQuery(<ReportsPage />) }], path);
}

// Bộ lọc nằm ngoài form điều chỉnh; cả hai đều có ô "Sale".
async function pickFilter(id: string, option: string) {
  await userEvent.click(document.getElementById(id)!);
  await userEvent.click(await screen.findByRole("option", { name: option }));
}

// Dữ liệu mock: hôm nay Anh Tuấn có 3 đơn (Quán Mây 85k + 120k ở 4%, Quán test 64k ở 5%);
// Chị Hạnh (đã tắt) có đơn ở Quán test trước khi quán chuyển sale và đơn ở Sân Thượng.
describe("Báo cáo hoa hồng theo sale", () => {
  beforeEach(() => resetAdminMock());

  it("nút Theo sale ghi vào URL và hiện bảng theo sale", async () => {
    const { router } = renderPage();
    await screen.findByRole("heading", { name: "Hoa hồng theo quán" });
    await userEvent.click(screen.getByRole("button", { name: "Theo sale" }));

    expect(await screen.findByRole("heading", { name: "Hoa hồng theo sale" })).toBeInTheDocument();
    expect(router.state.location.search).toBe("?view=sale");
    expect(screen.getByRole("button", { name: "Theo sale" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("button", { name: /Xuất/ })).not.toBeInTheDocument();

    const tuan = await screen.findByRole("row", { name: /Anh Tuấn/ });
    expect(within(tuan).getByText("269.000đ")).toBeInTheDocument();
    expect(within(tuan).getAllByText("11.400đ")).toHaveLength(2); // hoa hồng và phải trả, chưa có điều chỉnh
    expect(within(screen.getByRole("row", { name: /Chị Hạnh/ })).getByText("Đã tắt")).toBeInTheDocument();
    expect(screen.getByTestId("sale-commission-total-net")).toHaveTextContent("15.945đ");

    await userEvent.click(screen.getByRole("button", { name: "Xem 2 quán của Chị Hạnh" }));
    expect(within(screen.getByRole("row", { name: /Quán test/ })).getByText("Đã chuyển")).toBeInTheDocument();
    expect(within(screen.getByRole("row", { name: /Sân Thượng/ })).getByText("3% tại quán")).toBeInTheDocument();
  });

  it("lọc một sale và ghi điều chỉnh cho sale đó", async () => {
    renderPage("/reports?view=sale");
    await screen.findByRole("row", { name: /Anh Tuấn/ });
    await pickFilter("report-sale", "Anh Tuấn");
    await waitFor(() => expect(screen.queryByRole("row", { name: /Chị Hạnh/ })).not.toBeInTheDocument());

    // Form điều chỉnh mặc định theo sale đang lọc.
    const form = screen.getByRole("button", { name: "Ghi điều chỉnh" }).closest("form")!;
    expect(within(form).getByRole("button", { name: "Sale" })).toHaveAttribute("aria-pressed", "true");
    expect(within(form).getByRole("combobox", { name: "Sale" })).toHaveTextContent("Anh Tuấn");

    await userEvent.type(within(form).getByLabelText(/Số tiền/), "-2000");
    await userEvent.type(within(form).getByLabelText("Lý do"), "Khách trả lại ly");
    await userEvent.type(within(form).getByLabelText(/Mã đơn/), "san-0044");
    await userEvent.click(within(form).getByRole("button", { name: "Ghi điều chỉnh" }));
    expect(await within(form).findByText("Đơn này không tính hoa hồng cho sale này")).toBeInTheDocument();

    await userEvent.clear(within(form).getByLabelText(/Mã đơn/));
    await userEvent.type(within(form).getByLabelText(/Mã đơn/), "may-1042");
    await userEvent.click(within(form).getByRole("button", { name: "Ghi điều chỉnh" }));

    await waitFor(() => expect(screen.getByTestId("sale-commission-total-net")).toHaveTextContent("9.400đ"));
    const adj = await screen.findByRole("row", { name: /Khách trả lại ly/ });
    expect(within(adj).getByText("Anh Tuấn")).toBeInTheDocument();
    expect(within(adj).getByText("MAY-1042")).toBeInTheDocument();
  });

  it("đổi đối tượng trong form điều chỉnh thì đổi danh sách chọn", async () => {
    renderPage();
    const form = (await screen.findByRole("button", { name: "Ghi điều chỉnh" })).closest("form")!;
    await userEvent.click(within(form).getByRole("combobox", { name: "Quán" }));
    expect(await screen.findByRole("option", { name: "Quán Mây" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    await userEvent.click(within(form).getByRole("button", { name: "Sale" }));
    await userEvent.click(within(form).getByRole("combobox", { name: "Sale" }));
    expect(await screen.findByRole("option", { name: "Anh Tuấn" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "Chị Hạnh (đã tắt)" })).toBeInTheDocument();
    expect(screen.queryByRole("option", { name: "Quán Mây" })).not.toBeInTheDocument();
  });
});
