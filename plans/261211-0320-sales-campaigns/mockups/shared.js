"use strict";
/* Dữ liệu mẫu, bộ tính giá giả lập và phần form/giỏ dùng chung cho hai bản mockup.
   Bản thật: mọi con số đến từ API báo giá của server; web không tự tính. */

const MINUS = "−";
const FLOOR = 10000; // đơn có ưu đãi phải trả tối thiểu 10.000đ
const fmt = (n) => Math.round(n).toLocaleString("vi-VN") + "đ";
const minus = (n) => MINUS + fmt(n);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const clone = (o) => JSON.parse(JSON.stringify(o));
const uid = () => "c" + Math.random().toString(36).slice(2, 8);

const ICON = {
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
  minusI: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M5 12h14"/></svg>',
  x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16v4z"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12V4h8l10 10-8 8L3 12z"/><circle cx="7.5" cy="8.5" r="1.5"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
  back: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg>',
};

/* ---------- Dữ liệu mẫu ---------- */
const CATS = [
  { id: "c-ts", name: "Trà sữa" },
  { id: "c-nuoc", name: "Nước" },
  { id: "c-com", name: "Cơm trưa" },
  { id: "c-an", name: "Ăn vặt" },
];
const PRODUCTS = [
  { id: "p1", name: "Trà sữa trân châu", price: 30000, cats: ["c-ts", "c-nuoc"] },
  { id: "p2", name: "Trà sữa matcha", price: 35000, cats: ["c-ts", "c-nuoc"] },
  { id: "p3", name: "Trà sữa khoai môn", price: 28000, cats: ["c-ts", "c-nuoc"] },
  { id: "p4", name: "Trà đào cam sả", price: 35000, cats: ["c-nuoc"] },
  { id: "p5", name: "Cà phê sữa đá", price: 25000, cats: ["c-nuoc"] },
  { id: "p6", name: "Nước cam ép", price: 30000, cats: ["c-nuoc"] },
  { id: "p10", name: "Trà đá", price: 5000, cats: ["c-nuoc"] },
  { id: "p7", name: "Cơm gà xối mỡ", price: 35000, cats: ["c-com"] },
  { id: "p8", name: "Cơm tấm sườn bì", price: 40000, cats: ["c-com"] },
  { id: "p9", name: "Bánh flan", price: 15000, cats: ["c-an"] },
];
const P = Object.fromEntries(PRODUCTS.map((p) => [p.id, p]));
const C = Object.fromEntries(CATS.map((c) => [c.id, c]));
const MENU_SECTIONS = [
  { title: "Trà sữa", ids: ["p1", "p2", "p3"] },
  { title: "Nước", ids: ["p4", "p5", "p6", "p10"] },
  { title: "Cơm trưa", ids: ["p7", "p8"] },
  { title: "Ăn vặt", ids: ["p9"] },
];
const PARTNERS = [
  { id: "q1", name: "Quán Bờ Hồ" },
  { id: "q2", name: "Quán Hai Bà Trưng" },
  { id: "q3", name: "Căng tin Landmark" },
];
const PARTNER_NAME = Object.fromEntries(PARTNERS.map((p) => [p.id, p.name]));
const BUYER_PARTNER = "q1";
const BUYER_TABLE = "Bàn 5";
const DAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"]; // chỉ số 1..7
const CLOCKS = [
  { id: "lunch", label: "T6 11/12 · 11:30", day: 5, hm: "11:30" },
  { id: "golden", label: "T6 11/12 · 15:00", day: 5, hm: "15:00" },
  { id: "evening", label: "T6 11/12 · 19:30", day: 5, hm: "19:30" },
];

const grp = (cats) => ({ category_ids: cats });
const baseCampaign = (o) => ({
  description: "", active: true, conditions: { min_subtotal: null, min_items: null },
  limits: { total: null, daily: null }, starts_at: "2026-12-01T00:00", ends_at: null,
  schedule: null, partner_ids: ["q1"], usage: { total: 0, today: 0 }, ...o,
});
const SEED = [
  baseCampaign({ id: "c1", name: "Mua 2 tặng 1 trà sữa", description: "Ly rẻ nhất được tặng, áp dụng mọi vị trà sữa.", kind: "buy_get",
    config: { buy: { group: grp(["c-ts"]), qty: 2 }, get: { same_as_buy: true, group: grp(["c-ts"]), qty: 1 }, adjustment: { type: "free", value: null }, repeat: true },
    partner_ids: ["q1", "q2"], usage: { total: 37, today: 4 } }),
  baseCampaign({ id: "c2", name: "Cơm trưa thêm 20k có nước", description: "Gọi 1 phần cơm, thêm 1 nước bất kỳ chỉ 20.000đ.", kind: "buy_get",
    config: { buy: { group: grp(["c-com"]), qty: 1 }, get: { same_as_buy: false, group: grp(["c-nuoc"]), qty: 1 }, adjustment: { type: "fixed_price", value: 20000 }, repeat: true },
    schedule: { days: [1, 2, 3, 4, 5], ranges: [["10:30", "14:00"]] }, partner_ids: ["q1", "q3"], usage: { total: 112, today: 9 } }),
  baseCampaign({ id: "c3", name: "Giờ vàng: nước giảm 20%", description: "14:00–16:00 mỗi ngày, tối đa 3 ly mỗi đơn.", kind: "item_discount",
    config: { group: grp(["c-nuoc"]), adjustment: { type: "percent", value: 20 }, max_qty: 3 },
    schedule: { days: [1, 2, 3, 4, 5, 6, 7], ranges: [["14:00", "16:00"]] }, usage: { total: 58, today: 6 } }),
  baseCampaign({ id: "c4", name: "Đơn từ 200k giảm 10%", description: "Giảm tối đa 30.000đ.", kind: "order_discount",
    config: { type: "percent", value: 10, max_amount: 30000 }, conditions: { min_subtotal: 200000, min_items: null },
    limits: { total: null, daily: 20 }, partner_ids: ["q1", "q2", "q3"], usage: { total: 15, today: 3 } }),
  baseCampaign({ id: "c5", name: "Combo cơm + nước 45k", description: "1 phần cơm trưa và 1 nước bất kỳ.", kind: "bundle_price",
    config: { slots: [{ group: grp(["c-com"]), qty: 1 }, { group: grp(["c-nuoc"]), qty: 1 }], price: 45000, repeat: true },
    limits: { total: 300, daily: null }, usage: { total: 84, today: 7 } }),
  baseCampaign({ id: "c9", name: "Bánh flan mua 1 tặng 1", description: "10 suất mỗi ngày.", kind: "buy_get",
    config: { buy: { group: { product_ids: ["p9"] }, qty: 1 }, get: { same_as_buy: true, group: { product_ids: ["p9"] }, qty: 1 }, adjustment: { type: "free", value: null }, repeat: false },
    limits: { total: null, daily: 10 }, usage: { total: 64, today: 10 } }),
  baseCampaign({ id: "c6", name: "Cà phê ly thứ 2 giảm 50%", description: "", kind: "buy_get", active: false,
    config: { buy: { group: { product_ids: ["p5"] }, qty: 1 }, get: { same_as_buy: true, group: { product_ids: ["p5"] }, qty: 1 }, adjustment: { type: "percent", value: 50 }, repeat: true },
    usage: { total: 21, today: 0 } }),
  baseCampaign({ id: "c8", name: "Noel: trà sữa đồng giá 25k", description: "Từ 20 đến 26/12.", kind: "item_discount",
    config: { group: grp(["c-ts"]), adjustment: { type: "fixed_price", value: 25000 }, max_qty: null },
    starts_at: "2026-12-20T00:00", ends_at: "2026-12-26T23:59", partner_ids: ["q1", "q2"] }),
  baseCampaign({ id: "c7", name: "Khai trương giảm 15.000đ", description: "Đơn từ 50.000đ.", kind: "order_discount",
    config: { type: "amount", value: 15000, max_amount: null }, conditions: { min_subtotal: 50000, min_items: null },
    starts_at: "2026-11-01T00:00", ends_at: "2026-11-30T23:59", partner_ids: ["q2"], usage: { total: 203, today: 0 } }),
];

