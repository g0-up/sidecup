import { sectionId, type ProductGroup } from "../search";
import { ProductCards, type CardActions } from "./product-card";

// CategorySections: mỗi danh mục một tiêu đề lớn, món nằm ngay dưới, theo thứ tự người bán đặt; "Khác" ở cuối.
// Nằm ở cột hẹp cạnh cột danh mục nên dùng thẻ món gọn. scroll-mt-16 chừa chỗ cho hàng dính (ô tìm) khi cuộn tới tiêu đề.
export function CategorySections({ groups, ...actions }: CardActions & { groups: ProductGroup[] }) {
  return groups.map((g) => (
    <section key={g.id} aria-labelledby={sectionId(g.id)}>
      <h2
        id={sectionId(g.id)}
        tabIndex={-1}
        className="scroll-mt-16 rounded-sm px-3 pt-5 pb-1 text-lg font-bold tracking-tight break-words focus:outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
      >
        {g.name}
      </h2>
      <ProductCards products={g.products} label={g.name} compact {...actions} />
    </section>
  ));
}
