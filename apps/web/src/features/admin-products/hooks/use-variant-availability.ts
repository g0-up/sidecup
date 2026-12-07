import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { errorMessage } from "@/shared/api/errors";
import type { Temperature } from "@/shared/lib/product-badge";
import { cacheProduct, productsKey, setVariantAvailability, type Product } from "../api";

interface Vars {
  id: string;
  temperature: Temperature;
  available: boolean;
}

function setAvailable(qc: QueryClient, id: string, temperature: Temperature, available: boolean) {
  qc.setQueryData<Product[]>(productsKey, (list) =>
    list?.map((p) =>
      p.id === id
        ? { ...p, variants: p.variants.map((v) => (v.temperature === temperature ? { ...v, available } : v)) }
        : p,
    ),
  );
}

// Bật/tắt một loại là thao tác nóng giờ trưa: đổi ngay trên bảng giá, lỗi thì trả lại trạng thái cũ.
export function useVariantAvailability() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, temperature, available }: Vars) => setVariantAvailability(id, temperature, available),
    onMutate: async ({ id, temperature, available }: Vars) => {
      await qc.cancelQueries({ queryKey: productsKey });
      const was = qc
        .getQueryData<Product[]>(productsKey)
        ?.find((p) => p.id === id)
        ?.variants.find((v) => v.temperature === temperature)?.available;
      setAvailable(qc, id, temperature, available);
      return { was };
    },
    // Chỉ trả lại đúng ô đã gạt: lấy lại cả bản chụp cũ sẽ đè lên ô khác vừa được server xác nhận.
    onError: (err, { id, temperature }, ctx) => {
      if (ctx?.was !== undefined) setAvailable(qc, id, temperature, ctx.was);
      toast.error(`Không đổi được trạng thái món: ${errorMessage(err)}`);
    },
    onSuccess: (product) => cacheProduct(qc, product),
  });
}
