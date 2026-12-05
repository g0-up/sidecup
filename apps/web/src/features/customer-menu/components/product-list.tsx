import { formatVND } from "@/shared/lib/money";
import { badgeText, TEMP_COLOR, TEMP_ICON, TEMP_TEXT } from "@/shared/lib/product-badge";
import { cn } from "@/shared/lib/utils";
import type { MenuProduct } from "../api";
import { cardPrice, type MenuCard } from "../product-groups";

interface Props {
  cards: MenuCard[];
  onPick: (card: MenuCard) => void;
  // id tiêu đề mục danh mục; bỏ trống là danh sách phẳng tên "Menu".
  labelledBy?: string;
}

export function ProductList({ cards, onPick, labelledBy }: Props) {
  if (cards.length === 0) {
    return <p className="px-4 py-8 text-center text-muted-foreground">Menu đang được cập nhật</p>;
  }
  // Menu không món nào có ảnh thì bỏ hẳn ô ảnh, khỏi một cột ô xám giống nhau.
  const showTiles = cards.some((c) => c.lead.image_url);
  return (
    <ul className="divide-y" {...(labelledBy ? { "aria-labelledby": labelledBy } : { "aria-label": "Menu" })}>
      {cards.map((card) => {
        const p = card.lead;
        const price = cardPrice(card);
        return (
          <li key={card.key}>
            <button
              type="button"
              disabled={!price}
              onClick={() => onPick(card)}
              // Món hết: chữ xám đủ tương phản thay cho mờ cả hàng (opacity làm chữ tụt dưới 4.5:1).
              className={cn(
                "flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-(--duration-fast) active:bg-accent",
                !price && "text-muted-foreground",
              )}
            >
              {!showTiles ? null : p.image_url ? (
                <img
                  src={p.image_url}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  width={56}
                  height={56}
                  className={cn("size-14 shrink-0 rounded-md bg-muted object-cover", !price && "opacity-50 grayscale")}
                />
              ) : (
                <span
                  aria-hidden
                  className="flex size-14 shrink-0 items-center justify-center rounded-md bg-secondary text-xl font-semibold text-primary"
                >
                  {p.name.trim().charAt(0).toUpperCase()}
                </span>
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{p.name}</span>
                <span className="block text-sm text-muted-foreground">
                  {card.cold && card.hot ? (
                    <>
                      <PairPart product={card.cold} /> · <PairPart product={card.hot} />
                    </>
                  ) : (
                    <>
                      <span aria-hidden="true">{TEMP_ICON[p.temperature]} </span>
                      {badgeText(p.temperature, p.volume_ml)}
                    </>
                  )}
                </span>
                {/* Giá là thứ khách so nhiều nhất khi lướt menu: chữ đậm, màu chữ chính, số cùng độ rộng. */}
                {price && (
                  <span className="mt-0.5 block font-semibold tabular-nums">
                    {price.from ? `từ ${formatVND(price.price)}` : formatVND(price.price)}
                  </span>
                )}
              </span>
              {price ? (
                <span className="rounded-full bg-primary px-3 py-1 text-sm font-medium text-primary-foreground">Thêm</span>
              ) : (
                <span className="rounded-full border px-3 py-1 text-sm font-medium">Hết món</span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

// PairPart: "❄️ 500ml" trong thẻ ghép; món không ghi dung tích thì hiện "❄️ Lạnh".
// Khi chỉ hiện dung tích, biểu tượng mang tên loại món cho trình đọc màn hình.
function PairPart({ product: v }: { product: MenuProduct }) {
  const t = v.temperature;
  return (
    <span className={TEMP_COLOR[t]}>
      {v.volume_ml ? (
        <span role="img" aria-label={TEMP_TEXT[t]}>
          {TEMP_ICON[t]}
        </span>
      ) : (
        <span aria-hidden="true">{TEMP_ICON[t]}</span>
      )}{" "}
      {v.volume_ml ? `${v.volume_ml}ml` : TEMP_TEXT[t]}
    </span>
  );
}
