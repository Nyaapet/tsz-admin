import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useBlocker, useNavigate } from "react-router-dom";
import { Alert, Button, Card, Space, Typography } from "@tsz/ui/admin/display";
import { Form, Input } from "@tsz/ui/admin/forms";
import { Search, Plus } from "lucide-react";
import { HttpError } from "@tsz/api-client";
import { snapshotKey } from "@tsz/shared/recovery";
import { canAdminResourceAction, hasAdminPermission } from "@tsz/shared/auth";
import type {
  CreateNextEntry,
  EntryAnnotationGroup,
  NextDetectionResult,
  NextEntryMatches,
  NextWorkspaceEntry
} from "@tsz/types";
import { App, Modal } from "@tsz/ui/admin/overlays";
import { useAuthStore, usePermission } from "@/lib/auth";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import {
  validateEntryInput,
  type ClassifiedEntryInput
} from "@/features/dictionary/word-creation/entryClassification";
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
import { StartEntryAssistantButton } from "./GenerationActions";
import {
  isEntryAssistantLocale,
  type EntryAssistantLocale,
  type StartEntryAssistant
} from "./entryAssistant";

export interface LexiconNextCreationNavigationState {
  lexiconNextSuggestedPartOfSpeech?: SuggestedPartOfSpeech[];
}

