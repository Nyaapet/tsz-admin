import { useEffect, useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useBlocker, useNavigate } from "react-router-dom";
import { Alert, Button, Card, Space, Tag } from "@nyaapet/ui/admin/display";
import { Input } from "@nyaapet/ui/admin/forms";
import { Search, Plus, Info } from "lucide-react";
import { HttpError } from "@tsz/api-client";
import { snapshotKey, useReloadProtection } from "@tsz/shared/recovery";
import { canAdminResourceAction, hasAdminPermission } from "@tsz/shared/auth";
import type {
  CreateNextEntry,
  EntryAnnotationGroup,
  NextDetectionResult,
  NextEntryMatches,
  NextWorkspaceEntry
} from "@tsz/types";
import { App, Modal } from "@nyaapet/ui/admin/overlays";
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
import { useLexiconListTranslation } from "@/features/dictionary/i18n/list";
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
  const [failure, setError] = useState<
    string | { message: string; retry: "detect" | number }
  >();
  const error = typeof failure === "string" ? failure : failure?.message;
  const retry = typeof failure === "object" ? failure.retry : undefined;
  const fieldId = useId();
  const { t: listT } = useLexiconListTranslation();
  const createButton = useRef<HTMLButtonElement>(null);
  const [fieldError, setFieldError] = useState<string>();
  const [uncertain, setUncertain] = useState(false);
  useReloadProtection(
    "lexicon-create",
    busy === "create" || busy === "assistant"
      ? "saving"
      : value.trim() || uncertain
        ? "dirty"
        : "clean"
  );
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
      throw new Error(t("next_editor_detection_mismatch"));
    }
    return { detection: { ...result, surface: normalized }, matches };
  }

  async function detect() {
    if (lock.current || !canCreate || uncertain) return;
    const input = validateEntryInput(value, t);
    if (input.issue) {
      setFieldError(input.issue);
      document.getElementById(fieldId)?.focus();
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
        setError({
          retry: "detect",
          message:
            error instanceof Error
              ? error.message
              : t("next_editor_detection_failed")
        });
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
        throw new Error(t("next_editor_detection_mismatch"));
      setEntryMatches(result);
    } catch (error) {
      if (current === generation.current) {
        setError({
          retry: page,
          message:
            error instanceof Error
              ? error.message
              : t("next_editor_existing_read_failed")
        });
      }
    } finally {
      lock.current = false;
      if (current === generation.current) setBusy(undefined);
    }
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
            if (latest.id !== createdId)
              throw new Error(t("next_editor_entry_mismatch"));
            if ((latest.annotation ?? null) !== requested) {
              if (latest.annotation_revision !== intent.annotationRevision) {
                setUncertain(true);
                setError(t("next_editor_annotation_conflict"));
              } else {
                setError(
                  `${t("next_editor_annotation_failed", { detail: annotationError instanceof Error ? annotationError.message : t("next_editor_request_failed") })}${recoverableAfterReload ? "" : " " + t("next_editor_retry_check_before_refresh")}`
                );
              }
              return;
            }
          } catch {
            setUncertain(true);
            setError(t("next_editor_annotation_unknown"));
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
            : t("next_editor_create_try_again");
        setError(
          recoverableAfterReload
            ? detail
            : `${detail} ${t("next_editor_create_retry_in_form")}`
        );
        return;
      }
      setUncertain(true);
      setError(
        `${error instanceof Error ? error.message : t("next_editor_simple_request_failed")} ${t("next_editor_create_check_lexicon")}`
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
    const headword = validateEntryInput(value, t);
    if (headword.issue) {
      setFieldError(headword.issue);
      document.getElementById(fieldId)?.focus();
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
      setError(t("next_editor_create_assistant_first"));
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
            setError(t("next_editor_existing_conflict"));
            return;
          }
        }
        if (match && !canStartFor(match)) {
          setError(t("next_editor_assistant_match_permission"));
          return;
        }
        if (!match && !createIdempotency) {
          setError(t("next_editor_create_retry_unavailable"));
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
          throw new Error(t("next_editor_entry_changed"));
        if (
          !canAdminResourceAction(
            useAuthStore.getState().profile,
            "words",
            "publish",
            latest.owner_id
          )
        )
          throw new Error(t("next_editor_assistant_entry_permission"));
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
            setError(t("next_editor_assistant_other_tab"));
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
        error instanceof Error
          ? error.message
          : t("next_editor_request_failed");
      const prefix = intent?.entryId
        ? t("next_editor_assistant_start_unconfirmed")
        : intent
          ? t("next_editor_create_unconfirmed")
          : "";
      setError(
        `${prefix}${detail}${recoverableAfterReload ? "" : " " + t("next_editor_retry_here")}`
      );
    } finally {
      lock.current = false;
      setBusy(undefined);
    }
  }

  // 仅词形重复时，后端可明确指定无需标注。
  const conflicts = (
    entryMatches?.annotation_items ??
    entryMatches?.items.filter((row) => row.status !== "archived") ??
    []
  ).filter((row) => row.id !== pendingIntent?.entryId);
  const needsAnnotation = pendingIntent
    ? !!pendingIntent.entryId && pendingIntent.annotation !== undefined
    : (entryMatches?.annotation_required ?? conflicts.length > 0);
  const missingPermission = needsAnnotation && !canEdit;

  function requestCreate() {
    if (!creationKey || (pendingIntent?.assistant && !recoverAssistantCreate))
      return;
    const intent = pendingIntent;
    if (intent && !intent.entryId && !intent.requestId) {
      setError(t("next_editor_create_check_lexicon"));
      return;
    }
    if (needsAnnotation) {
      if (!canEdit) {
        setError(
          t("creation_this_account_cannot_change_this_entry_s_annotation")
        );
        return;
      }
      if (!intent && !conflicts.length) {
        setError(t("next_editor_headword_conflict"));
        return;
      }
      setAnnotationDialog({
        entries: conflicts,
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

  const locked = Boolean(busy) || uncertain;
  const assistantPending = !!pendingAssistant && !recoverAssistantCreate;
  const welcome =
    canCreate && !value.trim() && !busy && !fieldError && !error && !detection;
  const [beforeKey, afterKey] = t("next_editor_lookup_help", {
    key: "{key}"
  }).split("{key}");
  const createLabel =
    pendingIntent && busy !== "create"
      ? needsAnnotation
        ? t("next_editor_retry_annotation")
        : t("next_editor_retry_creation")
      : needsAnnotation
        ? t("next_editor_homograph")
        : detection?.matches.length
          ? t("next_editor_new_draft")
          : t("next_editor_blank");
  const showRecovery =
    !!error && !!pendingIntent && retry === undefined && !uncertain;
  const assistantButton = assistantAvailable && (
    <StartEntryAssistantButton
      disabled={!value.trim() || locked}
      loading={busy === "assistant"}
      compact={showRecovery}
      resume={!!pendingAssistant}
      onStart={() => void startAssistant()}
    />
  );
  const createAction =
    assistantPending && !pendingAssistant.entryId && !showRecovery ? null : (
      <Space wrap>
        {pendingAssistant?.entryId && !busy && (
          <Button
            href={`/lexicon-next/${pendingAssistant.entryId}?${languageSearch}`}
          >
            {t("next_editor_open_entry")}
          </Button>
        )}
        {pendingIntent && !pendingIntent.assistant && !busy && (
          <Button
            onClick={() => {
              if (intentKey) storeCreateIntent(intents.current, intentKey);
              setAnnotationDialog(undefined);
              void detect();
            }}
          >
            {t("next_editor_discard_retry")}
          </Button>
        )}
        {showRecovery && assistantPending && assistantButton}
        {!assistantPending && (
          <Button
            ref={createButton}
            size={
              entryMatches &&
              entryMatches.pagination.total_pages > 1 &&
              !showRecovery
                ? "small"
                : "middle"
            }
            type={needsAnnotation ? "default" : "primary"}
            htmlType="button"
            icon={pendingIntent ? undefined : <Plus aria-hidden />}
            loading={busy === "create"}
            disabled={!canCreate || locked || missingPermission}
            aria-busy={busy === "create"}
            onClick={requestCreate}
          >
            {createLabel}
          </Button>
        )}
      </Space>
    );

  return (
    <EntryLayout step="basics" exists={false} languageSearch={languageSearch}>
      <Modal
        open={blocker.state === "blocked"}
        title={t("next_editor_busy")}
        closable={false}
        footer={
          <Button
            onClick={() => blocker.state === "blocked" && blocker.reset()}
          >
            {t("next_editor_continue")}
          </Button>
        }
      >
        {t("next_editor_wait_request")}
      </Modal>
      <div
        className={`lexicon-next lexicon-next-create word-basics-workflow${detection ? " is-detected" : ""}`}
      >
        {!canCreate && (
          <Alert type="info" title={t("next_editor_create_forbidden")} />
        )}
        <Card className="lexicon-lookup-card">
          <div className="lexicon-next-lookup">
            <label htmlFor={fieldId}>{listT("entry")}</label>
            <Input.Search
              id={fieldId}
              aria-label={t("next_editor_lookup_label")}
              suffix={
                detection && (
                  <Tag>
                    {detection.kind === "word"
                      ? t("next_editor_word")
                      : t("next_editor_phrase")}
                  </Tag>
                )
              }
              value={value}
              aria-invalid={!!fieldError}
              aria-describedby={fieldError ? fieldId + "-error" : undefined}
              autoComplete="off"
              autoFocus
              placeholder={t("creation_e_g_center_or_give_up")}
              className="tsz-words"
              allowClear
              size="large"
              status={fieldError ? "error" : undefined}
              disabled={locked || !canCreate}
              loading={busy === "detect"}
              enterButton={
                <Space size={6}>
                  <Search size={16} aria-hidden />
                  {detection
                    ? t("next_editor_lookup_again")
                    : t("next_editor_lookup")}
                </Space>
              }
              onSearch={(text) => {
                if (text || !value) void detect();
              }}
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
            {assistantTarget && assistantAvailable ? (
              <Button
                size="large"
                disabled={locked}
                onClick={() => setAssistantTarget(undefined)}
              >
                {t("next_editor_cancel_choice")}
              </Button>
            ) : (
              !(showRecovery && assistantPending) && assistantButton
            )}
          </div>
          {fieldError && (
            <div
              role="alert"
              className="lexicon-next-field-error"
              id={fieldId + "-error"}
            >
              {fieldError}
            </div>
          )}
          {canCreate && (
            <div className="lexicon-lookup-welcome" aria-hidden={!welcome}>
              <div>
                <div className="lexicon-lookup-art" aria-hidden="true" />
                <p>
                  {beforeKey}
                  <kbd>Enter</kbd>
                  {afterKey}
                </p>
              </div>
            </div>
          )}
        </Card>
        {busy === "detect" && (
          <div role="status" className="lexicon-next-lookup-status">
            {t("next_editor_lookup_pending")}
          </div>
        )}
        {error && typeof retry !== "number" && !annotationDialog && (
          <Alert
            type="error"
            showIcon
            title={error}
            action={
              showRecovery ? (
                createAction
              ) : retry === "detect" ? (
                <Button onClick={() => void detect()}>
                  {t("next_editor_retry_detection")}
                </Button>
              ) : (
                uncertain && (
                  <Button href={`/lexicon-next?${languageSearch}`}>
                    {t("next_editor_back_lexicon")}
                  </Button>
                )
              )
            }
          />
        )}
        {detection && entryMatches && (
          <>
            <ExistingEntryMatches
              kind={detection.kind}
              action={showRecovery ? null : createAction}
              hint={
                missingPermission
                  ? t(
                      "creation_this_account_cannot_change_this_entry_s_annotation"
                    )
                  : needsAnnotation && !pendingIntent
                    ? t("next_editor_homograph_note")
                    : undefined
              }
              pageError={
                typeof retry === "number" && error
                  ? { page: retry, message: error }
                  : undefined
              }
              result={entryMatches}
              languageSearch={languageSearch}
              disabled={locked}
              loading={busy === "matches"}
              onPageChange={(page) => void matchPage(page)}
              assistantAction={
                assistantTarget && assistantAvailable
                  ? (entry) =>
                      entry.kind === detection.kind &&
                      canStartFor(entry) && (
                        <Button
                          aria-label={t("entry_ai_start_for_entry")}
                          disabled={locked}
                          onClick={() => void startAssistant(entry)}
                        >
                          {t("next_editor_start_assistant")}
                        </Button>
                      )
                  : undefined
              }
            />
            <DictionaryDetectionCard detection={detection} />
            {detection.matches.length > 0 && !pendingIntent && (
              <div className="lexicon-next-prefill-note">
                <Info size={15} aria-hidden />
                {t("next_editor_create_input")}
              </div>
            )}
          </>
        )}
      </div>
      {annotationDialog && (
        <EntryAnnotationModal
          compactCreation
          creating
          retryAnnotation={!!pendingIntent?.entryId}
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
            // 关闭时弹窗会直接卸载。等待重试入口从错误栏回到词库卡片。
            requestAnimationFrame(() => createButton.current?.focus());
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
