export type Temperature = "hot" | "cold";

export const TEMP_TEXT: Record<Temperature, string> = { hot: "Nóng", cold: "Lạnh" };
export const TEMP_ICON = { hot: "🔥", cold: "❄️" } as const;

// badgeText ghép loại món và dung tích: "Nóng · 360ml", "Lạnh", "" khi thiếu cả hai (dòng đơn cũ).
export function badgeText(t: Temperature | null | undefined, volumeMl: number | null | undefined): string {
  return [t && TEMP_TEXT[t], volumeMl ? `${volumeMl}ml` : null].filter(Boolean).join(" · ");
}