export function EntryStart({
  requests,
  startEntryTask,
  createIdempotency
}: {
  requests: LexiconNextRequests;
  startEntryTask?: StartEntryAssistant;
  createIdempotency: boolean;
}) {
  const navigate = useNavigate();
  const { message } = App.useApp();
  const {
    search: languageSearch,
    targetLanguage,
    target,
    medium,
    setLocked
  } = useLexiconLanguages();
  const queryClient = useQueryClient();
  const profile = useAuthStore((state) => state.profile);
  const adminId = profile?.id;
  const canCreate = usePermission("words.create");
  const canEdit = usePermission("words.edit");
  const canPublish = usePermission("words.publish");
  const canAccessSentences = usePermission("sentences.access");
  const assistantAvailable =
    startEntryTask && canCreate && canEdit && canPublish && canAccessSentences;
  const { t } = useLexiconEditorTranslation();
  const [value, setValue] = useState("");
  const [detection, setDetection] = useState<NextDetectionResult>();
  const [entryMatches, setEntryMatches] = useState<NextEntryMatches>();
  const [assistantTarget, setAssistantTarget] =
    useState<EntryAssistantLocale>();
  const [busy, setBusy] = useState<
    "detect" | "create" | "matches" | "assistant"
  >();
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
  const assistantKey =
    input &&
    adminId &&
    snapshotKey(adminId, "lexicon-assistant-create:" + JSON.stringify(input));
  const pendingAssistant = assistantKey
    ? readCreateIntent(intents.current, assistantKey, "localStorage")
    : undefined;
  const pendingIntent =
    pendingAssistant ??
    (intentKey ? readCreateIntent(intents.current, intentKey) : undefined);
  const recoverAssistantCreate =
    !assistantAvailable &&
    createIdempotency &&
    !!pendingAssistant?.requestId &&
    !pendingAssistant.entryId;
  const creationKey = recoverAssistantCreate ? assistantKey : intentKey;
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
    setAssistantTarget(undefined);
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

  async function lookup({ normalized, kind }: ClassifiedEntryInput) {
    const query = { target_language: targetLanguage, surface: normalized };
    const [result, matches] = await Promise.all([
      requests.detect(query),
      requests.matchEntries(
        { ...query, medium_locale: medium, page: 1, page_size: 20 },
        kind
      )
    ]);
    const expected = normalized.normalize("NFKC");
    if (
      result.surface.normalize("NFKC") !== expected ||
      result.kind !== kind ||
      matches.surface.normalize("NFKC") !== expected
    ) {
      throw new Error("检测结果与当前输入不一致，请重新检测。");
    }
    return { detection: { ...result, surface: normalized }, matches };
  }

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
    setAssistantTarget(undefined);
    setAnnotationDialog(undefined);
    try {
      const result = await lookup(input);
      if (current !== generation.current) return;
      setDetection(result.detection);
      setEntryMatches(result.matches);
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

  async function createEntry(
    input: CreateNextEntry,
    key: string,
    intent: CreateIntent
  ) {
    const entry = await requests.create(
      intent.requestId ? { ...input, idempotency_key: intent.requestId } : input
    );
    intent.entryId = entry.id;
    if (intent.assistant) intent.assistant.baseRevision = entry.revision;
    return storeCreateIntent(
      intents.current,
      key,
      intent,
      intent.assistant ? "localStorage" : "sessionStorage"
    );
  }

  function openEntry(
    entryId: string,
    suggestedPartOfSpeech?: SuggestedPartOfSpeech[],
    targetLocale?: EntryAssistantLocale
  ) {
    const selection = new URLSearchParams(languageSearch);
    if (targetLocale) selection.set("target_locale", targetLocale);
    lock.current = false;
    navigate(`/lexicon-next/${entryId}?${selection}`, {
      state:
        suggestedPartOfSpeech &&
        ({
          lexiconNextSuggestedPartOfSpeech: suggestedPartOfSpeech
        } satisfies LexiconNextCreationNavigationState)
    });
    void Promise.all(
      ["list", "stats", "creators", "updaters"].map((key) =>
        queryClient.invalidateQueries({ queryKey: ["admin-lexicon-next", key] })
      )
    ).catch(() => undefined);
  }

  async function create(annotation?: string) {
    if (
      lock.current ||
      !canCreate ||
      !detection ||
      !input ||
      !creationKey ||
      !entryMatches ||
      (pendingIntent?.assistant && !recoverAssistantCreate) ||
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
    const storage = intent.assistant ? "localStorage" : "sessionStorage";
    let recoverableAfterReload = storeCreateIntent(
      intents.current,
      creationKey,
      intent,
      storage
    );
    try {
      if (!intent.entryId) {
        recoverableAfterReload = await createEntry(input, creationKey, intent);
      }
      const createdId = intent.entryId!;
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
      storeCreateIntent(intents.current, creationKey, undefined, storage);
      setAnnotationDialog(undefined);
      const suggestedPartOfSpeech =
        detection.part_of_speech_mappings ??
        detection.matches.map((match) => match.part_of_speech);
      openEntry(createdId, suggestedPartOfSpeech);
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

  function canStartFor(entry: NextWorkspaceEntry) {
    const actor = useAuthStore.getState().profile;
    return (
      entry.status !== "archived" &&
      canAdminResourceAction(actor, "words", "edit", entry.owner_id) &&
      canAdminResourceAction(actor, "words", "publish", entry.owner_id)
    );
  }

  async function startAssistant(selected?: NextWorkspaceEntry) {
    if (
      !startEntryTask ||
      !assistantAvailable ||
      !adminId ||
      lock.current ||
      uncertain
    )
      return;
    const locale = selected ? assistantTarget : target;
    if (!locale || !isEntryAssistantLocale(locale)) return;
    const headword = validateEntryInput(value);
    if (headword.issue) {
      setFieldError(headword.issue);
      return;
    }
    const input: CreateNextEntry = {
      target_language: targetLanguage,
      medium_locale: medium,
      kind: headword.kind,
      headword: headword.normalized
    };
    const key = snapshotKey(
      adminId,
      "lexicon-assistant-create:" + JSON.stringify(input)
    );
    if (
      readCreateIntent(
        intents.current,
        snapshotKey(adminId, "lexicon-create:" + JSON.stringify(input))
      )
    ) {
      setError("请先完成本次创建，再从词条编辑页启动助手。");
      return;
    }
    let intent: CreateIntent | undefined;
    const current = ++generation.current;
    const isCurrent = () => {
      const profile = useAuthStore.getState().profile;
      return (
        current === generation.current &&
        profile?.id === adminId &&
        hasAdminPermission(profile, "words.create") &&
        hasAdminPermission(profile, "words.edit") &&
        hasAdminPermission(profile, "words.publish") &&
        hasAdminPermission(profile, "sentences.access")
      );
    };
    lock.current = true;
    setBusy("assistant");
    setValue(headword.normalized);
    setError(undefined);
    setFieldError(undefined);
    let recoverableAfterReload = true;
    const prepareAndStart = async () => {
      if (!isCurrent()) return;
      intent = readCreateIntent(intents.current, key, "localStorage");
      const recovering = !!intent;
      const recoveringCreate = recovering && !intent?.entryId;
      if (!intent) {
        let match = selected;
        if (!match) {
          const found = await lookup(headword);
          if (!isCurrent()) return;
          setDetection(found.detection);
          setEntryMatches(found.matches);
          const candidates = new Map(
            [...found.matches.items, ...(found.matches.annotation_items ?? [])]
              .filter(
                (item) =>
                  item.status !== "archived" && item.kind === headword.kind
              )
              .map((item) => [item.id, item])
          );
          if (
            candidates.size > 1 ||
            found.matches.pagination.total > found.matches.items.length
          ) {
            setAssistantTarget(locale);
            return;
          }
          match = candidates.values().next().value;
          if (!match && found.matches.annotation_required) {
            setError("已有词条冲突暂不可用，请重新检测。");
            return;
          }
        }
        if (match && !canStartFor(match)) {
          setError("当前账号没有对匹配词条启动助手的权限。");
          return;
        }
        if (!match && !createIdempotency) {
          setError("当前服务不支持安全重试创建，请先手工创建草稿。");
          return;
        }
        intent = {
          ...(match ? { entryId: match.id } : { requestId: newWordNodeId() }),
          annotationRevision: 1,
          assistant: {
            requestId: newWordNodeId(),
            targetLocale: locale,
            baseRevision: match?.revision
          }
        };
      }
      const { assistant } = intent;
      if (!assistant || !isCurrent()) return;
      setAssistantTarget(undefined);
      recoverableAfterReload = storeCreateIntent(
        intents.current,
        key,
        intent,
        "localStorage"
      );
      if (!intent.entryId) {
        recoverableAfterReload = await createEntry(input, key, intent);
      }
      if (!isCurrent() || !intent.entryId) return;
      if (recovering || assistant.baseRevision === undefined) {
        const latest = await requests.get(intent.entryId);
        if (latest.id !== intent.entryId || latest.medium_locale !== medium)
          throw new Error("词条已变化，请打开词条核对。");
        if (
          !canAdminResourceAction(
            useAuthStore.getState().profile,
            "words",
            "publish",
            latest.owner_id
          )
        )
          throw new Error("当前账号没有对该词条启动助手的权限。");
        if (recoveringCreate || assistant.baseRevision === undefined) {
          assistant.baseRevision = latest.revision;
          recoverableAfterReload = storeCreateIntent(
            intents.current,
            key,
            intent,
            "localStorage"
          );
        }
      }
      if (!isCurrent() || assistant.baseRevision === undefined) return;
      await startEntryTask(intent.entryId, {
        request_id: assistant.requestId,
        base_revision: assistant.baseRevision,
        target_locale: assistant.targetLocale,
        medium_locale: medium
      });
      storeCreateIntent(intents.current, key, undefined, "localStorage");
      if (!isCurrent()) return;
      void message.success(t("entry_ai_task_started"));
      openEntry(intent.entryId, undefined, assistant.targetLocale);
    };
    try {
      if (navigator.locks) {
        const lockKey = snapshotKey(
          adminId,
          "lexicon-assistant-lock:" +
            JSON.stringify({
              ...input,
              headword: input.headword.normalize("NFKC").toLowerCase()
            })
        );
        await navigator.locks.request(
          lockKey,
          { ifAvailable: true },
          (lock) => {
            if (lock) return prepareAndStart();
            setError("另一个标签页正在启动词条助手，请稍后查看词条。");
          }
        );
      } else {
        await prepareAndStart();
      }
    } catch (error) {
      if (!isCurrent()) return;
      if (
        intent?.entryId &&
        intent.assistant &&
        error instanceof HttpError &&
        error.code === "revision_conflict"
      ) {
        intent.assistant.baseRevision = undefined;
        intent.assistant.requestId = newWordNodeId();
        recoverableAfterReload = storeCreateIntent(
          intents.current,
          key,
          intent,
          "localStorage"
        );
      }
      const detail =
        error instanceof Error ? error.message : "请求失败，请重试。";
      const prefix = intent?.entryId
        ? "助手启动未完成。"
        : intent
          ? "创建结果未确认。"
          : "";
      setError(
        `${prefix}${detail}${recoverableAfterReload ? "" : " 浏览器无法保存重试进度，请在当前页面重试。"}`
      );
    } finally {
      lock.current = false;
      setBusy(undefined);
    }
  }

  function requestCreate() {
    if (!creationKey || (pendingIntent?.assistant && !recoverAssistantCreate))
      return;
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
                  setAssistantTarget(undefined);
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
            {assistantAvailable && (
              <StartEntryAssistantButton
                disabled={!value.trim() || Boolean(busy) || uncertain}
                loading={busy === "assistant"}
                onStart={() => void startAssistant()}
              />
            )}
          </Form>
        </Card>
        {detection && (
          <>
            {assistantTarget && (
              <Alert type="info" title={t("entry_ai_choose_entry")} />
            )}
            {entryMatches && (
              <ExistingEntryMatches
                result={entryMatches}
                languageSearch={languageSearch}
                disabled={Boolean(busy) || uncertain}
                loading={busy === "matches"}
                onPageChange={(page) => void matchPage(page)}
                assistantAction={
                  assistantTarget && assistantAvailable
                    ? (entry) =>
                        entry.kind === detection.kind &&
                        canStartFor(entry) && (
                          <Button
                            disabled={Boolean(busy) || uncertain}
                            onClick={() => void startAssistant(entry)}
                          >
                            {t("entry_ai_start_for_entry")}
                          </Button>
                        )
                    : undefined
                }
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
                disabled={
                  !canCreate ||
                  Boolean(busy) ||
                  uncertain ||
                  (!!pendingIntent?.assistant && !recoverAssistantCreate)
                }
                aria-busy={busy === "create"}
                onClick={requestCreate}
              >
                确认创建
              </Button>
              {pendingAssistant?.entryId && !busy && (
                <Button
                  href={`/lexicon-next/${pendingAssistant.entryId}?${languageSearch}`}
                >
                  打开词条
                </Button>
              )}
              {pendingIntent && !pendingIntent.assistant && !busy && (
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
