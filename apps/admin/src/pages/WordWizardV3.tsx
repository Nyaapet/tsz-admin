import { PreA1Context } from "@/features/lexicon-next/preA1";
import {
  useLexiconEditorTranslation,
  LexiconEditorText
} from "@/features/dictionary/i18n/editor";
import {
  ContentEditPermissions,
  useContentEditPermissions,
  onlyTextAssociationsChanged
} from "@/features/dictionary/contentEditPermissions";
import { PronunciationPreviewProvider } from "@/features/dictionary/word-creation/PronunciationPreview";
import { V3ReviewSentences } from "@/features/dictionary/word-creation-v3/V3ReviewSentences";
import { WordSentences } from "@/features/sentences/WordSentences";
import { wordKeys } from "@/features/dictionary/api";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Flex,
  Result,
  Spin,
  Typography
} from "@nyaapet/ui/admin/display";
import { App } from "@nyaapet/ui/admin/overlays";
import { AdminControls } from "@nyaapet/ui/admin/context";
import type {
  AdminWordDraftV3Envelope,
  AdminWordV3,
  DraftMeaningsStepContentWritableV3,
  InboundReferenceV3,
  SharedSentence,
  StepSaveIntent,
  WordCreationStep
} from "@tsz/types";
import { isSharedForms } from "@tsz/shared";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Navigate,
  useLocation,
  useNavigate,
  useParams,
  useSearchParams
} from "react-router-dom";
import {
  createV3WordRequests,
  type V3WordRequests
} from "@/features/dictionary/word-creation-v3/api";
import { V3FormsAndPronunciationStep } from "@/features/dictionary/word-creation-v3/components/V3FormsAndPronunciationStep";
import { V3BasicsStep } from "@/features/dictionary/word-creation-v3/V3BasicsStep";
import { V3MeaningsAndExamplesStep } from "@/features/dictionary/word-creation-v3/V3MeaningsAndExamplesStep";
import {
  countFormGroupBindings,
  formGroupBindingsChanged,
  meaningsRequireFormsSave,
  relationDisplaySnapshots
} from "@/features/dictionary/word-creation-v3/meaningsModel";
import { V3PreviewAndPublishStep } from "@/features/dictionary/word-creation-v3/V3PreviewAndPublishStep";
import { V3PublicationHistory } from "@/features/dictionary/word-creation-v3/V3PublicationHistory";
import { V3StepActions } from "@/features/dictionary/word-creation-v3/components/V3StepActions";
import { V3ReviewContent } from "@/features/dictionary/word-creation-v3/V3ReviewContent";
import {
  presentV3DetailError,
  shouldRetryV3Detail
} from "@/features/dictionary/word-creation-v3/presentationErrors";
import { resolveV3StepAccess } from "@/features/dictionary/word-creation-v3/stepAccess";
import {
  canModifyEntry,
  canWriteEntry,
  canAssociateEntry,
  canCheckEntry
} from "@/features/dictionary/entryWritePermission";
import { api, useAuthStore, usePermission } from "@/lib/auth";
import { usePartOfSpeechCatalog } from "@/features/dictionary/part-of-speech/api";
import { summarizeFormsImpact } from "@/features/dictionary/word-creation-v3/presentation";
import {
  CreationSourceNotice,
  creationSourceFromState
} from "@/features/dictionary/word-creation/CreationSourceNotice";
import {
  V3WordCreationWizard,
  type V3WizardSlotContext
} from "@/features/dictionary/word-creation-v3/V3WordCreationWizard";
import { V3ReferenceList } from "@/features/dictionary/word-creation-v3/components/V3ReferenceList";
import {
  buildReferenceIndex,
  locateV3Node,
  referenceLink,
  spellingConflicts
} from "@/features/dictionary/word-creation-v3/referenceGuard";
import {
  V3ReferenceGuardProvider,
  useV3ReferenceGuard,
  type V3ReferenceGuard
} from "@/features/dictionary/word-creation-v3/referenceGuardContext";

const STEPS = new Set<WordCreationStep>([
  "basics",
  "forms",
  "meanings",
  "preview"
]);

export type V3MeaningsStepRenderer = (
  context: V3WizardSlotContext
) => ReactNode;

function isStep(value: unknown): value is WordCreationStep {
  return STEPS.has(value as WordCreationStep);
}

