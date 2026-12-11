import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router";
import { errorMessage } from "@/shared/api/errors";
import { useDocumentHead } from "@/shared/hooks/use-document-head";
import { Button } from "@/shared/ui/button";
import { campaignKey, campaignKindsKey, getCampaign, listCampaignKinds } from "../api";
import { CampaignForm } from "../components/campaign-form";
import { availableKinds } from "../kinds/registry";
import { useLookups } from "../use-lookups";

// Trang tạo (/seller/campaigns/new) và sửa (/seller/campaigns/:id) ưu đãi.
export function Component() {
  const { id } = useParams();
  useDocumentHead({ title: `${id ? "Sửa" : "Tạo"} ưu đãi — Gọi nước` });
  const lookups = useLookups();
  const kinds = useQuery({ queryKey: campaignKindsKey, queryFn: ({ signal }) => listCampaignKinds(signal), staleTime: Infinity });
  const campaign = useQuery({
    queryKey: campaignKey(id ?? ""),
    queryFn: ({ signal }) => getCampaign(id!, signal),
    enabled: id !== undefined,
    // Không giữ cache khi rời trang: bật/tắt ở danh sách không tải lại bản chi tiết,
    // nên mở lại form phải đọc bản mới, kẻo lưu gửi lại trạng thái bật cũ.
    gcTime: 0,
  });

  const error = lookups.error ?? kinds.error ?? (id ? campaign.error : null);
  if (error) {
    return (
      <div role="alert" className="mx-auto max-w-6xl space-y-2 p-4">
        <p className="text-destructive">{errorMessage(error)}</p>
        <Button
          variant="outline"
          onClick={() => {
            lookups.refetch();
            if (kinds.error) void kinds.refetch();
            if (campaign.error) void campaign.refetch();
          }}
        >
          Thử lại
        </Button>
      </div>
    );
  }
  if (lookups.isPending || kinds.isPending || (id && campaign.isPending)) {
    return <p className="mx-auto max-w-6xl p-4 text-muted-foreground">Đang tải…</p>;
  }
  return (
    <CampaignForm
      key={id ?? "new"}
      initial={id ? (campaign.data ?? null) : null}
      kinds={availableKinds(kinds.data ?? [])}
      catalog={lookups.catalog}
      partners={lookups.partners}
    />
  );
}