/* ---------- Kho trạng thái chung của trang ---------- */
const Store = {
  campaigns: clone(SEED),
  orders: [
    { id: "o0", code: "#4817", table: "Bàn 2", partner: "q1", time: "11:05", status: "Đang pha", lines: [{ name: "Trà sữa trân châu", qty: 3, amount: 90000, discount: 30000 }], subtotal: 90000, discount_total: 30000, campaign_name: "Mua 2 tặng 1 trà sữa", total: 60000 },
    { id: "o1", code: "#4812", table: "Bàn 7", partner: "q1", time: "10:42", status: "Đã thu tiền", lines: [{ name: "Cà phê sữa đá", qty: 2, amount: 50000, discount: 0 }], subtotal: 50000, discount_total: 0, campaign_name: null, total: 50000 },
  ],
  clock: "lunch", quoteFails: false, failNext: false,
  subs: [],
  on(fn) { this.subs.push(fn); },
  emit() { this.subs.forEach((f) => f()); },
  save(c) { const i = this.campaigns.findIndex((x) => x.id === c.id); if (i >= 0) this.campaigns[i] = c; else this.campaigns.unshift(c); this.emit(); },
  remove(id) { this.campaigns = this.campaigns.filter((c) => c.id !== id); this.emit(); },
  setActive(id, v) { const c = this.campaigns.find((x) => x.id === id); if (c) { c.active = v; this.emit(); } },
};
const clockNow = () => CLOCKS.find((c) => c.id === Store.clock);
const nowISO = () => "2026-12-11T" + clockNow().hm;

/* ---------- Trạng thái chiến dịch (danh sách người bán: không xét khung giờ) ---------- */
const STATUS = {
  running: { label: "Đang chạy", tone: "ok" },
  scheduled: { label: "Sắp chạy", tone: "info" },
  expired: { label: "Đã hết hạn", tone: "mute" },
  exhausted: { label: "Hết lượt", tone: "warn" },
  off: { label: "Đang tắt", tone: "mute" },
};
function exhausted(c) {
  return (c.limits.total != null && c.usage.total >= c.limits.total) || (c.limits.daily != null && c.usage.today >= c.limits.daily);
}
function campaignStatus(c) {
  if (!c.active) return "off";
  if (c.ends_at && c.ends_at < nowISO()) return "expired";
  if (c.starts_at && c.starts_at > nowISO()) return "scheduled";
  if (exhausted(c)) return "exhausted";
  return "running";
}
const statusHTML = (c) => { const s = STATUS[campaignStatus(c)]; return `<span class="status ${s.tone}">${s.label}</span>`; };
function inSchedule(c) {
  if (!c.schedule) return true;
  const { day, hm } = clockNow();
  return c.schedule.days.includes(day) && c.schedule.ranges.some(([a, b]) => hm >= a && hm < b);
}
/* Danh sách trên menu khách: đang bật, đúng quán, trong ngày và khung giờ. Không đếm lượt. */
function menuCampaigns() {
  return Store.campaigns
    .filter((c) => c.active && c.partner_ids.includes(BUYER_PARTNER))
    .filter((c) => !(c.ends_at && c.ends_at < nowISO()) && !(c.starts_at && c.starts_at > nowISO()) && inSchedule(c))
    .map((c) => ({ id: c.id, name: c.name, description: c.description }));
}

/* ---------- Bộ tính giá giả lập ---------- */
function inGroup(pid, g) {
  if (!g) return false;
  if (g.all) return true;
  if (g.product_ids) return g.product_ids.includes(pid);
  if (g.category_ids) return P[pid].cats.some((c) => g.category_ids.includes(c));
  return false;
}
function groupLabel(g) {
  if (!g) return "…";
  if (g.all) return "món bất kỳ";
  const names = g.product_ids ? g.product_ids.map((id) => P[id]?.name) : (g.category_ids || []).map((id) => C[id]?.name);
  const list = names.filter(Boolean);
  return list.length ? list.join(" hoặc ") : "(chưa chọn món)";
}
// Đơn vị món theo đơn giá giảm dần; giá bằng nhau thì theo thứ tự dòng.
function expandUnits(lines) {
  const u = [];
  lines.forEach((l, i) => { for (let k = 0; k < l.qty; k++) u.push({ line: i, pid: l.pid, price: P[l.pid].price }); });
  return u.sort((a, b) => b.price - a.price || a.line - b.line);
}
function adjOff(price, a) {
  switch (a.type) {
    case "free": return price;
    case "percent": return Math.round((price * a.value) / 100);
    case "amount": return Math.min(a.value, price);
    case "fixed_price": return Math.max(0, price - a.value); // không bao giờ tăng giá
  }
  return 0;
}
const getGroup = (cfg) => (cfg.get.same_as_buy ? cfg.buy.group : cfg.get.group);
const ADJ_TEXT = (a) => ({ free: "miễn phí", percent: `giảm ${a.value ?? "…"}%`, amount: `giảm ${fmt(a.value || 0)}`, fixed_price: `đồng giá ${fmt(a.value || 0)}` }[a.type]);

