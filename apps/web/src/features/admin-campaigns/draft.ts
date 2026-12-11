import { formatDays, validateOpenHours, type OpenWindow } from "@/features/admin-partners/open-hours";
import { formatVND } from "@/shared/lib/money";
import type { Campaign, CampaignInput, Condition, Limit } from "./api";
import { kindForm } from "./kinds/registry";
import type { Errors } from "./rule-text";

export const NAME_MAX = 80;
export const DESCRIPTION_MAX = 300;

// Draft: trạng thái form. Khác CampaignInput ở kind chưa chọn và ngày dạng datetime-local ("" = để trống).
export interface Draft extends Omit<CampaignInput, "kind" | "starts_at" | "ends_at"> {
  kind: string | null;
  starts_at: string;
  ends_at: string;
}

export function newDraft(): Draft {
  return {
    name: "",
    description: "",
    active: true,
    kind: null,
    config: null,
    conditions: [],
    limits: [],
    starts_at: "",
    ends_at: "",
    schedule: [],
    partner_ids: [],
  };
}

const pad = (n: number) => String(n).padStart(2, "0");

// toLocalInput: ISO của API → "YYYY-MM-DDTHH:MM" theo giờ máy, cho ô datetime-local.
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// DATE_MAX: chặn năm quá 4 chữ số trên ô datetime-local (trình duyệt cho gõ tới 6 chữ số).
export const DATE_MAX = "9999-12-31T23:59";

const validLocal = (s: string) => !Number.isNaN(new Date(s).getTime());

// fromLocalInput: giờ máy → ISO có múi giờ (UTC) để server không hiểu lệch; ngày không đọc được thành null.
const fromLocalInput = (s: string) => (s && validLocal(s) ? new Date(s).toISOString() : null);

export function draftFromCampaign(c: Campaign): Draft {
  return {
    name: c.name,
    description: c.description,
    active: c.active,
    kind: c.kind,
    config: c.config,
    conditions: c.conditions ?? [],
    limits: c.limits ?? [],
    starts_at: toLocalInput(c.starts_at),
    ends_at: toLocalInput(c.ends_at),
    schedule: c.schedule ?? [],
    partner_ids: c.partner_ids ?? [],
  };
}

export function toInput(d: Draft): CampaignInput {
  return {
    name: d.name.trim(),
    description: d.description.trim(),
    active: d.active,
    kind: d.kind ?? "",
    config: d.config,
    conditions: d.conditions,
    limits: d.limits,
    starts_at: fromLocalInput(d.starts_at),
    ends_at: fromLocalInput(d.ends_at),
    schedule: d.schedule,
    partner_ids: d.partner_ids,
  };
}

// conditionKey/limitKey: khoá lỗi của ô trên form, theo loại chứ không theo vị trí trong mảng.
const conditionKey = (c: Condition) => `conditions.${c.kind}`;
const limitKey = (l: Limit) => `limits.${l.kind}`;

// validateDraft: kiểm tra tối thiểu giống server, khoá lỗi theo ô trên form.
export function validateDraft(d: Draft): Errors {
  const e: Errors = {};
  if (!d.name.trim()) e.name = "Nhập tên hiện cho khách";
  else if ([...d.name.trim()].length > NAME_MAX) e.name = `Tối đa ${NAME_MAX} ký tự`;
  if ([...d.description.trim()].length > DESCRIPTION_MAX) e.description = `Tối đa ${DESCRIPTION_MAX} ký tự`;
  const k = kindForm(d.kind);
  if (!k) e.kind = "Chọn kiểu ưu đãi";
  else Object.assign(e, k.validate(d.config));
  if (d.partner_ids.length === 0) e.partner_ids = "Chọn ít nhất một quán";
  if (d.starts_at && !validLocal(d.starts_at)) e.starts_at = "Ngày không hợp lệ";
  if (d.ends_at && !validLocal(d.ends_at)) e.ends_at = "Ngày không hợp lệ";
  else if (d.starts_at && d.ends_at && d.ends_at <= d.starts_at) e.ends_at = "Phải sau ngày bắt đầu";
  if (d.schedule.length > 0) {
    for (const issue of validateOpenHours(d.schedule)) {
      e[issue.row === null ? "schedule" : `schedule.${issue.row}`] = issue.message;
    }
  }
  for (const c of d.conditions) {
    const n = c.kind === "min_subtotal" ? c.amount : c.kind === "min_items" ? c.count : 1;
    if (!(n > 0)) e[conditionKey(c)] = "Để trống hoặc nhập số lớn hơn 0";
  }
  for (const l of d.limits) {
    if (!(l.max > 0)) e[limitKey(l)] = "Để trống hoặc nhập số lớn hơn 0";
  }
  return e;
}

