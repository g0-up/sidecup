import { Trash2 } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { toppingsText } from "@/shared/api/orders";
import { formatDiscount, formatVND } from "@/shared/lib/money";
import { isTemperature, TEMP_COLOR, TEMP_ICON } from "@/shared/lib/product-badge";
import { isVNMobile } from "@/shared/lib/phone";
import { cn } from "@/shared/lib/utils";
import { Button } from "@/shared/ui/button";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { BottomSheet } from "@/shared/ui/bottom-sheet";
import { Textarea } from "@/shared/ui/textarea";
import type { Ice, Sweet } from "../api";
import {
  canAdd,
  cartCount,
  cartTotal,
  ICE_LABEL,
  lineBadge,
  lineUnit,
  MAX_ITEMS_PER_ORDER,
  maxQtyAt,
  orderVerb,
  SWEET_LABEL,
  toppingSignature,
  variantKey,
  withOptions,
  type CartAction,
  type CartLine,
  type CartState,
  type VariantRef,
} from "../cart";
import type { Checkout } from "../offers";
import type { SubmitState } from "../submit";
import { OptionChoice } from "@/shared/ui/option-choice";
import { QtyStepper } from "./qty-stepper";

export const NOTE_MAX = 200;
export const NAME_MAX = 60;
export const ADDRESS_MAX = 200;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  // Lời báo của trang (vd. "Quán vừa hết Nha đam, đã bỏ khỏi giỏ") hiện ở đầu giỏ khi giỏ đang mở.
  notice?: string;
  cart: CartState;
  dispatch: (a: CartAction) => void;
  // Loại đã hết hoặc không còn trên menu: dòng của loại đó ghi "Hết món" và khoá nút đặt.
  unavailable: VariantRef[];
  orderingMessage: string | null;
  note: string;
  onNote: (v: string) => void;
  // Tên và địa chỉ không bắt buộc; chỉ người bán thấy.
  name: string;
  onName: (v: string) => void;
  address: string;
  onAddress: (v: string) => void;
  phone: string;
  onPhone: (v: string) => void;
  submit: SubmitState;
  onSubmit: () => void;
  // Ưu đãi: danh sách thẻ, tổng theo ưu đãi đang chọn và phần giảm từng dòng (cùng thứ tự với giỏ).
  offers?: ReactNode;
  checkout: Checkout;
  lineDiscounts: number[];
}

type Group = "sweet" | "ice";
const optionId = (index: number, group: Group, value: string) => `cart-opt-${index}-${group}-${value}`;

// lineKeys: key ổn định cho từng dòng; "Tách 1 món" tạo hai dòng giống hệt nên đánh số lần xuất hiện.
function lineKeys(cart: CartState): string[] {
  const seen = new Map<string, number>();
  return cart.map((l) => {
    const base = `${variantKey(l)}-${l.sweet}-${l.ice}-${toppingSignature(l.toppings)}`;
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    return `${base}-${n}`;
  });
}

