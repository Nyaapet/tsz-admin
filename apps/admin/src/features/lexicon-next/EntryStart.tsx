import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useBlocker, useNavigate } from "react-router-dom";
import { Alert, Button, Card, Space, Typography } from "@tsz/ui/admin/display";
import { Form, Input } from "@tsz/ui/admin/forms";
import { Search, Plus } from "lucide-react";
import { HttpError } from "@tsz/api-client";
import { snapshotKey } from "@tsz/shared/recovery";
import type {
  CreateNextEntry,
  EntryAnnotationGroup,
  NextDetectionResult,
  NextEntryMatches,
  NextWorkspaceEntry
} from "@tsz/types";
import { Modal } from "@tsz/ui/admin/overlays";
import { useAuthStore, usePermission } from "@/lib/auth";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import { validateEntryInput } from "@/features/dictionary/word-creation/entryClassification";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import {
  EntryAnnotationModal,
  type AnnotationRow
} from "@/features/dictionary/EntryAnnotationModal";
import { useLexiconLanguages } from "./LanguageSelection";
import { EntryLayout } from "./EntryLayout";
import {
  readCreateIntent,
  storeCreateIntent,
  type CreateIntent
} from "./createIntent";
import { ExistingEntryMatches } from "./ExistingEntryMatches";
import { DictionaryDetectionCard } from "./DictionaryDetectionCard";
import type { SuggestedPartOfSpeech } from "./recommendedPosPrefill";

export interface LexiconNextCreationNavigationState {
  lexiconNextSuggestedPartOfSpeech?: SuggestedPartOfSpeech[];
}

