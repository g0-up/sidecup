export type Temperature = "hot" | "cold";
// Loại của một món: đồ uống là "cold"/"hot", đồ ăn có đúng một loại "none" (không nóng lạnh, không ml).
export type VariantKey = Temperature | "none";

export const isTemperature = (k: VariantKey | null | undefined): k is Temperature => k === "cold" || k === "hot";

export const TEMP_TEXT: Record<Temperature, string> = { hot: "Nóng", cold: "Lạnh" };
export const TEMP_ICON = { hot: "🔥", cold: "❄️" } as const;
// Màu chữ theo loại món (token --temp-*), dùng cho món thuộc cặp lạnh/nóng.
export const TEMP_COLOR = { hot: "text-temp-hot", cold: "text-temp-cold" } as const;

// badgeText ghép loại món và dung tích: "Nóng · 360ml", "Lạnh", "" khi thiếu cả hai (dòng đơn cũ, đồ ăn).
export function badgeText(t: VariantKey | null | undefined, volumeMl: number | null | undefined): string {
  return [isTemperature(t) && TEMP_TEXT[t], volumeMl ? `${volumeMl}ml` : null].filter(Boolean).join(" · ");
}