export function CartSheet(p: Props) {
  const subtotal = cartTotal(p.cart);
  const co = p.checkout;
  // SĐT bắt buộc: quán gọi khách khi mang nước tới.
  const phoneEmpty = p.phone.trim() === "";
  const phoneValid = isVNMobile(p.phone);
  // Báo lỗi khi rời ô hoặc khi đã gõ đủ 10 ký tự, không báo giữa lúc đang gõ dở.
  const [phoneBlurred, setPhoneBlurred] = useState(false);
  const phoneTouched = phoneBlurred || p.phone.trim().length >= 10;
  const serverFields = p.submit.status === "error" ? p.submit.fields : {};
  const phoneError =
    serverFields.phone ??
    (phoneTouched && !phoneValid
      ? phoneEmpty
        ? "Nhập số điện thoại để quán gọi khi mang nước tới"
        : "Số điện thoại gồm 10 chữ số, bắt đầu bằng 0"
      : undefined);
  const overCap = cartCount(p.cart) > MAX_ITEMS_PER_ORDER;
  const blockedReason =
    p.cart.length === 0
      ? "Giỏ đang trống"
      : overCap
        ? `Bớt còn tối đa ${MAX_ITEMS_PER_ORDER} món mỗi đơn để đặt`
        : p.unavailable.length > 0
          ? "Bỏ món đã hết khỏi giỏ để đặt"
          : p.orderingMessage
            ? p.orderingMessage
            : phoneEmpty
              ? "Nhập số điện thoại để đặt"
              : !phoneValid
                ? "Sửa số điện thoại để đặt"
                : null;
  const submitting = p.submit.status === "submitting";
  const waiting = co.kind === "waiting";
  const hasOptions = p.cart.some((l) => l.sweet || l.ice);
  const verb = orderVerb(p.cart);
  const keys = lineKeys(p.cart);

  // Đổi tuỳ chọn hay tách dòng làm dòng dựng lại (gộp còn dời vị trí): ghi nút cần focus rồi focus sau khi giỏ vẽ lại.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    const id = focusNext.current;
    if (!id) return;
    focusNext.current = null;
    document.getElementById(id)?.focus();
  }, [p.cart]);

  const setOptions = (index: number, line: CartLine, group: Group, value: string) => {
    const sweet = group === "sweet" ? (value as Sweet) : line.sweet;
    const ice = group === "ice" ? (value as Ice) : line.ice;
    focusNext.current = optionId(withOptions(p.cart, index, sweet, ice).index, group, value);
    p.dispatch({ type: "setOptions", index, sweet, ice });
  };

  const split = (index: number, line: CartLine) => {
    focusNext.current = line.sweet
      ? optionId(index + 1, "sweet", line.sweet)
      : line.ice
        ? optionId(index + 1, "ice", line.ice)
        : null;
    p.dispatch({ type: "split", index });
  };

  return (
    <BottomSheet
      open={p.open}
      onOpenChange={p.onOpenChange}
      title="Giỏ của bạn"
      notice={p.notice}
      description={hasOptions ? 'Chỉnh độ ngọt, đá cho từng dòng. Mặc định là "Vừa".' : `Kiểm tra món rồi bấm ${verb}`}
    >
      <form
        className="space-y-4 px-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!blockedReason && !submitting && !waiting) p.onSubmit();
        }}
      >
        <ul className="divide-y rounded-lg border">
          {p.cart.map((l, i) => {
            const out = p.unavailable.some((r) => r.productId === l.productId && r.temperature === l.temperature);
            const badge = lineBadge(l);
            const who = badge ? `${l.name} ${badge}` : l.name;
            return (
              <li key={keys[i]} className={cn("space-y-3 p-3", out && "bg-destructive/5")}>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-medium">
                      {l.name}
                      {out && <span className="ml-2 text-sm font-semibold text-destructive">Hết món</span>}
                    </p>
                    {isTemperature(l.temperature) && (
                      <p className={cn("text-sm font-semibold", TEMP_COLOR[l.temperature])}>
                        <span aria-hidden="true">{TEMP_ICON[l.temperature]} </span>
                        {badge}
                      </p>
                    )}
                  </div>
                  <LineAmount amount={lineUnit(l) * l.qty} discount={p.lineDiscounts[i] ?? 0} />
                </div>
                <div className="flex items-center justify-between">
                  <QtyStepper
                    value={l.qty}
                    onChange={(qty) => p.dispatch({ type: "setQty", index: i, qty })}
                    max={maxQtyAt(p.cart, i)}
                    label={`Số món ${who}`}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    className="min-h-11 min-w-11"
                    onClick={() => p.dispatch({ type: "remove", index: i })}
                  >
                    <Trash2 /> Bỏ
                  </Button>
                </div>
                {l.sweet && (
                  <OptionChoice<Sweet>
                    label="Độ ngọt"
                    srSuffix={who}
                    value={l.sweet}
                    options={SWEET_LABEL}
                    idOf={(v) => optionId(i, "sweet", v)}
                    onChange={(v) => setOptions(i, l, "sweet", v)}
                  />
                )}
                {l.ice && (
                  <OptionChoice<Ice>
                    label="Đá"
                    srSuffix={who}
                    value={l.ice}
                    options={ICE_LABEL}
                    idOf={(v) => optionId(i, "ice", v)}
                    onChange={(v) => setOptions(i, l, "ice", v)}
                  />
                )}
                {l.toppings.length > 0 && <p className="text-sm text-muted-foreground">{toppingsText(l.toppings, l.qty)}</p>}
                {l.qty > 1 && (l.sweet || l.ice) && (
                  <button
                    type="button"
                    onClick={() => split(i, l)}
                    className="min-h-11 text-sm font-semibold text-primary underline-offset-4 hover:underline"
                  >
                    Tách 1 món để chọn khác<span className="sr-only"> ({who})</span>
                  </button>
                )}
              </li>
            );
          })}
        </ul>
        {!canAdd(p.cart) && !overCap && (
          <p role="status" className="rounded-lg bg-secondary px-3 py-2 text-sm">
            Tối đa {MAX_ITEMS_PER_ORDER} món mỗi đơn. Đặt đơn này rồi gọi thêm.
          </p>
        )}
        {p.offers}
        <div className="space-y-1.5">
          <Label htmlFor="note">Ghi chú</Label>
          <Textarea
            id="note"
            value={p.note}
            maxLength={NOTE_MAX}
            rows={2}
            placeholder="Ví dụ: để riêng đá"
            onChange={(e) => p.onNote(e.target.value)}
          />
          <p className="text-right text-xs text-muted-foreground">
            {p.note.length}/{NOTE_MAX}
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="customer-name">
            Tên <span className="font-normal text-muted-foreground">(không bắt buộc)</span>
          </Label>
          <Input
            id="customer-name"
            autoComplete="name"
            placeholder="Ví dụ: Chị Lan"
            value={p.name}
            maxLength={NAME_MAX}
            className="h-11"
            aria-invalid={!!serverFields.name}
            aria-describedby={serverFields.name ? "customer-name-error" : undefined}
            onChange={(e) => p.onName(e.target.value)}
          />
          {serverFields.name && (
            <p id="customer-name-error" className="text-sm text-destructive">
              {serverFields.name}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="customer-address">
            Địa chỉ <span className="font-normal text-muted-foreground">(không bắt buộc)</span>
          </Label>
          <Input
            id="customer-address"
            autoComplete="street-address"
            placeholder="Toà 21 Bv 108, Số 11 Hàn Thuyên..."
            value={p.address}
            maxLength={ADDRESS_MAX}
            className="h-11"
            aria-invalid={!!serverFields.address}
            aria-describedby={serverFields.address ? "customer-address-error" : undefined}
            onChange={(e) => p.onAddress(e.target.value)}
          />
          {serverFields.address && (
            <p id="customer-address-error" className="text-sm text-destructive">
              {serverFields.address}
            </p>
          )}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="phone">Số điện thoại</Label>
          <Input
            id="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel"
            placeholder="09xx xxx xxx"
            value={p.phone}
            className="h-11"
            required
            aria-required="true"
            aria-invalid={!!phoneError}
            aria-describedby={phoneError ? "phone-help phone-error" : "phone-help"}
            onChange={(e) => p.onPhone(e.target.value)}
            onBlur={() => setPhoneBlurred(true)}
          />
          <p id="phone-help" className="text-xs text-muted-foreground">
            Để quán gọi khi mang nước tới và nhắn Zalo báo trạng thái đơn.
          </p>
          {phoneError && (
            <p id="phone-error" className="text-sm text-destructive">
              {phoneError}
            </p>
          )}
        </div>
        <div className="sticky bottom-0 -mx-4 flex flex-col gap-2 border-t bg-background px-4 py-3">
          {p.submit.status === "error" && (
            <p role="alert" className="text-sm text-destructive">
              {p.submit.message}
            </p>
          )}
          {co.kind === "campaign" && (
            <>
              <div className="flex justify-between gap-3 text-sm">
                <span>Tạm tính</span>
                <span className="tabular-nums">{formatVND(subtotal)}</span>
              </div>
              <div className="flex justify-between gap-3 text-sm">
                <span>Ưu đãi {co.name}</span>
                <span className="font-semibold whitespace-nowrap text-success tabular-nums">{formatDiscount(co.discount)}</span>
              </div>
            </>
          )}
          <div className="flex items-center justify-between text-base font-semibold">
            <span>Tổng</span>
            {waiting ? (
              <span className="font-medium text-muted-foreground">Đang tính…</span>
            ) : (
              <span className="tabular-nums">{formatVND(co.total)}</span>
            )}
          </div>
          <Button type="submit" variant="cta" className="w-full" disabled={!!blockedReason || submitting || waiting}>
            {submitting ? "Đang gửi…" : waiting ? "Đang tính ưu đãi…" : verb}
          </Button>
          {blockedReason && p.cart.length > 0 && (
            <p className="text-center text-sm text-muted-foreground">{blockedReason}</p>
          )}
        </div>
      </form>
    </BottomSheet>
  );
}

// LineAmount: thành tiền dòng; có phần giảm thì gạch giá gốc, hiện giá sau giảm và số giảm.
function LineAmount({ amount, discount }: { amount: number; discount: number }) {
  if (discount <= 0) return <span className="tabular-nums">{formatVND(amount)}</span>;
  return (
    <span className="text-right tabular-nums">
      <s className="text-muted-foreground">{formatVND(amount)}</s> <b>{formatVND(amount - discount)}</b>
      <span className="block text-sm font-semibold text-success">{formatDiscount(discount)}</span>
    </span>
  );
}
