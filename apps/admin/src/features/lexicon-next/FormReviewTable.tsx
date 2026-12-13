import { Button, Card, Tabs, Typography } from "@tsz/ui/admin/display";
import { Dropdown } from "@tsz/ui/admin/overlays";
import { ChevronDown } from "lucide-react";
import { convertDictionaryToUnified } from "@tsz/shared";
import { AdminTable } from "@/components/AdminTable";
import { usePartOfSpeechLabel } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { useFormTypeLabel } from "@/features/dictionary/part-of-speech/FormTypeLabels";
import type { FormReview, ReviewRow } from "./useFormReview";
import {
  FormConversation,
  ReviewActions,
  ReviewStatus
} from "./FormConversation";

function Spelling({ row, label }: { row: ReviewRow; label: string }) {
  const { uk, us } = row.current;
  const ask = (dialect: "uk" | "us") =>
    row.open({ dialect, field: "spelling" });
  if (uk.spelling === us.spelling)
    return (
      <Dropdown
        trigger={["click"]}
        menu={{
          items: [
            { key: "uk", label: "询问英式拼写" },
            { key: "us", label: "询问美式拼写" }
          ],
          onClick: ({ key }) => ask(key === "uk" ? "uk" : "us")
        }}
      >
        <Button
          type="text"
          size="small"
          disabled={row.disabled}
          aria-label={"询问" + label + "拼写"}
          className="form-review-value"
        >
          <strong className="tsz-words">{uk.spelling}</strong>
          <ChevronDown size={13} aria-hidden="true" />
        </Button>
      </Dropdown>
    );
  return (
    <div className="form-review-spellings">
      {(["uk", "us"] as const).map((side) => (
        <Button
          key={side}
          type="text"
          size="small"
          className="form-review-value"
          aria-label={
            "询问" + label + (side === "uk" ? "英式" : "美式") + "拼写"
          }
          disabled={row.disabled}
          onClick={() => ask(side)}
        >
          <Typography.Text type="secondary">
            {side === "uk" ? "英" : "美"}
          </Typography.Text>
          <strong className="tsz-words">{row.current[side].spelling}</strong>
        </Button>
      ))}
    </div>
  );
}

function Sound({
  row,
  label,
  side
}: {
  row: ReviewRow;
  label: string;
  side: "uk" | "us";
}) {
  const { spelling, dict_phonetic: ipa } = row.current[side];
  const result = convertDictionaryToUnified(ipa, spelling, side, "citation");
  const value = result.ok ? result.value : ipa;
  const name = side === "uk" ? "英式" : "美式";
  return (
    <Button
      type="text"
      size="small"
      disabled={row.disabled}
      className="form-review-value"
      aria-label={"询问" + label + name + "音标"}
      title={name + "词典音标 · " + (ipa || "待补充")}
      onClick={() => row.open({ dialect: side, field: "dict_phonetic" })}
    >
      <span className="form-review-mobile-label">{name}</span>
      <span className="tsz-phonetics">
        {value ? (value.startsWith("/") ? value : "/" + value + "/") : "待补充"}
      </span>
    </Button>
  );
}

export function FormReviewTable({
  review,
  title
}: {
  review: FormReview;
  title: string;
}) {
  const posLabel = usePartOfSpeechLabel();
  const formLabel = useFormTypeLabel();
  const label = (r: ReviewRow) => formLabel(r.current.form_type);
  const items = review.groups.map(({ pos, rows }) => {
    const saved = rows.filter(
      (r) => r.configured && !r.data.versions.length
    ).length;
    const waiting = rows.filter(
      (r) => r.data.proposal || r.data.editing
    ).length;
    return {
      key: pos,
      label: posLabel(pos) + (waiting ? " · " + waiting + " 待确认" : ""),
      children: (
        <Card
          size="small"
          className="form-review-card"
          title={
            <h2>
              {posLabel(pos)}
              <span>{rows.length} 个词形</span>
            </h2>
          }
          extra={
            <Typography.Text type="secondary">
              {saved > 0 ? "已配置 " + saved + " 条 · " : ""}逐字正音
            </Typography.Text>
          }
        >
          <AdminTable<ReviewRow>
            tableId="lexicon-form-review"
            showColumnSettings={false}
            rowKey="key"
            size="middle"
            pagination={false}
            dataSource={rows}
            tableLayout="fixed"
            caption={<span className="sr-only">{title}</span>}
            onRow={(row) => ({
              className: row.active ? "form-review-selected" : ""
            })}
            expandable={{
              showExpandColumn: false,
              expandedRowKeys: review.active ? [review.active.key] : [],
              expandedRowRender: (row) => (
                <FormConversation label={label(row)} row={row} />
              )
            }}
            columns={[
              {
                key: "type",
                title: "词形",
                width: "19%",
                render: (_, row) => (
                  <div className="form-review-type">
                    <strong>{label(row)}</strong>
                    <ReviewStatus row={row} />
                  </div>
                )
              },
              {
                key: "spelling",
                title: "拼写",
                width: "23%",
                render: (_, row) => <Spelling row={row} label={label(row)} />
              },
              {
                key: "uk",
                title: "英式发音",
                render: (_, row) => (
                  <Sound row={row} label={label(row)} side="uk" />
                )
              },
              {
                key: "us",
                title: "美式发音",
                render: (_, row) => (
                  <Sound row={row} label={label(row)} side="us" />
                )
              },
              {
                key: "actions",
                title: "操作",
                width: 136,
                align: "right",
                render: (_, row) => (
                  <ReviewActions row={row} label={label(row)} />
                )
              }
            ]}
          />
        </Card>
      )
    };
  });
  return items.length === 1 ? (
    items[0]!.children
  ) : (
    <Tabs size="small" items={items} />
  );
}
