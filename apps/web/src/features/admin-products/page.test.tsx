import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { delay, http, HttpResponse } from "msw";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MOCK_MENU_ID, MOCK_TOPPING_ALOE, MOCK_TOPPING_PEARL, MOCK_TOPPING_POPPING, resetAdminMock } from "@/mocks/admin-handlers";
import { CAT_COFFEE } from "@/mocks/db";
import { server } from "@/test/msw-server";
import type { Product, ProductInput, VariantInput } from "./api";
import { shrinkImage } from "./image-shrink";
import { Component as ProductsPage } from "./page";

vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
// jsdom không có canvas/createImageBitmap: thay bước thu nhỏ bằng một blob WebP nhỏ.
vi.mock("./image-shrink", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./image-shrink")>()),
  shrinkImage: vi.fn(),
}));

const R2_URL = "https://img.sidecup.test/products/0b6e.webp";
const photo = () => new File([new Uint8Array(2048)], "IMG_0001.jpg", { type: "image/jpeg" });

interface Sent {
  method: string;
  path: string;
  body: unknown;
}

// Ghi lại request ghi của trang rồi để mock admin xử lý như thường (resolver không trả gì thì MSW chạy handler kế tiếp).
function recordWrites() {
  const sent: Sent[] = [];
  const record = async ({ request }: { request: Request }) => {
    const text = await request.clone().text();
    sent.push({ method: request.method, path: new URL(request.url).pathname, body: text ? JSON.parse(text) : undefined });
  };
  server.use(
    http.post("/api/seller/products", record),
    http.put("/api/seller/products/:id", record),
    http.put("/api/seller/products/:id/variants/:t", record),
    http.patch("/api/seller/products/:id/variants/:t/availability", record),
    http.delete("/api/seller/products/:id/variants/:t", record),
    http.delete("/api/seller/products/:id", record),
  );
  return sent;
}

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ProductsPage />
    </QueryClientProvider>,
  );
}

const group = (name: string) => screen.getByRole("region", { name });
const rowNames = (region: HTMLElement) =>
  within(region)
    .getAllByRole("listitem")
    .map((li) => within(li).getByRole("button", { name: /^Chi tiết / }).getAttribute("aria-label")?.replace("Chi tiết ", ""));

async function createProduct(name: string, category?: string, kind?: "Đồ ăn") {
  await userEvent.type(await screen.findByRole("textbox", { name: "Tên món mới" }), name);
  if (kind) await userEvent.click(within(screen.getByRole("form", { name: "Món mới" })).getByRole("button", { name: kind }));
  if (category) await userEvent.selectOptions(screen.getByRole("combobox", { name: "Danh mục của món mới" }), category);
  const create = screen.getByRole("button", { name: "+ Tạo" });
  await waitFor(() => expect(create).toBeEnabled());
  await userEvent.click(create);
}

async function openDetail(name: string) {
  await userEvent.click((await screen.findAllByRole("button", { name: `Chi tiết ${name}` }))[0]);
  return screen.findByRole("dialog", { name: "Chi tiết món" });
}

