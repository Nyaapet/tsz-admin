import { AdminRequestError } from "@/components/AdminRequestError";
import {
  useLexiconEditorTranslation,
  defaultLexiconEditorTranslation,
  type LexiconEditorTranslation
} from "../dictionary/i18n/editor";
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { PlusIcon } from "lucide-react";
import {
  Alert,
  Button,
  Empty,
  Flex,
  Space,
  Tag,
  Typography
} from "@tsz/ui/admin/display";
import { App, Popover, Tooltip } from "@tsz/ui/admin/overlays";
import { Pagination } from "@tsz/ui/admin/table";
import type { AdminWordV3, SharedSentence } from "@tsz/types";
import { canAdminResourceAction, hasAdminPermission } from "@tsz/shared/auth";
import { api, useAuthStore } from "@/lib/auth";
import {
  MeaningSectionBody,
  MeaningSectionTitle
} from "../dictionary/word-creation-v3/components/V3MeaningSection";
import { V3EnglishTextPreview } from "../dictionary/word-creation-v3/components/V3EnglishTextPreview";
import { SentenceEditor } from "./SentenceEditor";
import { V3RowIndex } from "../dictionary/word-creation-v3/components/V3RowIndex";
import "./WordSentences.css";

const PAGE_SIZE = 5;
function translationBands(
  t: LexiconEditorTranslation = defaultLexiconEditorTranslation
) {
  return [
    { band: "word_for_word", label: t("panel_w") },
    { band: "balanced_fluency", label: t("panel_b") },
    { band: "adapted_creation", label: t("panel_a") }
  ] as const;
}

