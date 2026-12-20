import type { MenuDiscount, MenuDiscountInput } from "./api";

export const NAME_MAX = 40;
export const PERCENT_CHIPS = [5, 10, 15, 20] as const;

export type Errors = Record<string, string>;

// Giờ của đợt giảm luôn theo giờ Việt Nam (Asia/Saigon, UTC+7, không có giờ mùa hè từ 1975),
// không theo múi giờ của máy người bán, để giờ nhập khớp giờ server dùng khi bật/tắt giá.
const TZ = "Asia/Ho_Chi_Minh";
const VN_OFFSET = "+07:00";

const vnFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

function vnParts(iso: string) {
  const p = Object.fromEntries(vnFormat.formatToParts(new Date(iso)).map((x) => [x.type, x.value]));
  return { y: p.year, mo: p.month, d: p.day, h: p.hour, mi: p.minute };
}

// toVNInput: ISO của API → "YYYY-MM-DDTHH:MM" giờ Việt Nam cho ô datetime-local.
export function toVNInput(iso: string): string {
  const { y, mo, d, h, mi } = vnParts(iso);
  return `${y}-${mo}-${d}T${h}:${mi}`;
}

const LOCAL_RE = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})(?::\d{2})?$/;

// fromVNInput: giá trị datetime-local hiểu theo giờ Việt Nam → ISO UTC; ngày không có thật (30/02) hay
// không đọc được thì null.
export function fromVNInput(local: string): string | null {
  const m = LOCAL_RE.exec(local);
  if (!m) return null;
  const t = Date.parse(`${m[1]}:00${VN_OFFSET}`);
  if (Number.isNaN(t)) return null;
  const iso = new Date(t).toISOString();
  return toVNInput(iso) === m[1] ? iso : null;
}

// formatVNShort: "10/01 08:00" giờ Việt Nam, giống cách API ghi giờ trong lỗi trùng.
export function formatVNShort(iso: string): string {
  const { mo, d, h, mi } = vnParts(iso);
  return `${d}/${mo} ${h}:${mi}`;
}

// periodText: "10/01 08:00 – 12/01 08:00".
export const periodText = (startsAt: string, endsAt: string) => `${formatVNShort(startsAt)} – ${formatVNShort(endsAt)}`;

// labelText: nhãn khách thấy trên menu và giỏ, "Khai trương −5%" (dấu trừ U+2212).
export const labelText = (name: string, percent: number) => `${name} −${percent}%`;

// nextHourInput: đầu giờ kế tiếp theo giờ Việt Nam, làm giờ bắt đầu gợi ý cho đợt mới.
export function nextHourInput(now = Date.now()): string {
  const hour = 3_600_000;
  return toVNInput(new Date(Math.floor(now / hour + 1) * hour).toISOString());
}

// Draft: trạng thái form. percent là chữ trong ô (có thể đang gõ dở); custom: đang mở ô "Khác".
export interface Draft {
  name: string;
  percent: string;
  custom: boolean;
  starts_at: string;
  ends_at: string;
  partner_ids: string[];
  active: boolean;
}

export function newDraft(now = Date.now()): Draft {
  return { name: "", percent: "10", custom: false, starts_at: nextHourInput(now), ends_at: "", partner_ids: [], active: true };
}

export function draftFrom(d: MenuDiscount): Draft {
  return {
    name: d.name,
    percent: String(d.percent),
    custom: !(PERCENT_CHIPS as readonly number[]).includes(d.percent),
    starts_at: toVNInput(d.starts_at),
    ends_at: toVNInput(d.ends_at),
    partner_ids: d.partner_ids,
    active: d.active,
  };
}

// parsePercent: số nguyên 1–99, ngược lại null.
export function parsePercent(s: string): number | null {
  if (!/^\d{1,2}$/.test(s.trim())) return null;
  const n = Number(s.trim());
  return n >= 1 && n <= 99 ? n : null;
}

// validateDraft: kiểm như server (service.validate), khoá lỗi theo tên field JSON để lỗi 422 gắn cùng ô.
export function validateDraft(d: Draft): Errors {
  const e: Errors = {};
  const name = d.name.trim();
  if (!name) e.name = "Nhập tên đợt giảm";
  else if ([...name].length > NAME_MAX) e.name = `Tên đợt tối đa ${NAME_MAX} ký tự`;
  if (parsePercent(d.percent) === null) e.percent = "Mức giảm từ 1% đến 99%";
  const start = d.starts_at ? fromVNInput(d.starts_at) : null;
  const end = d.ends_at ? fromVNInput(d.ends_at) : null;
  if (!d.starts_at) e.starts_at = "Chọn thời gian bắt đầu";
  else if (!start) e.starts_at = "Ngày giờ không hợp lệ";
  if (!d.ends_at) e.ends_at = "Chọn thời gian kết thúc";
  else if (!end) e.ends_at = "Ngày giờ không hợp lệ";
  else if (start && end <= start) e.ends_at = "Thời gian kết thúc phải sau thời gian bắt đầu";
  if (d.partner_ids.length === 0) e.partner_ids = "Chọn ít nhất một quán";
  return e;
}

// toInput: chỉ gọi khi validateDraft không còn lỗi.
export function toInput(d: Draft): MenuDiscountInput {
  return {
    name: d.name.trim(),
    percent: parsePercent(d.percent) ?? 0,
    starts_at: fromVNInput(d.starts_at) ?? "",
    ends_at: fromVNInput(d.ends_at) ?? "",
    active: d.active,
    partner_ids: d.partner_ids,
  };
}

const FORM_KEYS = new Set(["name", "percent", "starts_at", "ends_at", "partner_ids"]);

// mapServerErrors: lỗi 422 của API có ô riêng thì gắn vào ô, còn lại hiện ở đầu form.
export function mapServerErrors(fields: Record<string, string>): { fields: Errors; top: string[] } {
  const out: Errors = {};
  const top: string[] = [];
  for (const [key, msg] of Object.entries(fields)) {
    if (FORM_KEYS.has(key)) out[key] = msg;
    else top.push(msg);
  }
  return { fields: out, top };
}
