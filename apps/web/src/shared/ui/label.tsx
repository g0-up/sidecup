import * as React from "react"
import { cn } from "@/shared/lib/utils"

// Thẻ <label> thường thay cho Label của Radix: giỏ của khách dùng nhãn này, và gói Radix kéo thêm mã vào
// route khách (ngân sách 120 KB gzip). Giữ đúng hành vi của Radix: bấm đúp vào nhãn không bôi đen chữ.
function Label({ className, onMouseDown, ...props }: React.ComponentProps<"label">) {
  return (
    <label
      data-slot="label"
      className={cn(
        "flex items-center gap-2 text-sm leading-none font-medium select-none group-data-[disabled=true]:pointer-events-none group-data-[disabled=true]:opacity-50 peer-disabled:cursor-not-allowed peer-disabled:opacity-50",
        className
      )}
      onMouseDown={(event) => {
        // Ô nhập hay nút nằm trong nhãn thì để nguyên, để bấm đúp trong ô vẫn chọn được chữ.
        if ((event.target as HTMLElement).closest("button, input, select, textarea")) return
        onMouseDown?.(event)
        if (!event.defaultPrevented && event.detail > 1) event.preventDefault()
      }}
      {...props}
    />
  )
}

export { Label }