/* Mỗi loại: nhãn, mô tả, ví dụ, mặc định, câu tóm tắt, kiểm tra và hàm tính. */
const KINDS = {
  buy_get: {
    label: "Mua X tặng Y", description: "Mua đủ số món nhóm A thì được tặng hoặc giảm món nhóm B.",
    example: "Mua 2 tặng 1 · Cơm thêm 20k có nước · Ly thứ 2 giảm 50%",
    defaults: () => ({ buy: { group: { category_ids: [] }, qty: 2 }, get: { same_as_buy: true, group: { category_ids: [] }, qty: 1 }, adjustment: { type: "free", value: null }, repeat: true }),
    summary(c) {
      const A = groupLabel(c.buy.group), B = groupLabel(getGroup(c)), same = c.get.same_as_buy;
      const target = `${c.get.qty || "…"} ${B}${same ? " (món rẻ nhất)" : " (món đắt nhất)"}`;
      const act = c.adjustment.type === "free" ? `tặng ${target}` : c.adjustment.type === "fixed_price" ? `thêm ${target} chỉ ${fmt(c.adjustment.value || 0)}` : `${ADJ_TEXT(c.adjustment)} cho ${target}`;
      return `Mua ${c.buy.qty || "…"} ${A}, ${act}${c.repeat ? ". Lặp lại cho mỗi bộ" : ". Một lần mỗi đơn"}`;
    },
    validate(c, e) {
      posInt(c.buy.qty, "config.buy.qty", e); posInt(c.get.qty, "config.get.qty", e);
      groupOk(c.buy.group, "config.buy.group", e); if (!c.get.same_as_buy) groupOk(c.get.group, "config.get.group", e);
      adjOk(c.adjustment, "config.adjustment", e);
    },
    evaluate(c, U) {
      const N = c.buy.qty, M = c.get.qty, out = [];
      if (c.get.same_as_buy) {
        const E = U.filter((u) => inGroup(u.pid, c.buy.group)), size = N + M;
        let sets = Math.floor(E.length / size); if (!c.repeat) sets = Math.min(sets, 1);
        if (!sets) return { hint: `Thêm ${size - E.length} món ${groupLabel(c.buy.group)}` };
        for (let s = 0; s < sets; s++) E.slice(s * size, (s + 1) * size).slice(N).forEach((u) => out.push([u, adjOff(u.price, c.adjustment)]));
        return { units: out };
      }
      const A = U.filter((u) => inGroup(u.pid, c.buy.group));
      const B = U.filter((u) => inGroup(u.pid, c.get.group) && !inGroup(u.pid, c.buy.group));
      if (A.length < N) return { hint: `Thêm ${N - A.length} món ${groupLabel(c.buy.group)}` };
      if (!B.length) return { hint: `Thêm ${M} món ${groupLabel(c.get.group)}` };
      let sets = Math.floor(A.length / N); if (!c.repeat) sets = Math.min(sets, 1);
      B.slice(0, sets * M).forEach((u) => out.push([u, adjOff(u.price, c.adjustment)]));
      return { units: out };
    },
  },
  item_discount: {
    label: "Giảm giá món", description: "Giảm giá cho một nhóm món, có thể giới hạn số món mỗi đơn.",
    example: "Giờ vàng nước giảm 20% · Trà sữa đồng giá 25k",
    defaults: () => ({ group: { category_ids: [] }, adjustment: { type: "percent", value: 20 }, max_qty: null }),
    summary: (c) => `${cap(ADJ_TEXT(c.adjustment))} cho ${groupLabel(c.group)}${c.max_qty ? `, tối đa ${c.max_qty} món mỗi đơn (món đắt nhất trước)` : ""}`,
    validate(c, e) { groupOk(c.group, "config.group", e); adjOk(c.adjustment, "config.adjustment", e); if (c.max_qty != null) posInt(c.max_qty, "config.max_qty", e); },
    evaluate(c, U) {
      let E = U.filter((u) => inGroup(u.pid, c.group));
      if (!E.length) return { hint: `Thêm 1 món ${groupLabel(c.group)}` };
      if (c.max_qty) E = E.slice(0, c.max_qty);
      return { units: E.map((u) => [u, adjOff(u.price, c.adjustment)]) };
    },
  },
  order_discount: {
    label: "Giảm giá cả đơn", description: "Giảm theo % hoặc số tiền trên tổng đơn.",
    example: "Đơn từ 200k giảm 10%, tối đa 30k",
    defaults: () => ({ type: "percent", value: 10, max_amount: null }),
    summary: (c) => (c.type === "percent" ? `Giảm ${c.value ?? "…"}% tổng đơn${c.max_amount ? `, tối đa ${fmt(c.max_amount)}` : ""}` : `Giảm ${fmt(c.value || 0)} trên tổng đơn`),
    validate(c, e) {
      if (c.type === "percent") { if (!(c.value >= 1 && c.value <= 100)) e["config.value"] = "Nhập từ 1 đến 100"; if (c.max_amount != null && !(c.max_amount > 0)) e["config.max_amount"] = "Phải lớn hơn 0"; }
      else if (!(c.value > 0)) e["config.value"] = "Nhập số tiền giảm";
    },
    evaluate: (c, U, sub) => ({ order: c.type === "percent" ? Math.min(Math.round((sub * c.value) / 100), c.max_amount || Infinity) : Math.min(c.value, sub) }),
  },
  bundle_price: {
    label: "Combo đồng giá", description: "Gộp 2–5 món thành bộ với một giá trọn gói.",
    example: "1 cơm + 1 nước = 45k",
    defaults: () => ({ slots: [{ group: { category_ids: [] }, qty: 1 }, { group: { category_ids: [] }, qty: 1 }], price: null, repeat: false }),
    summary: (c) => `Combo ${c.slots.map((s) => `${s.qty || "…"} ${groupLabel(s.group)}`).join(" + ")} = ${fmt(c.price || 0)}${c.repeat ? ". Lặp lại cho mỗi bộ" : ""}`,
    validate(c, e) {
      c.slots.forEach((s, i) => { posInt(s.qty, `config.slots.${i}.qty`, e); groupOk(s.group, `config.slots.${i}.group`, e); });
      if (!(c.price > 0)) e["config.price"] = "Nhập giá combo";
    },
    evaluate(c, U) {
      let pool = [...U]; const sets = [];
      for (;;) {
        const picked = []; let missing = null;
        for (const s of c.slots) {
          let got = 0;
          for (const u of pool) if (got < s.qty && !picked.includes(u) && inGroup(u.pid, s.group)) { picked.push(u); got++; }
          if (got < s.qty) { missing = { s, need: s.qty - got }; break; }
        }
        if (missing) { if (!sets.length) return { hint: `Thêm ${missing.need} món ${groupLabel(missing.s.group)}` }; break; }
        const sum = picked.reduce((a, u) => a + u.price, 0);
        if (sum <= c.price) { if (!sets.length) return { hint: "Các món trong giỏ đã rẻ hơn giá combo" }; break; }
        sets.push({ picked, sum }); pool = pool.filter((u) => !picked.includes(u));
        if (!c.repeat) break;
      }
      const out = [];
      sets.forEach(({ picked, sum }) => {
        const d = sum - c.price; let rest = d;
        picked.forEach((u, i) => { const part = i === picked.length - 1 ? rest : Math.round((d * u.price) / sum); rest -= part; out.push([u, part]); });
      });
      return { units: out };
    },
  },
};
const KIND_ORDER = ["buy_get", "item_discount", "order_discount", "bundle_price"];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function posInt(v, path, e) { if (!(Number.isInteger(v) && v >= 1)) e[path] = "Nhập số nguyên từ 1"; }
function groupOk(g, path, e) { if (!g.all && !(g.product_ids || g.category_ids || []).length) e[path] = "Chọn ít nhất một món hoặc danh mục"; }
function adjOk(a, path, e) {
  if (a.type === "percent" && !(a.value >= 1 && a.value <= 100)) e[path + ".value"] = "Nhập từ 1 đến 100";
  if ((a.type === "amount" || a.type === "fixed_price") && !(a.value > 0)) e[path + ".value"] = "Nhập số tiền";
}

/* Báo giá: mọi ưu đãi đang hiện, kèm đủ/chưa đủ, tiền giảm và câu gợi ý. */
function quote(lines, campaigns) {
  const subtotal = lines.reduce((a, l) => a + P[l.pid].price * l.qty, 0);
  const items = lines.reduce((a, l) => a + l.qty, 0);
  const U = expandUnits(lines);
  const offers = campaigns.map(({ id }) => {
    const c = Store.campaigns.find((x) => x.id === id);
    const base = { id, name: c.name, description: c.description, eligible: false, discount: 0, total: subtotal, lines: [] };
    const no = (reason, hint) => ({ ...base, reason, hint });
    if (exhausted(c)) return no("limit_reached", c.limits.daily != null && c.usage.today >= c.limits.daily ? "Hôm nay đã hết lượt" : "Ưu đãi đã hết lượt");
    if (subtotal < FLOOR) return no("min_total", `Đơn từ ${fmt(FLOOR)} mới được ưu đãi`);
    if (c.conditions.min_items && items < c.conditions.min_items) return no("conditions", `Thêm ${c.conditions.min_items - items} món nữa`);
    if (c.conditions.min_subtotal && subtotal < c.conditions.min_subtotal) return no("conditions", `Đơn từ ${fmt(c.conditions.min_subtotal)} · còn thiếu ${fmt(c.conditions.min_subtotal - subtotal)}`);
    const r = KINDS[c.kind].evaluate(c.config, U, subtotal);
    if (r.hint) return no("not_matched", r.hint);
    const perLine = lines.map(() => 0);
    let d = r.order ?? 0;
    (r.units || []).forEach(([u, v]) => { perLine[u.line] += v; d += v; });
    const room = subtotal - FLOOR;
    if (d > room) { // cắt cho vừa mức tối thiểu 10.000đ; không báo riêng cho khách
      let cut = d - room; d = room;
      for (let i = perLine.length - 1; i >= 0 && cut > 0; i--) { const t = Math.min(perLine[i], cut); perLine[i] -= t; cut -= t; }
    }
    if (d <= 0) return no("not_matched", "Món trong giỏ đã rẻ hơn giá ưu đãi");
    return { ...base, eligible: true, discount: d, total: subtotal - d, lines: perLine.map((v, index) => ({ index, discount: v })).filter((x) => x.discount > 0) };
  });
  return { subtotal, offers };
}

