import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { OrderStatus } from "@/shared/lib/order-status";
import { StatusSteps } from "./status-steps";

const LABELS = ["Đã gửi", "Quán nhận", "Mang ra", "Đã nhận nước"];

// Bước đã xong hiện dấu tích nên không còn chữ số thứ tự; bước chưa xong hiện số.
function steps() {
  const items = within(screen.getByRole("list", { name: "Tiến độ đơn" })).getAllByRole("listitem");
  return items.map((li, i) => ({
    label: LABELS[i],
    done: !li.textContent?.includes(String(i + 1)),
    waiting: li.getAttribute("aria-current") === "step",
  }));
}

describe("StatusSteps", () => {
  const cases: { status: OrderStatus; done: string[]; waiting: string | null }[] = [
    { status: "sent", done: ["Đã gửi"], waiting: "Quán nhận" },
    { status: "accepted", done: ["Đã gửi", "Quán nhận"], waiting: "Mang ra" },
    { status: "delivering", done: ["Đã gửi", "Quán nhận", "Mang ra"], waiting: "Đã nhận nước" },
    { status: "paid", done: LABELS, waiting: null },
  ];

  it.each(cases)("$status: tích các bước đã tới, bước kế tiếp đang chờ", ({ status, done, waiting }) => {
    render(<StatusSteps status={status} />);
    const all = steps();
    for (const label of LABELS) expect(screen.getByText(label)).toBeInTheDocument();
    expect(all.filter((s) => s.done).map((s) => s.label)).toEqual(done);
    expect(all.filter((s) => s.waiting).map((s) => s.label)).toEqual(waiting ? [waiting] : []);
  });
});
