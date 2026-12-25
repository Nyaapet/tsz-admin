import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { HttpError } from "@tsz/api-client";
import type { NextInboundReference } from "@tsz/types";
import {
  Alert,
  Button,
  Card,
  EmptyState,
  Flex,
  Result,
  Skeleton,
  Space,
  Tag,
  Typography
} from "@tsz/ui/admin/display";
import { Drawer } from "@tsz/ui/admin/overlays";
import { Pagination } from "@tsz/ui/admin/table";
import { useLexiconListTranslation } from "@/features/dictionary/i18n/list";
import { highlightReferenceSegments } from "@/features/dictionary/referenceText";
import { relationLabel } from "@/features/dictionary/word-creation-v3/presentation";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { useAuthStore } from "@/lib/auth";
import { adminAuthorizationIdentity } from "@/lib/adminAuthorization";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import "./sentences.css";

const PAGE_SIZE = 20;

function referenceKey(reference: NextInboundReference) {
  return [
    reference.kind,
    reference.source_id,
    reference.source_node_id,
    reference.link_id,
    reference.relation_type,
    reference.target_meaning_id,
    reference.target_form_id,
    reference.target_variant_id
  ].join("/");
}

function ReferenceCard({
  reference,
  languageSearch
}: {
  reference: NextInboundReference;
  languageSearch: string;
}) {
  const { t } = useLexiconListTranslation();
  const { t: editorT } = useLexiconEditorTranslation();
  const sentence = reference.kind === "sentence";
  const params = new URLSearchParams(languageSearch);
  if (reference.source_medium_locale) {
    params.set("medium_locale", reference.source_medium_locale);
  }
  params.set("step", "meanings");

  return (
    <Card size="small">
      <Space direction="vertical" size="small">
        <Space wrap size={4}>
          <Tag>
            {reference.relation_type
              ? relationLabel(reference.relation_type, editorT)
              : t(`next_reference_kind_${reference.kind}`)}
          </Tag>
          {reference.in_draft && <Tag>{t("next_reference_draft")}</Tag>}
          {reference.in_publication && (
            <Tag color="success">{t("next_reference_publication")}</Tag>
          )}
          {reference.source_archived && (
            <Tag>{t("next_reference_archived")}</Tag>
          )}
        </Space>
        {!sentence && (
          <Link
            to={`/lexicon-next/${reference.source_id}?${params}`}
            className="tsz-words"
          >
            {reference.source_name ?? t("unnamed_entry")}
          </Link>
        )}
        {reference.source_text ? (
          <Typography.Text
            className={sentence ? "lexicon-next-sentence-text" : "tsz-entry-en"}
          >
            {highlightReferenceSegments(
              reference.source_text,
              reference.source_segments
            )}
          </Typography.Text>
        ) : sentence ? (
          <Typography.Text type="secondary">
            {t("next_reference_sentence_unavailable")}
          </Typography.Text>
        ) : null}
        <Space wrap>
          {reference.target_meaning_id && (
            <Typography.Text type="secondary">
              {t("next_reference_target_meaning", {
                label:
                  reference.target_meaning_label ?? reference.target_meaning_id
              })}
            </Typography.Text>
          )}
          {reference.target_form_id && (
            <Typography.Text type="secondary">
              {t("next_reference_target_form", {
                label: reference.target_form_label ?? reference.target_form_id
              })}
            </Typography.Text>
          )}
          {!reference.target_meaning_id && !reference.target_form_id && (
            <Typography.Text type="secondary">
              {t("next_reference_target_entry")}
            </Typography.Text>
          )}
        </Space>
      </Space>
    </Card>
  );
}

export function EntryReferencesDrawer({
  entry,
  languageSearch,
  load,
  onClose
}: {
  entry: { id: string; label: string };
  languageSearch: string;
  load: LexiconNextRequests["inboundReferences"];
  onClose: () => void;
}) {
  const { t } = useLexiconListTranslation();
  const actor = useAuthStore((state) => state.profile);
  const [open, setOpen] = useState(true);
  const [page, setPage] = useState(1);
  const result = useQuery({
    queryKey: [
      "admin-lexicon-next-inbound-references",
      adminAuthorizationIdentity(actor),
      entry.id,
      page
    ],
    queryFn: ({ signal }) =>
      load(entry.id, { page, page_size: PAGE_SIZE }, signal),
    gcTime: 0,
    enabled: open,
    retry: false,
    refetchOnWindowFocus: false
  });
  const data = result.data;
  const forbidden =
    result.error instanceof HttpError && result.error.status === 403;
  const lastPage = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : page;

  return (
    <Drawer
      open={open}
      title={t("next_reference_title", { label: entry.label })}
      onClose={() => setOpen(false)}
      afterOpenChange={(visible) => {
        if (!visible) onClose();
      }}
      destroyOnHidden
      size="min(640px, calc(100vw - 32px))"
    >
      <Flex vertical gap="middle">
        {result.isPending ? (
          <Card size="small">
            <Skeleton active />
          </Card>
        ) : forbidden ? (
          <Result status="403" title={t("next_reference_forbidden")} />
        ) : result.isError ? (
          <Alert
            type="error"
            showIcon
            title={t("next_reference_failed")}
            action={
              <Button
                loading={result.isFetching}
                onClick={() => void result.refetch()}
              >
                {t("retry")}
              </Button>
            }
          />
        ) : data ? (
          <>
            {!data.sentence_references_visible && (
              <Alert
                type="info"
                showIcon
                title={t("next_reference_sentence_permission")}
              />
            )}
            {data.total === 0 ? (
              <EmptyState
                description={t(
                  data.sentence_references_visible
                    ? "next_reference_empty"
                    : "next_reference_visible_empty"
                )}
              />
            ) : (
              <>
                <Typography.Text type="secondary">
                  {t("next_reference_count", { count: data.total })}
                </Typography.Text>
                {data.items.map((reference) => (
                  <ReferenceCard
                    key={referenceKey(reference)}
                    reference={reference}
                    languageSearch={languageSearch}
                  />
                ))}
                {page > lastPage ? (
                  <Button onClick={() => setPage(lastPage)}>
                    {t("next_reference_last_page")}
                  </Button>
                ) : (
                  data.total > PAGE_SIZE && (
                    <Pagination
                      size="small"
                      current={page}
                      total={data.total}
                      pageSize={PAGE_SIZE}
                      showSizeChanger={false}
                      onChange={setPage}
                    />
                  )
                )}
              </>
            )}
          </>
        ) : null}
      </Flex>
    </Drawer>
  );
}
