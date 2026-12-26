import { useMeaningRemoval } from "./useMeaningRemoval";
import { localizedCatalogName } from "@/features/dictionary/part-of-speech/catalog";
import {
  useLexiconEditorTranslation,
  lexiconLocaleLabel
} from "@/features/dictionary/i18n/editor";
import { LexiconEditorModal } from "@/features/dictionary/LexiconEditorModal";
import { InlineSentenceExamples } from "./InlineSentenceExamples";
import { useSentenceDraftWorkspace } from "./sentenceDrafts";
import {
  examplePreviewLocale,
  sentenceQueryKey,
  sentenceStyles,
  translationStyle
} from "./sentenceModel";
import { SentenceReadingPreview } from "./SentenceReadingPreview";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { canAdminResourceAction } from "@tsz/shared/auth";
import type { NextSentence } from "@tsz/types";
import {
  Alert,
  Button,
  Flex,
  Skeleton,
  Space,
  Tag
} from "@tsz/ui/admin/display";
import { Input } from "@tsz/ui/admin/forms";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import { toRichTextV2 } from "@tsz/voice-editor/core";
import { MessageSquareText, Plus, Trash2 } from "lucide-react";
import { MeaningEmptyState } from "./MeaningEmptyState";
import { AdminTable } from "@/components/AdminTable";
import { useAuthStore, usePermission } from "@/lib/auth";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import {
  PronunciationPreviewControls,
  PronunciationPreviewProvider
} from "@/features/dictionary/word-creation/PronunciationPreview";
import { EntryDialectContext } from "@/features/settings/useDialectPreference";
import {
  MeaningSectionBody,
  MeaningSectionTitle
} from "@/features/dictionary/word-creation-v3/components/V3MeaningSection";
import { NextSentenceEditor } from "./NextSentenceEditor";
import "./sentences.css";
function SentenceResource({
  id,
  target: defaultTarget,
  review = false,
  medium,
  requests,
  actions
}: {
  id: string;
  target: string;
  review?: boolean;
  medium: string;
  requests: LexiconNextRequests;
  actions?: (source: NextSentence) => React.ReactNode;
}) {
  const { t, i18n } = useLexiconEditorTranslation();
  const actor = useAuthStore((s) => s.profile);
  const canRead = usePermission("sentences.access");
  const query = useQuery({
    queryKey: sentenceQueryKey(actor?.id, id),
    queryFn: () => requests.sentence(id),
    enabled: canRead,
    retry: false
  });
  const target =
    review && query.data
      ? examplePreviewLocale(defaultTarget, query.data.draft.variants)
      : defaultTarget;
  const catalog = useQuery({
    queryKey: ["admin-lexicon-next", "equivalent-catalog"],
    queryFn: requests.equivalentCatalog,
    enabled:
      canRead &&
      !!query.data?.draft.variants.find((v) => v.locale === target)?.metadata,
    staleTime: 5 * 60 * 1000,
    retry: false
  });
  if (!canRead)
    return <Alert type="warning" title={t("next_sentence_no_read")} />;
  if (query.isPending) return <Skeleton active paragraph={{ rows: 2 }} />;
  if (query.isError)
    return (
      <Alert
        type="error"
        title={query.error.message}
        action={
          <Button onClick={() => void query.refetch()}>{t("retry")}</Button>
        }
      />
    );
  const source = query.data;
  const variant = source.draft.variants.find((v) => v.locale === target);
  return (
    <Flex vertical gap={8}>
      {variant ? (
        <>
          <Space>
            {target !== defaultTarget && (
              <Tag>{lexiconLocaleLabel(target, t)}</Tag>
            )}
            <Tag>{variant.level}</Tag>
            <PronunciationPreviewControls
              pronunciationId={variant.id}
              recommendationArea="example"
              playbackOnly
              assetOnly
              dialect={target === "en-GB" ? "uk" : "us"}
              ariaLabelPrefix={t("next_sentence_for_locale", {
                locale: lexiconLocaleLabel(target, t)
              })}
              content={toRichTextV2(variant.content)}
              voiceProfile={variant.voice_profile}
              audioAssets={variant.audio_assets}
            />
            <RichTextReadOnly
              className="lexicon-next-sentence-text is-reading-size"
              value={variant.content}
            />
          </Space>
          {variant.metadata && (
            <>
              {catalog.isError && (
                <Alert
                  type="error"
                  title={t("next_sentence_catalog_failed")}
                  action={
                    <Button onClick={() => void catalog.refetch()}>
                      {t("retry")}
                    </Button>
                  }
                />
              )}
              <Space wrap>
                {(["register_ids", "domain_ids"] as const).flatMap((field) =>
                  variant.metadata![field].map((id) => {
                    const option = catalog.data?.[
                      field === "register_ids" ? "registers" : "domains"
                    ].find((row) => row.id === id);
                    return (
                      <Tag key={id}>
                        {option
                          ? localizedCatalogName(option, i18n.language)
                          : catalog.isPending
                            ? t("next_sentence_loading_tags")
                            : catalog.isError
                              ? t("next_sentence_tags_unavailable")
                              : t("next_sentence_missing_option")}
                      </Tag>
                    );
                  })
                )}
              </Space>
            </>
          )}
          {variant.translations
            .filter((v) => v.locale === medium && v.content.text.trim())
            .map((row) => (
              <div key={row.id}>
                <Space>
                  <Tag>
                    {translationStyle(row)
                      ? t(sentenceStyles[translationStyle(row)!])
                      : t("next_sentence_translation_invalid_freedom")}
                  </Tag>
                  {row.metadata != null && (
                    <span>{(row.metadata.freedom ?? 0).toFixed(1)}%</span>
                  )}
                  <RichTextReadOnly value={row.content} />
                </Space>
              </div>
            ))}
        </>
      ) : (
        <span>
          {t("next_sentence_no_example_for_locale", {
            locale: lexiconLocaleLabel(target, t)
          })}
        </span>
      )}
      {actions?.(source)}
    </Flex>
  );
}
export function SentenceExamplesPreview({
  detailsAvailable = false,
  review = false,
  meaningLevel,
  resources,
  ids,
  target,
  medium,
  requests,
  onEditLevel
}: {
  detailsAvailable?: boolean;
  review?: boolean;
  meaningLevel?: string;
  resources?: Record<string, NextSentence>;
  ids?: string[];
  target: string;
  medium: string;
  requests: LexiconNextRequests;
  onEditLevel?: (variantId: string) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  if (detailsAvailable && ids?.length)
    return (
      <SentenceReadingPreview
        review={review}
        ids={ids}
        resources={resources}
        target={target}
        medium={medium}
        meaningLevel={meaningLevel}
        requests={requests}
        onEditLevel={onEditLevel}
      />
    );
  return ids?.length ? (
    <EntryDialectContext.Provider
      value={target === "en-GB" ? "en-GB" : "en-US"}
    >
      <PronunciationPreviewProvider>
        <Flex vertical gap={16} aria-label={t("next_sentence_section_title")}>
          {ids.map((id) => (
            <SentenceResource
              review={review}
              key={id}
              id={id}
              target={target}
              medium={medium}
              requests={requests}
            />
          ))}
        </Flex>
      </PronunciationPreviewProvider>
    </EntryDialectContext.Provider>
  ) : null;
}
function SentencePicker({
  target,
  medium,
  ids,
  requests,
  onSelect,
  onClose
}: {
  target: string;
  medium: string;
  ids: string[];
  requests: LexiconNextRequests;
  onSelect: (id: string) => void | Promise<void>;
  onClose: () => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const [selecting, setSelecting] = useState(false);
  const [selectionError, setSelectionError] = useState<string>();
  const actor = useAuthStore((s) => s.profile);
  const [keyword, setKeyword] = useState("");
  const [selection, setSelection] = useState({ keyword: "", page: 1 });
  const query = useQuery({
    queryKey: [
      "admin-lexicon-next",
      "sentence-list",
      actor?.id,
      target,
      medium,
      selection
    ],
    queryFn: () =>
      requests.sentences({
        target_language: "en",
        target_locale: target,
        medium_locale: medium,
        ...selection,
        page_size: 20
      }),
    retry: false
  });
  return (
    <LexiconEditorModal
      open
      title={t("next_sentence_pick_english")}
      width={960}
      footer={null}
      onCancel={selecting ? undefined : onClose}
      closable={!selecting}
    >
      <Flex vertical gap={16}>
        <div className="lexicon-reference-search">
          <Space.Compact block>
            <Input
              aria-label={t("next_sentence_search")}
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              onPressEnter={() => setSelection({ keyword, page: 1 })}
            />
            <Button onClick={() => setSelection({ keyword, page: 1 })}>
              {t("next_sentence_search_action")}
            </Button>
          </Space.Compact>
        </div>
        {selectionError && <Alert type="error" title={selectionError} />}
        {query.isError && (
          <Alert
            type="error"
            title={query.error.message}
            action={
              <Button onClick={() => void query.refetch()}>{t("retry")}</Button>
            }
          />
        )}
        {!query.isError && (
          <AdminTable
            tableId="next-sentence-picker"
            className="next-sentence-picker"
            showColumnSettings={false}
            rowKey="id"
            loading={query.isPending}
            dataSource={query.data?.items ?? []}
            columns={[
              {
                title: t("next_sentence_example"),
                key: "content",
                render: (_, row) => (
                  <RichTextReadOnly
                    className="lexicon-next-sentence-text is-reading-size"
                    value={row.content}
                  />
                )
              },
              { title: t("next_editor_level"), dataIndex: "level", width: 80 },
              {
                title: t("next_sentence_reference_count"),
                dataIndex: "reference_count",
                width: 112
              },
              {
                title: t("actions"),
                key: "action",
                render: (_, row) => (
                  <Button
                    disabled={selecting || ids.includes(row.id)}
                    onClick={() => {
                      setSelecting(true);
                      setSelectionError(undefined);
                      void Promise.resolve(onSelect(row.id))
                        .catch((e: unknown) =>
                          setSelectionError(
                            e instanceof Error
                              ? e.message
                              : t("next_sentence_load_failed")
                          )
                        )
                        .finally(() => setSelecting(false));
                    }}
                  >
                    {ids.includes(row.id)
                      ? t("next_sentence_linked")
                      : t("next_sentence_link")}
                  </Button>
                )
              }
            ]}
            pagination={{
              current: selection.page,
              pageSize: 20,
              total: query.data?.pagination.total ?? 0,
              onChange: (page) =>
                setSelection((current) => ({ ...current, page }))
            }}
          />
        )}
      </Flex>
    </LexiconEditorModal>
  );
}
export function MeaningSentenceExamples({
  detailsAvailable = false,
  ids = [],
  target,
  medium,
  disabled,
  associationsAvailable = false,
  requests,
  onChange,
  registerLeaveGuard
}: {
  detailsAvailable?: boolean;
  ids?: string[];
  target: string;
  medium: string;
  disabled: boolean;
  associationsAvailable?: boolean;
  requests: LexiconNextRequests;
  onChange: (ids: string[]) => void;
  registerLeaveGuard?: (guard?: () => Promise<boolean>) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const workspace = useSentenceDraftWorkspace();
  const removal = useMeaningRemoval();
  const actor = useAuthStore((s) => s.profile);
  const canRead = usePermission("sentences.access");
  const canCreate = usePermission("sentences.create");
  const client = useQueryClient();
  const [collapsed, setCollapsed] = useState(false);
  const [editing, setEditing] = useState<{ source: NextSentence | null }>();
  const [picking, setPicking] = useState(false);
  const validTarget = target === "en-GB" || target === "en-US";
  if (workspace)
    return (
      <>
        <InlineSentenceExamples
          ids={ids}
          target={target}
          medium={medium}
          requests={requests}
          disabled={disabled || !validTarget}
          associationsAvailable={associationsAvailable}
          onChange={onChange}
          onPick={() => setPicking(true)}
          registerLeaveGuard={registerLeaveGuard}
        />
        {picking && (
          <SentencePicker
            target={target}
            medium={medium}
            ids={ids}
            requests={requests}
            onSelect={(id) => {
              return requests.sentence(id).then((source) => {
                workspace.importResource(source);
                if (!ids.includes(id)) onChange([...ids, id]);
                setPicking(false);
              });
            }}
            onClose={() => setPicking(false)}
          />
        )}
      </>
    );
  return (
    <>
      <MeaningSectionTitle
        label={t("next_sentence_section_title")}
        count={ids.length}
        unit={t(
          ids.length === 1 ? "meaning_content_one" : "next_editor_content_unit"
        )}
        collapsed={collapsed}
        onToggle={() => setCollapsed((v) => !v)}
      />
      {!collapsed && (
        <MeaningSectionBody collapsed={false}>
          <Flex vertical gap={16}>
            <EntryDialectContext.Provider
              value={target === "en-GB" ? "en-GB" : "en-US"}
            >
              <PronunciationPreviewProvider>
                {ids.map((id, index) => (
                  <SentenceResource
                    key={id}
                    id={id}
                    target={target}
                    medium={medium}
                    requests={requests}
                    actions={(source) => (
                      <Space>
                        <Button
                          disabled={
                            disabled ||
                            !validTarget ||
                            !canAdminResourceAction(
                              actor,
                              "sentences",
                              "edit",
                              source.owner_id
                            )
                          }
                          onClick={() => setEditing({ source })}
                        >
                          {t("next_sentence_edit")}
                        </Button>
                        <Button
                          danger
                          icon={<Trash2 />}
                          disabled={disabled}
                          onClick={() =>
                            removal.example({
                              source,
                              index,
                              target,
                              medium,
                              remove: () =>
                                onChange(ids.filter((value) => value !== id))
                            })
                          }
                        >
                          {t("next_sentence_unreference")}
                        </Button>
                      </Space>
                    )}
                  />
                ))}
              </PronunciationPreviewProvider>
            </EntryDialectContext.Provider>
            {!canRead && (
              <Alert type="warning" title={t("next_sentence_no_read")} />
            )}
            {canRead && !ids.length && (
              <MeaningEmptyState
                icon={MessageSquareText}
                description={t("panel_no_linked_examples_yet")}
              />
            )}
            <Space>
              <Button
                icon={<Plus />}
                disabled={disabled || !validTarget || !canCreate || !canRead}
                onClick={() => setEditing({ source: null })}
              >
                {t("panel_add_example")}
              </Button>
              <Button
                disabled={disabled || !validTarget || !canRead}
                onClick={() => setPicking(true)}
              >
                {t("next_sentence_pick_existing")}
              </Button>
            </Space>
          </Flex>
        </MeaningSectionBody>
      )}
      {editing && validTarget && (
        <NextSentenceEditor
          entryText
          source={editing.source}
          detailsAvailable={detailsAvailable}
          associationsAvailable={associationsAvailable}
          target={target}
          medium={medium}
          requests={requests}
          registerLeaveGuard={registerLeaveGuard}
          onClose={() => setEditing(undefined)}
          onSaved={(source) => {
            client.setQueryData(sentenceQueryKey(actor?.id, source.id), source);
            void client.invalidateQueries({
              queryKey: ["admin-lexicon-next", "sentence-list"]
            });
            if (!ids.includes(source.id)) onChange([...ids, source.id]);
            setEditing(undefined);
          }}
        />
      )}
      {picking && (
        <SentencePicker
          target={target}
          medium={medium}
          ids={ids}
          requests={requests}
          onSelect={(id) => {
            onChange([...ids, id]);
            setPicking(false);
          }}
          onClose={() => setPicking(false)}
        />
      )}
    </>
  );
}