/* ---------- Form ưu đãi: trường dùng chung, kiểm tra, ràng buộc dữ liệu ---------- */
function newDraft() {
  return { id: null, name: "", description: "", active: true, kind: null, config: null, conditions: { min_subtotal: null, min_items: null }, limits: { total: null, daily: null }, starts_at: "2026-12-11T00:00", ends_at: null, schedule: null, partner_ids: [], usage: { total: 0, today: 0 } };
}
function validateCampaign(d) {
  const e = {};
  if (!d.name.trim()) e.name = "Nhập tên hiện cho khách";
  else if (d.name.length > 60) e.name = "Tối đa 60 ký tự";
  if (!d.kind) e.kind = "Chọn kiểu ưu đãi";
  else KINDS[d.kind].validate(d.config, e);
  if (!d.partner_ids.length) e.partner_ids = "Chọn ít nhất một quán";
  if (d.ends_at && d.starts_at && d.ends_at <= d.starts_at) e.ends_at = "Phải sau ngày bắt đầu";
  if (d.schedule) {
    if (!d.schedule.days.length) e["schedule.days"] = "Chọn ít nhất một ngày";
    d.schedule.ranges.forEach(([a, b], i) => { if (!(a && b && a < b)) e[`schedule.ranges.${i}`] = "Giờ kết thúc phải sau giờ bắt đầu"; });
  }
  ["conditions.min_subtotal", "conditions.min_items", "limits.total", "limits.daily"].forEach((p) => { const v = getPath(d, p); if (v != null && !(v > 0)) e[p] = "Để trống hoặc nhập số lớn hơn 0"; });
  return e;
}
function getPath(o, p) { return p.split(".").reduce((a, k) => (a == null ? a : a[k]), o); }
function setPath(o, p, v) { const ks = p.split("."); const last = ks.pop(); const t = ks.reduce((a, k) => a[k], o); t[last] = v; }

