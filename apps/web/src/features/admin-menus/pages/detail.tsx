import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Copy } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useParams } from "react-router";
import { toast } from "sonner";
import {
  byProductOrder,
  listProducts,
  productsKey,
  TEMPERATURES,
  variantKeysOf,
  variantOf,
  type Product,
} from "@/features/admin-products/api";
import { FieldError, FormField } from "@/features/admin-products/form-field";
import { errorMessage, isApiError } from "@/shared/api/errors";
import { useDocumentHead } from "@/shared/hooks/use-document-head";
import { formatVND } from "@/shared/lib/money";
import { isTemperature, TEMP_COLOR, TEMP_ICON, TEMP_TEXT, type VariantKey } from "@/shared/lib/product-badge";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Checkbox } from "@/shared/ui/checkbox";
import { Input } from "@/shared/ui/input";
import { Label } from "@/shared/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/shared/ui/table";
import {
  duplicateMenu,
  duplicateName,
  getMenu,
  MENU_PRICE_MAX,
  menuKey,
  menusKey,
  updateMenu,
  type MenuDetail,
  type MenuItemInput,
} from "../api";
import { MenuNameDialog } from "../components/menu-name-dialog";

const PRICE_ERROR = "Giá phải từ 0 đến 10.000.000";

// Mỗi món: có trong menu không, và giá menu đang nhập cho từng loại ("" = dùng giá ở Bảng giá).
type Row = Record<VariantKey, string> & { in: boolean };
const EMPTY_ROW: Row = { in: false, cold: "", hot: "", none: "" };
const PRICE_FIELD = { cold: "cold_price", hot: "hot_price", none: "price" } as const satisfies Record<
  VariantKey,
  keyof MenuItemInput
>;

export function Component() {
  const { id = "" } = useParams();
  const menu = useQuery({ queryKey: menuKey(id), queryFn: ({ signal }) => getMenu(id, signal) });
  const products = useQuery({ queryKey: productsKey, queryFn: ({ signal }) => listProducts(signal) });
  useDocumentHead({ title: menu.data ? `${menu.data.name} · Menu — Gọi nước` : "Menu — Gọi nước" });
  const error = menu.error ?? products.error;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4">
      <Button variant="ghost" size="sm" asChild>
        <Link to="/seller/menus">
          <ArrowLeft /> Danh sách menu
        </Link>
      </Button>
      {error ? (
        <div role="alert" className="space-y-2">
          <p className="text-destructive">{errorMessage(error)}</p>
          {!isApiError(error, "MENU_NOT_FOUND") && (
            <Button
              variant="outline"
              onClick={() => {
                void menu.refetch();
                void products.refetch();
              }}
            >
              Thử lại
            </Button>
          )}
        </div>
      ) : menu.data && products.data ? (
        // Lưu xong (updated_at đổi) thì dựng lại form từ dữ liệu server.
        <MenuEditor key={`${menu.data.id}:${menu.data.updated_at}`} menu={menu.data} products={products.data} />
      ) : (
        <p className="text-muted-foreground">Đang tải…</p>
      )}
    </div>
  );
}

function initialRows(menu: MenuDetail, products: Product[]): Record<string, Row> {
  const items = new Map(menu.items.map((i) => [i.product_id, i]));
  const text = (v: number | null | undefined) => (v == null ? "" : String(v));
  return Object.fromEntries(
    products.map((p) => {
      const item = items.get(p.id);
      return [p.id, { in: !!item, cold: text(item?.cold_price), hot: text(item?.hot_price), none: text(item?.price) }];
    }),
  );
}

function parsePrice(v: string): number | null | undefined {
  const t = v.trim();
  if (t === "") return null;
  if (!/^\d+$/.test(t)) return undefined;
  const n = Number(t);
  return n <= MENU_PRICE_MAX ? n : undefined;
}

