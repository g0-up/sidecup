import type { KindForm } from "./define";

export type { KindForm, KindFormProps } from "./define";

// Tự nạp mọi file loại trong thư mục này.
const mods = import.meta.glob<{ default: KindForm }>(["./*.tsx", "!./*.test.tsx"], { eager: true });
export const kindForms: KindForm[] = Object.values(mods).map((m) => m.default);

export const kindForm = (kind: string | null | undefined) => kindForms.find((k) => k.kind === kind);

// Loại hiển thị: có ở cả server và web, giữ thứ tự của server.
export function availableKinds(server: { kind: string }[]): KindForm[] {
  return server.map((s) => kindForm(s.kind)).filter((k): k is KindForm => k !== undefined);
}
