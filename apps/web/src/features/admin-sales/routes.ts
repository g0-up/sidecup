import type { RouteObject } from "react-router";

export const salesRoutes: RouteObject[] = [{ path: "sales", lazy: () => import("./pages/list") }];