describe("Bảng giá", () => {
  beforeEach(() => {
    resetAdminMock();
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.error).mockReset();
    vi.mocked(shrinkImage).mockReset();
    vi.mocked(shrinkImage).mockResolvedValue(new Blob([new Uint8Array(512)], { type: "image/webp" }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("nhóm món theo thứ tự danh mục, món chưa có danh mục ở cuối", async () => {
    renderPage();
    await screen.findByRole("region", { name: "Bán chạy" });

    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual([
      "Bán chạy",
      "Cà phê",
      "Trà",
      "Đồ ăn",
      "Chưa có danh mục",
    ]);
    expect(rowNames(group("Cà phê"))).toEqual(["Cà phê sữa", "Bạc xỉu"]);
    expect(rowNames(group("Chưa có danh mục"))).toEqual(["Cacao bạc hà", "Nước suối"]);
    // Món nhiều danh mục hiện dưới từng danh mục.
    expect(rowNames(group("Bán chạy"))).toEqual(["Cà phê sữa"]);
  });

  it("ô loại hiện giá · ml, còn/hết; ô trống là nút thêm loại", async () => {
    renderPage();
    const cafe = await screen.findByRole("region", { name: "Cà phê" });

    expect(within(cafe).getByRole("button", { name: /^Sửa Bạc xỉu lạnh:/ })).toHaveTextContent("29.000đ · 500ml");
    // Trình đọc màn hình nghe cả giá và ml, không chỉ "Sửa …".
    expect(within(cafe).getByRole("button", { name: /^Sửa Bạc xỉu lạnh:/ })).toHaveAccessibleName(/29\.000.*đ.*500ml/);
    expect(within(cafe).getByRole("button", { name: "Thêm loại nóng cho Bạc xỉu" })).toHaveTextContent("+ Thêm nóng");
    expect(screen.getByRole("button", { name: /^Sửa Nước suối lạnh:/ })).toHaveTextContent("10.000đ · chưa ghi ml");
    const tra = group("Trà");
    expect(within(tra).getByRole("switch", { name: "Trà đào cam sả lạnh: hết" })).toHaveAttribute("aria-checked", "false");
    expect(within(tra).getByText("Hết")).toBeInTheDocument();
  });

  it("tạo món mới gửi danh mục đã chọn và mọi menu, hiện hai ô trống và focus ô lạnh", async () => {
    const sent = recordWrites();
    renderPage();
    await createProduct("Cà phê muối", "Cà phê");

    const cold = await within(group("Cà phê")).findByRole("button", { name: "Thêm loại lạnh cho Cà phê muối" });
    expect(sent).toHaveLength(1);
    expect(sent[0].body).toMatchObject({
      name: "Cà phê muối",
      kind: "drink",
      category_ids: [CAT_COFFEE],
      menu_ids: [MOCK_MENU_ID],
      has_sweet: true,
    });
    expect(within(group("Cà phê")).getByRole("button", { name: "Thêm loại nóng cho Cà phê muối" })).toBeInTheDocument();
    expect(screen.getByText("Chưa có loại nào nên khách chưa thấy món này.")).toBeInTheDocument();
    await waitFor(() => expect(cold).toHaveFocus());
    expect(toast.success).toHaveBeenCalledWith("Đã tạo Cà phê muối. Chạm ô ❄️ hoặc 🔥 để thêm loại.");
    expect(screen.getByRole("textbox", { name: "Tên món mới" })).toHaveValue("");
  });

  it("đồ ăn: tạo gửi kind food, dòng có một ô giá; nhập giá, gạt hết và bỏ giá theo loại none", async () => {
    const sent = recordWrites();
    renderPage();
    await createProduct("Bánh bao", "Cà phê", "Đồ ăn");

    const cafe = group("Cà phê");
    const add = await within(cafe).findByRole("button", { name: "Thêm giá cho Bánh bao" });
    expect(sent[0].body).toMatchObject({ name: "Bánh bao", kind: "food", has_sweet: false });
    expect(add).toHaveTextContent("+ Thêm giá");
    expect(within(cafe).queryByRole("button", { name: /Thêm loại (lạnh|nóng) cho Bánh bao/ })).not.toBeInTheDocument();
    expect(screen.getByText("Chưa có giá nên khách chưa thấy món này.")).toBeInTheDocument();
    await waitFor(() => expect(add).toHaveFocus());
    expect(toast.success).toHaveBeenCalledWith("Đã tạo Bánh bao. Chạm ô giá để nhập giá.");

    await userEvent.click(add);
    const sheet = await screen.findByRole("dialog", { name: "Giá Bánh bao" });
    expect(within(sheet).queryByLabelText("Dung tích (ml)")).not.toBeInTheDocument();
    expect(within(sheet).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(sheet).queryByText("Món nóng không có đá.")).not.toBeInTheDocument();
    await userEvent.type(within(sheet).getByLabelText("Giá (đồng)"), "30000");
    await userEvent.click(within(sheet).getByRole("button", { name: "Thêm" }));

    const cell = await within(cafe).findByRole("button", { name: /^Sửa giá Bánh bao:/ });
    expect(cell).toHaveTextContent("30.000đ");
    expect(cell).not.toHaveTextContent(/ml|❄️|🔥/);
    const put = sent.find((x) => x.method === "PUT");
    expect(put?.path).toMatch(/\/variants\/none$/);
    expect(put?.body).toEqual({ price: 30000 });
    expect(toast.success).toHaveBeenCalledWith("Đã lưu giá Bánh bao");

    await userEvent.click(within(cafe).getByRole("switch", { name: "Bánh bao: đang bán" }));
    await waitFor(() => expect(within(cafe).getByRole("switch", { name: "Bánh bao: hết" })).toBeInTheDocument());
    expect(sent.find((x) => x.method === "PATCH")?.path).toMatch(/\/variants\/none\/availability$/);

    await userEvent.click(within(cafe).getByRole("button", { name: /^Sửa giá Bánh bao:/ }));
    const again = await screen.findByRole("dialog", { name: "Giá Bánh bao" });
    await userEvent.click(within(again).getByRole("button", { name: "Bỏ giá" }));
    expect(within(again).getByText("Bỏ giá của món?")).toBeInTheDocument();
    await userEvent.click(within(again).getByRole("button", { name: "Bỏ giá" }));
    expect(await within(cafe).findByRole("button", { name: "Thêm giá cho Bánh bao" })).toBeInTheDocument();
    expect(sent.find((x) => x.method === "DELETE")?.path).toMatch(/\/variants\/none$/);
  });

  it("tên món mới trống thì báo lỗi và không gửi", async () => {
    const sent = recordWrites();
    renderPage();
    await screen.findByRole("region", { name: "Cà phê" });
    const create = screen.getByRole("button", { name: "+ Tạo" });
    await waitFor(() => expect(create).toBeEnabled());
    await userEvent.click(create);

    expect(screen.getByText("Nhập tên món")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Tên món mới" })).toHaveAccessibleDescription("Nhập tên món");
    expect(sent).toHaveLength(0);
  });

  it("thêm loại lạnh: nhập 500 ml, 25000 rồi Thêm thì gửi PUT và ô hiện giá · ml", async () => {
    const sent = recordWrites();
    renderPage();
    await createProduct("Cà phê muối", "Cà phê");
    await userEvent.click(await within(group("Cà phê")).findByRole("button", { name: "Thêm loại lạnh cho Cà phê muối" }));

    const sheet = await screen.findByRole("dialog", { name: /Cà phê muối · Lạnh/ });
    expect(within(sheet).getByLabelText("Dung tích (ml)")).toHaveValue(500);
    expect(within(sheet).getByRole("switch", { name: "Khách chọn lượng đá" })).toHaveAttribute("aria-checked", "true");
    await userEvent.type(within(sheet).getByLabelText("Giá (đồng)"), "25000");
    await userEvent.click(within(sheet).getByRole("button", { name: "Thêm" }));

    const cell = await within(group("Cà phê")).findByRole("button", { name: /^Sửa Cà phê muối lạnh:/ });
    expect(cell).toHaveTextContent("25.000đ · 500ml");
    const put = sent.find((s) => s.method === "PUT");
    expect(put?.path).toMatch(/\/variants\/cold$/);
    expect(put?.body).toEqual({ volume_ml: 500, price: 25000, has_ice: true } satisfies VariantInput);
    expect(toast.success).toHaveBeenCalledWith("Đã lưu Cà phê muối · lạnh");
    expect(screen.queryByText("Chưa có loại nào nên khách chưa thấy món này.")).not.toBeInTheDocument();
  });

  it("sheet loại nóng không có ô đá, mặc định 360 ml và gửi has_ice false", async () => {
    const sent = recordWrites();
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Thêm loại nóng cho Bạc xỉu" }));

    const sheet = await screen.findByRole("dialog", { name: /Bạc xỉu · Nóng/ });
    expect(within(sheet).queryByRole("switch")).not.toBeInTheDocument();
    expect(within(sheet).getByText("Món nóng không có đá.")).toBeInTheDocument();
    expect(within(sheet).getByLabelText("Dung tích (ml)")).toHaveValue(360);
    expect(within(sheet).queryByRole("button", { name: /Bỏ loại/ })).not.toBeInTheDocument();
    await userEvent.type(within(sheet).getByLabelText("Giá (đồng)"), "27000");
    await userEvent.click(within(sheet).getByRole("button", { name: "Thêm" }));

    expect(await screen.findByRole("button", { name: /^Sửa Bạc xỉu nóng:/ })).toHaveTextContent("27.000đ · 360ml");
    expect(sent.find((s) => s.method === "PUT")?.body).toEqual({ volume_ml: 360, price: 27000, has_ice: false });
  });

  it("ml 0 hoặc giá trống báo lỗi và không gửi", async () => {
    const sent = recordWrites();
    renderPage();
    await userEvent.click((await screen.findAllByRole("button", { name: /^Sửa Bạc xỉu lạnh:/ }))[0]);

    const sheet = await screen.findByRole("dialog", { name: /Bạc xỉu · Lạnh/ });
    expect(within(sheet).getByLabelText("Giá (đồng)")).toHaveValue(29000);
    await userEvent.clear(within(sheet).getByLabelText("Dung tích (ml)"));
    await userEvent.type(within(sheet).getByLabelText("Dung tích (ml)"), "0");
    await userEvent.clear(within(sheet).getByLabelText("Giá (đồng)"));
    await userEvent.click(within(sheet).getByRole("button", { name: "Lưu" }));

    expect(await within(sheet).findByText("Dung tích từ 1 đến 5000 ml")).toBeInTheDocument();
    expect(within(sheet).getByText("Nhập giá bằng số")).toBeInTheDocument();
    expect(sent).toHaveLength(0);
  });

  it("lỗi 422 của loại hiện dưới đúng ô", async () => {
    server.use(
      http.put("/api/seller/products/:id/variants/:t", () =>
        HttpResponse.json(
          { error: { code: "VALIDATION", message: "Dữ liệu chưa hợp lệ", details: { fields: { price: "Phải nhỏ hơn hoặc bằng 10000000" } } } },
          { status: 422 },
        ),
      ),
    );
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Thêm loại nóng cho Bạc xỉu" }));
    const sheet = await screen.findByRole("dialog", { name: /Bạc xỉu · Nóng/ });
    await userEvent.type(within(sheet).getByLabelText("Giá (đồng)"), "27000");
    await userEvent.click(within(sheet).getByRole("button", { name: "Thêm" }));

    expect(await within(sheet).findByText("Phải nhỏ hơn hoặc bằng 10000000")).toBeInTheDocument();
    expect(within(sheet).getByLabelText("Giá (đồng)")).toHaveAttribute("aria-invalid", "true");
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("gạt công tắc gửi PATCH availability và ô ghi Hết", async () => {
    const sent = recordWrites();
    renderPage();
    const cafe = await screen.findByRole("region", { name: "Cà phê" });
    await userEvent.click(within(cafe).getByRole("switch", { name: "Bạc xỉu lạnh: đang bán" }));

    await waitFor(() =>
      expect(within(cafe).getByRole("switch", { name: "Bạc xỉu lạnh: hết" })).toHaveAttribute("aria-checked", "false"),
    );
    expect(sent).toEqual([{ method: "PATCH", path: "/api/seller/products/p-bacxiu/variants/cold/availability", body: { available: false } }]);
    expect(within(cafe).getByText("Hết")).toBeInTheDocument();
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("gạt công tắc đổi ngay rồi trả lại khi API lỗi", async () => {
    server.use(
      http.patch("/api/seller/products/:id/variants/:t/availability", async () => {
        await delay(50);
        return HttpResponse.json({ error: { code: "INTERNAL", message: "Máy chủ lỗi" } }, { status: 500 });
      }),
    );
    renderPage();
    await userEvent.click(await screen.findByRole("switch", { name: "Bạc xỉu lạnh: đang bán" }));

    expect(screen.getByRole("switch", { name: "Bạc xỉu lạnh: hết" })).toHaveAttribute("aria-checked", "false");
    await waitFor(() => expect(screen.getByRole("switch", { name: "Bạc xỉu lạnh: đang bán" })).toHaveAttribute("aria-checked", "true"));
    expect(toast.error).toHaveBeenCalledWith(expect.stringContaining("Máy chủ lỗi"));
  });

  it("Bỏ loại cần xác nhận; Giữ lại thì giữ loại, Bỏ loại thì xoá", async () => {
    const sent = recordWrites();
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /^Sửa Cacao bạc hà nóng:/ }));
    const sheet = await screen.findByRole("dialog", { name: /Cacao bạc hà · Nóng/ });

    const remove = within(sheet).getByRole("button", { name: "Bỏ loại nóng" });
    await userEvent.click(remove);
    expect(within(sheet).getByText("Bỏ loại nóng khỏi món?")).toBeInTheDocument();
    const keep = within(sheet).getByRole("button", { name: "Giữ lại" });
    expect(keep).toHaveFocus();
    await userEvent.click(keep);
    expect(within(sheet).getByRole("button", { name: "Bỏ loại nóng" })).toBeInTheDocument();
    expect(sent).toHaveLength(0);

    await userEvent.click(within(sheet).getByRole("button", { name: "Bỏ loại nóng" }));
    await userEvent.click(within(sheet).getByRole("button", { name: "Bỏ loại" }));

    expect(await screen.findByRole("button", { name: "Thêm loại nóng cho Cacao bạc hà" })).toBeInTheDocument();
    expect(sent).toEqual([{ method: "DELETE", path: "/api/seller/products/p-cacao/variants/hot", body: undefined }]);
    expect(toast.success).toHaveBeenCalledWith("Đã bỏ loại nóng của Cacao bạc hà");
    expect(screen.getByRole("button", { name: /^Sửa Cacao bạc hà lạnh:/ })).toBeInTheDocument();
  });

  describe("Chi tiết", () => {
    it("chỉ có trường chung của món, hiện các loại chỉ đọc và lưu không kèm giá", async () => {
      const sent = recordWrites();
      renderPage();
      const dialog = await openDetail("Cà phê sữa");

      expect(within(dialog).queryByLabelText(/Giá/)).not.toBeInTheDocument();
      expect(within(dialog).queryByLabelText(/Dung tích/)).not.toBeInTheDocument();
      expect(within(dialog).queryByRole("radio")).not.toBeInTheDocument();
      expect(within(dialog).getByText("❄️ 500ml · 25.000đ, 🔥 360ml · 22.000đ")).toBeInTheDocument();
      expect(within(dialog).getByText("Sửa giá và ml ở Bảng giá")).toBeInTheDocument();
      expect(within(dialog).getByRole("checkbox", { name: "Khách chọn độ ngọt" })).toBeChecked();
      expect(await within(dialog).findByRole("checkbox", { name: "Menu chung" })).toBeChecked();
      expect(within(dialog).getByRole("checkbox", { name: "Cà phê" })).toBeChecked();
      expect(within(dialog).getByRole("checkbox", { name: "Trà" })).not.toBeChecked();

      await userEvent.click(within(dialog).getByRole("checkbox", { name: "Menu chung" }));
      await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
      await waitFor(() => expect(sent).toHaveLength(1));
      const body = sent[0].body as ProductInput;
      expect(body).toMatchObject({ name: "Cà phê sữa", has_sweet: true, menu_ids: [] });
      expect(Object.keys(body).sort()).toEqual([
        "category_ids",
        "has_sweet",
        "image_url",
        "kind",
        "menu_ids",
        "name",
        "sort",
        "topping_ids",
      ]);
    });

    it("mục Topping: ghi giá, đánh dấu topping đang tắt và gửi đúng tập đã chọn", async () => {
      const sent = recordWrites();
      renderPage();
      const dialog = await openDetail("Cà phê sữa");

      expect(await within(dialog).findByRole("checkbox", { name: "Trân châu đen · 7.000đ" })).toBeChecked();
      // Topping đang tắt vẫn gắn được với món; khách chỉ không thấy cho tới khi bật lại.
      expect(within(dialog).getByRole("checkbox", { name: "Nha đam · 5.000đ (đang tắt)" })).toBeChecked();
      expect(within(dialog).getByRole("checkbox", { name: "Hạt nổ củ năng · 10.000đ" })).not.toBeChecked();

      await userEvent.click(within(dialog).getByRole("checkbox", { name: "Trân châu đen · 7.000đ" }));
      await userEvent.click(within(dialog).getByRole("checkbox", { name: "Hạt nổ củ năng · 10.000đ" }));
      await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

      await waitFor(() => expect(sent).toHaveLength(1));
      expect((sent[0].body as ProductInput).topping_ids).toEqual([MOCK_TOPPING_ALOE, MOCK_TOPPING_POPPING]);

      const again = await openDetail("Cà phê sữa");
      expect(await within(again).findByRole("checkbox", { name: "Hạt nổ củ năng · 10.000đ" })).toBeChecked();
      expect(within(again).getByRole("checkbox", { name: "Trân châu đen · 7.000đ" })).not.toBeChecked();
    });

    it("bỏ hết topping thì gửi mảng rỗng", async () => {
      const sent = recordWrites();
      renderPage();
      const dialog = await openDetail("Cà phê sữa");

      await userEvent.click(await within(dialog).findByRole("checkbox", { name: "Trân châu đen · 7.000đ" }));
      await userEvent.click(within(dialog).getByRole("checkbox", { name: "Nha đam · 5.000đ (đang tắt)" }));
      await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

      await waitFor(() => expect(sent).toHaveLength(1));
      expect((sent[0].body as ProductInput).topping_ids).toEqual([]);
    });

    it("chưa tải được danh sách topping thì không gửi topping_ids để API giữ nguyên", async () => {
      server.use(
        http.get("/api/seller/toppings", () =>
          HttpResponse.json({ error: { code: "INTERNAL", message: "Lỗi máy chủ" } }, { status: 500 }),
        ),
      );
      const sent = recordWrites();
      renderPage();
      const dialog = await openDetail("Cà phê sữa");

      expect(await within(dialog).findByText("Lỗi máy chủ")).toBeInTheDocument();
      expect(within(dialog).queryByRole("checkbox", { name: /Trân châu đen/ })).not.toBeInTheDocument();
      await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0].body).not.toHaveProperty("topping_ids");
      expect(sent[0].body).toHaveProperty("category_ids");
    });

    it("topping vừa bị lưu trữ ở máy khác không được gửi lại", async () => {
      // Món còn giữ mã cũ trong cache, danh sách topping thì đã bỏ topping đó.
      server.use(
        http.get("/api/seller/toppings", () =>
          HttpResponse.json({
            toppings: [{ id: MOCK_TOPPING_ALOE, name: "Nha đam", price: 5000, image_url: null, active: true, sort: 30, product_count: 1 }],
          }),
        ),
      );
      const sent = recordWrites();
      renderPage();
      const dialog = await openDetail("Cà phê sữa");

      expect(await within(dialog).findByRole("checkbox", { name: "Nha đam · 5.000đ" })).toBeChecked();
      await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

      await waitFor(() => expect(sent).toHaveLength(1));
      expect((sent[0].body as ProductInput).topping_ids).toEqual([MOCK_TOPPING_ALOE]);
      expect((sent[0].body as ProductInput).topping_ids).not.toContain(MOCK_TOPPING_PEARL);
    });

    it("Xoá món cần xác nhận; Giữ lại thì giữ món, Xoá món thì món biến khỏi Bảng giá", async () => {
      const sent = recordWrites();
      renderPage();
      const dialog = await openDetail("Cà phê sữa");

      await userEvent.click(within(dialog).getByRole("button", { name: "Xoá món" }));
      expect(within(dialog).getByText("Xoá Cà phê sữa?")).toBeInTheDocument();
      expect(within(dialog).queryByRole("button", { name: "Lưu" })).not.toBeInTheDocument();
      const keep = within(dialog).getByRole("button", { name: "Giữ lại" });
      expect(keep).toHaveFocus();
      await userEvent.click(keep);
      expect(within(dialog).getByRole("button", { name: "Lưu" })).toBeInTheDocument();
      expect(sent).toHaveLength(0);

      await userEvent.click(within(dialog).getByRole("button", { name: "Xoá món" }));
      await userEvent.click(within(dialog).getByRole("button", { name: "Xoá món" }));

      await waitFor(() => expect(screen.queryAllByRole("button", { name: "Chi tiết Cà phê sữa" })).toHaveLength(0));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({ method: "DELETE", body: undefined });
      expect(sent[0].path).toMatch(/^\/api\/seller\/products\/[^/]+$/);
      expect(toast.success).toHaveBeenCalledWith("Đã xoá Cà phê sữa");
    });

    it("Xoá món lỗi thì báo lỗi và món vẫn còn", async () => {
      server.use(
        http.delete("/api/seller/products/:id", () =>
          HttpResponse.json({ error: { code: "INTERNAL", message: "Lỗi máy chủ" } }, { status: 500 }),
        ),
      );
      renderPage();
      const dialog = await openDetail("Cà phê sữa");
      await userEvent.click(within(dialog).getByRole("button", { name: "Xoá món" }));
      await userEvent.click(within(dialog).getByRole("button", { name: "Xoá món" }));

      await waitFor(() => expect(toast.error).toHaveBeenCalled());
      expect(within(dialog).getByRole("button", { name: "Lưu" })).toBeInTheDocument();
      // Hộp thoại còn mở nên dòng ở nền bị aria-hidden; món thuộc nhiều danh mục nên có nhiều dòng.
      expect(screen.getAllByRole("button", { name: "Chi tiết Cà phê sữa", hidden: true })).not.toHaveLength(0);
    });

    it("món đã có loại thì khoá chọn Đồ uống/Đồ ăn", async () => {
      renderPage();
      const dialog = await openDetail("Bạc xỉu");
      const kinds = within(dialog).getByRole("group", { name: "Loại món" });

      expect(within(kinds).getByRole("button", { name: "Đồ uống" })).toHaveAttribute("aria-pressed", "true");
      expect(within(kinds).getByRole("button", { name: "Đồ ăn" })).toBeDisabled();
      expect(within(dialog).getByText("Bỏ hết loại trên Bảng giá để đổi.")).toBeInTheDocument();
    });

    it("món chưa có loại đổi sang Đồ ăn: ẩn Độ ngọt và gửi kind food, has_sweet false", async () => {
      const sent = recordWrites();
      renderPage();
      await createProduct("Bánh flan");
      await screen.findByRole("button", { name: "Thêm loại lạnh cho Bánh flan" });
      const dialog = await openDetail("Bánh flan");

      expect(within(dialog).getByRole("checkbox", { name: "Khách chọn độ ngọt" })).toBeChecked();
      expect(within(dialog).queryByText("Bỏ hết loại trên Bảng giá để đổi.")).not.toBeInTheDocument();
      await userEvent.click(within(dialog).getByRole("button", { name: "Đồ ăn" }));
      expect(within(dialog).queryByRole("checkbox", { name: "Khách chọn độ ngọt" })).not.toBeInTheDocument();
      await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

      await waitFor(() => expect(sent).toHaveLength(2));
      expect(sent[1].body).toMatchObject({ name: "Bánh flan", kind: "food", has_sweet: false });
      expect(await screen.findByRole("button", { name: "Thêm giá cho Bánh flan" })).toBeInTheDocument();
    });

    it("hiện lỗi kind của API dưới chọn loại món", async () => {
      server.use(
        http.put("/api/seller/products/:id", () =>
          HttpResponse.json(
            {
              error: {
                code: "VALIDATION",
                message: "Dữ liệu chưa hợp lệ",
                details: { fields: { kind: "Bỏ hết loại trước khi đổi Đồ uống/Đồ ăn" } },
              },
            },
            { status: 422 },
          ),
        ),
      );
      renderPage();
      await createProduct("Bánh flan");
      await screen.findByRole("button", { name: "Thêm loại lạnh cho Bánh flan" });
      const dialog = await openDetail("Bánh flan");
      await userEvent.click(within(dialog).getByRole("button", { name: "Đồ ăn" }));
      await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

      expect(await within(dialog).findByText("Bỏ hết loại trước khi đổi Đồ uống/Đồ ăn")).toBeInTheDocument();
    });

    it("validate tên bằng tiếng Việt và hiện lỗi 422 dưới đúng ô", async () => {
      renderPage();
      const dialog = await openDetail("Bạc xỉu");
      await userEvent.clear(within(dialog).getByLabelText("Tên món"));
      await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
      expect(await within(dialog).findByText("Nhập tên món")).toBeInTheDocument();

      server.use(
        http.put("/api/seller/products/:id", () =>
          HttpResponse.json(
            { error: { code: "VALIDATION", message: "Dữ liệu chưa hợp lệ", details: { fields: { image_url: "Đường dẫn ảnh không mở được" } } } },
            { status: 422 },
          ),
        ),
      );
      await userEvent.type(within(dialog).getByLabelText("Tên món"), "Bạc xỉu");
      await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
      expect(await within(dialog).findByText("Đường dẫn ảnh không mở được")).toBeInTheDocument();
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("chọn ảnh thì thu nhỏ, tải lên và lưu URL kho ảnh", async () => {
      // Nội dung multipart được kiểm ở api.test.ts: FormData của jsdom không đi qua fetch của Node nguyên vẹn.
      let uploads = 0;
      server.use(
        http.post("/api/seller/products/images", () => {
          uploads++;
          return HttpResponse.json({ url: R2_URL }, { status: 201 });
        }),
      );
      const sent = recordWrites();
      renderPage();
      const dialog = await openDetail("Bạc xỉu");
      expect(within(dialog).queryByRole("textbox", { name: /Ảnh/ })).not.toBeInTheDocument();

      const file = photo();
      await userEvent.upload(within(dialog).getByLabelText("Ảnh (không bắt buộc)"), file);

      expect(await within(dialog).findByRole("img", { name: "Ảnh món hiện tại" })).toHaveAttribute("src", R2_URL);
      expect(shrinkImage).toHaveBeenCalledWith(file);
      expect(uploads).toBe(1);
      expect(within(dialog).getByRole("button", { name: "Đổi ảnh món" })).toBeInTheDocument();

      await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
      await waitFor(() => expect(sent).toHaveLength(1));
      expect(sent[0].body).toMatchObject({ name: "Bạc xỉu", image_url: R2_URL });
    });

    it("khoá nút Lưu trong lúc đang tải ảnh", async () => {
      let finish!: () => void;
      const gate = new Promise<void>((resolve) => (finish = resolve));
      server.use(
        http.post("/api/seller/products/images", async () => {
          await gate;
          return HttpResponse.json({ url: R2_URL }, { status: 201 });
        }),
      );
      renderPage();
      const dialog = await openDetail("Bạc xỉu");
      await userEvent.upload(within(dialog).getByLabelText("Ảnh (không bắt buộc)"), photo());

      expect(await within(dialog).findByRole("button", { name: "Đang tải ảnh…" })).toBeDisabled();
      expect(within(dialog).getByRole("button", { name: "Lưu" })).toBeDisabled();
      expect(within(dialog).getByLabelText("Ảnh (không bắt buộc)")).toBeDisabled();
      expect(within(dialog).getByRole("status")).toHaveTextContent("Đang tải ảnh lên");

      finish();
      await waitFor(() => expect(within(dialog).getByRole("button", { name: "Lưu" })).toBeEnabled());
    });

    it("báo lỗi dưới ô ảnh khi kho ảnh chưa cấu hình", async () => {
      server.use(
        http.post("/api/seller/products/images", () =>
          HttpResponse.json({ error: { code: "UPLOAD_DISABLED", message: "Chưa cấu hình kho ảnh" } }, { status: 503 }),
        ),
      );
      renderPage();
      const dialog = await openDetail("Bạc xỉu");
      await userEvent.upload(within(dialog).getByLabelText("Ảnh (không bắt buộc)"), photo());

      expect(await within(dialog).findByRole("alert")).toHaveTextContent("Chưa cấu hình kho ảnh");
      expect(within(dialog).getByRole("button", { name: "Chọn ảnh món" })).toHaveAccessibleDescription("Chưa cấu hình kho ảnh");
      expect(within(dialog).getByRole("button", { name: "Lưu" })).toBeEnabled();
      expect(toast.error).not.toHaveBeenCalled();
    });

    it("báo lỗi khi trình duyệt không đọc được ảnh", async () => {
      vi.mocked(shrinkImage).mockRejectedValue(new Error("Không đọc được ảnh này, chọn ảnh JPG hoặc PNG"));
      let uploads = 0;
      server.use(
        http.post("/api/seller/products/images", () => {
          uploads++;
          return HttpResponse.json({ url: R2_URL }, { status: 201 });
        }),
      );
      renderPage();
      const dialog = await openDetail("Bạc xỉu");
      await userEvent.upload(within(dialog).getByLabelText("Ảnh (không bắt buộc)"), photo());

      expect(await within(dialog).findByText("Không đọc được ảnh này, chọn ảnh JPG hoặc PNG")).toBeInTheDocument();
      expect(uploads).toBe(0);
    });

    it("xoá ảnh rồi lưu thì gửi image_url null", async () => {
      const withImage: Product = {
        id: "p-img",
        name: "Trà vải",
        kind: "drink",
        image_url: R2_URL,
        has_sweet: true,
        sort: 10,
        menu_ids: [],
        category_ids: [],
        topping_ids: [],
        variants: [{ temperature: "cold", volume_ml: 500, price: 30000, available: true, has_ice: true }],
      };
      const saved: ProductInput[] = [];
      server.use(
        http.get("/api/seller/products", () => HttpResponse.json({ products: [withImage] })),
        http.put("/api/seller/products/:id", async ({ request }) => {
          const body = (await request.json()) as ProductInput;
          saved.push(body);
          return HttpResponse.json({ ...withImage, ...body });
        }),
      );
      renderPage();

      const dialog = await openDetail("Trà vải");
      expect(within(dialog).getByRole("img", { name: "Ảnh món hiện tại" })).toHaveAttribute("src", R2_URL);
      await userEvent.click(within(dialog).getByRole("button", { name: "Xoá ảnh món" }));
      expect(within(dialog).queryByRole("img", { name: "Ảnh món hiện tại" })).not.toBeInTheDocument();
      expect(within(dialog).getByRole("button", { name: "Chọn ảnh món" })).toBeInTheDocument();

      await userEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
      await waitFor(() => expect(saved).toHaveLength(1));
      expect(saved[0].image_url).toBeNull();
    });
  });
});
