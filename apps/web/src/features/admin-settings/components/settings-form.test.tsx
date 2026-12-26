import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { db } from "@/mocks/db";
import { server } from "@/test/msw-server";
import { SettingsForm } from "./settings-form";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));

describe("Form cài đặt", () => {
  it("không còn ô thời gian giao; lưu không gửi eta_minutes nên số phút điền sẵn khi nhận đơn giữ nguyên", async () => {
    const user = userEvent.setup();
    db.settings = { ...db.settings, eta_minutes: 12, bank_bin: "", bank_account: "", bank_account_name: "" };
    const bodies: Record<string, unknown>[] = [];
    server.events.on("request:start", async ({ request }) => {
      if (request.method === "PUT") bodies.push((await request.clone().json()) as Record<string, unknown>);
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <SettingsForm settings={db.settings} />
      </QueryClientProvider>,
    );

    expect(screen.queryByLabelText(/Thời gian giao/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Tên chủ tài khoản"), "NGUYEN VAN A");
    await user.click(screen.getByRole("button", { name: "Lưu cài đặt" }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).not.toHaveProperty("eta_minutes");
    expect(bodies[0]).toMatchObject({ bank_account_name: "NGUYEN VAN A" });
    expect(db.settings.eta_minutes).toBe(12);
  });

  it("nhận số tài khoản có chữ cái và gửi chữ hoa; ký tự lạ thì báo lỗi, không gửi", async () => {
    const user = userEvent.setup();
    db.settings = { ...db.settings, bank_bin: "970407", bank_account: "", bank_account_name: "" };
    const bodies: Record<string, unknown>[] = [];
    server.events.on("request:start", async ({ request }) => {
      if (request.method === "PUT") bodies.push((await request.clone().json()) as Record<string, unknown>);
    });
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <SettingsForm settings={db.settings} />
      </QueryClientProvider>,
    );

    const account = screen.getByLabelText("Số tài khoản");
    await user.type(account, "MS00T-0446");
    await user.click(screen.getByRole("button", { name: "Lưu cài đặt" }));
    expect(await screen.findByText("Số tài khoản gồm 6 tới 19 chữ cái hoặc chữ số")).toBeInTheDocument();
    expect(bodies).toHaveLength(0);

    await user.clear(account);
    await user.type(account, "ms00t 04461471752331");
    await user.click(screen.getByRole("button", { name: "Lưu cài đặt" }));

    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({ bank_bin: "970407", bank_account: "MS00T04461471752331" });
    await waitFor(() => expect(account).toHaveValue("MS00T04461471752331"));
  });
});
