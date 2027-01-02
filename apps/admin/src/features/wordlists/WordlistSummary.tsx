import dayjs from "dayjs";
import { Badge, Tag, Typography } from "@nyaapet/ui/admin/display";
import type { AdminWordlist } from "@tsz/types";
import { useContentTranslation } from "@/features/content/i18n";

export function WordlistId({
  id,
  full = false
}: {
  id: string;
  full?: boolean;
}) {
  return (
    <Typography.Text
      className="wordlists-id"
      title={id}
      copyable={{ text: id }}
    >
      {full ? id : id.slice(-8)}
    </Typography.Text>
  );
}
export function WordlistVisibility({ row }: { row: AdminWordlist }) {
  const { t } = useContentTranslation();
  const visible = row.wordlist.state === "published";
  return (
    <Badge
      status={visible ? "success" : "default"}
      text={t(visible ? "public" : "private")}
    />
  );
}
export function WordlistReviewState({ state }: { state: string }) {
  const { t } = useContentTranslation();
  switch (state) {
    case "none":
      return (
        <Typography.Text type="secondary">{t("not_applied")}</Typography.Text>
      );
    case "pending":
      return <Tag color="warning">{t("pending")}</Tag>;
    case "approved":
      return <Tag color="success">{t("review_approved")}</Tag>;
    case "rejected":
      return <Tag color="error">{t("review_rejected")}</Tag>;
    case "cancelled":
      return <Tag>{t("cancelled")}</Tag>;
    default:
      return <Tag>{state}</Tag>;
  }
}
export function WordlistTime({ value }: { value: string | null }) {
  if (!value) return <>—</>;
  const date = dayjs(value);
  return (
    <time dateTime={value} title={date.format("YYYY-MM-DD HH:mm:ss")}>
      {date.format("YYYY-MM-DD HH:mm")}
    </time>
  );
}
