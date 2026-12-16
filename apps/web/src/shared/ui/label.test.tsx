import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Label } from "./label";

describe("Label", () => {
  it("gắn với ô nhập qua htmlFor và nhận thêm class", () => {
    render(
      <>
        <Label htmlFor="phone" className="mb-1">
          Số điện thoại
        </Label>
        <input id="phone" />
      </>,
    );
    expect(screen.getByLabelText("Số điện thoại")).toHaveAttribute("id", "phone");
    expect(screen.getByText("Số điện thoại")).toHaveClass("mb-1", "select-none");
  });

  it("bấm đúp vào nhãn không bôi đen chữ; bấm một lần vẫn như thường", () => {
    const onMouseDown = vi.fn();
    render(<Label onMouseDown={onMouseDown}>Ghi chú</Label>);
    const label = screen.getByText("Ghi chú");
    // fireEvent trả false khi sự kiện bị preventDefault.
    expect(fireEvent.mouseDown(label, { detail: 1 })).toBe(true);
    expect(fireEvent.mouseDown(label, { detail: 2 })).toBe(false);
    expect(onMouseDown).toHaveBeenCalledTimes(2);
  });

  it("bấm đúp trong ô nhập nằm trong nhãn vẫn chọn được chữ", () => {
    render(
      <Label>
        Tên <input aria-label="Tên" />
      </Label>,
    );
    expect(fireEvent.mouseDown(screen.getByRole("textbox"), { detail: 2 })).toBe(true);
  });
});
