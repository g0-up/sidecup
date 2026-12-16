import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { MenuProduct, MenuTopping } from "../api";
import { DEFAULT_ICE, DEFAULT_SWEET, ICE_LABEL, lineUnit, MAX_TOPPING_QTY, SWEET_LABEL, type CartTopping } from "../cart";
import { OptionsSheet } from "./options-sheet";
import { StepButtons } from "./step-buttons";

const pearl: MenuTopping = { id: "t-pearl", name: "Trân châu đen", price: 7000, image_url: null };
const aloe: MenuTopping = { id: "t-aloe", name: "Nha đam", price: 5000, image_url: "https://img.test/aloe.webp" };
const rice: MenuTopping = { id: "t-rice", name: "Cơm", price: 0, image_url: null };

const milkTea: MenuProduct = {
  id: "milktea",
  name: "Trà sữa",
  image_url: null,
  has_sweet: true,
  category_ids: [],
  topping_ids: [pearl.id, aloe.id, rice.id],
  variants: [{ temperature: "cold", volume_ml: 500, price: 25000, available: true, has_ice: true }],
};

function setup(toppings: MenuTopping[] = [pearl, aloe, rice], product: MenuProduct = milkTea) {
  const onConfirm = vi.fn();
  const onRemoved = vi.fn();
  const onClose = vi.fn();
  const variant = product.variants[0];
  // Trang menu truyền các phần này vào bảng; test dùng đúng bản thật.
  const unitOf = (chosen: CartTopping[]) => lineUnit({ unitPrice: variant.price, toppings: chosen });
  const props = {
    onClose,
    onConfirm,
    onRemoved,
    Steps: StepButtons,
    sweet: { labels: SWEET_LABEL, initial: DEFAULT_SWEET },
    ice: { labels: ICE_LABEL, initial: DEFAULT_ICE },
    maxQty: MAX_TOPPING_QTY,
    unitOf,
  };
  const view = render(<OptionsSheet {...props} product={product} variant={variant} toppings={toppings} />);
  const show = (next: MenuTopping[], notice?: string, nextProduct: MenuProduct = product) =>
    view.rerender(
      <OptionsSheet {...props} product={nextProduct} variant={nextProduct.variants[0]} toppings={next} notice={notice} />,
    );
  return { user: userEvent.setup(), onConfirm, onRemoved, onClose, show };
}

// Lựa chọn mặc định của trà sữa lạnh, kèm topping khách chọn.
const picked = (...toppings: CartTopping[]) => ({ sweet: "medium", ice: "normal", toppings });
const ticks = (group: string) => within(screen.getByRole("group", { name: group })).getAllByRole("radio");

const addButton = () => screen.getByRole("button", { name: /^Thêm vào giỏ/ });
const row = (name: string) => screen.getByText(name).closest("li")!;

