---
phase: 3
title: "Web: customer card and sheet, toast, seller pairing"
status: completed
priority: P1
effort: "10h"
dependencies: [2]
---

# Phase 3: Web

Builds against the phase 2 contract through MSW, so it can start once that contract is fixed.

## Goal

- The customer sees one card per pair, picks Lạnh/Nóng in the sheet, and adds the chosen product.
- Option buttons use the temperature-coloured highlight.
- Adding shows a visible toast.
- The seller pairs products in the product form and sees the pair in the list.

## Customer menu

### Data

- `api.ts`: `MenuProduct` gains `group_id: string | null`.
- New pure module `product-groups.ts`:
  ```ts
  export interface MenuCard {
    key: string;               // group_id, or product id when single
    lead: MenuProduct;         // first member in menu order: name and image
    variants: MenuProduct[];   // 1 or 2, menu order
    cold?: MenuProduct;        // set only when variants.length === 2
    hot?: MenuProduct;
    categoryIds: string[];     // union of members' category_ids, first-seen order
  }
  export function groupProducts(products: MenuProduct[]): MenuCard[];
  export function cardPrice(card: MenuCard): { price: number; from: boolean } | null; // null = all sold out
  export function defaultVariant(card: MenuCard): MenuProduct; // cold if available, else hot if available, else cold
  export function isPaired(product: MenuProduct, products: MenuProduct[]): boolean; // partner present in this menu
  ```
  - **Rules:**
    - A card takes the position of its first member. Products arrive ordered by (sort, name) from `VisibleProducts`.
    - A group with one present member, or a group with two members of the same temperature (defensive; the DB forbids it), becomes single cards.
  - **`cardPrice`:**
    - Uses the lowest price among available variants.
    - Sets `from` when the available variants have different prices.
    - With one available variant, that variant's price and `from: false`.
- `search.ts` works on cards:
  - `matches(card, q)` is true if any variant matches its name or badge text.
  - `groupByCategory(cards, categories)` places a card once in each category in `card.categoryIds`. Cards with no category go to "Khác", as today.
  - Rename the existing section type only if it collides with `MenuCard`. Today it is `ProductGroup`, so no rename is needed.

### Card (`product-list.tsx`, `menu-browser.tsx`)

- `MenuBrowser` runs `groupProducts` once (`useMemo`), then filters with `matches` and sections with `groupByCategory`. `onPick` receives a `MenuCard`.
- **Row of a paired card:**
  - Shows the lead's image and name.
  - The sub-line reads "❄️ 500ml · 🔥 360ml". A variant without volume shows its `TEMP_TEXT` instead: "❄️ Lạnh · 🔥 Nóng".
  - The price shows "từ 25.000đ" when `from` is set, otherwise one price, and "Hết món" when `cardPrice` is null.
  - A card with both variants sold out is dimmed and disabled, like a sold-out product today.
- A single card renders exactly as today, so existing tests stay valid.
- The button's accessible name keeps starting with the product name. E2E selects cards by name.

### Sheet (`product-sheet.tsx`)

- `ProductSheet({ card, onClose, onAdd })`.
- `ProductForm` holds the selected variant, initialised from `defaultVariant(card)` and keyed by `card.key`.
- **Title and description:** the title is `card.lead.name`. The description shows the selected variant's icon, badge and "<price> / ly", as today.
- **Loại group** (only when `variants.length === 2`):
  - It is a fieldset with legend "Loại" and two buttons: "❄️ Lạnh · 500ml" and "🔥 Nóng · 360ml". Without a volume the label is just "❄️ Lạnh".
  - When prices differ, each button shows its price on a second line, as in the mockup (`mockup-hot-cold-choice.html:447`).
  - **Sold-out variant:**
    - The button is `disabled`, with a dashed border and strikethrough label.
    - It has a "Hết" tag in `text-destructive`.
    - Its accessible name ends in ", Hết".
- **Choice restyle** (applies to Loại, Độ ngọt and Đá for every product):
  - `Choice` takes `tone: Temperature`, which is the selected variant's temperature.
  - **Selected:** `border-temp-<tone> bg-temp-<tone>-bg text-temp-<tone> font-semibold`, plus the check icon.
  - **Unselected:** `border-input bg-background text-foreground`.
  - Keep the invisible placeholder layer, so selecting never shifts the layout.
  - Keep `aria-pressed`.
  - Colour transitions use `--duration-fast`.