export function EntryStart({
  requests,
  createIdempotency
}: {
  requests: LexiconNextRequests;
  createIdempotency: boolean;
}) {
  const navigate = useNavigate();
  const {
    search: languageSearch,
    targetLanguage,
    medium,
    setLocked
  } = useLexiconLanguages();
  const queryClient = useQueryClient();
  const adminId = useAuthStore((state) => state.profile?.id);
  const canCreate = usePermission("words.create");
  const canEdit = usePermission("words.edit");
  const { t } = useLexiconEditorTranslation();
  const [value, setValue] = useState("");
  const [detection, setDetection] = useState<NextDetectionResult>();
  const [entryMatches, setEntryMatches] = useState<NextEntryMatches>();
  const [busy, setBusy] = useState<"detect" | "create" | "matches">();
  const [error, setError] = useState<string>();
  const [fieldError, setFieldError] = useState<string>();
  const [uncertain, setUncertain] = useState(false);
  const [annotationDialog, setAnnotationDialog] = useState<{
    entries: NextWorkspaceEntry[];
    initialValue?: string;
  }>();
  const annotationEntries = annotationDialog?.entries ?? [];
  const intents = useRef(new Map<string, CreateIntent>());
  const input: CreateNextEntry | undefined = detection && {
    target_language: targetLanguage,
    medium_locale: medium,
    kind: detection.kind,
    headword: detection.surface
  };
  const intentKey =
    input &&
    adminId &&
    snapshotKey(adminId, "lexicon-create:" + JSON.stringify(input));
  const pendingIntent = intentKey
    ? readCreateIntent(intents.current, intentKey)
    : undefined;
  const lock = useRef(false);
  const generation = useRef(0);
  const blocker = useBlocker(() => lock.current);
  useEffect(() => {
    setLocked(Boolean(busy || annotationDialog));
    return () => setLocked(false);
  }, [annotationDialog, busy, setLocked]);
  useEffect(() => {
    generation.current += 1;
    setDetection(undefined);
    setEntryMatches(undefined);
    setAnnotationDialog(undefined);
    if (!uncertain) setError(undefined);
    setFieldError(undefined);
  }, [adminId, targetLanguage, medium, uncertain]);
  useEffect(
    () => () => {
      generation.current += 1;
    },
    []
  );

  async function detect() {
    if (lock.current || !canCreate || uncertain) return;
    const input = validateEntryInput(value);
    if (input.issue) {
      setFieldError(input.issue);
      return;
    }
    const current = ++generation.current;
    lock.current = true;
    setValue(input.normalized);
    setBusy("detect");
    setError(undefined);
    setFieldError(undefined);
    setDetection(undefined);
    setEntryMatches(undefined);
    setAnnotationDialog(undefined);
    try {
      const query = {
        target_language: targetLanguage,
        surface: input.normalized
      };
      const matchQuery = {
        ...query,
        medium_locale: medium,
        page: 1,
        page_size: 20
      };
      const [result, entries] = await Promise.all([
        requests.detect(query),
        requests.matchEntries(matchQuery, input.kind)
      ]);
      if (current !== generation.current) return;
      if (
        result.surface.normalize("NFKC") !==
          input.normalized.normalize("NFKC") ||
        result.kind !== input.kind ||
        entries.surface.normalize("NFKC") !== input.normalized.normalize("NFKC")
      ) {
        throw new Error("检测结果与当前输入不一致，请重新检测。");
      }
      setDetection({ ...result, surface: input.normalized });
      setEntryMatches(entries);
    } catch (error) {
      if (current === generation.current)
        setError(error instanceof Error ? error.message : "检测失败，请重试。");
    } finally {
      lock.current = false;
      if (current === generation.current) setBusy(undefined);
    }
  }

  async function matchPage(page: number) {
    if (lock.current || !detection || !entryMatches || !canCreate || uncertain)
      return;
    const current = generation.current;
    lock.current = true;
    setBusy("matches");
    setError(undefined);
    try {
      const result = await requests.matchEntries(
        {
          target_language: targetLanguage,
          medium_locale: medium,
          surface: detection.surface,
          page,
          page_size: entryMatches.pagination.page_size
        },
        detection.kind
      );
      if (current !== generation.current) return;
      if (
        result.surface.normalize("NFKC") !== detection.surface.normalize("NFKC")
      )
        throw new Error("检测结果与当前输入不一致，请重新检测。");
      setEntryMatches(result);
    } catch (error) {
      if (current === generation.current)
        setError(
          error instanceof Error ? error.message : "读取已有词条失败，请重试。"
        );
    } finally {
      lock.current = false;
      if (current === generation.current) setBusy(undefined);
    }
  }

  function activeMatches() {
    return (entryMatches?.items ?? []).filter(
      (entry) => entry.status !== "archived"
    );
  }

  async function create(annotation?: string) {
    if (
      lock.current ||
      !canCreate ||
      !detection ||
      !input ||
      !intentKey ||
      !entryMatches ||
      uncertain
    )
      return;
    const current = generation.current;
    const intent: CreateIntent = pendingIntent ?? {
      requestId: createIdempotency ? newWordNodeId() : undefined,
      annotationRevision: 1
    };
    if (annotation !== undefined) intent.annotation = annotation;
    if (intent.annotation !== undefined && !canEdit) {
      setError(
        t("creation_this_account_cannot_change_this_entry_s_annotation")
      );
      return;
    }
    lock.current = true;
    setBusy("create");
    setError(undefined);
    let recoverableAfterReload = storeCreateIntent(
      intents.current,
      intentKey,
      intent
    );
    try {
      if (!intent.entryId) {
        intent.entryId = (
          await requests.create(
            intent.requestId
              ? { ...input, idempotency_key: intent.requestId }
              : input
          )
        ).id;
        recoverableAfterReload = storeCreateIntent(
          intents.current,
          intentKey,
          intent
        );
      }
      const createdId = intent.entryId;
      if (intent.annotation !== undefined) {
        const requested = intent.annotation || null;
        try {
          await requests.annotation(createdId, {
            annotation: requested,
            base_annotation_revision: intent.annotationRevision
          });
        } catch (annotationError) {
          try {
            const latest = await requests.workspaceEntry(createdId);
            if (latest.id !== createdId) throw new Error("词条不匹配");
            if ((latest.annotation ?? null) !== requested) {
              if (latest.annotation_revision !== intent.annotationRevision) {
                setUncertain(true);
                setError("词条标注已发生变化，请返回词库核实后再处理。");
              } else {
                setError(
                  `词条已创建，但标注保存失败：${annotationError instanceof Error ? annotationError.message : "请求失败，请重试。"}${recoverableAfterReload ? "" : " 浏览器无法保存重试进度，刷新前请先到词库核实。"}`
                );
              }
              return;
            }
          } catch {
            setUncertain(true);
            setError("词条已创建，但无法确认标注状态，请返回词库核实。");
            return;
          }
        }
      }
      if (current !== generation.current) return;
      storeCreateIntent(intents.current, intentKey);
      setAnnotationDialog(undefined);
      lock.current = false;
      const suggestedPartOfSpeech =
        detection.part_of_speech_mappings ??
        detection.matches.map((match) => match.part_of_speech);
      navigate(`/lexicon-next/${createdId}?${languageSearch}`, {
        state: {
          lexiconNextSuggestedPartOfSpeech: suggestedPartOfSpeech
        } satisfies LexiconNextCreationNavigationState
      });
      void Promise.all([
        queryClient.invalidateQueries({
          queryKey: ["admin-lexicon-next", "list"]
        }),
        queryClient.invalidateQueries({
          queryKey: ["admin-lexicon-next", "stats"]
        }),
        queryClient.invalidateQueries({
          queryKey: ["admin-lexicon-next", "creators"]
        }),
        queryClient.invalidateQueries({
          queryKey: ["admin-lexicon-next", "updaters"]
        })
      ]).catch(() => undefined);
    } catch (error) {
      if (
        intent.requestId &&
        !(error instanceof HttpError && error.code === "idempotency_conflict")
      ) {
        const detail =
          error instanceof HttpError && error.status < 500
            ? error.message
            : "创建结果未确认，请重试本次创建。";
        setError(
          recoverableAfterReload
            ? detail
            : `${detail} 浏览器无法保存重试进度，只能在本表单继续，刷新前请先到词库核实。`
        );
        return;
      }
      setUncertain(true);
      setError(
        `${error instanceof Error ? error.message : "请求失败。"} 创建结果未确认，请返回词库核实，勿重复创建。`
      );
    } finally {
      lock.current = false;
      setBusy(undefined);
    }
  }

  function requestCreate() {
    if (!intentKey) return;
    const intent = pendingIntent;
    if (intent && !intent.entryId && !intent.requestId) {
      setError("创建结果未确认，请返回词库核实，勿重复创建。");
      return;
    }
    if (intent && (!intent.entryId || intent.annotation === undefined)) {
      void create();
      return;
    }
    const matches = (entryMatches?.annotation_items ?? activeMatches()).filter(
      (row) => row.id !== intent?.entryId
    );
    const annotationRequired =
      intent !== undefined ||
      (entryMatches?.annotation_required ?? matches.length > 0);
    if (annotationRequired) {
      if (!canEdit) {
        setError(
          t("creation_this_account_cannot_change_this_entry_s_annotation")
        );
        return;
      }
      if (!intent && !matches.length) {
        setError("已有词头冲突暂不可用，请重新检测。");
        return;
      }
      setAnnotationDialog({
        entries: matches,
        initialValue: intent?.annotation
      });
      return;
    }
    void create();
  }

  const annotationRows: AnnotationRow[] = annotationEntries.map((entry) => {
    const labels = [
      entry.headword,
      ...entry.forms.map((form) => form.text)
    ].filter(
      (label, index, values) => label && values.indexOf(label) === index
    );
    return {
      key: entry.id,
      label: labels.join(" / "),
      annotation: entry.annotation,
      posLabels: entry.part_of_speech,
      glossPreviews: entry.gloss ? [entry.gloss] : [],
      createdByName: entry.created_by_name,
      updatedAt: entry.updated_at,
      href: `/lexicon-next/${entry.id}?${languageSearch}`,
      readOnly: true
    };
  });

  const annotationGroups: EntryAnnotationGroup[] = [
    {
      dialect_scope: "common",
      normalized_surface: detection?.surface ?? value,
      entry_ids: annotationEntries.map((entry) => entry.id)
    }
  ];

  return (
    <EntryLayout step="basics" exists={false} languageSearch={languageSearch}>
      <Modal
        open={blocker.state === "blocked"}
        title="请求尚未完成"
        closable={false}
        footer={
          <Button
            onClick={() => blocker.state === "blocked" && blocker.reset()}
          >
            继续编辑
          </Button>
        }
      >
        请等待当前请求完成后再离开。
      </Modal>
      <div
        className={`lexicon-next lexicon-next-create word-basics-workflow${detection ? " is-detected" : ""}`}
      >
        <div className="word-step-heading">
          <span className="word-step-number">STEP 01</span>
          <Typography.Title level={2} style={{ margin: 0 }}>
            {t("assistant_step_basics")}
          </Typography.Title>
        </div>
        {!canCreate && <Alert type="info" title="当前账号没有创建词条权限" />}
        {error && <Alert type="error" showIcon title={error} />}
        <Card
          className="word-basics-input-card"
          size="small"
          title={t("creation_input_and_detection")}
        >
          <Form layout="vertical" onFinish={() => void detect()}>
            <Form.Item
              label={t("creation_entry_text")}
              validateStatus={fieldError ? "error" : undefined}
              help={fieldError}
            >
              <Input.Search
                value={value}
                autoComplete="off"
                autoFocus
                placeholder={t("creation_e_g_center_or_give_up")}
                className="tsz-words"
                size="large"
                status={fieldError ? "error" : undefined}
                disabled={Boolean(busy) || !canCreate || uncertain}
                loading={busy === "detect"}
                enterButton={
                  <Space size={6}>
                    <Search aria-hidden />
                    {t("creation_dictionary_detection")}
                  </Space>
                }
                onSearch={() => void detect()}
                onChange={(event) => {
                  setValue(event.target.value);
                  setDetection(undefined);
                  setEntryMatches(undefined);
                  setAnnotationDialog(undefined);
                  setError(undefined);
                  setFieldError(undefined);
                }}
              />
            </Form.Item>
            <Typography.Text type="secondary" className="word-field-help">
              {t(
                "creation_press_enter_to_run_detection_then_confirm_to_create"
              )}
            </Typography.Text>
          </Form>
        </Card>
        {detection && (
          <>
            {entryMatches && (
              <ExistingEntryMatches
                result={entryMatches}
                languageSearch={languageSearch}
                disabled={Boolean(busy) || uncertain}
                loading={busy === "matches"}
                onPageChange={(page) => void matchPage(page)}
              />
            )}
            <DictionaryDetectionCard detection={detection} />
            <div className="lexicon-next-create-actions">
              <span>
                按输入“<span className="tsz-words">{detection.surface}</span>
                ”创建，内置词典结果仅供参考。
              </span>
              <Button
                type="primary"
                htmlType="button"
                icon={<Plus aria-hidden />}
                loading={busy === "create"}
                disabled={!canCreate || Boolean(busy) || uncertain}
                aria-busy={busy === "create"}
                onClick={requestCreate}
              >
                确认创建
              </Button>
              {pendingIntent && !busy && (
                <Button
                  onClick={() => {
                    if (intentKey)
                      storeCreateIntent(intents.current, intentKey);
                    setAnnotationDialog(undefined);
                    void detect();
                  }}
                >
                  放弃本次重试并重新检测
                </Button>
              )}
            </div>
          </>
        )}
      </div>
      {annotationDialog && (
        <EntryAnnotationModal
          creating
          groups={annotationGroups}
          rows={[
            ...annotationRows,
            {
              key: "incoming",
              incoming: true,
              label: detection?.surface ?? value,
              annotation: annotationDialog.initialValue ?? null
            }
          ]}
          onClose={() => {
            setAnnotationDialog(undefined);
            setError(undefined);
          }}
          onSave={(values) => {
            void create(values.incoming?.trim());
          }}
          busy={busy === "create"}
          error={error}
        />
      )}
    </EntryLayout>
  );
}