export function WordSentences({
  sourceWord,
  meaningId,
  editor,
  onOpen,
  onClose,
  readOnly: requestedReadOnly,
  registerLeaveGuard,
  focusSentenceId,
  onFocusHandled
}: {
  sourceWord: AdminWordV3;
  meaningId: string;
  editor?: SharedSentence | "new";
  onOpen: (editor: SharedSentence | "new") => void;
  onClose: () => void;
  readOnly?: boolean;
  registerLeaveGuard?: (guard?: () => Promise<boolean>) => void;
  /** 引用跳转落点：展开区块并直接打开这条例句，不依赖它在哪一页。 */
  focusSentenceId?: string;
  onFocusHandled?: () => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const profile = useAuthStore((state) => state.profile);
  const canReadAll = hasAdminPermission(profile, "sentences.access");
  const readOnly = requestedReadOnly || !canReadAll;
  const canRead =
    canReadAll || hasAdminPermission(profile, "sentences.read_published");
  const canCreate =
    !readOnly && hasAdminPermission(profile, "sentences.create");
  const canEditWord =
    !readOnly &&
    canAdminResourceAction(profile, "words", "edit", sourceWord.created_by);
  const canEditSentence = (sentence: SharedSentence) =>
    !readOnly &&
    (["edit", "associate"] as const).some((action) =>
      canAdminResourceAction(
        profile,
        "sentences",
        action,
        sentence.created_by_admin_id
      )
    );
  const entryId = sourceWord.id;
  const savedMeaning = sourceWord.meanings.pos
    .flatMap((pos) => pos.meanings)
    .find((meaning) => meaning.id === meaningId);
  const { message, modal } = App.useApp();
  const client = useQueryClient();
  const [collapsed, setCollapsed] = useState(false);
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: [
      "shared-sentences",
      entryId,
      meaningId,
      sourceWord.revision,
      page,
      readOnly
    ],
    queryFn: () =>
      api.sentences.list({
        view: readOnly ? "published" : "draft",
        entry_id: entryId,
        meaning_id: meaningId,
        page,
        page_size: PAGE_SIZE
      }),
    enabled: !!savedMeaning && canRead
  });
  const rows = query.data?.items ?? [];
  const selectedIndex =
    typeof editor === "object"
      ? rows.findIndex((item) => item.id === editor.id)
      : -1;
  const editorIndex =
    selectedIndex < 0 ? undefined : (page - 1) * PAGE_SIZE + selectedIndex;
  const refresh = () => {
    void client.invalidateQueries({ queryKey: ["shared-sentences"] });
    // 例句关联改了，本词条被引用的节点也跟着变：让向导的引用索引重取，禁用态即时更新。
    void client.invalidateQueries({
      queryKey: ["inbound-references", entryId]
    });
  };
  const failure = (error: unknown) => {
    void message.error(
      error instanceof Error ? (
        <AdminRequestError error={error} />
      ) : (
        t("panel_operation_failed_try_again")
      )
    );
  };
  const edit = async (item: SharedSentence) => {
    try {
      onOpen(await api.sentences.get(item.id, "draft"));
    } catch (error) {
      failure(error);
    }
  };
  useEffect(() => {
    if (!focusSentenceId || !canRead) return;
    let cancelled = false;
    setCollapsed(false);
    void api.sentences
      .get(focusSentenceId, readOnly ? "published" : "draft")
      .then((sentence) => {
        if (!cancelled) onOpen(sentence);
      })
      .catch((error: unknown) => {
        if (!cancelled) failure(error);
      })
      .finally(() => {
        if (!cancelled) onFocusHandled?.();
      });
    return () => {
      cancelled = true;
    };
    // 只按目标例句 id 触发；onOpen / onFocusHandled 每次渲染都是新函数。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusSentenceId]);
  const remove = (item: SharedSentence) => {
    const confirmation = modal.confirm({
      title: t("panel_remove_this_example_from_the_current_meaning"),
      content: t(
        "panel_removal_only_updates_this_entry_s_draft_and_applies_after_publishing_the_en"
      ),
      onOk: (close) => {
        confirmation.update({
          okButtonProps: { loading: true },
          cancelButtonProps: { disabled: true }
        });
        void api.sentences
          .setVisibility(entryId, item.id, {
            base_revision: sourceWord.revision,
            hidden: true,
            meaning_id: meaningId
          })
          .then(() => {
            setPage(1);
            void client.invalidateQueries({ queryKey: ["admin-words"] });
            refresh();
            close();
          })
          .catch((error: unknown) => {
            void failure(error);
            confirmation.update({
              okButtonProps: { loading: false },
              cancelButtonProps: { disabled: false }
            });
          });
      }
    });
  };
  if (!canRead)
    return (
      <Alert
        type="info"
        title={t("panel_example_viewing_permission_is_required")}
      />
    );
  return (
    <section
      className={`word-meaning-section${collapsed ? " is-collapsed" : ""}`}
      data-sentence-entry-id={entryId}
      data-sentence-meaning-id={meaningId}
    >
      <MeaningSectionTitle
        label={t("panel_examples_2")}
        count={query.data?.total ?? 0}
        unit={t("row_count_unit", { count: query.data?.total ?? 0 })}
        collapsed={collapsed}
        onToggle={() => setCollapsed(!collapsed)}
      />
      <MeaningSectionBody collapsed={collapsed}>
        {editor && (editor === "new" ? canCreate : canEditSentence(editor)) && (
          <SentenceEditor
            key={editor === "new" ? "new" : `${editor.id}:${editor.revision}`}
            sourceWord={sourceWord}
            sourceMeaningId={meaningId}
            rowIndex={editorIndex}
            initialLevel={savedMeaning?.level}
            registerLeaveGuard={registerLeaveGuard}
            sentence={editor === "new" ? undefined : editor}
            onClose={onClose}
            onSaved={() => {
              if (editor === "new") setPage(1);
              onClose();
              refresh();
            }}
          />
        )}
        <Flex vertical gap="small">
          {savedMeaning && (
            <Typography.Text type="secondary">
              {t(
                "panel_saving_only_updates_the_example_draft_display_updates_after_publishing_the"
              )}
            </Typography.Text>
          )}
          {query.isError && (
            <Alert
              type="error"
              title={t("panel_could_not_load_examples")}
              action={
                <Button onClick={() => void query.refetch()}>
                  {t("panel_try_again")}
                </Button>
              }
            />
          )}
          {query.isSuccess && !rows.length && !query.isFetching && (
            <Empty description={t("panel_no_linked_examples_yet")} />
          )}
          {rows.map((item, index) => (
            <Flex
              key={item.id}
              vertical
              gap={12}
              className="shared-sentence-row"
            >
              <Flex
                align="center"
                justify="space-between"
                gap="small"
                className="shared-sentence-header"
              >
                <Space size={8}>
                  <V3RowIndex index={(page - 1) * PAGE_SIZE + index} />
                  <Tag>{item.content.sentence.level}</Tag>
                </Space>
                {!readOnly && (
                  <Space>
                    <Button
                      disabled={!canEditSentence(item)}
                      size="small"
                      onClick={() => void edit(item)}
                    >
                      {t("panel_edit")}
                    </Button>
                    <Popover
                      content={t(
                        "panel_remove_from_current_meaning_applies_after_publishing_the_entry"
                      )}
                      trigger="hover"
                    >
                      <Button
                        size="small"
                        disabled={!canEditWord}
                        onClick={() => remove(item)}
                      >
                        {t("panel_remove")}
                      </Button>
                    </Popover>
                  </Space>
                )}
              </Flex>
              <Flex vertical gap={12} style={{ minWidth: 0 }}>
                <div className="shared-sentence-english">
                  <V3EnglishTextPreview
                    value={item.content.sentence.en_text}
                    hideCommonDialect
                    showPlayback
                  />
                </div>
                <Flex vertical gap={8} className="shared-sentence-translations">
                  {translationBands(t).flatMap(({ band, label }) =>
                    item.content.sentence.zh_translations
                      .filter(
                        (translation) =>
                          translation.band === band &&
                          translation.content.text.trim()
                      )
                      .map((translation) => (
                        <Flex
                          key={translation.id}
                          role="group"
                          aria-label={t("panel_translation_3", { p0: label })}
                          align="start"
                          gap={10}
                          className="shared-sentence-translation"
                        >
                          <Tag
                            color="blue"
                            style={{ marginInlineEnd: 0, flexShrink: 0 }}
                          >
                            {label}
                          </Tag>
                          <Typography.Text
                            type="secondary"
                            style={{ whiteSpace: "pre-wrap" }}
                          >
                            {translation.content.text}
                          </Typography.Text>
                        </Flex>
                      ))
                  )}
                </Flex>
              </Flex>
            </Flex>
          ))}
          {(query.data?.total ?? 0) > PAGE_SIZE && (
            <Pagination
              size="small"
              current={page}
              pageSize={PAGE_SIZE}
              total={query.data?.total}
              onChange={setPage}
              showSizeChanger={false}
            />
          )}
          {canCreate && (
            <Tooltip
              title={
                !savedMeaning
                  ? t("panel_save_the_meaning_before_adding_examples")
                  : undefined
              }
              trigger={["hover", "focus"]}
            >
              <span
                style={{
                  display: "block",
                  cursor: !savedMeaning ? "not-allowed" : undefined
                }}
                tabIndex={!savedMeaning ? 0 : undefined}
              >
                <Button
                  block
                  type="dashed"
                  className="word-section-add-button"
                  icon={<PlusIcon aria-hidden />}
                  disabled={!savedMeaning}
                  style={!savedMeaning ? { pointerEvents: "none" } : undefined}
                  onClick={() => onOpen("new")}
                >
                  {t("panel_add_example")}
                </Button>
              </span>
            </Tooltip>
          )}
        </Flex>
      </MeaningSectionBody>
    </section>
  );
}