- **Switching variant:**
  - Sweetness and ice keep their values.
  - Each group shows only if the selected variant has it (`has_sweet`, `has_ice`). A hot variant never has ice.
  - Quantity stays.
- **Add:**
  - The `CartLine` uses the selected variant's `id`, `name` and `price`. `sweet`/`ice` are null when that variant lacks the option.
  - The button reads "Thêm vào giỏ · <variant price × qty>".

### Theme (`src/index.css`)

- Add the tokens `--temp-cold: #1d4ed8; --temp-cold-bg: #eef3ff; --temp-hot: #c2410c; --temp-hot-bg: #fff3ec;`.
- Map them in `@theme inline` as `--color-temp-cold`, `--color-temp-cold-bg`, `--color-temp-hot`, `--color-temp-hot-bg`.
- `index.css` declares the `dark` variant but defines no `.dark` colour block, so the app is light-only. No dark values are needed.

### Toast and announcement (`page.tsx`, new `components/added-toast.tsx`)

- **On add:**
  - Set the visible toast text to "Đã thêm {qty} {line.name} ({badge lowercased})", for example "Đã thêm 1 Cacao bạc hà (nóng · 360ml)".
  - Reuse the existing `ANNOUNCE_MS` (3 s) timer to clear it.
- **Toast:**
  - It is a fixed element at the top centre of the page, `max-w-md`, inside the 16 px gutter.
  - It is `aria-hidden`, because the existing `role="status"` sr-only paragraph stays the single announcement.
  - Fade and slide use `--duration-base`/`--ease-out`, and the global reduced-motion rule applies.
- **sr-only announcement:** it gains the same badge: "Đã thêm 1 ly Cacao bạc hà (nóng · 360ml) vào giỏ, giỏ có 2 ly".
- Applies to every product, paired or not, so the feedback stays consistent.

### Cart (`cart-sheet.tsx`)

- For lines whose product `isPaired` in the current menu, wrap the temperature word of the badge in `text-temp-<temperature> font-medium`. Other lines are unchanged.
- No change to keys, `unavailableIds` or `refreshPrices`. After an unpair, lines keep their `productId` and still order.

## Seller products

- **`api.ts`:**
  - `Product` gains `paired_product_id: string | null`.
  - `ProductInput` gains `paired_product_id: string | null`. The form always sends it, so the full-replace PUT never relies on omission.
- **`product-form.tsx`:**
  - **Schema:** zod gets `paired_product_id: z.string().nullable()`, and `FIELDS` includes it, so `applyServerErrors` maps `fields.paired_product_id`. The default value is `product?.paired_product_id ?? null`.
  - **Data:** read the product list with `useQuery({ queryKey: productsKey, queryFn: listProducts })`. It is already cached by the page.
  - **Select field:**
    - It sits right after the Loại / Dung tích row. Its label is "Ghép với món nóng" when the form's temperature is cold, and "Ghép với món lạnh" when it is hot.
    - Use a native `<select>` styled like `Input`. `shared/ui/select.tsx` is a Radix select, which needs pointer-event plumbing in jsdom and Playwright for no gain here. The select needs a visible label, a 44 px height and `aria-invalid`.
  - **Options:**
    - "Không ghép" (value empty, which maps to `null`).
    - Then every product with the other temperature that is unpaired or is this product's current partner, excluding itself.
    - Each option reads "<name> · <badge>", sorted like the list.
  - **Temperature change:** if the selected partner now has the same temperature, clear the select and show a hint under it: "Đã bỏ ghép vì đổi loại món". The save then sends `null` together with the new temperature, which the API accepts.
  - **Errors:** a `422` on `paired_product_id` renders under the select through `FieldError`.
  - **On success:** keep the existing `productsKey` invalidation; the partner's row changes too.
- **`product-row.tsx` / `page.tsx`:**
  - The page resolves each product's partner from the list and passes it to `ProductRow`.
  - The row shows "Ghép với: <name> (<nóng|lạnh>)" under the badge line, in `text-muted-foreground`.

## MSW mocks

- **`db.ts`:**
  - Customer products gain `group_id: null`.
  - Add a cold "Cacao bạc hà" 500 ml paired with the existing hot `p-cacao` (shared `group_id`), so `make dev-web` shows a pair.
  - Keep `menuCategories` working.
