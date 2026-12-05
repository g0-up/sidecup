import type { RouteObject } from "react-router";

export const menusRoutes: RouteObject[] = [
  { path: "menus", lazy: () => import("./pages/list") },
  { path: "menus/:id", lazy: () => import("./pages/detail") },
];