const errId = (p) => "err-" + p.replace(/\./g, "-");
const errP = (E, p) => `<p class="err" id="${errId(p)}" data-err="${p}">${esc(E[p] || "")}</p>`;
const inv = (E, p) => (E[p] ? ` aria-invalid="true" aria-describedby="${errId(p)}"` : "");
const numVal = (v) => (v == null ? "" : v);
function numField(E, path, value, label, { suffix = "", hint = "", optional = false, small = false } = {}) {
  const id = "f-" + path.replace(/\./g, "-");
  return `<div class="field"><label for="${id}">${label}${optional ? ' <span class="opt">(tuỳ chọn)</span>' : ""}</label>
    <div class="affix"${small ? ' style="width:160px"' : ""}><input id="${id}" class="input" inputmode="numeric" autocomplete="off" data-path="${path}" data-num value="${numVal(value)}"${inv(E, path)}>${suffix ? `<span>${suffix}</span>` : ""}</div>
    ${hint ? `<p class="hint">${hint}</p>` : ""}${errP(E, path)}</div>`;
}
function groupField(E, path, g, label) {
  const mode = g.all ? "all" : g.product_ids ? "products" : "cats";
  const name = "g-" + path.replace(/\./g, "-");
  const opt = (v, t) => `<label><input type="radio" name="${name}" value="${v}" data-group-mode="${path}"${mode === v ? " checked" : ""}><span>${t}</span></label>`;
  let list = "";
  if (mode === "cats") list = CATS.map((c) => chk(path, "category_ids", c.id, c.name, g.category_ids.includes(c.id))).join("");
  if (mode === "products") list = PRODUCTS.map((p) => chk(path, "product_ids", p.id, `${p.name} <span class="p">${fmt(p.price)}</span>`, g.product_ids.includes(p.id))).join("");
  return `<div class="field" role="group" aria-label="${label}"><span class="lbl">${label}</span>
    <div class="seg">${opt("all", "Mọi món")}${opt("cats", "Chọn danh mục")}${opt("products", "Chọn món")}</div>
    ${list ? `<div class="chips">${list}</div>` : ""}${errP(E, path)}</div>`;
}
const chk = (path, key, val, text, on) => `<label class="chk"><input type="checkbox" data-group-item="${path}" data-key="${key}" value="${val}"${on ? " checked" : ""}><span>${text}</span></label>`;
function adjustmentField(E, path, a, allowFree) {
  const name = "a-" + path.replace(/\./g, "-");
  const types = [["free", "Miễn phí"], ["percent", "Giảm %"], ["amount", "Giảm tiền"], ["fixed_price", "Đồng giá"]].filter(([t]) => allowFree || t !== "free");
  const valueField = a.type === "free" ? "" : numField(E, path + ".value", a.value, a.type === "percent" ? "Mức giảm" : a.type === "amount" ? "Số tiền giảm mỗi món" : "Giá mỗi món còn", { suffix: a.type === "percent" ? "%" : "đ", small: true, hint: a.type === "fixed_price" ? "Món đã rẻ hơn mức này thì giữ nguyên giá." : "" });
  return `<div class="field" role="group" aria-label="Cách giảm"><span class="lbl">Cách giảm</span>
    <div class="seg">${types.map(([t, l]) => `<label><input type="radio" name="${name}" value="${t}" data-path="${path}.type" data-rerender${a.type === t ? " checked" : ""}><span>${l}</span></label>`).join("")}</div></div>${valueField}`;
}
/* Form riêng của từng loại. */
function kindFormHTML(d, E) {
  const c = d.config;
  switch (d.kind) {
    case "buy_get": return `
      <fieldset class="fs"><legend>Khách mua</legend>${numField(E, "config.buy.qty", c.buy.qty, "Số lượng", { small: true })}${groupField(E, "config.buy.group", c.buy.group, "Món được tính")}</fieldset>
      <fieldset class="fs"><legend>Khách được</legend>${numField(E, "config.get.qty", c.get.qty, "Số lượng", { small: true })}
        <label class="check"><input type="checkbox" data-path="config.get.same_as_buy" data-rerender${c.get.same_as_buy ? " checked" : ""}><span>Cùng nhóm với món mua <span class="muted small">(VD: mua 2 tặng 1 cùng loại; món rẻ nhất mỗi bộ được ưu đãi)</span></span></label>
        ${c.get.same_as_buy ? "" : groupField(E, "config.get.group", c.get.group, "Món được ưu đãi (lấy món đắt nhất)")}
        ${adjustmentField(E, "config.adjustment", c.adjustment, true)}</fieldset>
      <label class="check"><input type="checkbox" data-path="config.repeat"${c.repeat ? " checked" : ""}><span>Lặp lại cho mỗi bộ <span class="muted small">(mua 4 tặng 2, mua 6 tặng 3…)</span></span></label>`;
    case "item_discount": return `${groupField(E, "config.group", c.group, "Món được giảm")}${adjustmentField(E, "config.adjustment", c.adjustment, false)}
      ${numField(E, "config.max_qty", c.max_qty, "Số món được giảm tối đa mỗi đơn", { optional: true, small: true, hint: "Để trống là giảm mọi món trong nhóm. Có giới hạn thì giảm các món đắt nhất trước." })}`;
    case "order_discount": return `<div class="field" role="group" aria-label="Kiểu giảm"><span class="lbl">Kiểu giảm</span><div class="seg">
        ${[["percent", "Giảm %"], ["amount", "Giảm tiền"]].map(([t, l]) => `<label><input type="radio" name="od-type" value="${t}" data-path="config.type" data-rerender${c.type === t ? " checked" : ""}><span>${l}</span></label>`).join("")}</div></div>
      <div class="grid2">${numField(E, "config.value", c.value, c.type === "percent" ? "Mức giảm" : "Số tiền giảm", { suffix: c.type === "percent" ? "%" : "đ" })}
      ${c.type === "percent" ? numField(E, "config.max_amount", c.max_amount, "Giảm tối đa", { suffix: "đ", optional: true }) : ""}</div>
      <p class="hint">Mức đơn tối thiểu đặt ở mục Điều kiện.</p>`;
    case "bundle_price": return `${c.slots.map((s, i) => `<fieldset class="fs"><legend>Món ${i + 1} trong combo</legend>
        <div class="spread">${numField(E, `config.slots.${i}.qty`, s.qty, "Số lượng", { small: true })}${c.slots.length > 2 ? `<button type="button" class="btn btn-ghost" data-action="slot-remove" data-i="${i}">${ICON.trash}Bỏ món này</button>` : ""}</div>
        ${groupField(E, `config.slots.${i}.group`, s.group, "Chọn từ")}</fieldset>`).join("")}
      ${c.slots.length < 5 ? `<div><button type="button" class="btn btn-outline" data-action="slot-add">${ICON.plus}Thêm món vào combo</button></div>` : ""}
      ${numField(E, "config.price", c.price, "Giá trọn combo", { suffix: "đ", small: true, hint: "Combo chỉ áp khi rẻ hơn tổng giá các món trong bộ." })}
      <label class="check"><input type="checkbox" data-path="config.repeat"${c.repeat ? " checked" : ""}><span>Lặp lại cho mỗi bộ</span></label>`;
  }
  return "";
}
function basicsHTML(d, E) {
  return `<div class="field"><label for="f-name">Tên hiện cho khách</label><input id="f-name" class="input" maxlength="60" data-path="name" value="${esc(d.name)}" placeholder="VD: Mua 2 tặng 1 trà sữa"${inv(E, "name")}>${errP(E, "name")}</div>
    <div class="field"><label for="f-desc">Mô tả ngắn <span class="opt">(tuỳ chọn)</span></label><input id="f-desc" class="input" maxlength="120" data-path="description" value="${esc(d.description)}" placeholder="VD: Ly rẻ nhất được tặng">
    <p class="hint">Khách thấy tên và mô tả này trong giỏ hàng.</p></div>`;
}
function conditionsHTML(d, E) {
  return `<div class="grid2">${numField(E, "conditions.min_subtotal", d.conditions.min_subtotal, "Đơn tối thiểu", { suffix: "đ", optional: true })}
    ${numField(E, "conditions.min_items", d.conditions.min_items, "Số món tối thiểu", { optional: true })}</div>`;
}
function limitsHTML(d, E) {
  return `<div class="grid2">${numField(E, "limits.total", d.limits.total, "Tổng số lượt", { optional: true })}
    ${numField(E, "limits.daily", d.limits.daily, "Số lượt mỗi ngày", { optional: true })}</div><p class="hint">Để trống là không giới hạn. Lượt của đơn bị huỷ hoặc từ chối được trả lại.</p>`;
}
function timeHTML(d, E) {
  const s = d.schedule;
  return `<div class="grid2"><div class="field"><label for="f-start">Bắt đầu</label><input id="f-start" type="datetime-local" class="input" data-path="starts_at" value="${d.starts_at || ""}"></div>
    <div class="field"><label for="f-end">Kết thúc <span class="opt">(tuỳ chọn)</span></label><input id="f-end" type="datetime-local" class="input" data-path="ends_at" value="${d.ends_at || ""}"${inv(E, "ends_at")}>${errP(E, "ends_at")}</div></div>
    <div class="field" role="group" aria-label="Khung giờ"><span class="lbl">Khung giờ</span><div class="seg">
      <label><input type="radio" name="sch" value="all" data-action="sched-off"${s ? "" : " checked"}><span>Cả ngày</span></label>
      <label><input type="radio" name="sch" value="win" data-action="sched-on"${s ? " checked" : ""}><span>Chỉ trong khung giờ</span></label></div></div>
    ${s ? `<div class="field" role="group" aria-label="Ngày trong tuần"><span class="lbl">Ngày trong tuần</span><div class="chips">${DAYS.map((t, i) => `<label class="chk"><input type="checkbox" data-array="schedule.days" data-num value="${i + 1}"${s.days.includes(i + 1) ? " checked" : ""}><span>${t}</span></label>`).join("")}</div>${errP(E, "schedule.days")}</div>
      <div class="stack">${s.ranges.map((r, i) => `<div><div class="range-row"><label class="sr-only" for="r${i}a">Từ</label><input id="r${i}a" type="time" class="input" data-path="schedule.ranges.${i}.0" value="${r[0]}"><span>–</span><label class="sr-only" for="r${i}b">Đến</label><input id="r${i}b" type="time" class="input" data-path="schedule.ranges.${i}.1" value="${r[1]}"${inv(E, `schedule.ranges.${i}`)}>
        ${s.ranges.length > 1 ? `<button type="button" class="icon-btn" aria-label="Bỏ khung giờ ${i + 1}" data-action="range-remove" data-i="${i}">${ICON.x}</button>` : ""}</div>${errP(E, `schedule.ranges.${i}`)}</div>`).join("")}
        <div><button type="button" class="btn btn-ghost" data-action="range-add">${ICON.plus}Thêm khung giờ</button></div></div>
      <p class="hint">Danh sách của bạn vẫn hiện "Đang chạy" ngoài khung giờ; khách chỉ thấy ưu đãi trong khung giờ.</p>` : ""}`;
}
function partnersHTML(d, E) {
  return `<div class="chips">${PARTNERS.map((p) => `<label class="chk"><input type="checkbox" data-array="partner_ids" value="${p.id}"${d.partner_ids.includes(p.id) ? " checked" : ""}><span>${p.name}</span></label>`).join("")}</div>${errP(E, "partner_ids")}`;
}
/* Ràng dữ liệu form: gắn một lần vào root; onChange(rerender) do bản gọi quyết định cách vẽ lại. */
function bindForm(root, getDraft, onChange) {
  const handle = (ev) => {
    const t = ev.target, d = getDraft();
    if (!d) return;
    if (t.dataset.path !== undefined) {
      const p = t.dataset.path;
      let v = t.type === "checkbox" ? t.checked : t.value;
      if (t.dataset.num !== undefined) { const digits = String(v).replace(/[^\d]/g, ""); v = digits === "" ? null : Number(digits); }
      if (t.type === "datetime-local" && v === "") v = null;
      if (p === "config.get.same_as_buy" && v) d.config.get.group = clone(d.config.buy.group);
      if (p.endsWith("adjustment.type")) setPath(d, p.replace(".type", ".value"), v === "percent" ? 20 : null);
      if (p === "config.type") d.config.max_amount = null;
      setPath(d, p, v);
      onChange(t.dataset.rerender !== undefined && ev.type === "change");
    } else if (t.dataset.groupMode && ev.type === "change") {
      setPath(d, t.dataset.groupMode, t.value === "all" ? { all: true } : t.value === "products" ? { product_ids: [] } : { category_ids: [] });
      onChange(true);
    } else if (t.dataset.groupItem && ev.type === "change") {
      const g = getPath(d, t.dataset.groupItem), arr = g[t.dataset.key];
      g[t.dataset.key] = t.checked ? [...arr, t.value] : arr.filter((x) => x !== t.value);
      onChange(false);
    } else if (t.dataset.array && ev.type === "change") {
      const v = t.dataset.num !== undefined ? Number(t.value) : t.value;
      const arr = getPath(d, t.dataset.array);
      setPath(d, t.dataset.array, t.checked ? [...arr, v].sort() : arr.filter((x) => x !== v));
      onChange(false);
    } else if (t.dataset.action === "sched-on" && ev.type === "change") { d.schedule = { days: [1, 2, 3, 4, 5], ranges: [["10:30", "14:00"]] }; onChange(true); }
    else if (t.dataset.action === "sched-off" && ev.type === "change") { d.schedule = null; onChange(true); }
  };
  root.addEventListener("input", handle);
  root.addEventListener("change", handle);
  root.addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-action]"); const d = getDraft();
    if (!b || !d) return;
    const i = Number(b.dataset.i);
    if (b.dataset.action === "slot-add") d.config.slots.push({ group: { category_ids: [] }, qty: 1 });
    else if (b.dataset.action === "slot-remove") d.config.slots.splice(i, 1);
    else if (b.dataset.action === "range-add") d.schedule.ranges.push(["17:00", "21:00"]);
    else if (b.dataset.action === "range-remove") d.schedule.ranges.splice(i, 1);
    else return;
    onChange(true);
  });
}
/* Vẽ lại một vùng form mà vẫn giữ ô đang focus. */
function rerenderKeepFocus(el, html) {
  const a = document.activeElement, id = a && el.contains(a) ? a.id || null : null;
  const sel = a && el.contains(a) && !id ? (a.name ? `[name="${a.name}"][value="${a.value}"]` : a.dataset.path ? `[data-path="${a.dataset.path}"]` : null) : null;
  el.innerHTML = html;
  const n = id ? el.querySelector("#" + CSS.escape(id)) : sel ? el.querySelector(sel) : null;
  if (n) n.focus();
}
/* Cập nhật thông báo lỗi tại chỗ, không vẽ lại form. */
function refreshErrors(root, E) {
  root.querySelectorAll(".err[data-err]").forEach((p) => { p.textContent = E[p.dataset.err] || ""; });
  root.querySelectorAll("[data-path]").forEach((i) => { const m = E[i.dataset.path]; if (m) { i.setAttribute("aria-invalid", "true"); i.setAttribute("aria-describedby", errId(i.dataset.path)); } else i.removeAttribute("aria-invalid"); });
}
function focusFirstError(root) { const n = root.querySelector('[aria-invalid="true"]') || root.querySelector(".err:not(:empty)"); if (n) { n.scrollIntoView({ block: "center", behavior: "smooth" }); if (n.focus) n.focus({ preventScroll: true }); } }
function scheduleText(c) {
  const parts = [];
  if (c.starts_at > "2026-12-11T23:59" || c.ends_at) parts.push(`${c.starts_at ? dmy(c.starts_at) : "…"}${c.ends_at ? " – " + dmy(c.ends_at) : " trở đi"}`);
  if (c.schedule) parts.push(`${daysText(c.schedule.days)} ${c.schedule.ranges.map((r) => r.join("–")).join(", ")}`);
  return parts.join(" · ") || "Mọi lúc";
}
const dmy = (iso) => { const [y, m, d] = iso.slice(0, 10).split("-"); return `${d}/${m}`; };
function daysText(days) {
  if (days.length === 7) return "Mỗi ngày";
  const s = [...days].sort(), contiguous = s.every((v, i) => i === 0 || v === s[i - 1] + 1);
  return contiguous && s.length > 2 ? `${DAYS[s[0] - 1]}–${DAYS[s.at(-1) - 1]}` : s.map((x) => DAYS[x - 1]).join(", ");
}
const usageText = (c) => `Đã dùng ${c.usage.total} · hôm nay ${c.usage.today}`;
const partnersText = (c) => (c.partner_ids.length === PARTNERS.length ? "Mọi quán" : c.partner_ids.map((id) => PARTNER_NAME[id]).join(", "));

