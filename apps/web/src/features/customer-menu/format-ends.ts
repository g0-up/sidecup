const endsFmt = new Intl.DateTimeFormat("vi-VN", {
  timeZone: "Asia/Ho_Chi_Minh",
  hour: "2-digit",
  minute: "2-digit",
  day: "2-digit",
  month: "2-digit",
});

// formatEnds: giờ kết thúc đợt giảm dạng "HH:mm dd/MM" theo giờ Việt Nam.
export function formatEnds(iso: string): string {
  const parts = Object.fromEntries(endsFmt.formatToParts(new Date(iso)).map((p) => [p.type, p.value]));
  return `${parts.hour}:${parts.minute} ${parts.day}/${parts.month}`;
}
