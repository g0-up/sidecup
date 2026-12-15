import { useEffect, useMemo, useReducer, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router";
import { isApiError } from "@/shared/api/errors";
import { useDocumentHead } from "@/shared/hooks/use-document-head";
import { useLocalStorage } from "@/shared/hooks/use-local-storage";
import { normalizePhone } from "@/shared/lib/phone";
import { badgeText } from "@/shared/lib/product-badge";
import { createOrder, type MenuProduct, type MenuVariant } from "./api";
import {
  canAdd,
  cartCount,
  cartTotal,
  lineFor,
  orderVerb,
  qtyOf,
  refreshPrices,
  rejectedVariants,
  unavailableVariants,
} from "./cart";
import { AddedToast } from "./components/added-toast";
import { CartBar } from "./components/cart-bar";
import { CartSheet } from "./components/cart-sheet";
import { OfferList, TodayOffers } from "./components/offer-list";
import { LoadError } from "./components/load-error";
import { MenuHeader } from "./components/menu-header";
import { MyOrders } from "./components/my-orders";
import { OrderingBanner } from "./components/ordering-banner";
import { orderingMessage } from "./ordering-message";
import { MenuBrowser } from "./components/menu-browser";
import { useCart } from "./hooks/use-cart";
import { useMenu, type MenuState } from "./hooks/use-menu";
import { useQuote } from "./hooks/use-quote";
import { checkout, lineDiscounts, nudgeDiscount, offerRows, reconcileSelection } from "./offers";
import { clearIdempotencyKey, ensureIdempotencyKey, orderItems, submitReducer } from "./submit";

const ANNOUNCE_MS = 3000;

function headTitle(state: MenuState): string {
  if (state.status === "loading") return "Đang mở menu…";
  if (state.status === "error") return state.error.status === 404 ? "Không tìm thấy mã" : "Không tải được menu";
  return `${state.menu.table_label} · ${state.menu.partner.name} — Gọi nước`;
}

export function Component() {
  const { token = "" } = useParams();
  return <MenuPage key={token} token={token} />;
}

function MenuPage({ token }: { token: string }) {
  const navigate = useNavigate();
  const { state, reload } = useMenu(token);
  const [cart, dispatch] = useCart(token);
  const [cartOpen, setCartOpen] = useState(false);
  const [note, setNote] = useState("");
  const [savedPhone, savePhone] = useLocalStorage("sc_phone");
  const [phone, setPhone] = useState(savedPhone);
  const [savedName, saveName] = useLocalStorage("sc_name");
  const [name, setName] = useState(savedName);
  const [savedAddress, saveAddress] = useLocalStorage("sc_address");
  const [address, setAddress] = useState(savedAddress);
  const [submit, dispatchSubmit] = useReducer(submitReducer, { status: "idle" });
  const inflight = useRef(false);
  // Lời báo "Đã thêm…" cho trình đọc màn hình; kèm tổng số món nên lần thêm nào chữ cũng đổi và được đọc lại,
  // kể cả thêm đúng món cũ trong 3 giây. Xoá sau 3 giây để vùng status không giữ chữ cũ.
  const [announcement, setAnnouncement] = useState("");
  // Dòng toast nhìn thấy được, cùng nhịp 3 giây với lời báo.
  const [toast, setToast] = useState("");
  useDocumentHead({ title: headTitle(state), noindex: true });

  useEffect(() => {
    if (!announcement) return;
    const t = setTimeout(() => {
      setAnnouncement("");
      setToast("");
    }, ANNOUNCE_MS);
    return () => clearTimeout(t);
  }, [announcement]);

  const menu = state.status === "ready" ? state.menu : null;
  const products = useMemo(() => menu?.products ?? [], [menu]);
  const unavailable = useMemo(() => (menu ? unavailableVariants(cart, products) : []), [menu, cart, products]);

  // Ưu đãi: báo giá theo giỏ, chọn tối đa một; ưu đãi đã chọn hết áp được, bị gỡ, hoặc báo giá lỗi thì bỏ chọn.
  const campaigns = useMemo(() => menu?.campaigns ?? [], [menu]);
  const items = useMemo(() => orderItems(cart), [cart]);
  const quote = useQuote(
    token,
    items,
    campaigns.map((c) => c.id),
  );
  const [selected, setSelected] = useState<string | null>(null);
  const rows = offerRows(campaigns, quote.state, quote.key);
  const keep = quote.state.status === "error" ? null : reconcileSelection(selected, rows);
  if (keep !== selected) setSelected(keep);
  const co = checkout(cartTotal(cart), keep, quote.state, quote.key);
  const discounts =
    co.kind === "campaign"
      ? lineDiscounts(
          items,
          cart.map((l) => l.unitPrice * l.qty),
          co.lines,
        )
      : [];

  useEffect(() => {
    if (!menu) return;
    const next = refreshPrices(cart, products);
    if (next !== cart) dispatch({ type: "replace", state: next });
  }, [menu, products, cart, dispatch]);

  if (state.status === "loading") return <MenuSkeleton />;
  if (state.status === "error") return <LoadError error={state.error} onRetry={() => void reload()} />;
  const m = state.menu;
  const blocked = orderingMessage(m.ordering);

  async function placeOrder() {
    if (inflight.current || co.kind === "waiting") return;
    inflight.current = true;
    dispatchSubmit({ type: "start" });
    const key = ensureIdempotencyKey(token);
    try {
      const res = await createOrder(
        token,
        {
          items,
          note: note.trim() || undefined,
          ...(co.kind === "campaign" ? { campaign_id: co.campaign_id, expected_total: co.expected_total } : {}),
          phone: normalizePhone(phone),
          name: name.trim() || undefined,
          address: address.trim() || undefined,
        },
        key,
      );
      clearIdempotencyKey(token);
      savePhone(normalizePhone(phone));
      saveName(name.trim());
      saveAddress(address.trim());
      dispatch({ type: "clear" });
      dispatchSubmit({ type: "reset" });
      navigate(`/o/${res.data.id}`);
    } catch (e) {
      if (!isApiError(e)) {
        dispatchSubmit({ type: "fail", message: "Có lỗi xảy ra, vui lòng thử lại" });
      } else if (e.code === "CAMPAIGN_UNAVAILABLE") {
        // 409 không tạo đơn nên giữ idempotency key; tổng chỉ lệch thì giữ lựa chọn, báo giá lại để khách xem số mới.
        if (e.details.reason !== "total_changed") setSelected(null);
        quote.refresh();
        const hint = typeof e.details.hint === "string" && e.details.hint;
        dispatchSubmit({ type: "fail", message: hint || "Ưu đãi không còn áp dụng, vui lòng xem lại giỏ hàng" });
      } else if (e.code === "QR_REVOKED") {
        navigate("/revoked", { replace: true });
      } else if (e.code === "PRODUCT_UNAVAILABLE") {
        // Bỏ đúng loại vừa hết khỏi giỏ (loại kia của món vẫn giữ), tải lại menu để thẻ món hiện "Hết".
        const rejected = rejectedVariants(e.details, cart);
        if (rejected.length > 0) dispatch({ type: "removeVariants", items: rejected });
        void reload();
        dispatchSubmit({ type: "fail", message: e.message });
        // Bỏ hết dòng thì giỏ đóng lại: báo bằng toast để khách vẫn thấy lý do.
        if (rejected.length > 0 && cart.every((l) => rejected.some((r) => r.productId === l.productId && r.temperature === l.temperature))) {
          setToast(e.message);
          setAnnouncement(e.message);
        }
      } else if (e.code === "PAUSED" || e.code === "OUTSIDE_HOURS" || e.code === "PARTNER_INACTIVE") {
        // Giữ giỏ, tải lại menu để đánh dấu món hết / hiện lý do khoá.
        void reload();
        dispatchSubmit({ type: "fail", message: e.message });
      } else if (e.code === "IDEMPOTENCY_MISMATCH") {
        clearIdempotencyKey(token);
        dispatchSubmit({ type: "fail", message: e.message });
      } else if (e.isNetwork) {
        // Giữ nguyên key: bấm lại không tạo đơn trùng.
        dispatchSubmit({ type: "fail", message: `Mất kết nối. Bấm ${orderVerb(cart)} lần nữa, đơn sẽ không bị trùng.` });
      } else {
        dispatchSubmit({ type: "fail", message: e.message, fields: e.fields });
      }
    } finally {
      inflight.current = false;
    }
  }

  const count = cartCount(cart);
  // " (lạnh · 500ml)": kèm loại và dung tích, để khách thấy đã thêm đúng Lạnh hay Nóng; đồ ăn không kèm gì.
  const detail = (v: MenuVariant) => {
    const badge = badgeText(v.temperature, v.volume_ml).toLowerCase();
    return badge ? ` (${badge})` : "";
  };

  function addOne(p: MenuProduct, v: MenuVariant) {
    dispatch({ type: "add", line: lineFor(p, v) });
    setToast(`Đã thêm 1 ${p.name}${detail(v)}`);
    setAnnouncement(`Đã thêm ${p.name}${detail(v)} vào giỏ, giỏ có ${count + 1} món`);
  }

  function removeOne(p: MenuProduct, v: MenuVariant) {
    dispatch({ type: "decrementVariant", productId: p.id, temperature: v.temperature });
    setAnnouncement(`Đã bớt 1 ${p.name}${detail(v)}, giỏ có ${Math.max(0, count - 1)} món`);
  }
  return (
    // Chừa đủ chỗ cho thanh giỏ cố định ở đáy, kể cả phần thanh vuốt home trên máy có tai thỏ.
    <div className="mx-auto min-h-dvh max-w-md pb-[calc(6rem+env(safe-area-inset-bottom))]">
      <MenuHeader menu={m} />
      <OrderingBanner ordering={m.ordering} />
      <MyOrders orders={m.my_orders} />
      <TodayOffers campaigns={campaigns} />
      <MenuBrowser
        products={m.products}
        categories={m.categories}
        qtyOf={(p, v) => qtyOf(cart, p.id, v.temperature)}
        canAdd={() => canAdd(cart)}
        onAdd={addOne}
        onRemove={removeOne}
      />
      <p role="status" className="sr-only">
        {announcement}
      </p>
      <AddedToast text={toast} />
      <CartBar
        count={count}
        total={co.kind === "waiting" ? cartTotal(cart) : co.total}
        nudge={nudgeDiscount(rows, keep)}
        onOpen={() => setCartOpen(true)}
      />
      <CartSheet
        open={cartOpen && cart.length > 0}
        onOpenChange={setCartOpen}
        cart={cart}
        dispatch={dispatch}
        unavailable={unavailable}
        orderingMessage={blocked}
        note={note}
        onNote={setNote}
        name={name}
        onName={setName}
        address={address}
        onAddress={setAddress}
        phone={phone}
        onPhone={(v) => {
          setPhone(v);
          if (submit.status === "error") dispatchSubmit({ type: "reset" });
        }}
        submit={submit}
        onSubmit={() => void placeOrder()}
        checkout={co}
        lineDiscounts={discounts}
        offers={
          <OfferList
            rows={rows}
            selected={keep}
            failed={quote.state.status === "error"}
            co={co}
            onSelect={setSelected}
            onRetry={quote.refresh}
          />
        }
      />
    </div>
  );
}

function MenuSkeleton() {
  return (
    <div className="mx-auto max-w-md animate-pulse space-y-3 px-4 pt-6" aria-busy="true" aria-label="Đang tải menu">
      <div className="h-4 w-32 rounded bg-muted" />
      <div className="h-7 w-24 rounded bg-muted" />
      <div className="h-4 w-56 rounded bg-muted" />
      {/* Khối giống thẻ món (ảnh 96px + tên + dòng loại) để trang không nhảy khi menu tải xong. */}
      <div className="h-11 rounded-full bg-muted" />
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="flex gap-3.5 py-2">
          <div className="size-24 shrink-0 rounded-xl bg-muted" />
          <div className="flex-1 space-y-2 pt-0.5">
            <div className="h-4 w-3/4 rounded bg-muted" />
            <div className="h-13 rounded-lg bg-muted" />
          </div>
        </div>
      ))}
    </div>
  );
}
