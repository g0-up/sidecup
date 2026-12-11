import type { ComponentType } from "react";
import type { Catalog, Errors } from "../rule-text";

// File này không được import ./registry (kể cả type): registry nạp các file loại, các file loại import từ đây.
// Thư mục kinds/ chỉ chứa file loại ưu đãi (.tsx, export default kindDef(...)); component dùng chung để ở components/.

export interface KindFormProps<C> {
  value: C;
  onChange: (c: C) => void;
  errors: Errors; // khoá theo đường dẫn lỗi của API, vd. "config.buy.qty"
  catalog: Catalog;
}

// KindForm: một loại ưu đãi phía web. Thêm loại mới = thêm một file .tsx trong thư mục này;
// mọi chỗ khác (thẻ chọn kiểu, câu quy tắc, gợi ý tên, kiểm tra) đọc qua interface này.
export interface KindForm<C = unknown> {
  kind: string; // khớp tên kind phía server
  label: string; // "Mua X tặng Y"
  description: string; // một câu giải thích cho người bán
  example: string; // ví dụ trên thẻ chọn kiểu
  defaults: () => C; // config mặc định, đúng JSON server nhận
  summary: (c: C, cat: Catalog) => string; // câu quy tắc trên thẻ danh sách và phần tóm tắt
  suggestName: (c: C, cat: Catalog) => string;
  validate: (c: C) => Errors; // kiểm tra tối thiểu trước khi gửi; server vẫn là nơi quyết định
  Form: ComponentType<KindFormProps<C>>;
}

// kindDef giữ kiểu config C khi khai báo, rồi đưa về KindForm chung cho registry.
export const kindDef = <C,>(k: KindForm<C>) => k as unknown as KindForm;