/* ---------- Thông báo nhanh ---------- */
function toast(msg) {
  let host = document.querySelector(".toast-host");
  if (!host) { host = document.createElement("div"); host.className = "toast-host"; host.setAttribute("role", "status"); document.body.append(host); }
  const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; host.append(t);
  setTimeout(() => t.remove(), 4000);
}
/* Dialog xác nhận xoá (không dùng window.confirm). */
function confirmDelete(c, onYes) {
  const back = document.activeElement;
  const o = document.createElement("div"); o.className = "overlay";
  o.innerHTML = `<div class="dialog sm" role="alertdialog" aria-modal="true" aria-labelledby="del-t" aria-describedby="del-d">
    <div class="dlg-body"><h2 id="del-t">Xoá ưu đãi "${esc(c.name)}"?</h2><p id="del-d" class="muted">Khách sẽ không thấy ưu đãi này nữa. Đơn đã đặt vẫn giữ dòng giảm.</p></div>
    <div class="dlg-foot"><button class="btn btn-outline" data-no>Giữ lại</button><button class="btn btn-danger" data-yes>Xoá ưu đãi</button></div></div>`;
  const close = () => { o.remove(); back?.focus(); };
  o.addEventListener("click", (e) => { if (e.target === o || e.target.closest("[data-no]")) close(); if (e.target.closest("[data-yes]")) { close(); onYes(); } });
  o.addEventListener("keydown", (e) => { if (e.key === "Escape") close(); });
  document.body.append(o); o.querySelector("[data-no]").focus();
}

/* ---------- Thanh điều khiển mockup ---------- */
function mountMockBar(variant) {
  const bar = document.querySelector(".mock-bar");
  bar.innerHTML = `<b>MOCKUP · Bản ${variant}</b>
    <span class="grp"><a href="index.html">So sánh</a><a href="campaigns-a-list-dialog.html"${variant === "A" ? ' aria-current="page"' : ""}>Bản A</a><a href="campaigns-b-guided-cards.html"${variant === "B" ? ' aria-current="page"' : ""}>Bản B</a></span>
    <span class="grp" role="group" aria-label="Hiển thị">${[["both", "Song song"], ["seller", "Người bán"], ["buyer", "Khách"]].map(([v, l]) => `<button class="tog" data-view="${v}">${l}</button>`).join("")}</span>
    <label>Giờ giả lập <select id="mock-clock">${CLOCKS.map((c) => `<option value="${c.id}">${c.label}</option>`).join("")}</select></label>
    <label><input type="checkbox" id="mock-fail"> Báo giá lỗi</label>
    <button class="tog" id="mock-409" title="Lần đặt kế tiếp có ưu đãi sẽ nhận 409">Ưu đãi vừa hết lượt (409)</button>`;
  const setView = (v) => { document.body.dataset.view = v; bar.querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === v))); };
  setView(matchMedia("(max-width: 1099px)").matches ? "seller" : "both");
  bar.addEventListener("click", (e) => { const b = e.target.closest("[data-view]"); if (b) setView(b.dataset.view); });
  bar.querySelector("#mock-clock").addEventListener("change", (e) => { Store.clock = e.target.value; Store.emit(); toast(`Giờ giả lập: ${clockNow().label}`); });
  bar.querySelector("#mock-fail").addEventListener("change", (e) => { Store.quoteFails = e.target.checked; Store.emit(); });
  bar.querySelector("#mock-409").addEventListener("click", () => { Store.failNext = true; toast("Lần đặt kế tiếp có ưu đãi sẽ nhận 409 hết lượt"); });
}

