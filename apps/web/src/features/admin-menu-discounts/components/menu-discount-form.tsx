import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Trash2 } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { getMenu, menuKey } from "@/features/admin-menus/api";
import type { Partner } from "@/features/admin-partners/api";
import { FieldError, FormField } from "@/features/admin-products/form-field";
import type { Product } from "@/features/admin-products/api";
import { errorMessage, isApiError } from "@/shared/api/errors";
import { formatDiscount, formatVND } from "@/shared/lib/money";
import { badgeText } from "@/shared/lib/product-badge";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { OptionChoice } from "@/shared/ui/option-choice";
import { useDeleteMenuDiscount, useSaveMenuDiscount, type MenuDiscount } from "../api";
import {
  draftFrom,
  labelText,
  mapServerErrors,
  NAME_MAX,
  newDraft,
  parsePercent,
  PERCENT_CHIPS,
  toInput,
  validateDraft,
  type Draft,
  type Errors,
} from "../draft";
import { soldPrice } from "../sold-price";

// DATE_MAX: chặn năm quá 4 chữ số trên ô datetime-local (trình duyệt cho gõ tới 6 chữ số).
const DATE_MAX = "9999-12-31T23:59";
const PREVIEW_ROWS = 3;
const LIST_PATH = "/seller/campaigns";

type PercentChoice = `${(typeof PERCENT_CHIPS)[number]}` | "other";
const PERCENT_OPTIONS = Object.fromEntries([
  ...PERCENT_CHIPS.map((p) => [String(p), `${p}%`]),
  ["other", "Khác"],
]) as Record<PercentChoice, string>;

interface Props {
  initial: MenuDiscount | null; // null = tạo mới
  partners: Partner[];
  products: Product[];
}

function Section({ id, title, sub, children }: { id: string; title: string; sub?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id} className="grid gap-4 rounded-lg border bg-background p-5">
      <div>
        <h2 id={id} className="font-semibold">
          {title}
        </h2>
        {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
      </div>
      {children}
    </section>
  );
}

// Đưa focus tới ô lỗi đầu tiên; nhóm không nhận focus (chọn quán) thì cuộn tới thông báo lỗi.
function focusFirstError(root: HTMLElement | null) {
  requestAnimationFrame(() => {
    const input = root?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (input) return input.focus();
    root?.querySelector<HTMLElement>('[role="alert"]')?.scrollIntoView?.({ block: "center" });
  });
}

interface PreviewRow {
  key: string;
  name: string;
  badge: string;
  list: number;
}

// previewRows: 3 món đầu của menu, mỗi món lấy loại đầu tiên; giá riêng của menu đè giá ở Bảng giá như API.
function previewRows(items: { product_id: string; cold_price: number | null; hot_price: number | null; price: number | null }[], products: Product[]) {
  const byId = new Map(products.map((p) => [p.id, p]));
  const rows: PreviewRow[] = [];
  for (const item of items) {
    const p = byId.get(item.product_id);
    const v = p?.variants[0];
    if (!p || !v) continue;
    const override = v.temperature === "cold" ? item.cold_price : v.temperature === "hot" ? item.hot_price : item.price;
    rows.push({ key: `${p.id}-${v.temperature}`, name: p.name, badge: badgeText(v.temperature, v.volume_ml), list: override ?? v.price });
    if (rows.length === PREVIEW_ROWS) break;
  }
  return rows;
}

