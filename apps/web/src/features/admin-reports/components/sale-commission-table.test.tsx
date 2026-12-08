import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { SaleCommissionLine, SaleCommissionReport } from "../api";
import { SaleCommissionTable } from "./sale-commission-table";

const line = (over: Partial<SaleCommissionLine>): SaleCommissionLine => ({
  sale_id: "s1",
  sale_name: "Anh Tuấn",
  payout_period: "month",
  active: true,
  from: "2026-12-01",
  to: "2026-12-31",
  paid_count: 0,
  revenue: 0,
  commission: 0,
  adjustments_total: 0,
  adjustments_count: 0,
  net: 0,
  partners: [],
  ...over,
});

const report: SaleCommissionReport = {
  rows: [
    line({
      paid_count: 3,
      revenue: 269_000,
      commission: 11_400,
      adjustments_total: -2_000,
      adjustments_count: 1,
      net: 9_400,
      partners: [
        { partner_id: "p1", partner_name: "Quán Mây", current_rate: 0.04, assigned: true, paid_count: 2, revenue: 205_000, commission: 8_200 },
        { partner_id: "p2", partner_name: "Quán test", current_rate: null, assigned: false, paid_count: 1, revenue: 64_000, commission: 3_200 },
      ],
    }),
    line({ sale_id: "s2", sale_name: "Chị Hạnh", active: false, payout_period: "week", from: "2026-12-07", to: "2026-12-13" }),
  ],
  total: { paid_count: 3, revenue: 269_000, commission: 11_400, adjustments_total: -2_000, net: 9_400 },
};

describe("SaleCommissionTable", () => {
  it("hiện số theo sale, kỳ riêng của sale và dòng tổng", () => {
    render(<SaleCommissionTable report={report} />);

    const tuan = screen.getByRole("row", { name: /Anh Tuấn/ });
    expect(within(tuan).getByText("Tháng · 01/12/2026 – 31/12/2026")).toBeInTheDocument();
    expect(within(tuan).getByText("269.000đ")).toBeInTheDocument();
    expect(within(tuan).getByText("11.400đ")).toBeInTheDocument();
    expect(within(tuan).getByText("-2.000đ")).toBeInTheDocument();
    expect(within(tuan).getByText("9.400đ")).toBeInTheDocument();
    expect(within(tuan).getByText("2 quán")).toBeInTheDocument();

    const hanh = screen.getByRole("row", { name: /Chị Hạnh/ });
    expect(within(hanh).getByText("Đã tắt")).toBeInTheDocument();
    expect(within(hanh).getByText("Tuần · 07/12/2026 – 13/12/2026")).toBeInTheDocument();
    expect(within(hanh).getByText("—")).toBeInTheDocument();
    expect(within(hanh).getByRole("button", { name: "Xem 0 quán của Chị Hạnh" })).toBeDisabled();

    expect(screen.getByTestId("sale-commission-total-net")).toHaveTextContent("9.400đ");
  });

  it("mở/đóng danh sách quán; quán đã chuyển sale ghi rõ", async () => {
    render(<SaleCommissionTable report={report} />);
    const toggle = screen.getByRole("button", { name: "Xem 2 quán của Anh Tuấn" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("row", { name: /Quán Mây/ })).not.toBeInTheDocument();

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    const may = screen.getByRole("row", { name: /Quán Mây/ });
    expect(within(may).getByText("4% tại quán")).toBeInTheDocument();
    expect(within(may).getByText("8.200đ")).toBeInTheDocument();
    const moved = screen.getByRole("row", { name: /Quán test/ });
    expect(within(moved).getByText("Đã chuyển")).toBeInTheDocument();
    expect(within(moved).getByText("3.200đ")).toBeInTheDocument();
    for (const id of toggle.getAttribute("aria-controls")!.split(" ")) expect(document.getElementById(id)).not.toBeNull();

    await userEvent.click(toggle);
    expect(screen.queryByRole("row", { name: /Quán Mây/ })).not.toBeInTheDocument();
  });

  it("không có dòng nào", () => {
    render(<SaleCommissionTable report={{ rows: [], total: { paid_count: 0, revenue: 0, commission: 0, adjustments_total: 0, net: 0 } }} />);
    expect(screen.getByText("Chưa có số liệu trong khoảng thời gian này.")).toBeInTheDocument();
  });
});
