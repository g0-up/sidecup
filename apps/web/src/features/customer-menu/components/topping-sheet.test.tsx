import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { MenuProduct, MenuTopping } from "../api";
import { lineUnit, MAX_TOPPING_QTY, type CartTopping } from "../cart";
import { StepButtons } from "./step-buttons";
import { ToppingSheet } from "./topping-sheet";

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
  // Trang menu truyền ba phần này vào bảng; test dùng đúng bản thật.
  const unitOf = (chosen: CartTopping[]) => lineUnit({ unitPrice: variant.price, toppings: chosen });
  const props = { product, variant, onClose, onConfirm, onRemoved, Steps: StepButtons, maxQty: MAX_TOPPING_QTY, unitOf };
  const view = render(<ToppingSheet {...props} toppings={toppings} />);
  const show = (next: MenuTopping[], notice?: string) => view.rerender(<ToppingSheet {...props} toppings={next} notice={notice} />);
  return { user: userEvent.setup(), onConfirm, onRemoved, onClose, show };
}

const addButton = () => screen.getByRole("button", { name: /^Thêm vào giỏ/ });
const row = (name: string) => screen.getByText(name).closest("li")!;

describe("bảng chọn topping", () => {
  it("ghi tên món kèm loại, giá từng topping và giá một món trên nút; chưa chọn thì chưa có nút bớt", () => {
    setup();
    const sheet = screen.getByRole("dialog", { name: "Trà sữa · Lạnh 500ml" });
    expect(sheet).toHaveAccessibleDescription("Topping cho 1 món, mỗi loại tối đa 10.");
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
    expect(screen.getByRole("dialog", { name: "Cơm gà" })).toBeInTheDocument();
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
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith([
      { id: pearl.id, name: "Trân châu đen", price: 7000, qty: 2 },
      { id: aloe.id, name: "Nha đam", price: 5000, qty: 1 },
    ]);
  });

  it("không chọn topping nào vẫn thêm được món", async () => {
    const { user, onConfirm } = setup();
    await user.click(addButton());
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith([]);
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
    expect(onConfirm).toHaveBeenCalledWith([{ id: pearl.id, name: "Trân châu đen", price: 7000, qty: 9 }]);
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
    expect(onConfirm).toHaveBeenCalledWith([{ id: pearl.id, name: "Trân châu đen", price: 7000, qty: 1 }]);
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
    await user.click(addButton());
    expect(onConfirm).toHaveBeenCalledExactlyOnceWith([]);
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
