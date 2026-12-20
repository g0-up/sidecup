import type { RouteObject } from "react-router";

// Danh sách nằm trên trang Ưu đãi (/seller/campaigns); ở đây chỉ có trang tạo/sửa, cùng nhánh URL để menu
// điều hướng vẫn tô mục "Ưu đãi".
export const menuDiscountsRoutes: RouteObject[] = [
  { path: "campaigns/menu-discounts/new", lazy: () => import("./pages/edit") },
  { path: "campaigns/menu-discounts/:id", lazy: () => import("./pages/edit") },
];