// FORM_KEYS: lỗi có ô riêng trên form; "config.*" thuộc form của loại. Còn lại hiện ở đầu form.
const FORM_KEYS = new Set([
  "name",
  "description",
  "starts_at",
  "ends_at",
  "partner_ids",
  "schedule",
  "conditions.min_subtotal",
  "conditions.min_items",
  "limits.total",
  "limits.daily",
]);

// CONFIG_TOP: lỗi của cả quy tắc, không ô nào trong form loại hiện, nên đưa lên đầu form.
const CONFIG_TOP = new Set(["config.slots", "config.type", "config.adjustment.type"]);

// mapServerErrors: lỗi 422 của API ("conditions[1].amount", "config.slots[0].qty") → khoá ô trên form.
// Phần tử điều kiện/giới hạn đổi sang khoá theo loại, nhờ thứ tự mảng gửi đi chính là d.conditions/d.limits.
export function mapServerErrors(fields: Record<string, string>, d: Draft): { fields: Errors; top: string[] } {
  const out: Errors = {};
  const top: string[] = [];
  for (const [raw, msg] of Object.entries(fields)) {
    let key = raw.replace(/\[(\d+)\]/g, ".$1");
    const m = /^(conditions|limits)\.(\d+)(\..*)?$/.exec(key);
    if (m) {
      const item = m[1] === "conditions" ? d.conditions[Number(m[2])] : d.limits[Number(m[2])];
      if (item) key = m[1] === "conditions" ? conditionKey(item as Condition) : limitKey(item as Limit);
    }
    if (/^schedule\.\d+/.test(key)) key = key.replace(/^(schedule\.\d+).*$/, "$1");
    if (FORM_KEYS.has(key) || /^schedule\.\d+$/.test(key) || (key.startsWith("config.") && !CONFIG_TOP.has(key))) out[key] = msg;
    else top.push(msg);
  }
  return { fields: out, top };
}

const dm = (local: string) => {
  const [, m, d] = local.slice(0, 10).split("-");
  return `${d}/${m}`;
};

// scheduleText: "11/12 – 31/12 · T2–T6 10:30–14:00", hoặc "Mọi lúc".
export function scheduleText(c: { starts_at: string | null; ends_at: string | null; schedule: OpenWindow[] }, now = new Date()): string {
  const start = c.starts_at ? toLocalInput(c.starts_at) : "";
  const end = c.ends_at ? toLocalInput(c.ends_at) : "";
  const parts: string[] = [];
  if ((start && new Date(c.starts_at!) > now) || end) {
    parts.push(start ? `${dm(start)}${end ? ` – ${dm(end)}` : " trở đi"}` : `Đến ${dm(end)}`);
  }
  if (c.schedule.length > 0) parts.push(c.schedule.map((w) => `${formatDays(w.days)} ${w.from}–${w.to}`).join("; "));
  return parts.join(" · ") || "Mọi lúc";
}

// partnersText: "Mọi quán" khi chọn đủ, ngược lại tên các quán.
export function partnersText(ids: string[], partners: { id: string; name: string }[]): string {
  if (partners.length > 0 && partners.every((p) => ids.includes(p.id))) return "Mọi quán";
  return ids.map((id) => partners.find((p) => p.id === id)?.name ?? "Quán đã xoá").join(", ");
}

export function conditionsText(conditions: Condition[]): string {
  return conditions
    .map((c) => (c.kind === "min_subtotal" ? `Đơn từ ${formatVND(c.amount)}` : c.kind === "min_items" ? `Từ ${c.count} món` : ""))
    .filter(Boolean)
    .join(" · ");
}

export function limitsText(limits: Limit[]): string {
  return limits
    .map((l) => (l.kind === "total" ? `${l.max} lượt` : l.kind === "daily" ? `${l.max} lượt/ngày` : ""))
    .filter(Boolean)
    .join(" · ");
}

// ruleSuffix: phần điều kiện nối sau câu quy tắc trên thẻ: ", đơn từ 50.000đ, từ 2 món".
export function ruleSuffix(conditions: Condition[]): string {
  return conditions
    .map((c) => (c.kind === "min_subtotal" ? `, đơn từ ${formatVND(c.amount)}` : c.kind === "min_items" ? `, từ ${c.count} món` : ""))
    .join("");
}
