import type { RouteObject } from "react-router";

// Danh sách, rồi trang tạo/sửa riêng theo bước (không dùng dialog).
export const campaignsRoutes: RouteObject[] = [
  { path: "campaigns", lazy: () => import("./pages/list") },
  { path: "campaigns/new", lazy: () => import("./pages/edit") },
  { path: "campaigns/:id", lazy: () => import("./pages/edit") },
];
