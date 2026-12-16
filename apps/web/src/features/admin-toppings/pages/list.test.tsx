import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { shrinkImage } from "@/features/admin-products/image-shrink";
import { MOCK_TOPPING_PEARL, resetAdminMock } from "@/mocks/admin-handlers";
import { server } from "@/test/msw-server";
import { withQuery } from "@/test/render";
import type { ToppingInput } from "../api";
import { Component as ToppingListPage } from "./list";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
// jsdom không có canvas/createImageBitmap: thay bước thu nhỏ bằng một blob WebP nhỏ.
vi.mock("@/features/admin-products/image-shrink", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/features/admin-products/image-shrink")>()),
  shrinkImage: vi.fn(),
}));

const R2_URL = "https://img.sidecup.test/products/7c1d.webp";

const list = () => screen.findByRole("list", { name: "Danh sách topping" });
const rowOf = async (name: string) => (await within(await list()).findByText(name)).closest("li")!;
const names = async () =>
  within(await list())
    .getAllByRole("switch")
    .map((s) => s.getAttribute("aria-label")?.replace("Đang bán ", ""));

describe("Topping", () => {
  beforeEach(() => {
    resetAdminMock();
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.error).mockReset();
    vi.mocked(shrinkImage).mockReset();
    vi.mocked(shrinkImage).mockResolvedValue(new Blob([new Uint8Array(512)], { type: "image/webp" }));
  });

  it("liệt kê theo thứ tự kèm giá, số món đang gắn và trạng thái", async () => {
    render(withQuery(<ToppingListPage />));

    expect(await names()).toEqual(["Trân châu đen", "Trân châu trắng", "Nha đam", "Hạt nổ củ năng"]);
    const pearl = await rowOf("Trân châu đen");
    expect(pearl).toHaveTextContent("7.000đ · Gắn với 1 món");
    expect(within(pearl).getByRole("switch", { name: "Đang bán Trân châu đen" })).toBeChecked();
    const aloe = await rowOf("Nha đam");
    expect(within(aloe).getByRole("switch", { name: "Đang bán Nha đam" })).not.toBeChecked();
    expect(aloe).toHaveTextContent("Đang tắt");
    expect(await rowOf("Hạt nổ củ năng")).toHaveTextContent("10.000đ · Gắn với 0 món");
  });

  it("thêm topping: thiếu tên, thiếu giá thì báo dưới đúng ô; giá 0đ hợp lệ", async () => {
    render(withQuery(<ToppingListPage />));

    await userEvent.click(await screen.findByRole("button", { name: /Thêm topping/ }));
    const dialog = await screen.findByRole("dialog", { name: "Thêm topping" });
    await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
    expect(await within(dialog).findByText("Nhập tên topping")).toBeInTheDocument();
    expect(within(dialog).getByText("Nhập giá bằng số")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Tên topping")).toHaveAccessibleDescription("Nhập tên topping");

    await userEvent.type(within(dialog).getByLabelText("Tên topping"), "  Cơm ");
    await userEvent.type(within(dialog).getByLabelText("Giá (đồng)"), "0");
    await userEvent.clear(within(dialog).getByLabelText("Thứ tự"));
    await userEvent.type(within(dialog).getByLabelText("Thứ tự"), "5");
    await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(toast.success).toHaveBeenCalledWith("Đã thêm topping");
    const rice = await rowOf("Cơm");
    expect(rice).toHaveTextContent("0đ · Gắn với 0 món");
    expect(within(rice).getByRole("switch", { name: "Đang bán Cơm" })).toBeChecked();
    expect((await names())[0]).toBe("Cơm");
  });

  it("sửa topping gửi đủ bốn trường và hiện giá mới", async () => {
    const sent: ToppingInput[] = [];
    server.use(
      http.put("/api/seller/toppings/:id", async ({ request }) => {
        sent.push((await request.clone().json()) as ToppingInput);
      }),
    );
    render(withQuery(<ToppingListPage />));

    await userEvent.click(await screen.findByRole("button", { name: "Sửa Trân châu đen" }));
    const dialog = await screen.findByRole("dialog", { name: "Sửa topping" });
    expect(within(dialog).getByLabelText("Tên topping")).toHaveValue("Trân châu đen");
    expect(within(dialog).getByLabelText("Giá (đồng)")).toHaveValue(7000);
    expect(within(dialog).getByLabelText("Thứ tự")).toHaveValue(10);

    await userEvent.clear(within(dialog).getByLabelText("Giá (đồng)"));
    await userEvent.type(within(dialog).getByLabelText("Giá (đồng)"), "8000");
    await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(sent).toEqual([{ name: "Trân châu đen", price: 8000, sort: 10, image_url: null }]);
    await waitFor(async () => expect(await rowOf("Trân châu đen")).toHaveTextContent("8.000đ"));
    expect(toast.success).toHaveBeenCalledWith("Đã lưu topping");
  });

  it("lỗi 422 của API hiện dưới đúng ô", async () => {
    server.use(
      http.post("/api/seller/toppings", () =>
        HttpResponse.json(
          { error: { code: "VALIDATION", message: "Dữ liệu không hợp lệ", details: { fields: { price: "Phải nhỏ hơn hoặc bằng 10000000" } } } },
          { status: 422 },
        ),
      ),
    );
    render(withQuery(<ToppingListPage />));

    await userEvent.click(await screen.findByRole("button", { name: /Thêm topping/ }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Tên topping"), "Phô mai");
    await userEvent.type(within(dialog).getByLabelText("Giá (đồng)"), "10000");
    await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

    expect(await within(dialog).findByText("Phải nhỏ hơn hoặc bằng 10000000")).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Giá (đồng)")).toHaveAccessibleDescription("Phải nhỏ hơn hoặc bằng 10000000");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("ảnh topping: nhãn nói topping, tải lên rồi lưu URL kho ảnh", async () => {
    server.use(http.post("/api/seller/products/images", () => HttpResponse.json({ url: R2_URL }, { status: 201 })));
    render(withQuery(<ToppingListPage />));

    await userEvent.click(await screen.findByRole("button", { name: "Sửa Trân châu đen" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Chọn ảnh topping" })).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /ảnh món/ })).not.toBeInTheDocument();

    await userEvent.upload(
      within(dialog).getByLabelText("Ảnh (không bắt buộc)"),
      new File([new Uint8Array(2048)], "IMG_0002.jpg", { type: "image/jpeg" }),
    );
    expect(await within(dialog).findByRole("img", { name: "Ảnh topping hiện tại" })).toHaveAttribute("src", R2_URL);
    expect(within(dialog).getByRole("button", { name: "Đổi ảnh topping" })).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: "Xoá ảnh topping" })).toBeInTheDocument();

    await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(async () => expect((await rowOf("Trân châu đen")).querySelector("img")).toHaveAttribute("src", R2_URL));
  });

  it("gạt công tắc đổi ngay và gửi PATCH active", async () => {
    const sent: unknown[] = [];
    server.use(
      http.patch("/api/seller/toppings/:id/active", async ({ params, request }) => {
        sent.push({ id: params.id, body: await request.clone().json() });
      }),
    );
    render(withQuery(<ToppingListPage />));

    await userEvent.click(await screen.findByRole("switch", { name: "Đang bán Trân châu đen" }));
    expect(screen.getByRole("switch", { name: "Đang bán Trân châu đen" })).not.toBeChecked();
    await waitFor(() => expect(sent).toEqual([{ id: MOCK_TOPPING_PEARL, body: { active: false } }]));
    expect(await rowOf("Trân châu đen")).toHaveTextContent("Đang tắt");

    await userEvent.click(screen.getByRole("switch", { name: "Đang bán Nha đam" }));
    await waitFor(() => expect(sent).toHaveLength(2));
    expect(screen.getByRole("switch", { name: "Đang bán Nha đam" })).toBeChecked();
  });

  it("gạt công tắc lỗi thì trả lại đúng topping đó và báo lỗi", async () => {
    server.use(
      http.patch("/api/seller/toppings/:id/active", async () => {
        await delay(30);
        return HttpResponse.json({ error: { code: "INTERNAL", message: "Lỗi máy chủ" } }, { status: 500 });
      }),
    );
    render(withQuery(<ToppingListPage />));

    const pearl = await screen.findByRole("switch", { name: "Đang bán Trân châu đen" });
    await userEvent.click(pearl);
    expect(pearl).not.toBeChecked();
    await waitFor(() => expect(pearl).toBeChecked());
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Không đổi được trạng thái topping"));
    expect(screen.getByRole("switch", { name: "Đang bán Nha đam" })).not.toBeChecked();
  });

  it("lưu trữ cần xác nhận, nói rõ số món mất topping; Giữ lại thì giữ", async () => {
    render(withQuery(<ToppingListPage />));

    await userEvent.click(await screen.findByRole("button", { name: "Lưu trữ Trân châu đen" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(confirm).toHaveTextContent("Lưu trữ Trân châu đen?");
    expect(confirm).toHaveTextContent("Topping sẽ mất khỏi 1 món và không khôi phục được. Đơn cũ không đổi.");
    await userEvent.click(within(confirm).getByRole("button", { name: "Giữ lại" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(await names()).toContain("Trân châu đen");

    await userEvent.click(screen.getByRole("button", { name: "Lưu trữ Trân châu đen" }));
    await userEvent.click(within(await screen.findByRole("alertdialog")).getByRole("button", { name: "Lưu trữ" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(await names()).toEqual(["Trân châu trắng", "Nha đam", "Hạt nổ củ năng"]);
    expect(toast.success).toHaveBeenCalledWith("Đã lưu trữ topping");
  });

  it("danh sách rỗng có lời nhắn và một nút tạo", async () => {
    server.use(http.get("/api/seller/toppings", () => HttpResponse.json({ toppings: [] })));
    render(withQuery(<ToppingListPage />));

    expect(await screen.findByText("Chưa có topping nào")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Thêm topping/ })).toHaveLength(1);
    await userEvent.click(screen.getByRole("button", { name: /Thêm topping/ }));
    expect(await screen.findByRole("dialog", { name: "Thêm topping" })).toBeInTheDocument();
  });

  it("tải lỗi thì báo lỗi và thử lại được", async () => {
    server.use(
      http.get(
        "/api/seller/toppings",
        () => HttpResponse.json({ error: { code: "INTERNAL", message: "Lỗi máy chủ" } }, { status: 500 }),
        { once: true },
      ),
    );
    render(withQuery(<ToppingListPage />));

    expect(await screen.findByRole("alert")).toHaveTextContent("Lỗi máy chủ");
    await userEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    expect(await names()).toHaveLength(4);
  });
});
