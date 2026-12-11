import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import { toast } from "sonner";
import { OpenHoursEditor } from "@/features/admin-partners/components/open-hours-editor";
import { WEEKDAYS } from "@/features/admin-partners/open-hours";
import { FieldError, FormField } from "@/features/admin-products/form-field";
import { errorMessage, isApiError } from "@/shared/api/errors";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { OptionChoice } from "@/shared/ui/option-choice";
import { campaignsKey, createCampaign, updateCampaign, type Campaign } from "../api";
import {
  conditionsText,
  DATE_MAX,
  DESCRIPTION_MAX,
  draftFromCampaign,
  limitsText,
  mapServerErrors,
  NAME_MAX,
  newDraft,
  partnersText,
  scheduleText,
  toInput,
  validateDraft,
  type Draft,
} from "../draft";
import { kindForm, type KindForm } from "../kinds/registry";
import type { Catalog, Errors } from "../rule-text";
import { ConditionsField } from "./conditions-field";
import { LimitsField } from "./limits-field";

interface Props {
  initial: Campaign | null; // null = tạo mới
  kinds: KindForm[]; // loại có ở cả server và web
  catalog: Catalog;
  partners: { id: string; name: string }[];
}

function Step({ n, title, sub, children }: { n: number; title: string; sub?: string; children: ReactNode }) {
  return (
    <section aria-labelledby={`step-${n}`} className="grid grid-cols-[32px_minmax(0,1fr)] gap-3 rounded-xl border bg-background p-5">
      <span aria-hidden className="grid size-7 place-items-center rounded-full bg-primary text-sm font-bold text-primary-foreground">
        {n}
      </span>
      <div className="grid min-w-0 gap-4">
        <div>
          <h2 id={`step-${n}`} className="font-semibold">
            {title}
          </h2>
          {sub && <p className="text-sm text-muted-foreground">{sub}</p>}
        </div>
        {children}
      </div>
    </section>
  );
}

// Đưa focus tới ô lỗi đầu tiên; ô không nhận focus (nhóm tick) thì cuộn tới thông báo lỗi.
function focusFirstError(root: HTMLElement | null) {
  requestAnimationFrame(() => {
    const input = root?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (input) return input.focus();
    root?.querySelector<HTMLElement>('[role="alert"]')?.scrollIntoView?.({ block: "center" });
  });
}

