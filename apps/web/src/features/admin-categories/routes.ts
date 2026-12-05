import type { RouteObject } from "react-router";

export const categoriesRoutes: RouteObject[] = [{ path: "categories", lazy: () => import("./pages/list") }];