/** 引用索引不可用 / 已失效引用的顶部提示，词形步与词义步共用。 */
function V3ReferenceNotices() {
  const { t } = useLexiconEditorTranslation();
  const { index } = useV3ReferenceGuard();
  return (
    <>
      {index.status === "unavailable" ? (
        <Alert
          showIcon
          type="info"
          title={t("references_unavailable_title")}
          description={t("references_retry_help")}
        />
      ) : null}
      {index.stale.length > 0 ? (
        <Alert
          showIcon
          type="error"
          title={t("stale_references_count", { count: index.stale.length })}
          description={
            <Flex vertical gap={4}>
              <span>{t("stale_references_help")}</span>
              <V3ReferenceList
                references={index.stale}
                staleLabel={t("stale_in_draft")}
              />
            </Flex>
          }
        />
      ) : null}
    </>
  );
}

/** 草稿影响提示：不阻断保存，破坏性引用必须在发布前修复。 */
function V3BlockedReferencesAlert({
  references
}: {
  references: readonly InboundReferenceV3[];
}) {
  const { t } = useLexiconEditorTranslation();
  if (references.length === 0) return null;
  return (
    <Alert
      showIcon
      type="error"
      title={t("affected_references_count", { count: references.length })}
      description={
        <Flex vertical gap={4}>
          <span>{t("affected_references_help")}</span>
          <V3ReferenceList
            references={references}
            staleLabel={t("will_invalidate")}
          />
        </Flex>
      }
    />
  );
}

function V3FormsSlot({ context }: { context: V3WizardSlotContext }) {
  const { t } = useLexiconEditorTranslation();
  const [contentEditorOpen, setContentEditorOpen] = useState(false);
  const { registerSentenceLeaveGuard } = context;
  const registerContentLeaveGuard = useCallback(
    (guard?: () => Promise<boolean>) => {
      setContentEditorOpen(!!guard);
      registerSentenceLeaveGuard?.(guard);
    },
    [registerSentenceLeaveGuard]
  );
  const referenceGuard = useV3ReferenceGuard();
  // 草稿可编辑；即时列出拼写影响，发布前必须修复引用。
  const conflicts = spellingConflicts(referenceGuard.index, context.draftForms);
  const conflictReferences = [
    ...new Map(
      conflicts
        .flatMap((conflict) => conflict.references)
        .map((reference) => [reference.id, reference] as const)
    ).values()
  ];
  // 已经列在「引用已失效」里的旧冲突不在拼写冲突提示里重复，也不禁用保存：草稿保存只拦本次改动
  // 破坏的引用，已失效的旧引用由后端只挡发布与切换版本。
  const staleReferenceIds = new Set(
    referenceGuard.index.stale.map((reference) => reference.id)
  );
  const conflictNoticeReferences = conflictReferences.filter(
    (reference) => !staleReferenceIds.has(reference.id)
  );
  const blockedReferences = context.impact?.blocked_references ?? [];
  const preparingRef = useRef(false);
  const bindingsDirty =
    context.word.capabilities.atomic_form_meaning_bindings === true &&
    formGroupBindingsChanged(context.draftMeanings, context.word.meanings);
  const busy =
    context.isPending("impact") ||
    context.isPending("save_forms") ||
    context.isPending("save_meanings");

  const saveDraft = async () => {
    if (preparingRef.current) return;
    preparingRef.current = true;
    try {
      await context.actions.saveDraft();
    } finally {
      preparingRef.current = false;
    }
  };

  return (
    <Flex vertical gap="middle">
      <V3ReferenceNotices />
      {conflictNoticeReferences.length > 0 ? (
        <Alert
          showIcon
          type="error"
          title={t("spelling_conflict_title")}
          description={
            <Flex vertical gap={4}>
              <span>{t("spelling_conflict_help")}</span>
              <V3ReferenceList references={conflictNoticeReferences} />
            </Flex>
          }
        />
      ) : null}
      <V3BlockedReferencesAlert references={blockedReferences} />
      <AdminControls componentDisabled={busy}>
        <div inert={busy}>
          <V3FormsAndPronunciationStep
            sharedForms={
              isSharedForms(context.formContents)
                ? context.formContents
                : undefined
            }
            onSharedFormsChange={(content) => {
              context.setFormContents(content);
            }}
            multipleSpellingsAvailable={
              context.word.capabilities.multiple_form_spellings === true
            }
            contentReassignmentAvailable={
              context.word.capabilities.form_content_reassignment === true
            }
            savedContentIds={
              new Set(
                isSharedForms(context.word.forms)
                  ? context.word.forms.contents.map((row) => row.id)
                  : []
              )
            }
            retiredContentSlots={context.retiredContentSlots}
            retiredStableNodes={context.retiredStableNodes}
            registerLeaveGuard={registerContentLeaveGuard}
            activePosId={context.activePosId}
            entryKind={context.word.kind}
            formGroupBindingCounts={countFormGroupBindings(
              context.draftMeanings
            )}
            bindingEditingAvailable={
              context.word.capabilities.multi_group_meaning_bindings === true
            }
            meanings={context.draftMeanings}
            savedMeaningIds={
              new Set(
                context.word.meanings.pos.flatMap((pos) =>
                  pos.meanings.map((meaning) => meaning.id)
                )
              )
            }
            onMeaningsChange={(meanings) => {
              context.setDraftMeanings(meanings);
            }}
            onGoToMeanings={(posId) => {
              context.setActivePosId(posId);
              context.setActiveStep("meanings");
            }}
            issues={context.editorIssues.filter(
              (issue) => issue.step === "forms"
            )}
            onActivePosChange={(posId) => {
              context.setActivePosId(posId);
            }}
            onChange={(content) => {
              context.setDraftForms(content);
            }}
            stableVariantIds={context.stableVariantIds}
            pronunciationReferenceIds={context.pronunciationReferenceIds}
            value={context.draftForms}
          />
        </div>
      </AdminControls>
      <V3StepActions
        status={
          context.hasUnsavedChanges || bindingsDirty
            ? t("unsaved_draft_status")
            : t("draft_revision", { revision: context.word.revision })
        }
      >
        <Button
          disabled={
            contentEditorOpen ||
            (!context.hasUnsavedChanges && !bindingsDirty) ||
            busy
          }
          loading={busy}
          onClick={() => void saveDraft()}
        >
          {t("save_draft")}
        </Button>
        <Button
          type="primary"
          disabled={busy || contentEditorOpen}
          onClick={() => {
            context.setActiveStep("meanings");
          }}
        >
          {t("next_meanings")}
        </Button>
      </V3StepActions>
    </Flex>
  );
}