describe("bảng chọn của một món", () => {
  it("ghi tên món kèm loại, giá từng topping và giá một món trên nút; chưa chọn thì chưa có nút bớt", () => {
    setup();
    const sheet = screen.getByRole("dialog", { name: "Trà sữa · Lạnh 500ml" });
    expect(sheet).toHaveAccessibleDescription("Chọn độ ngọt, đá, topping cho 1 món.");
    expect(screen.getByRole("heading", { name: "Topping · mỗi loại tối đa 10" })).toBeInTheDocument();
    const rows = within(screen.getByRole("list", { name: "Topping" })).getAllByRole("listitem");
    expect(rows.map((r) => r.textContent)).toEqual(["TTrân châu đen+7.000đ0", "Nha đam+5.000đ0", "CCơm0đ0"]);
    expect(row("Nha đam").querySelector("img")).toHaveAttribute("src", aloe.image_url);
    expect(row("Trân châu đen").querySelector("img")).toBeNull();
    expect(addButton()).toHaveTextContent("Thêm vào giỏ · 25.000đ");
    expect(screen.queryByRole("button", { name: /^Bớt 1/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("đồ ăn: tiêu đề chỉ có tên món", () => {
    const food: MenuProduct = {
      ...milkTea,
      name: "Cơm gà",
      has_sweet: false,
      variants: [{ temperature: "none", volume_ml: null, price: 45000, available: true, has_ice: false }],
    };
    setup([rice], food);
    const sheet = screen.getByRole("dialog", { name: "Cơm gà" });
    expect(sheet).toHaveAccessibleDescription("Chọn topping cho 1 món.");
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
  });

  it("độ ngọt và đá là hai nhóm ô tích, tích sẵn Vừa và Đá bình thường", () => {
    setup();
    expect(ticks("Độ ngọt").map((r) => [r.closest("label")!.textContent, (r as HTMLInputElement).checked])).toEqual([
      ["Ít ngọt", false],
      ["Vừa", true],
      ["Ngọt", false],
    ]);
    expect(ticks("Đá").map((r) => [r.closest("label")!.textContent, (r as HTMLInputElement).checked])).toEqual([
      ["Không đá", false],
      ["Ít đá", false],
      ["Đá bình thường", true],
    ]);
  });

  it("tích ô khác thì ô cũ tự bỏ; xác nhận trả độ ngọt và đá đang tích, giá không đổi", async () => {
    const { user, onConfirm } = setup();
    await user.click(screen.getByRole("radio", { name: "Ít ngọt" }));
    await user.click(screen.getByRole("radio", { name: "Không đá" }));
    expect(screen.getByRole("radio", { name: "Ít ngọt" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Vừa" })).not.toBeChecked();
    expect(screen.getByRole("radio", { name: "Đá bình thường" })).not.toBeChecked();
    // Tích lại ô đang tích không bỏ tích: mỗi nhóm luôn có đúng một lựa chọn.
    await user.click(screen.getByRole("radio", { name: "Không đá" }));
    expect(screen.getByRole("radio", { name: "Không đá" })).toBeChecked();
    expect(addButton()).toHaveTextContent("Thêm vào giỏ · 25.000đ");
    await user.click(addButton());
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith({ sweet: "less", ice: "none", toppings: [] });
  });

  it("phím mũi tên đổi lựa chọn trong nhóm", async () => {
    const { user, onConfirm } = setup();
    await user.click(screen.getByRole("radio", { name: "Vừa" }));
    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("radio", { name: "Ngọt" })).toBeChecked();
    await user.click(addButton());
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith({ sweet: "sweet", ice: "normal", toppings: [] });
  });

  it("món không topping: chỉ có độ ngọt và đá, không có mục topping", async () => {
    const { user, onConfirm } = setup([], { ...milkTea, topping_ids: [] });
    expect(screen.getByRole("dialog", { name: "Trà sữa · Lạnh 500ml" })).toHaveAccessibleDescription(
      "Chọn độ ngọt, đá cho 1 món.",
    );
    expect(screen.queryByRole("heading", { name: /Topping/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/Quán vừa hết topping/)).not.toBeInTheDocument();
    await user.click(addButton());
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith({ sweet: "medium", ice: "normal", toppings: [] });
  });

  it("loại nóng không có đá: chỉ hiện độ ngọt, xác nhận trả ice null", async () => {
    const hot: MenuProduct = {
      ...milkTea,
      variants: [{ temperature: "hot", volume_ml: 360, price: 22000, available: true, has_ice: false }],
    };
    const { user, onConfirm } = setup([], hot);
    expect(screen.getByRole("dialog", { name: "Trà sữa · Nóng 360ml" })).toHaveAccessibleDescription(
      "Chọn độ ngọt cho 1 món.",
    );
    expect(screen.queryByRole("group", { name: "Đá" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Ngọt" }));
    await user.click(addButton());
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith({ sweet: "sweet", ice: null, toppings: [] });
  });

  it("quán tắt tuỳ chọn ngọt và đá khi bảng đang mở: hai nhóm rời bảng, xác nhận không gửi kèm", async () => {
    const { user, onConfirm, show } = setup();
    await user.click(screen.getByRole("radio", { name: "Ít ngọt" }));
    show([pearl, aloe, rice], undefined, {
      ...milkTea,
      has_sweet: false,
      variants: [{ ...milkTea.variants[0], has_ice: false }],
    });
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription("Chọn topping cho 1 món.");
    await user.click(addButton());
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith({ sweet: null, ice: null, toppings: [] });
  });

  it("bấm + − đổi số lượng và giá trên nút; xác nhận trả topping theo thứ tự menu, bỏ topping số lượng 0", async () => {
    const { user, onConfirm } = setup();
    await user.click(screen.getByRole("button", { name: "Thêm 1 Nha đam" }));
    await user.click(screen.getByRole("button", { name: "Thêm 1 Cơm" }));
    await user.click(screen.getByRole("button", { name: "Thêm 1 Trân châu đen" }));
    await user.click(screen.getByRole("button", { name: "Thêm 1 Trân châu đen" }));
    expect(addButton()).toHaveTextContent("Thêm vào giỏ · 44.000đ");
    expect(within(row("Trân châu đen")).getByText("2")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Bớt 1 Cơm" }));
    expect(screen.queryByRole("button", { name: "Bớt 1 Cơm" })).not.toBeInTheDocument();
    // Nút − vừa biến mất: focus sang nút + cùng dòng, không rơi ra ngoài bảng.
    expect(screen.getByRole("button", { name: "Thêm 1 Cơm" })).toHaveFocus();
    await user.click(addButton());
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith(
      picked({ id: pearl.id, name: "Trân châu đen", price: 7000, qty: 2 }, { id: aloe.id, name: "Nha đam", price: 5000, qty: 1 }),
    );
  });

  it("không chọn topping nào vẫn thêm được món", async () => {
    const { user, onConfirm } = setup();
    await user.click(addButton());
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith(picked());
  });

  it("mỗi topping tối đa 10 phần: đủ 10 thì khoá nút thêm và ghi tối đa 10", async () => {
    const { user, onConfirm } = setup();
    const plus = screen.getByRole("button", { name: "Thêm 1 Trân châu đen" });
    for (let i = 0; i < 9; i++) await user.click(plus);
    expect(plus).toBeEnabled();
    expect(row("Trân châu đen")).not.toHaveTextContent("tối đa 10");
    await user.click(plus);
    expect(plus).toBeDisabled();
    expect(row("Trân châu đen")).toHaveTextContent("+7.000đ · tối đa 10");
    expect(addButton()).toHaveTextContent("Thêm vào giỏ · 95.000đ");
    // Topping khác vẫn thêm được.
    expect(screen.getByRole("button", { name: "Thêm 1 Nha đam" })).toBeEnabled();

    await user.click(screen.getByRole("button", { name: "Bớt 1 Trân châu đen" }));
    expect(plus).toBeEnabled();
    await user.click(addButton());
    expect(onConfirm).toHaveBeenCalledWith(picked({ id: pearl.id, name: "Trân châu đen", price: 7000, qty: 9 }));
  });

  it("quán tắt topping đã chọn khi bảng đang mở: bỏ khỏi lựa chọn, giá tính lại và báo tên một lần", async () => {
    const { user, onConfirm, onRemoved, show } = setup();
    await user.click(screen.getByRole("button", { name: "Thêm 1 Trân châu đen" }));
    await user.click(screen.getByRole("button", { name: "Thêm 1 Nha đam" }));
    expect(addButton()).toHaveTextContent("37.000đ");

    show([pearl, rice]);
    expect(screen.queryByText("Nha đam")).not.toBeInTheDocument();
    expect(addButton()).toHaveTextContent("Thêm vào giỏ · 32.000đ");
    expect(onRemoved).toHaveBeenCalledExactlyOnceWith(["Nha đam"]);

    // Bật lại thì hiện lại, nhưng lựa chọn cũ không tự quay về.
    show([pearl, aloe, rice]);
    expect(addButton()).toHaveTextContent("Thêm vào giỏ · 32.000đ");
    await user.click(addButton());
    expect(onConfirm).toHaveBeenCalledWith(picked({ id: pearl.id, name: "Trân châu đen", price: 7000, qty: 1 }));
    expect(onRemoved).toHaveBeenCalledTimes(1);
  });

  it("topping chưa chọn bị tắt thì chỉ mất dòng, không báo gì", () => {
    const { onRemoved, show } = setup();
    show([pearl]);
    expect(screen.queryByText("Nha đam")).not.toBeInTheDocument();
    expect(onRemoved).not.toHaveBeenCalled();
  });

  it("giá topping đổi khi bảng đang mở thì nút theo giá mới", async () => {
    const { user, show } = setup();
    await user.click(screen.getByRole("button", { name: "Thêm 1 Trân châu đen" }));
    show([{ ...pearl, price: 8000 }, aloe, rice]);
    expect(addButton()).toHaveTextContent("Thêm vào giỏ · 33.000đ");
  });

  it("hết sạch topping khi bảng đang mở: ghi lời báo và vẫn thêm được món", async () => {
    const { user, onConfirm, show } = setup();
    show([]);
    expect(screen.getByText("Quán vừa hết topping của món này. Bạn vẫn thêm món vào giỏ được.")).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Topping" })).not.toBeInTheDocument();
    // Độ ngọt và đá vẫn chọn được.
    expect(screen.getByRole("dialog")).toHaveAccessibleDescription("Chọn độ ngọt, đá cho 1 món.");
    await user.click(addButton());
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith(picked());
  });

  it("lời báo của trang hiện trong bảng; bấm Đóng thì đóng mà không thêm món", async () => {
    const { user, onClose, onConfirm, show } = setup();
    show([pearl, rice], "Quán vừa hết Nha đam, đã bỏ khỏi giỏ");
    expect(screen.getByRole("status")).toHaveTextContent("Quán vừa hết Nha đam, đã bỏ khỏi giỏ");
    await user.click(screen.getByRole("button", { name: "Đóng" }));
    // Bảng trượt xuống xong mới báo đóng.
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