function MenuEditor({ menu, products }: { menu: MenuDetail; products: Product[] }) {
  const catalog = useMemo(() => [...products].sort(byProductOrder), [products]);
  const [name, setName] = useState(menu.name);
  const [rows, setRows] = useState(() => initialRows(menu, products));
  const [nameError, setNameError] = useState<string>();
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string>();
  const [copying, setCopying] = useState(false);
  const qc = useQueryClient();

  const setRow = (id: string, patch: Partial<Row>) => {
    setRows((r) => ({ ...r, [id]: { ...(r[id] ?? EMPTY_ROW), ...patch } }));
    setRowErrors((e) => Object.fromEntries(Object.entries(e).filter(([k]) => !k.startsWith(`${id}:`))));
  };

  const save = useMutation({
    mutationFn: (items: MenuItemInput[]) => updateMenu(menu.id, { name: name.trim(), items }),
    onSuccess: (saved) => {
      qc.setQueryData(menuKey(saved.id), saved);
      void qc.invalidateQueries({ queryKey: menusKey, exact: true });
      // Form món hiện menu_ids, nên danh sách món cũng phải tải lại.
      void qc.invalidateQueries({ queryKey: productsKey });
      toast.success("Đã lưu menu");
    },
    onError: (err) => {
      if (isApiError(err) && err.status === 422 && (err.fields.name || err.fields.items)) {
        setNameError(err.fields.name);
        setFormError(err.fields.items);
        return;
      }
      toast.error(errorMessage(err));
    },
  });

  function submit() {
    const trimmed = name.trim();
    const nextName = !trimmed ? "Nhập tên menu" : trimmed.length > 100 ? "Tên menu tối đa 100 ký tự" : undefined;
    // Lỗi theo ô: `${id}:cold`.
    const errors: Record<string, string> = {};
    const items: MenuItemInput[] = [];
    for (const p of catalog) {
      const row = rows[p.id];
      if (!row?.in) continue;
      const item: MenuItemInput = { product_id: p.id, cold_price: null, hot_price: null, price: null };
      for (const t of variantKeysOf(p)) {
        // Loại món không có thì không gửi giá riêng.
        if (!variantOf(p, t)) continue;
        const price = parsePrice(row[t]);
        if (price === undefined) errors[`${p.id}:${t}`] = PRICE_ERROR;
        else item[PRICE_FIELD[t]] = price;
      }
      items.push(item);
    }
    // Món có trong menu nhưng danh sách món đang tải chưa có (vừa tạo ở máy khác): giữ nguyên, không bỏ ngầm.
    const known = new Set(catalog.map((p) => p.id));
    for (const i of menu.items) if (!known.has(i.product_id)) items.push(i);
    setNameError(nextName);
    setRowErrors(errors);
    setFormError(Object.keys(errors).length > 0 ? "Sửa các giá chưa hợp lệ rồi lưu lại" : undefined);
    if (nextName || Object.keys(errors).length > 0) return;
    save.mutate(items);
  }

  const count = catalog.filter((p) => rows[p.id]?.in).length;

  // Hộp nhân bản nằm ngoài form: sự kiện submit của nó nổi bọt qua portal trong cây React.
  return (
    <>
      <form
        noValidate
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h1 className="text-xl font-semibold">{menu.name}</h1>
          <Button type="button" variant="outline" onClick={() => setCopying(true)}>
            <Copy /> Nhân bản
          </Button>
        </div>

        <div className="max-w-md">
          <FormField id="menu-name" label="Tên menu" error={nameError}>
            <Input
              id="menu-name"
              autoComplete="off"
              value={name}
              aria-invalid={!!nameError}
              aria-describedby={nameError ? "menu-name-error" : undefined}
              onChange={(e) => {
                setName(e.target.value);
                setNameError(undefined);
              }}
            />
          </FormField>
        </div>

        <section className="space-y-2">
          <h2 className="font-medium">Quán đang dùng</h2>
          {menu.partners.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa quán nào dùng menu này. Chọn menu trong form sửa quán.</p>
          ) : (
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              {menu.partners.map((p) => (
                <li key={p.id}>
                  <Link
                    to={`/seller/partners/${encodeURIComponent(p.id)}`}
                    className="inline-flex min-h-6 items-center text-primary underline-offset-4 hover:underline"
                  >
                    {p.name}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="space-y-2">
          <div>
            <h2 className="font-medium">
              Món trong menu <span className="text-muted-foreground tabular-nums">({count})</span>
            </h2>
            <p className="text-sm text-muted-foreground">
              Để trống giá menu thì bán theo giá ở Bảng giá; đổi giá đó ở trang Bảng giá.
            </p>
          </div>
          {catalog.length === 0 ? (
            <p className="text-muted-foreground">
              Chưa có món nào.{" "}
              <Link to="/seller/products" className="text-primary underline-offset-4 hover:underline">
                Thêm món ở Bảng giá
              </Link>{" "}
              trước.
            </p>
          ) : (
            <div className="overflow-hidden rounded-lg border bg-background">
              <Table stacked>
                <TableHeader>
                  <TableRow>
                    <TableHead>Có trong menu</TableHead>
                    {TEMPERATURES.map((t) => (
                      <TableHead key={t}>
                        Giá menu <span aria-hidden="true">{TEMP_ICON[t]} </span>
                        {TEMP_TEXT[t]}
                      </TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {catalog.map((p) => {
                    const row = rows[p.id] ?? EMPTY_ROW;
                    const none = p.variants.length === 0;
                    const food = p.kind === "food";
                    return (
                      // Dưới sm: ô tích + tên cả hàng, rồi giá lạnh | giá nóng.
                      <TableRow key={p.id} className={cn("max-sm:grid-cols-2", !row.in && "text-muted-foreground")}>
                        <TableCell className="max-sm:col-span-2">
                          <div className="flex items-center gap-2">
                            <Checkbox
                              id={`in-${p.id}`}
                              checked={row.in}
                              aria-describedby={none ? `badge-${p.id}` : undefined}
                              onCheckedChange={(c) => setRow(p.id, { in: c === true })}
                            />
                            <Label htmlFor={`in-${p.id}`} className="min-h-6 font-normal">
                              {p.name}
                            </Label>
                            {none && (
                              <span id={`badge-${p.id}`} className="text-sm text-muted-foreground">
                                {food ? "Chưa có giá" : "Chưa có loại"}
                              </span>
                            )}
                          </div>
                        </TableCell>
                        {!none &&
                          variantKeysOf(p).map((t) => {
                            const v = variantOf(p, t);
                            const temp = isTemperature(t) ? t : null;
                            const word = temp ? TEMP_TEXT[temp].toLowerCase() : null;
                            if (!v) {
                              // Đồ ăn chưa có giá đã có dòng "Chưa có giá" (none), nên ở đây chỉ còn đồ uống.
                              return (
                                <TableCell key={t} className="text-sm text-muted-foreground">
                                  {temp && <span aria-hidden="true">{TEMP_ICON[temp]} </span>}
                                  Chưa có loại {word}
                                </TableCell>
                              );
                            }
                            const id = `price-${p.id}-${t}`;
                            const baseId = `${id}-base`;
                            const err = rowErrors[`${p.id}:${t}`];
                            return (
                              // Đồ ăn có một ô "Giá riêng" chiếm chỗ cả hai cột lạnh/nóng, nhãn luôn hiện.
                              <TableCell
                                key={t}
                                colSpan={temp ? undefined : 2}
                                className={cn(!temp && "max-sm:col-span-2")}
                              >
                                {temp ? (
                                  <Label htmlFor={id} className={cn("mb-1 sm:sr-only", TEMP_COLOR[temp])}>
                                    <span aria-hidden="true">
                                      {TEMP_ICON[temp]} {TEMP_TEXT[temp]}
                                    </span>
                                    <span className="sr-only">
                                      Giá menu {p.name} {word}
                                    </span>
                                  </Label>
                                ) : (
                                  <Label htmlFor={id} className="mb-1">
                                    Giá riêng<span className="sr-only"> {p.name}</span>
                                  </Label>
                                )}
                                <Input
                                  id={id}
                                  type="text"
                                  inputMode="numeric"
                                  className="w-full sm:w-36"
                                  placeholder={String(v.price)}
                                  value={row[t]}
                                  disabled={!row.in}
                                  aria-invalid={!!err}
                                  aria-describedby={err ? `${baseId} ${id}-error` : baseId}
                                  onChange={(e) => setRow(p.id, { [t]: e.target.value })}
                                />
                                <p id={baseId} className="mt-1 text-xs text-muted-foreground tabular-nums">
                                  Bảng giá {formatVND(v.price)}
                                  {v.volume_ml ? ` · ${v.volume_ml}ml` : ""}
                                  {!v.available && (
                                    <>
                                      {" "}
                                      <Badge variant="secondary">Hết</Badge>
                                    </>
                                  )}
                                </p>
                                <FieldError id={`${id}-error`} message={err} />
                              </TableCell>
                            );
                          })}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </section>

        <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-end gap-3 border-t bg-background/95 px-4 py-3">
          <FieldError message={formError} />
          <Button type="submit" disabled={save.isPending}>
            {save.isPending ? "Đang lưu…" : "Lưu menu"}
          </Button>
        </div>
      </form>
      <MenuNameDialog
        mode="duplicate"
        open={copying}
        defaultName={duplicateName(menu.name)}
        onOpenChange={setCopying}
        onSubmit={(newName) => duplicateMenu(menu.id, newName)}
      />
    </>
  );
}