function V3BasicsSlot({ context }: { context: V3WizardSlotContext }) {
  return (
    <V3BasicsStep
      word={context.word}
      draftForms={context.draftForms}
      draftMeanings={context.draftMeanings}
      dirtySteps={context.dirtySteps}
      partOfSpeechCatalog={context.partOfSpeechCatalog?.items}
      onContinue={() => context.setActiveStep("forms")}
      onStepChange={context.setActiveStep}
    />
  );
}

interface V3FocusSentence {
  meaningId: string;
  sentenceId: string;
}

function V3MeaningsSlot({
  context,
  focusSentence,
  onFocusSentenceHandled
}: {
  context: V3WizardSlotContext;
  focusSentence?: V3FocusSentence;
  onFocusSentenceHandled?: () => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const permissions = useContentEditPermissions();
  const { message } = App.useApp();
  const [sentenceEditor, setSentenceEditor] = useState<{
    meaningId: string;
    value: SharedSentence | "new";
  }>();
  const blockedReferences = context.impact?.blocked_references ?? [];
  const leaveSentence = async () => {
    if (
      sentenceEditor &&
      context.requestSentenceLeave &&
      !(await context.requestSentenceLeave())
    )
      return false;
    setSentenceEditor(undefined);
    return true;
  };

  // 草稿自动核对依赖词形的影响；完成步骤仍保留显式确认。
  // 只记 intent：确认时用当时的 draftMeanings，快照 content 会把确认期间的编辑丢掉。
  const [pendingIntent, setPendingIntent] = useState<"complete">();
  const [surfaceBlocked, setSurfaceBlocked] = useState(false);
  const preparingRef = useRef(false);
  const saveMeanings = async (
    content: DraftMeaningsStepContentWritableV3,
    intent: StepSaveIntent
  ) => {
    if (preparingRef.current) return;
    preparingRef.current = true;
    // 每次保存都从干净状态重来：上一轮的提示条留到这一轮，会和当前结果对不上。
    setSurfaceBlocked(false);
    setPendingIntent(undefined);
    try {
      if (intent === "complete" && context.dirtySteps.forms) {
        const impact = await context.actions.previewFormsSaveImpact();
        if (!impact) return;
        if (impact.surface_match_page) {
          // 同形匹配的确认要带 snapshot/policy 上下文，只有词形步的保存入口能透传，
          // 这里不复制那套状态机，直接把人引回词形步确认。
          setSurfaceBlocked(true);
          return;
        }
        if (impact.requires_confirmation) {
          setPendingIntent(intent);
          return;
        }
      }
      await context.actions.saveMeanings(
        content,
        permissions.edit ? intent : "save"
      );
    } finally {
      preparingRef.current = false;
    }
  };
  const confirmAndSave = async () => {
    if (!pendingIntent) return;
    // 影响令牌绑定在预览时那份词形内容上：确认条挂着时又改了词形，令牌就对不上。
    // 这时静默什么都不做最难排查，改成收起确认条、让用户重新点保存去拿新的预览。
    if (!context.actions.confirmImpact()) {
      setPendingIntent(undefined);
      return;
    }
    const intent = pendingIntent;
    setPendingIntent(undefined);
    await context.actions.saveMeanings(context.draftMeanings, intent);
  };

  return (
    <Flex vertical gap="middle">
      {!permissions.edit && (
        <Alert type="info" title={t("association_only_help")} />
      )}
      <V3ReferenceNotices />
      <V3BlockedReferencesAlert references={blockedReferences} />
      {surfaceBlocked ? (
        <Alert
          showIcon
          type="warning"
          title={t("save_forms_first")}
          description={t("homograph_check_required")}
          action={
            <Flex gap="small">
              <Button onClick={() => setSurfaceBlocked(false)}>
                {t("understood")}
              </Button>
              <Button
                onClick={() => {
                  setSurfaceBlocked(false);
                  context.setActiveStep("forms");
                }}
              >
                {t("go_forms")}
              </Button>
            </Flex>
          }
        />
      ) : null}
      {pendingIntent && context.impact ? (
        <Alert
          showIcon
          type="warning"
          title={t("confirm_impact_title")}
          description={
            <Flex vertical gap={4}>
              <span>
                {t("confirm_impact_count", {
                  count: context.impact.affected.length
                })}
              </span>
              {summarizeFormsImpact(context.impact.affected).map((group) => (
                <Typography.Text key={group.reason} type="secondary">
                  {group.reasonLabel}：
                  {group.parts
                    .map((part) => `${part.label} ${part.count}`)
                    .join("、")}
                </Typography.Text>
              ))}
            </Flex>
          }
          action={
            <Flex gap="small">
              <Button onClick={() => setPendingIntent(undefined)}>
                {t("cancel")}
              </Button>
              <Button onClick={() => void confirmAndSave()}>
                {t("confirm_impact_complete")}
              </Button>
            </Flex>
          }
        />
      ) : null}
      <AdminControls componentDisabled={!permissions.edit}>
        <V3MeaningsAndExamplesStep
          renderSentenceSection={(meaningId) => (
            <AdminControls componentDisabled={false}>
              <WordSentences
                key={meaningId}
                sourceWord={context.word}
                meaningId={meaningId}
                registerLeaveGuard={context.registerSentenceLeaveGuard}
                editor={
                  sentenceEditor?.meaningId === meaningId
                    ? sentenceEditor.value
                    : undefined
                }
                onOpen={(value) => {
                  void (async () => {
                    if (await leaveSentence())
                      setSentenceEditor({ meaningId, value });
                  })();
                }}
                onClose={() => setSentenceEditor(undefined)}
                readOnly={context.readOnly}
                focusSentenceId={
                  focusSentence?.meaningId === meaningId
                    ? focusSentence.sentenceId
                    : undefined
                }
                onFocusHandled={onFocusSentenceHandled}
              />
            </AdminControls>
          )}
          textLinksEnabled={context.word.capabilities.text_links === true}
          activePosId={context.activePosId}
          componentUsagesEnabled={
            context.word.capabilities.meaning_component_usages === true
          }
          entryKind={context.word.kind}
          forms={context.draftForms}
          issues={context.editorIssues.filter(
            (issue) => issue.step === "meanings"
          )}
          onActivePosChange={(posId) => {
            // 切词性同样会作废影响令牌，条子留着的话点确认是无反馈的空操作。
            setPendingIntent(undefined);
            void (async () => {
              if (await leaveSentence()) context.setActivePosId(posId);
            })();
          }}
          onChange={(next) => {
            if (
              !permissions.edit &&
              !onlyTextAssociationsChanged(context.draftMeanings, next)
            ) {
              void message.warning(
                <LexiconEditorText message="association_permission" />
              );
              return;
            }
            if (
              sentenceEditor &&
              !next.pos.some((pos) =>
                pos.meanings.some(
                  (meaning) => meaning.id === sentenceEditor.meaningId
                )
              )
            ) {
              void (async () => {
                if (await leaveSentence()) context.setDraftMeanings(next);
              })();
            } else context.setDraftMeanings(next);
          }}
          onFormsChange={(next) => {
            if (!permissions.edit) return;
            // 词形一改，上一轮预览拿到的影响令牌就失效了，先把确认条收起来。
            setPendingIntent(undefined);
            const activeMeaningPos = context.draftMeanings.pos.find((pos) =>
              pos.meanings.some(
                (meaning) => meaning.id === sentenceEditor?.meaningId
              )
            );
            if (
              sentenceEditor &&
              activeMeaningPos &&
              !next.pos.some((pos) => pos.pos_id === activeMeaningPos.pos_id)
            ) {
              void (async () => {
                if (await leaveSentence()) context.setDraftForms(next);
              })();
            } else context.setDraftForms(next);
          }}
          onPrevious={() => context.setActiveStep("forms")}
          onSave={saveMeanings}
          draftStatus={
            context.hasUnsavedChanges
              ? t("unsaved_draft_status")
              : t("draft_revision", { revision: context.word.revision })
          }
          canSave={
            context.dirtySteps.meanings ||
            (context.dirtySteps.forms &&
              meaningsRequireFormsSave(
                context.word,
                context.draftMeanings,
                context.formContents
              ))
          }
          partOfSpeechCatalog={context.partOfSpeechCatalog}
          partOfSpeechCatalogError={context.partOfSpeechCatalogError}
          partOfSpeechCatalogPending={context.partOfSpeechCatalogPending}
          relationDisplaySnapshots={relationDisplaySnapshots(
            context.word.meanings
          )}
          saving={
            context.isPending("impact") ||
            context.isPending("save_forms") ||
            context.isPending("save_meanings")
          }
          value={context.draftMeanings}
          wordId={context.word.id}
        />
      </AdminControls>
    </Flex>
  );
}

function V3LiveReview({
  word,
  readiness,
  actions,
  onEdit
}: {
  word: AdminWordV3;
  readiness?: React.ReactNode;
  actions?: React.ReactNode;
  onEdit?: (nodeId: string) => void;
}) {
  const canReadAllSentences = usePermission("sentences.access");
  const canReadPublishedSentences = usePermission("sentences.read_published");
  const canReadSentences = canReadAllSentences || canReadPublishedSentences;
  const sentences = useQuery({
    enabled: canReadSentences,
    queryKey: ["shared-sentences", "count", word.id, "published"],
    queryFn: () =>
      api.sentences.list({ view: "published", entry_id: word.id, page_size: 1 })
  });
  const legacyCount = word.meanings.pos
    .flatMap((pos) => pos.meanings)
    .reduce((sum, meaning) => sum + meaning.sentences.length, 0);
  return (
    <PronunciationPreviewProvider>
      <V3ReviewContent
        playback
        word={word}
        readiness={readiness}
        actions={actions}
        onEdit={onEdit}
        sentenceCount={
          sentences.data ? sentences.data.total + legacyCount : null
        }
        renderSentences={(meaningId) => (
          <V3ReviewSentences
            key={`${word.id}:${meaningId}`}
            entryId={word.id}
            meaningId={meaningId}
            revision={word.revision}
          />
        )}
      />
    </PronunciationPreviewProvider>
  );
}

function V3ReadOnlyPreview({
  word,
  onEdit
}: {
  word: AdminWordV3;
  onEdit?: () => void;
}) {
  const { t } = useLexiconEditorTranslation();
  return (
    <V3LiveReview
      actions={
        onEdit ? (
          <Button type="primary" onClick={onEdit}>
            {t("keep_editing")}
          </Button>
        ) : undefined
      }
      word={word}
    />
  );
}

function V3PreviewSlot({ context }: { context: V3WizardSlotContext }) {
  const { t } = useLexiconEditorTranslation();
  if (context.hasUnsavedChanges) {
    return (
      <Alert
        showIcon
        type="warning"
        title={t("unsaved_before_preview")}
        description={t("preview_saved_only")}
      />
    );
  }
  const controller = {
    renderPreview: (readiness: React.ReactNode) => (
      <V3LiveReview
        word={context.word}
        readiness={readiness}
        onEdit={(nodeId) => {
          const target = locateV3Node(context.word, nodeId);
          if (target) void context.actions.navigateTarget(target);
          else context.setActiveStep("forms");
        }}
      />
    ),
    ...(context.validation ? { validation: context.validation } : {}),
    ...(context.impact ? { impact: context.impact } : {}),
    impactConfirmed: context.impactConfirmed,
    issues: context.issues,
    ...(context.problem ? { problem: context.problem } : {}),
    isPending: (command: "validate" | "impact" | "publish") =>
      context.isPending(command),
    actions: {
      validate: context.actions.validate,
      previewFormsImpact: context.actions.previewFormsImpact,
      publish: context.actions.publish,
      navigateIssue: context.actions.navigateIssue,
      confirmImpact: context.actions.confirmImpact,
      confirmImpactSurface: context.actions.confirmImpactSurface,
      fetchSurfacePage: context.actions.fetchSurfacePage
    }
  };
  return (
    <V3PreviewAndPublishStep word={context.word} controller={controller} />
  );
}

function V3WizardSlots({
  context,
  wordId,
  renderMeaningsStep,
  requests,
  onActivated
}: {
  context: V3WizardSlotContext;
  wordId: string;
  renderMeaningsStep?: V3MeaningsStepRenderer;
  requests: V3WordRequests;
  onActivated: (word: AdminWordV3) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const referenceGuard = useV3ReferenceGuard();
  const profile = useAuthStore((state) => state.profile);
  const [focusSentence, setFocusSentence] = useState<V3FocusSentence>();
  // 引用列表的「查看例句」：切到词义步、定位到该词义卡片，再由例句区块直接打开这条例句。
  // 只读会话没有例句区块，改在例句库里看。
  const { navigateTarget } = context.actions;
  const readOnly = context.readOnly;
  const { registerNavigator } = referenceGuard;
  useEffect(() => {
    registerNavigator((reference: InboundReferenceV3) => {
      const link = referenceLink(reference);
      if (link.kind === "none") return;
      if (link.kind !== "local_sentence" || readOnly) {
        const href =
          link.kind === "local_sentence" ? link.libraryHref : link.href;
        window.open(href, "_blank", "noopener");
        return;
      }
      setFocusSentence({
        meaningId: link.meaningId,
        sentenceId: link.sentenceId
      });
      void navigateTarget({
        step: "meanings",
        node_id: link.meaningId,
        field: "meaning",
        ...(link.posId ? { pos_id: link.posId } : {}),
        ancestor_node_ids: link.posId ? [link.posId] : []
      });
    });
    return () => registerNavigator(undefined);
  }, [navigateTarget, readOnly, registerNavigator]);
  // 跨词条跳转的深链：?focus_node=<来源节点 id>，加载后定位一次。
  const focusNodeHandledRef = useRef<string | null>(null);
  const focusNode = new URLSearchParams(location.search).get("focus_node");
  const word = context.word;
  useEffect(() => {
    if (!focusNode) {
      focusNodeHandledRef.current = null;
      return;
    }
    if (focusNodeHandledRef.current === focusNode || readOnly) return;
    focusNodeHandledRef.current = focusNode;
    const target = locateV3Node(word, focusNode);
    if (target) void navigateTarget(target);
  }, [focusNode, navigateTarget, readOnly, word]);
  useEffect(() => {
    if (context.readOnly) return;
    const pathname = `/words/${wordId}/v3/wizard/${context.activeStep}`;
    if (location.pathname !== pathname) {
      navigate(`${pathname}${location.search}`, {
        replace: true,
        state: location.state
      });
    }
  }, [
    context.activeStep,
    context.readOnly,
    location.pathname,
    location.search,
    location.state,
    navigate,
    wordId
  ]);

  if (context.readOnly) {
    return (
      <Flex vertical gap="middle">
        {canCheckEntry(profile) && !canModifyEntry(profile, context.word) ? (
          <V3PreviewAndPublishStep
            word={context.word}
            requests={requests}
            onPublished={onActivated}
          />
        ) : (
          <V3ReadOnlyPreview
            word={context.word}
            onEdit={
              canModifyEntry(profile, context.word) &&
              context.word.status === "published"
                ? () =>
                    navigate(
                      `/words/${context.word.id}/v3/wizard/forms?${new URLSearchParams(
                        {
                          mode: "edit",
                          ...(focusNode ? { focus_node: focusNode } : {})
                        }
                      )}`
                    )
                : undefined
            }
          />
        )}
      </Flex>
    );
  }

  switch (context.activeStep) {
    case "basics":
      return <V3BasicsSlot context={context} />;
    case "forms":
      return canWriteEntry(profile, context.word) ? (
        <V3FormsSlot context={context} />
      ) : (
        <Flex vertical gap="middle">
          <Alert type="info" title={t("association_permission")} />
          <Button onClick={() => context.setActiveStep("meanings")}>
            {t("next_associations")}
          </Button>
        </Flex>
      );
    case "meanings":
      return (
        renderMeaningsStep?.(context) ?? (
          <V3MeaningsSlot
            context={context}
            focusSentence={focusSentence}
            onFocusSentenceHandled={() => setFocusSentence(undefined)}
          />
        )
      );
    case "preview":
      return <V3PreviewSlot context={context} />;
  }
}

export function WordWizardV3Page({
  requests: suppliedRequests,
  renderMeaningsStep
}: {
  requests?: V3WordRequests;
  renderMeaningsStep?: V3MeaningsStepRenderer;
} = {}) {
  const { t } = useLexiconEditorTranslation();
  const canReadSentences = usePermission("sentences.access");
  const { wordId = "", step } = useParams();
  const sharedSentences = useQuery({
    queryKey: ["shared-sentences", "count", wordId, "draft"],
    queryFn: () =>
      api.sentences.list({ view: "draft", entry_id: wordId, page_size: 1 }),
    enabled: !!wordId && canReadSentences
  });
  // 归属判定所需；门禁保证受保护页内 profile 必有值，缺失时判定一律不放行。
  const profile = useAuthStore((s) => s.profile);
  const capability = useQuery({
    queryKey: ["admin-lexicon-next", "capabilities", profile?.id],
    queryFn: () => api.lexiconNext.capabilities(),
    enabled: !!profile && !!api.lexiconNext?.capabilities,
    retry: false
  });
  const writeActor = profile;
  const partOfSpeechCatalog = usePartOfSpeechCatalog();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const [activationGeneration, setActivationGeneration] = useState(0);
  const queryClient = useQueryClient();
  const requests = useMemo(
    () => suppliedRequests ?? createV3WordRequests(),
    [suppliedRequests]
  );
  const queryKey = useMemo(
    () => ["admin-words", "detail-v3", wordId] as const,
    [wordId]
  );
  const replaceCanonical = useCallback(
    async (word: AdminWordV3) => {
      queryClient.setQueryData<AdminWordDraftV3Envelope>(queryKey, (current) =>
        current ? { ...current, word } : current
      );
      void requests
        .get(word.id)
        .then((draft) => {
          queryClient.setQueryData<AdminWordDraftV3Envelope>(
            queryKey,
            (current) =>
              current?.word.id === draft.word.id &&
              current.word.revision === draft.word.revision
                ? {
                    ...current,
                    retired_stable_nodes: draft.retired_stable_nodes,
                    retired_content_slots: draft.retired_content_slots
                  }
                : current
          );
        })
        .catch(() => {});
      await Promise.allSettled([
        queryClient.invalidateQueries({ queryKey: wordKeys.lists() }),
        queryClient.invalidateQueries({ queryKey: wordKeys.stats() })
      ]);
    },
    [queryClient, queryKey, requests]
  );
  const replaceActivatedCanonical = useCallback(
    async (word: AdminWordV3) => {
      await replaceCanonical(word);
      setActivationGeneration((generation) => generation + 1);
    },
    [replaceCanonical]
  );
  const replaceRestoredCanonical = useCallback(
    (draft: AdminWordDraftV3Envelope) => {
      queryClient.setQueryData(queryKey, draft);
      void queryClient.invalidateQueries({ queryKey: wordKeys.lists() });
      void queryClient.invalidateQueries({ queryKey: wordKeys.stats() });
      setActivationGeneration((generation) => generation + 1);
    },
    [queryClient, queryKey]
  );
  const detail = useQuery({
    queryKey,
    queryFn: () => requests.get(wordId),
    placeholderData: (previous) =>
      previous?.word.id === wordId ? previous : undefined,
    enabled: wordId !== "",
    staleTime: 0,
    gcTime: 0,
    retry: shouldRetryV3Detail
  });
  // 入站引用按 revision 拉：保存成功 revision 就变，索引自然重取；加载失败不阻塞编辑。
  const detailRevision = detail.data?.word.revision;
  const references = useQuery({
    queryKey: ["inbound-references", wordId, detailRevision] as const,
    queryFn: () => requests.inboundReferences(wordId),
    enabled: wordId !== "" && detailRevision !== undefined,
    // 保存后 revision 变了还沿用上一份当占位，免得徽标闪没；但换了词条就不能沿用，
    // 否则新词条的引用到达前会显示、定位到上一个词条的引用。
    placeholderData: (previous) =>
      previous?.entry_id === wordId ? previous : undefined,
    // 在来源词条的标签页解除引用后切回要立刻解锁：全局 staleTime 60s 会让窗口聚焦时不重取。
    staleTime: 0,
    // 只是辅助信息：失败就提示不可用，不用重试拖慢首屏；保存被拦时会再拉。
    retry: false
  });
  const referencesRefetch = references.refetch;
  const referenceNavigatorRef = useRef<
    ((reference: InboundReferenceV3) => void) | undefined
  >(undefined);
  const referenceGuard = useMemo<V3ReferenceGuard>(
    () => ({
      // 聚焦重取偶发失败时还有上一份数据就照常用，不弹「引用信息暂不可用」。
      index: buildReferenceIndex(
        references.data,
        references.data
          ? "loaded"
          : references.isError
            ? "unavailable"
            : "loading"
      ),
      openReference: (reference) => referenceNavigatorRef.current?.(reference),
      refresh: () => void referencesRefetch(),
      registerNavigator: (navigator) => {
        referenceNavigatorRef.current = navigator;
      }
    }),
    [references.data, references.isError, referencesRefetch]
  );

  if (detail.isPending) {
    return (
      <Flex justify="center" align="center" style={{ minHeight: 420 }}>
        <Spin size="large" description={t("loading_entry")} />
      </Flex>
    );
  }
  if (detail.isError || !detail.data) {
    const presentation = presentV3DetailError(detail.error, t);
    return (
      <Result
        status="error"
        title={presentation.title}
        subTitle={presentation.description}
        extra={
          presentation.retryable ? (
            <Button type="primary" onClick={() => void detail.refetch()}>
              {t("retry")}
            </Button>
          ) : undefined
        }
      />
    );
  }

  const word = detail.data.word;
  const editingPublished =
    word.status === "published" && searchParams.get("mode") === "edit";
  const requestedStep = isStep(step) ? step : word.max_reachable_step;
  const stepAccess = resolveV3StepAccess(
    word,
    requestedStep,
    editingPublished,
    canModifyEntry(writeActor, word)
  );
  const sharedFormsReady =
    word.capabilities.shared_form_contents === true &&
    isSharedForms(word.forms);
  const protectedDraft = word.meanings.pos.some((pos) =>
    pos.meanings.some(
      (s) =>
        s.level === "Pre-A1" ||
        s.definitions.some((d) => d.level === "Pre-A1") ||
        s.sentences.some((v) => v.level === "Pre-A1")
    )
  );
  const forcePreview =
    stepAccess.readOnly ||
    !sharedFormsReady ||
    (protectedDraft && capability.data?.pre_a1_editing !== true);
  const legalStep = stepAccess.effective;
  const creationSource = creationSourceFromState(location.state);
  return (
    <Flex vertical gap="middle">
      {step !== legalStep ? (
        <Navigate
          replace
          to={`/words/${word.id}/v3/wizard/${legalStep}${location.search}`}
        />
      ) : null}
      {!sharedFormsReady && (
        <Alert
          type="warning"
          showIcon
          title={t("forms_unavailable")}
          description={t("shared_forms_required")}
        />
      )}
      <CreationSourceNotice
        source={
          creationSource === "dictionary-empty" && word.forms.pos.length > 0
            ? undefined
            : creationSource
        }
      />
      {searchParams.get("focus_node") &&
        !locateV3Node(word, searchParams.get("focus_node")!) && (
          <Alert
            showIcon
            type="warning"
            title={t("reference_source_missing")}
            description={t("reference_source_missing_help")}
          />
        )}
      <ContentEditPermissions
        value={{
          edit: sharedFormsReady && canWriteEntry(writeActor, word),
          associate: sharedFormsReady && canAssociateEntry(writeActor, word)
        }}
      >
        <PreA1Context.Provider value={capability.data}>
          <V3ReferenceGuardProvider value={referenceGuard}>
            <V3WordCreationWizard
              key={`${word.id}:activation-${activationGeneration}:${editingPublished ? "edit" : "read"}`}
              allowPublishedEditing={editingPublished}
              initialStep={legalStep}
              initialWord={word}
              sharedSentenceCount={sharedSentences.data?.total ?? 0}
              partOfSpeechCatalog={partOfSpeechCatalog.data}
              prefillNewDraft={creationSource !== undefined}
              partOfSpeechCatalogError={partOfSpeechCatalog.isError}
              partOfSpeechCatalogPending={partOfSpeechCatalog.isPending}
              retiredStableNodes={detail.data.retired_stable_nodes}
              retiredContentSlots={detail.data.retired_content_slots}
              readOnly={forcePreview}
              contentEditing={canWriteEntry(writeActor, word)}
              requests={requests}
              onWordChange={replaceCanonical}
              renderStep={(context) => (
                <Flex vertical gap="middle">
                  <V3WizardSlots
                    context={context}
                    onActivated={replaceActivatedCanonical}
                    renderMeaningsStep={renderMeaningsStep}
                    requests={requests}
                    wordId={word.id}
                  />
                  {(context.activeStep === "preview" || context.readOnly) && (
                    <V3PublicationHistory
                      restoreBlockedByUnsavedChanges={
                        context.hasUnsavedChanges || !sharedFormsReady
                      }
                      restoreBlockedReason={
                        !sharedFormsReady
                          ? t("restore_shared_forms_required")
                          : undefined
                      }
                      currentWord={context.word}
                      onRestored={replaceRestoredCanonical}
                      onCanonicalRefreshed={replaceRestoredCanonical}
                      requests={requests}
                    />
                  )}
                </Flex>
              )}
            />
          </V3ReferenceGuardProvider>
        </PreA1Context.Provider>
      </ContentEditPermissions>
    </Flex>
  );
}