/* ---------- Giỏ của khách: trạng thái báo giá, chọn ưu đãi, đặt đơn ---------- */
/* opts: menuOffersHTML(campaigns, b), cartOffersHTML(ctx, b), lineHTML(line, i, ctx, b) tuỳ chọn, barExtraHTML(ctx, b) tuỳ chọn, onAction(act, el, b) tuỳ chọn. */
function createBuyer(screen, opts) {
  const b = { lines: [], selected: null, sheet: false, view: "menu", order: null, submitErr: "", submitting: false, qs: { status: "idle" }, note: "", ui: {} };
  let timer = null, seq = 0;
  // Giỏ nằm ở lớp riêng phủ lên khung điện thoại, không cuộn theo menu.
  const layer = document.createElement("div"); layer.className = "sheet-layer"; screen.after(layer);
  const host = screen.parentElement;
  const camps = () => menuCampaigns();
  const keyOf = () => JSON.stringify(b.lines) + "|" + camps().map((c) => c.id).join(",");
  const subtotal = () => b.lines.reduce((a, l) => a + P[l.pid].price * l.qty, 0);
  const fresh = () => b.qs.status === "ready" && b.qs.key === keyOf();
  b.subtotal = subtotal;
  b.rows = () => {
    if (fresh()) return b.qs.quote.offers.map((o) => ({ ...o, state: o.eligible ? "eligible" : "ineligible" }));
    return camps().map((c) => ({ ...c, state: "pending" }));
  };
  b.checkout = () => {
    const sub = subtotal();
    if (!b.selected) return { kind: "plain", total: sub };
    if (!fresh()) return { kind: "waiting" };
    const o = b.qs.quote.offers.find((x) => x.id === b.selected);
    return { kind: "campaign", total: o.total, discount: o.discount, campaign_id: o.id, name: o.name, expected_total: o.total, lines: o.lines };
  };
  function requestQuote() {
    clearTimeout(timer);
    if (!b.lines.length || !camps().length) { b.qs = { status: "idle" }; return; }
    const key = keyOf(), my = ++seq;
    b.qs = { status: "loading", key };
    timer = setTimeout(() => { // debounce 300 ms + độ trễ mạng giả lập
      if (my !== seq) return;
      if (Store.quoteFails) { b.qs = { status: "error", key }; b.selected = null; }
      else { b.qs = { status: "ready", key, quote: quote(b.lines, camps()) }; reconcile(); }
      render();
    }, 300 + 250);
  }
  function reconcile() {
    if (!b.selected) return;
    const r = b.rows().find((x) => x.id === b.selected);
    if (!r || r.state === "ineligible") b.selected = null;
  }
  b.setLines = (fn) => { fn(b.lines); b.lines = b.lines.filter((l) => l.qty > 0); b.submitErr = ""; requestQuote(); render(); };
  b.select = (id) => { const r = b.rows().find((x) => x.id === id); if (!r || r.state === "ineligible") return; b.selected = b.selected === id ? null : id; render(); };
  b.render = () => render();
  const qtyOf = (pid) => b.lines.filter((l) => l.pid === pid).reduce((a, l) => a + l.qty, 0);
  const count = () => b.lines.reduce((a, l) => a + l.qty, 0);

  function menuHTML() {
    return `<header class="c-head"><p class="xs muted">Gọi nước · ${BUYER_TABLE}</p><p class="shop">${PARTNER_NAME[BUYER_PARTNER]}</p></header>
      ${opts.menuOffersHTML(camps(), b)}
      ${MENU_SECTIONS.map((s) => `<h2 class="c-sec-title">${s.title}</h2>${s.ids.map((id) => { const p = P[id], q = qtyOf(id); return `<div class="prod"><div class="thumb" aria-hidden="true">${p.name[0]}</div>
        <div class="info"><p class="name">${p.name}</p><p class="num muted">${fmt(p.price)}</p></div>
        ${q ? `<div class="stepper"><button class="icon-btn" data-act="dec" data-pid="${id}" aria-label="Bớt ${p.name}">${ICON.minusI}</button><output aria-live="polite">${q}</output><button class="icon-btn" data-act="inc" data-pid="${id}" aria-label="Thêm ${p.name}">${ICON.plus}</button></div>`
          : `<button class="add-btn" data-act="inc" data-pid="${id}" aria-label="Thêm ${p.name}">${ICON.plus}</button>`}</div>`; }).join("")}`).join("")}
      <div style="height:16px"></div>
      ${count() ? `<div class="cart-bar">${opts.barExtraHTML ? opts.barExtraHTML(ctx(), b) : ""}<button data-act="open-cart"><span class="row"><span class="count">${count()}</span>Xem giỏ hàng</span><span class="num">${barTotal()}</span></button></div>` : ""}`;
  }
  const barTotal = () => { const co = b.checkout(); return co.kind === "waiting" ? fmt(subtotal()) : fmt(co.total); };
  const ctx = () => ({ rows: b.rows(), selected: b.selected, qs: b.qs, fresh: fresh(), co: b.checkout(), sub: subtotal() });

  function sheetHTML() {
    const c = ctx(), co = c.co;
    const lineDisc = co.kind === "campaign" ? Object.fromEntries(co.lines.map((l) => [l.index, l.discount])) : {};
    const lines = b.lines.map((l, i) => { const p = P[l.pid]; const amount = p.price * l.qty; const d = lineDisc[i] || 0;
      return opts.lineHTML ? opts.lineHTML({ l, i, p, amount, d }, c, b) : `<div class="line"><div class="spread"><p style="font-weight:600">${p.name}</p><span class="num">${fmt(amount)}</span></div>
        <div class="spread"><span class="muted small num">${fmt(p.price)} / món</span><div class="stepper"><button class="icon-btn" data-act="dec" data-pid="${l.pid}" aria-label="Bớt ${p.name}">${ICON.minusI}</button><output>${l.qty}</output><button class="icon-btn" data-act="inc" data-pid="${l.pid}" aria-label="Thêm ${p.name}">${ICON.plus}</button></div></div></div>`; }).join("");
    const money = co.kind === "campaign"
      ? `<div class="money-row"><span>Tạm tính</span><span class="num">${fmt(c.sub)}</span></div><div class="money-row"><span>Ưu đãi ${esc(co.name)}</span><span class="save">${minus(co.discount)}</span></div><div class="money-row total"><span>Tổng</span><span class="num">${fmt(co.total)}</span></div>`
      : `<div class="money-row total"><span>Tổng</span><span class="num">${co.kind === "waiting" ? '<span class="muted" style="font-weight:500">Đang tính…</span>' : fmt(co.total)}</span></div>`;
    const btnLabel = b.submitting ? '<span class="spin" aria-hidden="true"></span>Đang gửi…' : co.kind === "waiting" ? "Đang tính ưu đãi…" : `Đặt đơn · ${fmt(co.total)}`;
    return `<div class="sheet-wrap${b.ui.enter ? " enter" : ""}" data-act="close-cart-bg"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="cart-t">
      <div class="sheet-head"><h2 id="cart-t">Giỏ hàng · ${count()} món</h2><button class="icon-btn" data-act="close-cart" aria-label="Đóng giỏ">${ICON.x}</button></div>
      <div class="sheet-body">${b.lines.length ? `<div class="lines">${lines}</div>` : `<p class="muted">Giỏ đang trống. Chọn món ở menu nhé.</p>`}
        ${b.lines.length ? opts.cartOffersHTML(c, b) : ""}
        <div class="field"><label for="note">Ghi chú <span class="opt">(tuỳ chọn)</span></label><input id="note" class="input" maxlength="140" placeholder="VD: ít đá, không hành" value="${esc(b.note)}" data-act-input="note"></div></div>
      <div class="sheet-foot">${b.submitErr ? `<p class="alert" role="alert">${esc(b.submitErr)}</p>` : ""}${money}
        <button class="btn btn-cta btn-block" data-act="place"${co.kind === "waiting" || b.submitting || !b.lines.length ? " disabled" : ""}>${btnLabel}</button></div></div></div>`;
  }

  function orderHTML() {
    const o = b.order;
    return `<header class="c-head"><button class="btn btn-ghost" data-act="back" style="margin-left:-12px">${ICON.back}Menu</button>
      <p class="shop" style="margin-top:4px">Đơn ${o.code} đã gửi</p><p class="muted small">${BUYER_TABLE} · ${PARTNER_NAME[o.partner]} · Chờ quán xác nhận</p></header>
      <div class="sheet-body" style="padding-top:16px">${orderLinesHTML(o, opts.strikeLines)}
      <section class="card" style="padding:16px;display:grid;gap:12px;justify-items:center;text-align:center"><h2>Chuyển khoản ${fmt(o.total)}</h2><div class="qr" role="img" aria-label="Mã VietQR minh hoạ"></div><p class="muted small">Mã VietQR minh hoạ. Số tiền là tổng sau ưu đãi.</p></section>
      <button class="btn btn-outline btn-block" data-act="back">Gọi thêm món</button></div>`;
  }

  function render() {
    const scroll = layer.querySelector(".sheet-body")?.scrollTop;
    const ae = document.activeElement, box = ae && layer.contains(ae) ? "layer" : ae && screen.contains(ae) ? "screen" : null;
    const focusSel = box && ae.dataset.act ? `[data-act="${ae.dataset.act}"]` + (ae.dataset.pid ? `[data-pid="${ae.dataset.pid}"]` : ae.dataset.id ? `[data-id="${ae.dataset.id}"]` : "") : box && ae.id ? "#" + ae.id : null;
    const top = screen.scrollTop;
    screen.innerHTML = b.view === "order" ? orderHTML() : menuHTML();
    layer.innerHTML = b.view !== "order" && b.sheet ? sheetHTML() : "";
    screen.inert = !!layer.innerHTML;
    b.ui.enter = false;
    screen.scrollTop = top;
    if (scroll != null && layer.querySelector(".sheet-body")) layer.querySelector(".sheet-body").scrollTop = scroll;
    if (focusSel) (box === "layer" ? layer : screen).querySelector(focusSel)?.focus({ preventScroll: true });
  }
  b.place = () => {
    const co = b.checkout();
    if (co.kind === "waiting" || !b.lines.length) return;
    b.submitting = true; render();
    setTimeout(() => {
      b.submitting = false;
      const res = placeOrder(b.lines, co.kind === "campaign" ? co : null, b.note);
      if (res.error) {
        b.submitErr = res.error.hint || "Ưu đãi không còn áp dụng, vui lòng xem lại giỏ hàng";
        if (res.error.reason !== "total_changed") b.selected = null;
        requestQuote(); render(); return;
      }
      b.order = res.order; b.view = "order"; b.sheet = false; b.lines = []; b.selected = null; b.note = ""; b.submitErr = ""; b.qs = { status: "idle" };
      screen.scrollTop = 0; render();
    }, 450);
  };
  host.addEventListener("click", (e) => {
    if (e.target.dataset.act === "close-cart-bg") { b.sheet = false; render(); return; }
    const el = e.target.closest("[data-act]"); if (!el || el.dataset.act === "close-cart-bg") return;
    const a = el.dataset.act, pid = el.dataset.pid;
    if (a === "inc") b.setLines((ls) => { const l = ls.find((x) => x.pid === pid); if (l) l.qty++; else ls.push({ pid, qty: 1 }); });
    else if (a === "dec") b.setLines((ls) => { const l = ls.find((x) => x.pid === pid); if (l) l.qty--; });
    else if (a === "open-cart") { b.sheet = true; b.ui.enter = true; render(); layer.querySelector("[data-act=close-cart]")?.focus(); }
    else if (a === "close-cart") { b.sheet = false; render(); screen.querySelector("[data-act=open-cart]")?.focus(); }
    else if (a === "select") b.select(el.dataset.id);
    else if (a === "place") b.place();
    else if (a === "back") { b.view = "menu"; render(); }
    else opts.onAction?.(a, el, b);
  });
  host.addEventListener("input", (e) => { if (e.target.dataset.actInput === "note") b.note = e.target.value; });
  host.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && b.sheet) { b.sheet = false; render(); screen.querySelector("[data-act=open-cart]")?.focus(); }
    const r = e.target.closest('[role="radio"]');
    if (r && (e.key === " " || e.key === "Enter")) { e.preventDefault(); b.select(r.dataset.id); }
  });
  // menu.updated: danh sách ưu đãi đổi thì báo giá lại; ưu đãi đã chọn biến mất thì bỏ chọn.
  Store.on(() => { requestQuote(); if (b.selected && !camps().some((c) => c.id === b.selected)) b.selected = null; render(); });
  render();
  return b;
}
/* Đặt đơn: server tính lại; lệch thì trả 409 CAMPAIGN_UNAVAILABLE. */
function placeOrder(lines, co, note) {
  const q = quote(lines, menuCampaigns());
  let pick = null;
  if (co) {
    const o = q.offers.find((x) => x.id === co.campaign_id);
    const c = Store.campaigns.find((x) => x.id === co.campaign_id);
    if (Store.failNext && c) { // giả lập: lượt cuối vừa bị đơn khác lấy
      Store.failNext = false;
      if (c.limits.daily == null) c.limits.daily = c.usage.today; else c.usage.today = c.limits.daily;
      Store.emit(); return { error: { reason: "limit_reached", hint: `"${c.name}" vừa hết lượt hôm nay. Đơn chưa được gửi; bạn có thể đặt không kèm ưu đãi.` } }; }
    if (!o) return { error: { reason: "not_running", hint: "Ưu đãi không còn áp dụng, vui lòng xem lại giỏ hàng" } };
    if (!o.eligible) return { error: { reason: o.reason, hint: o.hint } };
    if (o.total !== co.expected_total) return { error: { reason: "total_changed", hint: "Tổng tiền vừa thay đổi, vui lòng kiểm tra lại" } };
    pick = o; c.usage.total++; c.usage.today++;
  }
  const disc = pick ? Object.fromEntries(pick.lines.map((l) => [l.index, l.discount])) : {};
  const order = {
    id: uid(), code: "#" + (4816 + Store.orders.length), table: BUYER_TABLE, partner: BUYER_PARTNER, time: clockNow().hm, status: "Mới", note,
    lines: lines.map((l, i) => ({ name: P[l.pid].name, qty: l.qty, amount: P[l.pid].price * l.qty, discount: disc[i] || 0 })),
    subtotal: q.subtotal, discount_total: pick ? pick.discount : 0, campaign_name: pick ? pick.name : null, total: pick ? pick.total : q.subtotal,
  };
  Store.orders.unshift(order); Store.emit();
  return { order };
}
function orderLinesHTML(o, strike) {
  return `<div class="lines">${o.lines.map((l) => `<div class="line"><div class="spread"><span><b>${l.qty}×</b> ${esc(l.name)}</span>
      <span class="num" style="text-align:right">${l.discount && strike ? `<span class="strike">${fmt(l.amount)}</span> ${fmt(l.amount - l.discount)}` : fmt(l.amount)}${l.discount && !strike ? `<br><span class="save small">${minus(l.discount)}</span>` : ""}</span></div></div>`).join("")}
    <div class="line">${o.discount_total ? `<div class="money-row"><span>Tạm tính</span><span class="num">${fmt(o.subtotal)}</span></div>
      <div class="money-row"><span>Ưu đãi ${esc(o.campaign_name)}</span><span class="save">${minus(o.discount_total)}</span></div>` : ""}
      <div class="money-row total"><span>Tổng</span><span class="num">${fmt(o.total)}</span></div></div></div>`;
}
/* Thẻ đơn phía người bán: tổng là số khách trả, nhãn nhỏ Ưu đãi −X cạnh tổng. */
function sellerOrdersHTML() {
  if (!Store.orders.length) return `<div class="card" style="padding:32px;text-align:center"><p>Chưa có đơn nào.</p></div>`;
  return `<div class="stack">${Store.orders.map((o) => `<article class="card" style="padding:16px;display:grid;gap:8px">
    <div class="spread"><div><h3>${o.code} · ${o.table}</h3><p class="muted small">${PARTNER_NAME[o.partner]} · ${o.time} · ${o.status}</p></div>
      <div style="text-align:right"><p class="num" style="font-weight:700;font-size:var(--t-md)">${fmt(o.total)}</p>${o.discount_total ? `<span class="tag save-tag">Ưu đãi ${minus(o.discount_total)}</span>` : ""}</div></div>
    <p class="small">${o.lines.map((l) => `${l.qty}× ${esc(l.name)}`).join(", ")}</p>
    ${o.campaign_name ? `<p class="small muted">Ưu đãi ${esc(o.campaign_name)}: ${minus(o.discount_total)} · Tạm tính ${fmt(o.subtotal)}</p>` : ""}</article>`).join("")}</div>`;
}