- **`customer-handlers.ts`:** passes `group_id` through, with no other change.
- **`admin-handlers.ts`:**
  - State keeps `group_id`.
  - `productView` computes `paired_product_id`.
  - `productFields` handles the tri-state field with the same rules and messages as the API: self, unknown, same temperature, already paired, and the kept partner with a new temperature.
  - Unpair clears both members.

## Tests

- **`product-groups.test.ts`:**
  - **Case 1:** a pair gives one card. Lead and order come from the first member. Category ids are unioned.
  - **Case 3:** an unpaired product, or a group with one present member, gives a single card.
  - **Case 4:**
    - `defaultVariant` returns hot when cold is sold out, and cold otherwise.
    - `cardPrice` returns `from` only for different available prices, one price when one variant is sold out, and null when both are sold out.
  - **Case 7:** with `groupByCategory`, a pair across two categories appears once in each section.
  - **Card search:** `matches` finds "cacao" once.
  - **`isPaired`:** true only when the partner is present.
- **`search.test.ts`:** update to cards; keep the existing cases.
- **Customer `page.test.tsx`:**
  - **Pair card:**
    - The sub-line reads "❄️ 500ml · 🔥 360ml".
    - Opening the sheet shows Lạnh with `aria-pressed=true`.
    - Choosing Nóng hides the Đá group and changes the button price.
    - Adding then ordering sends the hot `product_id` (assert the MSW request body).
  - **Cold sold out:** Nóng is preselected and the Lạnh button is disabled with "Hết".
  - **Both sold out:** the card shows "Hết món" and is disabled.
  - **Toast:** the visible toast text appears after add and disappears after 3 s (fake timers). The status text includes "(nóng · 360ml)".
  - **Unpair through `menu.updated`:** after the event the card splits into two cards, and an existing cart line still orders.
- **Seller `page.test.tsx`:**
  - The select lists only other-temperature, unpaired products plus the current partner.
  - Saving sends `paired_product_id`.
  - The row shows "Ghép với: …".
  - A mocked `422 fields.paired_product_id` shows under the select.
  - Switching temperature clears an incompatible partner and shows the hint.

## Files

- **Create:** `src/features/customer-menu/product-groups.ts`, `src/features/customer-menu/product-groups.test.ts`, `src/features/customer-menu/components/added-toast.tsx`.
- **Modify:**
  - Theme: `src/index.css`.
  - Customer menu: `src/features/customer-menu/{api.ts, search.ts, search.test.ts, page.tsx, page.test.tsx}`.
  - Customer components: `src/features/customer-menu/components/{menu-browser,product-list,product-sheet,cart-sheet}.tsx`.
  - Seller products: `src/features/admin-products/{api.ts, page.tsx, page.test.tsx, components/product-form.tsx, components/product-row.tsx}`.
  - Mocks: `src/mocks/{db,customer-handlers,admin-handlers}.ts`.

## Steps

1. Types, `product-groups.ts` and its tests (TDD on the pure module first).
2. Adapt `search.ts` and its tests to cards.
3. `MenuBrowser`/`ProductList` card rendering.
4. Theme tokens, `Choice` restyle, and the Loại group plus variant switching in `ProductSheet`.
5. Toast and announcement in `page.tsx`, and the cart colouring.
6. Seller form select, row label and page wiring.
7. Mocks, then tests for both pages.
8. `pnpm typecheck`, `pnpm test`, `pnpm lint`, `pnpm build`, then `make size`.

## Validation

- From `apps/web`: `pnpm typecheck && pnpm lint && pnpm test && pnpm build`, then `make size` at the repository root.
- Manually with `make dev-web` (MSW): the pair from `db.ts` opens with Lạnh highlighted in blue, Nóng switches the sheet to orange, and the toast appears after add.

## Risks

- **Section type naming:** `search.ts` already exports `ProductGroup` for category sections. Do not reuse the name for pairs.
- **Accessible names:** adding the "Hết" tag and the price line must not break `getByRole("button", { name: /Lạnh/ })` lookups. Assert names in tests.
- **Restyle regressions:** snapshot-free tests rely on roles, so only visual review catches colour mistakes. Check with the mockup side by side.
