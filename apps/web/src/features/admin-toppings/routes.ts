import type { RouteObject } from "react-router";

export const toppingsRoutes: RouteObject[] = [{ path: "toppings", lazy: () => import("./pages/list") }];