// MenuDiscountForm: tạo/sửa một đợt giảm toàn menu.
export function MenuDiscountForm({ initial, partners, products }: Props) {
  const isNew = initial === null;
  const navigate = useNavigate();
  const root = useRef<HTMLDivElement>(null);
  const percentInput = useRef<HTMLInputElement>(null);
  const [base] = useState<Draft>(() => (initial ? draftFrom(initial) : newDraft()));
  const [draft, setDraft] = useState<Draft>(base);
  const [tried, setTried] = useState(false);
  const [serverErrors, setServerErrors] = useState<Errors>({});
  const [top, setTop] = useState<string[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const save = useSaveMenuDiscount(initial?.id ?? null);
  const remove = useDeleteMenuDiscount();

  const errors: Errors = { ...(tried ? validateDraft(draft) : {}), ...serverErrors };
  const dirty = JSON.stringify(draft) !== JSON.stringify(base);
  const percent = parsePercent(draft.percent);

  // Bảng xem trước theo menu của quán chọn đầu tiên (chưa chọn thì quán đầu danh sách).
  const previewPartner = partners.find((p) => draft.partner_ids.includes(p.id)) ?? partners[0];
  const menu = useQuery({
    queryKey: menuKey(previewPartner?.menu_id ?? ""),
    queryFn: ({ signal }) => getMenu(previewPartner!.menu_id, signal),
    enabled: !!previewPartner?.menu_id,
  });
  const rows = menu.data ? previewRows(menu.data.items, products) : [];

  const update = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setServerErrors({});
    setTop([]);
  };

  const undo = () => {
    setDraft(base);
    setTried(false);
    setServerErrors({});
    setTop([]);
  };

  const submit = () => {
    setTried(true);
    setServerErrors({});
    setTop([]);
    if (Object.keys(validateDraft(draft)).length > 0) return focusFirstError(root.current);
    save.mutate(toInput(draft), {
      onSuccess: (d) => {
        toast.success(isNew ? `Đã tạo "${d.name}"` : `Đã lưu "${d.name}"`);
        navigate(LIST_PATH);
      },
      onError: (err) => {
        if (isApiError(err) && err.status === 422 && Object.keys(err.fields).length > 0) {
          const m = mapServerErrors(err.fields);
          setServerErrors(m.fields);
          setTop([...(Object.keys(m.fields).length > 0 ? ["Chưa lưu được. Kiểm tra các ô được đánh dấu."] : []), ...m.top]);
          focusFirstError(root.current);
        } else setTop([errorMessage(err)]);
      },
    });
  };

  const doDelete = () => {
    if (!initial) return;
    remove.mutate(initial.id, {
      onSuccess: () => {
        toast.success(`Đã xoá "${initial.name}"`);
        navigate(LIST_PATH);
      },
    });
  };

  // Ngoài ô "Khác", percent luôn là một chip (draftFrom mở ô "Khác" khi mức đã lưu không phải chip).
  const choice = (draft.custom ? "other" : draft.percent) as PercentChoice;
  const allPartners = partners.length > 0 && partners.every((p) => draft.partner_ids.includes(p.id));
  const label = draft.name.trim() || "Tên đợt";

  return (
    <div ref={root} className="mx-auto max-w-5xl space-y-4 p-4 pb-0">
      <Button asChild variant="ghost" className="-ml-3 min-h-11">
        <Link to={LIST_PATH}>
          <ArrowLeft /> Ưu đãi
        </Link>
      </Button>
      <div>
        <h1 className="text-xl font-semibold">{isNew ? "Tạo đợt giảm toàn menu" : "Sửa đợt giảm toàn menu"}</h1>
        <p className="text-sm text-muted-foreground">Mọi món của các quán được chọn giảm cùng một mức trong khoảng thời gian này.</p>
      </div>

      <form
        noValidate
        className="grid gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {top.length > 0 && (
          <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">
            {top.map((t) => (
              <p key={t}>{t}</p>
            ))}
          </div>
        )}

        <Section id="md-name" title="Tên đợt" sub="Khách thấy tên này kèm mức giảm trên menu và trong giỏ.">
          <FormField id="menu-discount-name" label="Tên đợt" error={errors.name}>
            <Input
              id="menu-discount-name"
              className="h-11"
              maxLength={NAME_MAX}
              placeholder="VD: Khai trương"
              value={draft.name}
              aria-invalid={errors.name ? true : undefined}
              aria-describedby={errors.name ? "menu-discount-name-error" : "menu-discount-name-count"}
              onChange={(e) => update({ name: e.target.value })}
            />
          </FormField>
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="flex flex-wrap items-center gap-2">
              <span className="text-muted-foreground">Khách thấy:</span>
              <span className="rounded-md bg-success/10 px-2 py-1 font-semibold text-success">
                {percent === null ? `${label} −…%` : labelText(label, percent)}
              </span>
            </span>
            <span id="menu-discount-name-count" className="text-xs text-muted-foreground tabular-nums">
              {[...draft.name].length}/{NAME_MAX}
            </span>
          </div>
        </Section>

        <Section id="md-percent" title="Mức giảm" sub="Giá bán làm tròn lên bội số 500đ và không cao hơn giá gốc. Topping giữ nguyên giá.">
          <OptionChoice
            label="Giảm bao nhiêu phần trăm"
            value={choice}
            options={PERCENT_OPTIONS}
            onChange={(c) => {
              if (c === "other") {
                update({ custom: true });
                requestAnimationFrame(() => percentInput.current?.select());
              } else update({ custom: false, percent: c });
            }}
          />
          {draft.custom && (
            <FormField id="menu-discount-percent" label="Mức giảm khác (%)" hint="Nhập số từ 1 đến 99." error={errors.percent}>
              <Input
                ref={percentInput}
                id="menu-discount-percent"
                className="h-11 sm:w-40"
                inputMode="numeric"
                autoComplete="off"
                maxLength={2}
                value={draft.percent}
                aria-invalid={errors.percent ? true : undefined}
                aria-describedby={errors.percent ? "menu-discount-percent-error" : undefined}
                onChange={(e) => update({ percent: e.target.value.replace(/\D/g, "") })}
              />
            </FormField>
          )}
          {!draft.custom && <FieldError id="menu-discount-percent-error" message={errors.percent} />}
        </Section>

        <Section id="md-partners" title="Quán áp dụng">
          <fieldset className="space-y-2" aria-describedby={errors.partner_ids ? "menu-discount-partners-error" : undefined}>
            <legend className="sr-only">Quán áp dụng</legend>
            <Button
              type="button"
              variant="ghost"
              className="-ml-3 min-h-11"
              onClick={() => update({ partner_ids: allPartners ? [] : partners.map((p) => p.id) })}
            >
              {allPartners ? "Bỏ chọn tất cả" : "Chọn tất cả quán"}
            </Button>
            {partners.length === 0 ? (
              <p className="text-sm text-muted-foreground">Chưa có quán nào.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {partners.map((p) => {
                  const on = draft.partner_ids.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() =>
                        update({ partner_ids: on ? draft.partner_ids.filter((x) => x !== p.id) : [...draft.partner_ids, p.id] })
                      }
                      className={cn(
                        "inline-flex h-11 items-center gap-1 rounded-md border px-3 text-sm whitespace-nowrap transition-colors duration-(--duration-fast)",
                        on ? "border-primary bg-primary font-semibold text-primary-foreground" : "border-input bg-background",
                      )}
                    >
                      {on && <Check aria-hidden className="size-4 shrink-0" />}
                      {p.name}
                    </button>
                  );
                })}
              </div>
            )}
            <FieldError id="menu-discount-partners-error" message={errors.partner_ids} />
          </fieldset>
        </Section>

        <Section id="md-time" title="Thời gian" sub="Giờ Việt Nam. Đợt tự dừng lúc kết thúc.">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="menu-discount-start" label="Bắt đầu" error={errors.starts_at}>
              <Input
                id="menu-discount-start"
                type="datetime-local"
                className="h-11"
                max={DATE_MAX}
                value={draft.starts_at}
                aria-invalid={errors.starts_at ? true : undefined}
                aria-describedby={errors.starts_at ? "menu-discount-start-error" : undefined}
                onChange={(e) => update({ starts_at: e.target.value })}
              />
            </FormField>
            <FormField id="menu-discount-end" label="Kết thúc" error={errors.ends_at}>
              <Input
                id="menu-discount-end"
                type="datetime-local"
                className="h-11"
                max={DATE_MAX}
                value={draft.ends_at}
                aria-invalid={errors.ends_at ? true : undefined}
                aria-describedby={errors.ends_at ? "menu-discount-end-error" : undefined}
                onChange={(e) => update({ ends_at: e.target.value })}
              />
            </FormField>
          </div>
        </Section>

        <Section
          id="md-preview"
          title="Xem trước giá"
          sub={previewPartner ? `Ba món đầu trong menu của ${previewPartner.name}.` : undefined}
        >
          {menu.isPending && previewPartner ? (
            <p className="text-sm text-muted-foreground">Đang tải menu…</p>
          ) : menu.error ? (
            <p className="text-sm text-muted-foreground">Chưa tải được menu để xem trước. {errorMessage(menu.error)}</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-muted-foreground">Menu chưa có món nào để xem trước.</p>
          ) : (
            <div className="overflow-hidden rounded-md border">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-3 py-2 font-medium">
                      Món
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      Giá gốc
                    </th>
                    <th scope="col" className="px-3 py-2 text-right font-medium">
                      Giá bán
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => {
                    const sold = percent === null ? null : soldPrice(r.list, percent);
                    return (
                      <tr key={r.key} className="border-t">
                        <td className="px-3 py-2">
                          {r.name}
                          {r.badge && <span className="ml-1 text-xs text-muted-foreground">{r.badge}</span>}
                        </td>
                        <td className={cn("px-3 py-2 text-right tabular-nums", sold !== null && sold < r.list && "text-muted-foreground line-through")}>
                          {formatVND(r.list)}
                        </td>
                        <td className="px-3 py-2 text-right tabular-nums">
                          {sold === null ? (
                            <span className="text-muted-foreground">—</span>
                          ) : (
                            <span className="grid justify-items-end">
                              <span className="font-semibold">{formatVND(sold)}</span>
                              {sold < r.list && <span className="text-xs text-success">{formatDiscount(r.list - sold)}</span>}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        {!isNew && (
          <section aria-label="Xoá đợt giảm" className="rounded-lg border bg-background p-5">
            {confirmDelete ? (
              <div className="grid gap-3">
                <p className="font-semibold">Xoá đợt "{initial.name}"?</p>
                <p className="text-sm text-muted-foreground">
                  Khách thôi thấy giá giảm ngay. Đơn đã đặt vẫn giữ nguyên tiền giảm và tên đợt.
                </p>
                {remove.error && <FieldError message={errorMessage(remove.error)} />}
                <div className="flex flex-wrap gap-2">
                  <Button type="button" variant="outline" className="min-h-11" autoFocus disabled={remove.isPending} onClick={() => setConfirmDelete(false)}>
                    Giữ lại
                  </Button>
                  <Button type="button" variant="destructive" className="min-h-11" disabled={remove.isPending} onClick={doDelete}>
                    {remove.isPending ? "Đang xoá…" : "Xoá đợt"}
                  </Button>
                </div>
              </div>
            ) : (
              <Button
                type="button"
                variant="outline"
                className="min-h-11 text-destructive hover:text-destructive"
                onClick={() => {
                  remove.reset();
                  setConfirmDelete(true);
                }}
              >
                <Trash2 /> Xoá đợt giảm
              </Button>
            )}
          </section>
        )}

        <div className="sticky bottom-0 z-10 -mx-4 flex items-center justify-end gap-3 border-t bg-background/95 px-4 py-3">
          {tried && Object.keys(errors).length > 0 && <span className="mr-auto text-sm text-destructive">Còn ô cần sửa</span>}
          <Button type="button" variant="outline" className="min-h-11" disabled={!dirty || save.isPending} onClick={undo}>
            Hoàn tác
          </Button>
          <Button type="submit" variant="cta" disabled={save.isPending}>
            {save.isPending ? "Đang lưu…" : "Lưu"}
          </Button>
        </div>
      </form>
    </div>
  );
}