// CampaignForm: trang tạo/sửa ưu đãi theo bước. Tạo mới thì chọn kiểu trước; sửa thì không đổi kiểu được.
export function CampaignForm({ initial, kinds, catalog, partners }: Props) {
  const isNew = initial === null;
  const qc = useQueryClient();
  const navigate = useNavigate();
  const root = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Draft>(() => (initial ? draftFromCampaign(initial) : newDraft()));
  const [tried, setTried] = useState(false);
  const [serverErrors, setServerErrors] = useState<Errors>({});
  const [top, setTop] = useState<string[]>([]);

  const errors: Errors = { ...(tried ? validateDraft(draft) : {}), ...serverErrors };
  const k = kindForm(draft.kind);

  const update = (patch: Partial<Draft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setServerErrors({});
    setTop([]);
  };

  const save = useMutation({
    mutationFn: (d: Draft) => (initial ? updateCampaign(initial.id, toInput(d)) : createCampaign(toInput(d))),
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: campaignsKey });
      toast.success(isNew ? `Đã tạo "${c.name}"` : `Đã lưu "${c.name}"`);
      navigate("/seller/campaigns");
    },
    onError: (err, d) => {
      if (isApiError(err) && err.status === 422 && Object.keys(err.fields).length > 0) {
        const m = mapServerErrors(err.fields, d);
        setServerErrors(m.fields);
        setTop([...(Object.keys(m.fields).length > 0 ? ["Chưa lưu được. Kiểm tra các ô được đánh dấu."] : []), ...m.top]);
        focusFirstError(root.current);
      } else setTop([errorMessage(err)]);
    },
  });

  const submit = () => {
    setTried(true);
    setServerErrors({});
    setTop([]);
    if (Object.keys(validateDraft(draft)).length > 0) return focusFirstError(root.current);
    save.mutate(draft);
  };

  const head = (
    <>
      <Button asChild variant="ghost" className="-ml-3 min-h-11">
        <Link to="/seller/campaigns">
          <ArrowLeft /> Ưu đãi
        </Link>
      </Button>
      <div>
        <h1 className="text-xl font-semibold">{isNew ? "Tạo ưu đãi" : "Sửa ưu đãi"}</h1>
        {isNew && !k && <p className="text-sm text-muted-foreground">Bước 1: chọn kiểu ưu đãi gần nhất với điều bạn muốn.</p>}
      </div>
    </>
  );

  if (!k) {
    if (!isNew) {
      return (
        <div className="mx-auto max-w-6xl space-y-4 p-4">
          {head}
          <p role="alert" className="text-muted-foreground">
            Kiểu ưu đãi này chưa sửa được trên trang này. Bạn vẫn bật/tắt hoặc xoá được ở danh sách.
          </p>
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-6xl space-y-4 p-4">
        {head}
        <div className="grid gap-4 md:grid-cols-2">
          {kinds.map((kd) => (
            <button
              key={kd.kind}
              type="button"
              onClick={() => update({ kind: kd.kind, config: kd.defaults() })}
              className="grid gap-2 rounded-xl border bg-background p-5 text-left transition-colors hover:border-primary hover:shadow-sm"
            >
              <h3 className="text-lg font-semibold">{kd.label}</h3>
              <p className="text-muted-foreground">{kd.description}</p>
              <p className="rounded-md bg-secondary px-3 py-2 text-sm text-secondary-foreground">{kd.example}</p>
            </button>
          ))}
        </div>
      </div>
    );
  }

  const KindFields = k.Form;
  const suggestion = k.suggestName(draft.config, catalog);
  const allPartners = partners.length > 0 && partners.every((p) => draft.partner_ids.includes(p.id));
  const scheduleRows = draft.schedule.map((_, i) => errors[`schedule.${i}`]);
  const cond = conditionsText(draft.conditions) || "Không có";
  const lim = limitsText(draft.limits) || "Không giới hạn";

  return (
    <div ref={root} className="mx-auto max-w-6xl space-y-4 p-4 pb-0">
      {head}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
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

          <Step n={1} title="Quy tắc" sub={isNew ? undefined : "Kiểu ưu đãi không đổi được sau khi tạo."}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="flex flex-wrap items-center gap-2">
                <span className="rounded-md bg-primary/10 px-2 py-0.5 text-sm font-semibold text-primary">{k.label}</span>
                <span className="text-sm text-muted-foreground">{k.description}</span>
              </span>
              {isNew && (
                <Button type="button" variant="ghost" className="min-h-11" onClick={() => update({ kind: null, config: null })}>
                  Đổi kiểu
                </Button>
              )}
            </div>
            <KindFields value={draft.config} onChange={(config) => update({ config })} errors={errors} catalog={catalog} />
          </Step>

          <Step n={2} title="Tên hiện cho khách" sub="Khách đọc tên này trong giỏ hàng, nên viết như lời mời.">
            <FormField id="campaign-name" label="Tên hiện cho khách" error={errors.name}>
              <Input
                id="campaign-name"
                maxLength={NAME_MAX}
                placeholder="VD: Mua 2 tặng 1 trà sữa"
                value={draft.name}
                aria-invalid={errors.name ? true : undefined}
                aria-describedby={errors.name ? "campaign-name-error" : undefined}
                onChange={(e) => update({ name: e.target.value })}
              />
            </FormField>
            <FormField
              id="campaign-description"
              label="Mô tả ngắn (tuỳ chọn)"
              hint="Khách thấy tên và mô tả này trong giỏ hàng."
              error={errors.description}
            >
              <Input
                id="campaign-description"
                maxLength={DESCRIPTION_MAX}
                placeholder="VD: Ly rẻ nhất được tặng"
                value={draft.description}
                aria-invalid={errors.description ? true : undefined}
                onChange={(e) => update({ description: e.target.value })}
              />
            </FormField>
            {suggestion && suggestion !== draft.name && (
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="text-muted-foreground">Gợi ý:</span>
                <Button type="button" variant="outline" className="min-h-11" onClick={() => update({ name: suggestion })}>
                  {suggestion}
                </Button>
              </p>
            )}
          </Step>

          <Step n={3} title="Khi nào chạy">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField id="campaign-start" label="Bắt đầu (tuỳ chọn)" hint="Để trống là chạy ngay khi bật." error={errors.starts_at}>
                <Input
                  id="campaign-start"
                  type="datetime-local"
                  max={DATE_MAX}
                  value={draft.starts_at}
                  aria-invalid={errors.starts_at ? true : undefined}
                  onChange={(e) => update({ starts_at: e.target.value })}
                />
              </FormField>
              <FormField id="campaign-end" label="Kết thúc (tuỳ chọn)" error={errors.ends_at}>
                <Input
                  id="campaign-end"
                  type="datetime-local"
                  max={DATE_MAX}
                  value={draft.ends_at}
                  aria-invalid={errors.ends_at ? true : undefined}
                  aria-describedby={errors.ends_at ? "campaign-end-error" : undefined}
                  onChange={(e) => update({ ends_at: e.target.value })}
                />
              </FormField>
            </div>
            <OptionChoice
              label="Khung giờ"
              value={draft.schedule.length > 0 ? "win" : "all"}
              options={{ all: "Cả ngày", win: "Chỉ trong khung giờ" }}
              onChange={(m) =>
                update({ schedule: m === "all" ? [] : [{ days: WEEKDAYS.filter((d) => d <= 5), from: "10:30", to: "14:00" }] })
              }
            />
            {draft.schedule.length > 0 && (
              <>
                <OpenHoursEditor
                  value={draft.schedule}
                  onChange={(schedule) => update({ schedule })}
                  rowErrors={scheduleRows}
                  error={errors.schedule}
                />
                <p className="text-xs text-muted-foreground">
                  Danh sách của bạn vẫn hiện "Đang chạy" ngoài khung giờ; khách chỉ thấy ưu đãi trong khung giờ.
                </p>
              </>
            )}
            {draft.schedule.length === 0 && <FieldError message={errors.schedule} />}
            <div className="flex min-h-11 items-center gap-2">
              <Checkbox id="campaign-active" checked={draft.active} onCheckedChange={(v) => update({ active: v === true })} />
              <Label htmlFor="campaign-active" className="font-normal">
                Bật ngay sau khi lưu
              </Label>
            </div>
          </Step>

          <Step n={4} title="Điều kiện và giới hạn" sub="Để trống những ô không cần.">
            <ConditionsField value={draft.conditions} onChange={(conditions) => update({ conditions })} errors={errors} />
            <LimitsField value={draft.limits} onChange={(limits) => update({ limits })} errors={errors} />
          </Step>

          <Step n={5} title="Quán áp dụng">
            <fieldset className="space-y-2">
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
                <ul className="flex flex-wrap gap-2">
                  {partners.map((p) => {
                    const id = `campaign-partner-${p.id}`;
                    const on = draft.partner_ids.includes(p.id);
                    return (
                      <li key={p.id} className="flex min-h-11 items-center gap-2 rounded-md border px-3">
                        <Checkbox
                          id={id}
                          checked={on}
                          onCheckedChange={(v) =>
                            update({ partner_ids: v === true ? [...draft.partner_ids, p.id] : draft.partner_ids.filter((x) => x !== p.id) })
                          }
                        />
                        <Label htmlFor={id} className="font-normal">
                          {p.name}
                        </Label>
                      </li>
                    );
                  })}
                </ul>
              )}
              <FieldError id="campaign-partners-error" message={errors.partner_ids} />
            </fieldset>
          </Step>

          <div className="sticky bottom-0 z-10 -mx-4 flex items-center justify-end gap-3 border-t bg-background/95 px-4 py-3">
            {tried && Object.keys(errors).length > 0 && (
              <span className="mr-auto text-sm text-destructive">Còn ô cần sửa</span>
            )}
            <Button asChild variant="outline" className="min-h-11">
              <Link to="/seller/campaigns">Huỷ</Link>
            </Button>
            <Button type="submit" className="min-h-11" disabled={save.isPending}>
              {save.isPending ? "Đang lưu…" : isNew ? "Tạo ưu đãi" : "Lưu thay đổi"}
            </Button>
          </div>
        </form>

        <aside aria-live="polite" className="grid gap-3 rounded-xl border bg-background p-5 lg:sticky lg:top-20">
          <h2 className="text-sm font-semibold text-muted-foreground">Tóm tắt</h2>
          <p className="font-semibold">{draft.name.trim() || "(chưa đặt tên)"}</p>
          <dl className="grid gap-3 text-sm">
            <SummaryRow term="Quy tắc">{k.summary(draft.config, catalog)}.</SummaryRow>
            <SummaryRow term="Thời gian">
              {scheduleText({ starts_at: toInput(draft).starts_at, ends_at: toInput(draft).ends_at, schedule: draft.schedule })}
            </SummaryRow>
            <SummaryRow term="Điều kiện">{cond}</SummaryRow>
            <SummaryRow term="Giới hạn">{lim}</SummaryRow>
            <SummaryRow term="Quán">
              {draft.partner_ids.length > 0 ? (
                partnersText(draft.partner_ids, partners)
              ) : (
                <span className="text-muted-foreground">Chưa chọn</span>
              )}
            </SummaryRow>
            <SummaryRow term="Sau khi lưu">{draft.active ? "Đang bật" : "Đang tắt"}</SummaryRow>
          </dl>
          <p className="text-xs text-muted-foreground">Máy chủ tự tính tiền giảm khi khách đặt; đơn sau giảm còn tối thiểu 10.000đ.</p>
        </aside>
      </div>
    </div>
  );
}

function SummaryRow({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{term}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}
