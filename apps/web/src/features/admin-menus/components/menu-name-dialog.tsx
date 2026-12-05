import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { productsKey } from "@/features/admin-products/api";
import { FormField } from "@/features/admin-products/form-field";
import { errorMessage, isApiError } from "@/shared/api/errors";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { menuKey, menusKey, type MenuDetail } from "../api";

const COPY = {
  create: {
    title: "Thêm menu",
    description: "Đặt tên rồi chọn món cho menu ở trang tiếp theo.",
    submit: "Tạo menu",
    done: "Đã tạo menu",
  },
  duplicate: {
    title: "Nhân bản menu",
    description: "Bản sao có cùng món và giá riêng, chưa gán cho quán nào.",
    submit: "Nhân bản",
    done: "Đã nhân bản menu",
  },
} as const;

interface Props {
  mode: "create" | "duplicate";
  open: boolean;
  defaultName: string;
  onOpenChange: (open: boolean) => void;
  // Gọi API tạo hoặc nhân bản; thành công thì mở menu mới để sửa.
  onSubmit: (name: string) => Promise<MenuDetail>;
}

export function MenuNameDialog({ open, onOpenChange, ...rest }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>{open && <NameForm {...rest} onCancel={() => onOpenChange(false)} />}</DialogContent>
    </Dialog>
  );
}

function NameForm({ mode, defaultName, onSubmit, onCancel }: Omit<Props, "open" | "onOpenChange"> & { onCancel: () => void }) {
  const copy = COPY[mode];
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string>();
  const qc = useQueryClient();
  const navigate = useNavigate();

  const save = useMutation({
    mutationFn: onSubmit,
    onSuccess: (menu) => {
      qc.setQueryData(menuKey(menu.id), menu);
      void qc.invalidateQueries({ queryKey: menusKey, exact: true });
      // Bản sao thêm menu_ids cho các món; form món không được gửi lại danh sách cũ.
      void qc.invalidateQueries({ queryKey: productsKey });
      toast.success(copy.done);
      onCancel();
      navigate(`/seller/menus/${encodeURIComponent(menu.id)}`);
    },
    onError: (err) => {
      const field = isApiError(err) && err.status === 422 ? err.fields.name : undefined;
      if (field) setError(field);
      else toast.error(errorMessage(err));
    },
  });

  return (
    <form
      noValidate
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const trimmed = name.trim();
        if (!trimmed) return setError("Nhập tên menu");
        if (trimmed.length > 100) return setError("Tên menu tối đa 100 ký tự");
        setError(undefined);
        save.mutate(trimmed);
      }}
    >
      <DialogHeader>
        <DialogTitle>{copy.title}</DialogTitle>
        <DialogDescription>{copy.description}</DialogDescription>
      </DialogHeader>
      <FormField id="menu-name-new" label="Tên menu" error={error}>
        <Input
          id="menu-name-new"
          autoComplete="off"
          value={name}
          aria-invalid={!!error}
          aria-describedby={error ? "menu-name-new-error" : undefined}
          onChange={(e) => setName(e.target.value)}
        />
      </FormField>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Huỷ
        </Button>
        <Button type="submit" disabled={save.isPending}>
          {save.isPending ? "Đang lưu…" : copy.submit}
        </Button>
      </DialogFooter>
    </form>
  );
}
