import { regionalVariants } from "@tsz/shared";
import { useLexiconEditorTranslation } from "../i18n/editor";
import { assistantFieldTarget } from "../assistant/fieldNavigation";
import { LexiconAssistant } from "../assistant/LexiconAssistant";
import { VoiceSaveContext, type VoiceSaveOptions } from "./voiceSaveContext";
import { ReadingSpellingSpeechContext } from "./speechSettingsContext";
import {
  canAcknowledgeSurfaceSnapshot,
  createEmptySurfaceSnapshotState,
  surfaceSnapshotReducer
} from "../surfaceSnapshot";
import { onlyTextAssociationsChanged } from "../contentEditPermissions";
import { revealTableColumns } from "@/components/useColumnSettings";
import { UNSAFE_DataRouterContext } from "react-router-dom";
import { WordNavigationGuard } from "@/features/recovery/WordNavigationGuard";
import { useDraftRecovery } from "@/features/recovery/useDraftRecovery";
import type {
  AdminWordV3,
  PartOfSpeechCatalogResponse,
  DraftFormsStepContentV3,
  FormsStepRepresentationV3,
  RetiredContentSlotV3,
  DraftMeaningsStepContentWritableV3,
  DraftValidationResponseV3,
  FormsImpactResponseV3,
  RetiredStableNodeV3,
  StepSaveIntent,
  SurfaceMatchPageV3,
  V3DraftValidationIssue,
  WordCreationStep
} from "@tsz/types";
import { expandFormContents, isSharedForms } from "@tsz/shared";
import { applyDefaultFormSharing } from "./defaultFormSharing";
import {
  applyFormsStructure,
  createPronunciationReferenceIds
} from "./sharedFormsModel";
import type { ReactNode } from "react";
import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { newWordNodeId } from "../word-model/primitives";
import { Alert } from "@nyaapet/ui/admin/display";
import {
  createStableVariantIdFactory,
  fillFormTypeTemplate,
  sanitizeFormsRichText,
  type V3StableVariantIdFactory
} from "./operations";
import type { V3WordRequests } from "./api";
import {
  v3IssueNavigationTarget,
  resolveV3ContentIssueTarget,
  navigateToV3Target,
  type V3IssueNavigationAdapter,
  type V3IssueNavigationTarget,
  scrollV3TargetIntoView
} from "./issueNavigation";
import {
  dropEmptySentenceTranslations,
  formGroupBindingPatches,
  syncFormGroupBindings,
  ensureV3MeaningsForForms,
  fillDefaultMeaningGroups,
  meaningsRequireFormsSave,
  prepareTextLinksForSave,
  stripBlankRelations,
  stripMeaningComponentUsages,
  toWritableMeanings
} from "./meaningsModel";
import { classifyV3Problem, type V3Problem } from "./problem";
import { v3SaveProblemMessage } from "./presentationErrors";
import {
  createV3SaveFlow,
  v3MeaningsContentFingerprint,
  type V3ConfirmationContext,
  type V3RequestCommand,
  type V3SaveFlow
} from "./saveFlow";
import { resolveV3StepAccess } from "./stepAccess";
import {
  V3WordCreationLayout,
  type V3ConflictComparison
} from "./V3WordCreationLayout";

type ExternalNavigationAdapter = Partial<
  Omit<V3IssueNavigationAdapter, "activateStep" | "activatePos">
>;

function enqueueCanonicalWrite<T>(
  queue: {
    current: Promise<unknown>;
    busy: boolean;
    activeCommands: Map<string, Promise<unknown>>;
  },
  request: () => Promise<T>,
  command?: string
): Promise<T> {
  const existing = command && queue.activeCommands.get(command);
  if (existing) {
    return existing as Promise<T>;
  }
  const wasBusy = queue.busy;
  const previous = queue.current.catch(() => undefined);
  let release!: () => void;
  const slot = new Promise<void>((resolve) => {
    release = resolve;
  });
  const tail = previous.then(() => slot);
  queue.current = tail;
  queue.busy = true;
  const invoke = () => {
    try {
      return Promise.resolve(request());
    } catch (error) {
      return Promise.reject(error);
    }
  };
  const operation = wasBusy ? previous.then(invoke) : invoke();
  const result = operation.finally(() => {
    release();
    if (command && queue.activeCommands.get(command) === result)
      queue.activeCommands.delete(command);
    if (queue.current === tail) queue.busy = false;
  });
  if (command) {
    queue.activeCommands.set(command, result);
  }
  return result;
}

export interface V3WizardActions {
  saveForms(
    intent: StepSaveIntent,
    confirmationContext?: Omit<
      V3ConfirmationContext,
      "base_revision" | "impact_content"
    >
  ): Promise<void>;
  saveDraft(
    confirmationContext?: Omit<
      V3ConfirmationContext,
      "base_revision" | "impact_content"
    >
  ): Promise<boolean>;
  previewFormsImpact(): Promise<FormsImpactResponseV3 | undefined>;
  previewFormsSaveImpact(): Promise<FormsImpactResponseV3 | undefined>;
  saveMeanings(
    content: DraftMeaningsStepContentWritableV3,
    intent: StepSaveIntent
  ): Promise<void>;
  validate(): Promise<DraftValidationResponseV3 | undefined>;
  publish(confirmedSurfaceToken?: string): Promise<void>;
  confirmImpact(): boolean;
  confirmImpactSurface(page: SurfaceMatchPageV3): boolean;
  fetchSurfacePage(
    snapshotId: string,
    cursor: string,
    signal: AbortSignal
  ): Promise<SurfaceMatchPageV3>;
  retry(): Promise<void>;
  refreshConflict(): Promise<void>;
  navigateIssue(issue: V3DraftValidationIssue): Promise<void>;
  /** 引用跳转与深链定位：同 navigateIssue 的容器展开与聚焦，但目标不来自校验问题。 */
  navigateTarget(target: V3IssueNavigationTarget): Promise<void>;
}

export interface V3WizardSlotContext {
  requestSentenceLeave?: () => Promise<boolean>;
  registerSentenceLeaveGuard?: (guard?: () => Promise<boolean>) => void;
  word: AdminWordV3;
  formContents: FormsStepRepresentationV3;
  setFormContents: (content: FormsStepRepresentationV3) => void;
  retiredContentSlots: readonly RetiredContentSlotV3[];
  partOfSpeechCatalog?: PartOfSpeechCatalogResponse;
  partOfSpeechCatalogError: boolean;
  partOfSpeechCatalogPending: boolean;
  readOnly: boolean;
  draftForms: DraftFormsStepContentV3;
  setDraftForms: (content: DraftFormsStepContentV3) => void;
  stableVariantIds: V3StableVariantIdFactory;
  pronunciationReferenceIds: ReturnType<typeof createPronunciationReferenceIds>;
  retiredStableNodes: readonly RetiredStableNodeV3[];
  draftMeanings: DraftMeaningsStepContentWritableV3;
  setDraftMeanings: (content: DraftMeaningsStepContentWritableV3) => void;
  dirtySteps: Readonly<{ forms: boolean; meanings: boolean }>;
  hasUnsavedChanges: boolean;
  activeStep: WordCreationStep;
  setActiveStep: (step: WordCreationStep) => void;
  activePosId?: string;
  setActivePosId: (posId: string) => void;
  issues: readonly V3DraftValidationIssue[];
  editorIssues: readonly V3DraftValidationIssue[];
  validation?: DraftValidationResponseV3;
  impact?: FormsImpactResponseV3;
  impactConfirmed: boolean;
  impactSurfacePage?: SurfaceMatchPageV3;
  publishSurfacePage?: SurfaceMatchPageV3;
  problem?: V3Problem;
  isPending: (command: V3RequestCommand | "refresh_conflict") => boolean;
  actions: V3WizardActions;
}

export interface V3WordCreationWizardProps {
  /** 刚从创建页进来：把新草稿的语义区间录入位摆够默认条数，只铺一次。 */
  prefillNewDraft?: boolean;
  partOfSpeechCatalog?: PartOfSpeechCatalogResponse;
  partOfSpeechCatalogError?: boolean;
  partOfSpeechCatalogPending?: boolean;
  initialWord: AdminWordV3;
  sharedSentenceCount?: number;
  requests: V3WordRequests;
  initialStep?: WordCreationStep;
  readOnly?: boolean;
  allowPublishedEditing?: boolean;
  contentEditing?: boolean;
  renderStep: (context: V3WizardSlotContext) => ReactNode;
  navigationAdapter?: ExternalNavigationAdapter;
  idempotencyKeyFactory?: () => string;
  onWordChange?: (word: AdminWordV3) => void | Promise<void>;
  retiredStableNodes?: readonly RetiredStableNodeV3[];
  retiredContentSlots?: readonly RetiredContentSlotV3[];
}

function defaultIdempotencyKey() {
  return newWordNodeId();
}

function initializedMeanings(
  word: AdminWordV3,
  forms: FormsStepRepresentationV3 = word.forms,
  contentEditing = true
) {
  const canonical = toWritableMeanings(word.meanings);
  const draft = contentEditing
    ? ensureV3MeaningsForForms(
        word.id,
        expandFormContents(forms),
        canonical,
        newWordNodeId
      )
    : canonical;
  return { draft };
}

interface PublishAttempt {
  idempotencyKey: string;
  baseRevision: number;
  confirmedSurfaceToken?: string;
}

async function focusRenderedTarget(
  target: V3IssueNavigationTarget,
  signal: AbortSignal
) {
  const waitForDom = () =>
    new Promise<boolean>((resolve) => {
      if (signal.aborted) {
        resolve(false);
        return;
      }
      let settled = false;
      const observer = new MutationObserver(() => {
        if (settled) return;
        settled = true;
        observer.disconnect();
        window.clearTimeout(timeout);
        signal.removeEventListener("abort", abort);
        resolve(true);
      });
      const timeout = window.setTimeout(() => {
        if (settled) return;
        settled = true;
        observer.disconnect();
        signal.removeEventListener("abort", abort);
        resolve(false);
      }, 5000);
      const abort = () => {
        if (settled) return;
        settled = true;
        observer.disconnect();
        window.clearTimeout(timeout);
        signal.removeEventListener("abort", abort);
        resolve(false);
      };
      signal.addEventListener("abort", abort, { once: true });
      observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true
      });
    });

  const targetNodeIds = new Set([
    target.node_id,
    ...(target.ancestor_node_ids ?? []),
    target.form_group_id,
    target.form_id,
    target.membership_id
  ]);
  const findTarget = () => {
    const nodes = [
      ...document.querySelectorAll<HTMLElement>("[data-v3-node-id]")
    ];
    const groupCards = [
      ...document.querySelectorAll<HTMLElement>("[data-group-id]")
    ];
    const collapsedToggles = new Set<HTMLElement>();
    for (const node of [...nodes, ...groupCards]) {
      if (!targetNodeIds.has(node.dataset.v3NodeId ?? node.dataset.groupId)) {
        continue;
      }
      const toggles = node.querySelectorAll<HTMLElement>(
        '[role="button"].ui-collapse-header[aria-expanded="false"], [role="button"].word-meaning-section-title[aria-expanded="false"], button[aria-expanded="false"][aria-label^="展开"]'
      );
      for (const toggle of toggles) {
        // 手风琴下只能打开目标词义；展开同词性的兄弟卡片会反过来收起目标。
        const meaning = toggle.matches(".ui-collapse-header")
          ? toggle.closest<HTMLElement>('[data-v3-field="meaning"]')
          : undefined;
        if (meaning && !targetNodeIds.has(meaning.dataset.v3NodeId)) continue;
        collapsedToggles.add(toggle);
      }
    }
    for (const toggle of collapsedToggles) toggle.click();
    const membershipScope = target.membership_id
      ? nodes.find(
          (candidate) => candidate.dataset.v3NodeId === target.membership_id
        )
      : undefined;
    const groupScope = target.form_group_id
      ? (nodes.find(
          (candidate) => candidate.dataset.v3NodeId === target.form_group_id
        ) ??
        groupCards.find(
          (candidate) => candidate.dataset.groupId === target.form_group_id
        ))
      : undefined;
    const scope = membershipScope ?? groupScope;
    const candidates = scope
      ? [scope, ...scope.querySelectorAll<HTMLElement>("[data-v3-node-id]")]
      : nodes;
    const matchesVisibleTarget = (candidate: HTMLElement) => {
      const nodeMatches =
        candidate.dataset.v3NodeId === target.node_id ||
        candidate.dataset.v3NodeAliases
          ?.split(/\s+/u)
          .includes(target.node_id) === true;
      return (
        nodeMatches &&
        candidate.dataset.v3Field ===
          (target.field === "text_links" ? "value" : target.field) &&
        !candidate.closest(
          '.ui-tabs-content-hidden, .ui-collapse-panel-hidden, [aria-hidden="true"], [inert]'
        )
      );
    };
    const scopedElement = scope
      ? [...candidates].find(matchesVisibleTarget)
      : undefined;
    const globalMatches = nodes.filter(matchesVisibleTarget);
    const uniqueGlobalFallback =
      globalMatches.length === 1 && collapsedToggles.size === 0
        ? globalMatches[0]
        : undefined;
    return {
      element: scopedElement ?? uniqueGlobalFallback,
      collapsedToggles
    };
  };

  for (;;) {
    if (signal.aborted) return;
    const { element } = findTarget();
    if (element) {
      scrollV3TargetIntoView(element);
      const control = element.matches("input, textarea, button, [tabindex]")
        ? element
        : (element.querySelector<HTMLElement>(
            '[role="combobox"], input:not([type="hidden"]):not([aria-hidden="true"]), textarea, button:not([disabled]), [tabindex]'
          ) ?? element);
      control.focus();
      if (document.activeElement === control) return;
    }
    if (!(await waitForDom())) return;
  }
}

function waitForRenderedContentButton(
  formId: string,
  signal: AbortSignal
): Promise<HTMLElement | undefined> {
  const find = () =>
    [...document.querySelectorAll<HTMLElement>("[data-v3-open-content]")].find(
      (row) => row.dataset.v3OpenContent === formId
    );
  const existing = find();
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve) => {
    let settled = false;
    const finish = (button?: HTMLElement) => {
      if (settled) return;
      settled = true;
      observer.disconnect();
      window.clearTimeout(timeout);
      signal.removeEventListener("abort", abort);
      resolve(button);
    };
    const observer = new MutationObserver(() => {
      const button = find();
      if (button) finish(button);
    });
    const timeout = window.setTimeout(() => finish(), 5000);
    const abort = () => finish();
    signal.addEventListener("abort", abort, { once: true });
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true
    });
  });
}

function V3WordCreationSession({
  initialWord,
  sharedSentenceCount,
  prefillNewDraft = false,
  partOfSpeechCatalog,
  partOfSpeechCatalogError = false,
  partOfSpeechCatalogPending = false,
  requests,
  initialStep = "forms",
  readOnly = false,
  contentEditing = true,
  allowPublishedEditing = false,
  renderStep,
  navigationAdapter,
  idempotencyKeyFactory = defaultIdempotencyKey,
  onWordChange,
  retiredStableNodes = [],
  retiredContentSlots = []
}: V3WordCreationWizardProps) {
  const { t } = useLexiconEditorTranslation();
  const stableVariantIdsRef = useRef<V3StableVariantIdFactory | undefined>(
    undefined
  );
  if (!stableVariantIdsRef.current) {
    stableVariantIdsRef.current = createStableVariantIdFactory(
      expandFormContents(initialWord.forms),
      retiredStableNodes
    );
  } else {
    stableVariantIdsRef.current.seed(
      expandFormContents(initialWord.forms),
      retiredStableNodes
    );
  }
  const flowRef = useRef<V3SaveFlow>(createV3SaveFlow(initialWord));
  const flowRestoreRef = useRef<AdminWordV3 | undefined>(undefined);
  const mountedRef = useRef(true);
  const scopeRef = useRef(0);
  const pendingTokens = useRef(new Map<string, symbol>());
  const retryRef = useRef<(() => Promise<void>) | undefined>(undefined);
  const publishAttemptRef = useRef<PublishAttempt | undefined>(undefined);
  const publishReconciliationRequiredRef = useRef(false);
  const publishReconciliationLockRef = useRef(false);
  const archivedReconciliationRequiredRef = useRef(false);
  const archivedReconciliationLockRef = useRef(false);
  const initialMeaningsRef = useRef<
    ReturnType<typeof initializedMeanings> | undefined
  >(undefined);
  if (!initialMeaningsRef.current) {
    initialMeaningsRef.current = initializedMeanings(
      initialWord,
      undefined,
      contentEditing
    );
  }
  const cleanMeaningsRef = useRef(initialMeaningsRef.current.draft);
  const dirtyRef = useRef({
    forms: false,
    meanings: false
  });
  const [word, setWord] = useState(initialWord);
  const [draftForms, setDraftFormsState] = useState(initialWord.forms);
  const [pronunciationReferenceIds] = useState(() =>
    createPronunciationReferenceIds(initialWord.forms, retiredStableNodes)
  );
  pronunciationReferenceIds.seed(initialWord.forms, retiredStableNodes);
  pronunciationReferenceIds.seed(draftForms);
  const [draftMeanings, setDraftMeaningsState] = useState(
    initialMeaningsRef.current.draft
  );
  const [dirtySteps, setDirtySteps] = useState({
    forms: false,
    meanings: false
  });
  const [activeStep, setActiveStepState] = useState(initialStep);
  const routerContext = useContext(UNSAFE_DataRouterContext);
  const [hasSentenceGuard, setHasSentenceGuard] = useState(false);
  const sentenceLeaveGuard = useRef<(() => Promise<boolean>) | undefined>(
    undefined
  );
  const formContentOpen = activeStep === "forms" && hasSentenceGuard;
  const isFormContentOpen = useCallback(
    () => activeStep === "forms" && !!sentenceLeaveGuard.current,
    [activeStep]
  );
  const registerSentenceLeaveGuard = useCallback(
    (guard?: () => Promise<boolean>) => {
      sentenceLeaveGuard.current = guard;
      setHasSentenceGuard(!!guard);
    },
    []
  );
  const sentenceLeaveRequest = useRef<Promise<boolean> | undefined>(undefined);
  const requestSentenceLeave = useCallback(() => {
    if (sentenceLeaveRequest.current) return sentenceLeaveRequest.current;
    const request = sentenceLeaveGuard.current?.() ?? Promise.resolve(true);
    sentenceLeaveRequest.current = request;
    void request.finally(() => {
      sentenceLeaveRequest.current = undefined;
    });
    return request;
  }, []);
  const [activePosId, setActivePosIdState] = useState(
    initialWord.forms.pos[0]?.pos_id
  );
  const [publicationIssues, setPublicationIssues] = useState<
    V3DraftValidationIssue[]
  >([]);
  const [validation, setValidation] = useState<DraftValidationResponseV3>();
  const [impact, setImpact] = useState<FormsImpactResponseV3>();
  const [impactConfirmed, setImpactConfirmed] = useState(false);
  const [problem, setProblem] = useState<V3Problem>();
  const [richTextRepairNotice, setRichTextRepairNotice] = useState(false);
  const [conflict, setConflict] = useState<V3ConflictComparison>();
  // 本地有未保存输入时收到的更新服务端版本。录入者决定保留还是放弃本地修改之前，保存
  // 基线停在旧版本、写请求一律不发，免得带着旧内容宣称基于新版本覆盖别处的改动。
  const [remoteUpdate, setRemoteUpdateState] = useState<AdminWordV3>();
  const remoteUpdateRef = useRef<AdminWordV3 | undefined>(undefined);
  const [remoteUpdateNotice, setRemoteUpdateNotice] = useState(0);
  // 本会话自己保存写出的最高 revision（响应被新输入取代也算）：刷新拉到的版本不超过它，
  // 就是自己的写入而不是别处的改动。
  const ownRevisionRef = useRef(0);
  // 在途的保存请求数，不随 supersede 清零；在途时拉到的新版本先暂存，保存结束后再判定，
  // 免得把自己即将写出的版本误报成冲突。
  const savesInFlightRef = useRef(0);
  const deferredNewerRef = useRef<AdminWordV3 | undefined>(undefined);
  // 异步回调里换基线要用当前草稿，不能用创建回调时闭包里的旧值。
  const draftFormsRef = useRef(draftForms);
  draftFormsRef.current = draftForms;
  const draftMeaningsRef = useRef(draftMeanings);
  draftMeaningsRef.current = draftMeanings;
  const [pending, setPending] = useState<Set<string>>(new Set());
  const audioTasks = useRef(new Map<string, () => Promise<boolean>>());
  const audioSaveQueue = useRef(Promise.resolve(true));
  const canonicalWriteQueue = useRef({
    current: Promise.resolve(),
    busy: false,
    activeCommands: new Map<string, Promise<unknown>>()
  });
  const waitForSelectedAudio = useCallback(async () => {
    for (const wait of [...audioTasks.current.values()]) {
      if (!(await wait())) return false;
    }
    return true;
  }, []);
  const sessionReadOnly =
    readOnly ||
    word.status === "archived" ||
    (word.status === "published" && !allowPublishedEditing);
  const [pendingFocusTarget, setPendingFocusTarget] =
    useState<V3IssueNavigationTarget>();

  useEffect(() => {
    mountedRef.current = true;
    const tokens = pendingTokens.current;
    const restore = flowRestoreRef.current;
    if (restore) {
      flowRef.current = createV3SaveFlow(restore);
      flowRestoreRef.current = undefined;
    }
    return () => {
      mountedRef.current = false;
      scopeRef.current += 1;
      tokens.clear();
      flowRestoreRef.current = flowRef.current.canonical();
      flowRef.current.dispose();
    };
  }, []);

  useEffect(() => {
    if (
      !pendingFocusTarget ||
      pendingFocusTarget.step !== activeStep ||
      (pendingFocusTarget.pos_id && pendingFocusTarget.pos_id !== activePosId)
    )
      return;
    const controller = new AbortController();
    if (
      pendingFocusTarget.step === "forms" &&
      !["pos", "scope"].includes(pendingFocusTarget.field)
    ) {
      revealTableColumns("form-content-overview", [
        pendingFocusTarget.field === "form_type" ? "label" : "edit"
      ]);
    }
    const forms = draftFormsRef.current;
    const binding =
      "forms_format" in forms
        ? forms.pos
            .flatMap((pos) => pos.forms)
            .find((form) => form.id === pendingFocusTarget.form_id)
        : undefined;
    if (
      pendingFocusTarget.step === "forms" &&
      binding &&
      !["form_id", "form_type", "scope"].includes(pendingFocusTarget.field)
    ) {
      const refs = binding.regional_bindings;
      const variants = regionalVariants(refs);
      const variant = variants.find(
        (row) =>
          row.id === pendingFocusTarget.variant_id ||
          row.id === pendingFocusTarget.node_id ||
          row.pronunciations.some(
            (pronunciation) =>
              pronunciation.id === pendingFocusTarget.pronunciation_id ||
              pronunciation.id === pendingFocusTarget.node_id
          )
      );
      const pronunciation = variant?.pronunciations.find(
        (row) =>
          row.id === pendingFocusTarget.pronunciation_id ||
          row.id === pendingFocusTarget.node_id
      );
      void (async () => {
        await focusRenderedTarget(
          { ...pendingFocusTarget, node_id: binding.id, field: "form_id" },
          controller.signal
        );
        if (controller.signal.aborted) return;
        const button = await waitForRenderedContentButton(
          binding.id,
          controller.signal
        );
        if (!button) return;
        button.click();
        await focusRenderedTarget(
          {
            ...pendingFocusTarget,
            node_id:
              pendingFocusTarget.content_slot_id ??
              pronunciation?.content_slot_id ??
              variant?.content_slot_id ??
              binding.content_id,
            form_id: binding.content_id,
            form_group_id: undefined,
            membership_id: undefined,
            ancestor_node_ids: []
          },
          controller.signal
        );
      })();
    } else void focusRenderedTarget(pendingFocusTarget, controller.signal);
    return () => controller.abort();
  }, [pendingFocusTarget, activeStep, activePosId]);

  const markPending = useCallback((command: string) => {
    const token = Symbol(command);
    pendingTokens.current.set(command, token);
    setPending((current) => new Set(current).add(command));
    return () => {
      if (pendingTokens.current.get(command) !== token) return;
      pendingTokens.current.delete(command);
      if (!mountedRef.current) return;
      setPending((current) => {
        const next = new Set(current);
        next.delete(command);
        return next;
      });
    };
  }, []);

  const supersede = useCallback(() => {
    scopeRef.current += 1;
    flowRef.current.supersede();
    canonicalWriteQueue.current.activeCommands.clear();
    pendingTokens.current.clear();
    if (mountedRef.current) setPending(new Set());
  }, []);

  const clearPreviewState = useCallback(() => {
    setValidation(undefined);
    setImpact(undefined);
    setImpactConfirmed(false);
  }, []);

  const updateDirty = useCallback(
    (step: "forms" | "meanings", dirty: boolean) => {
      dirtyRef.current = { ...dirtyRef.current, [step]: dirty };
      setDirtySteps((current) =>
        current[step] === dirty ? current : { ...current, [step]: dirty }
      );
    },
    []
  );

  const clearDirty = useCallback(
    (replacement: "forms" | "meanings" | "all") => {
      const next = {
        forms:
          replacement === "forms" || replacement === "all"
            ? false
            : dirtyRef.current.forms,
        meanings:
          replacement === "meanings" || replacement === "all"
            ? false
            : dirtyRef.current.meanings
      };
      dirtyRef.current = next;
      setDirtySteps(next);
    },
    []
  );

  const hasLiveDirtyDraft = () =>
    dirtyRef.current.forms || dirtyRef.current.meanings;

  const setRemoteUpdate = useCallback((next?: AdminWordV3) => {
    remoteUpdateRef.current = next;
    setRemoteUpdateState(next);
  }, []);

  /** 服务端新版本待决时拦下写请求，并把录入者的注意力引回冲突提示。 */
  const blockedByRemoteUpdate = useCallback(() => {
    if (!remoteUpdateRef.current) return false;
    setRemoteUpdateNotice((current) => current + 1);
    return true;
  }, []);

  const resetReconciliationState = () => {
    publishAttemptRef.current = undefined;
    publishReconciliationRequiredRef.current = false;
    publishReconciliationLockRef.current = false;
    archivedReconciliationRequiredRef.current = false;
    archivedReconciliationLockRef.current = false;
    retryRef.current = undefined;
  };

  const noteOwnRevision = (saved: AdminWordV3) => {
    if (saved.id !== flowRef.current.canonical().id) return;
    ownRevisionRef.current = Math.max(ownRevisionRef.current, saved.revision);
  };

  const newDraftPrefilledRef = useRef(false);

  const setFormContents = useCallback(
    (content: FormsStepRepresentationV3, initializeFirstPos = false) => {
      if (!contentEditing) return;
      // 空白草稿首次添加词性时，沿用创建时已确认的单一主词。恢复备份不走此初始化。
      if (
        initializeFirstPos &&
        word.forms.pos.length === 0 &&
        draftFormsRef.current.pos.length === 0 &&
        content.pos.length > 0 &&
        word.presentation.matched_surfaces.length === 1
      ) {
        const initialized = structuredClone(expandFormContents(content));
        for (const pos of initialized.pos)
          for (const form of pos.forms)
            if (
              form.form_type === "base" &&
              form.regional_variants.mode === "common" &&
              !form.regional_variants.common.spelling.trim()
            )
              form.regional_variants.common.spelling =
                word.presentation.matched_surfaces[0]!;
        if (isSharedForms(content)) {
          const next = structuredClone(content);
          for (const pos of next.pos)
            for (const form of pos.forms) {
              if (form.form_type !== "base") continue;
              const shared = next.contents.find(
                (row) => row.id === form.content_id
              )!;
              if (
                shared.regional_variants.mode === "common" &&
                !shared.regional_variants.common.spelling.trim()
              )
                shared.regional_variants.common.spelling =
                  word.presentation.matched_surfaces[0]!;
            }
          content = next;
        } else content = initialized;
      }
      supersede();
      setDraftFormsState(content);
      const nextMeanings = ensureV3MeaningsForForms(
        word.id,
        expandFormContents(content),
        draftMeanings,
        newWordNodeId
      );
      const nextCleanMeanings = ensureV3MeaningsForForms(
        word.id,
        expandFormContents(content),
        cleanMeaningsRef.current,
        newWordNodeId,
        nextMeanings
      );
      cleanMeaningsRef.current = nextCleanMeanings;
      if (nextMeanings !== draftMeanings) {
        setDraftMeaningsState(nextMeanings);
      }
      updateDirty(
        "meanings",
        v3MeaningsContentFingerprint(nextMeanings) !==
          v3MeaningsContentFingerprint(nextCleanMeanings)
      );
      updateDirty(
        "forms",
        JSON.stringify(content) !==
          JSON.stringify(flowRef.current.canonical().forms)
      );
      if (!publishReconciliationRequiredRef.current) setProblem(undefined);
      setConflict(undefined);
      clearPreviewState();
    },
    [
      contentEditing,
      clearPreviewState,
      draftMeanings,
      supersede,
      updateDirty,
      word.forms.pos.length,
      word.presentation.matched_surfaces,
      word.id
    ]
  );

  const setDraftForms = useCallback(
    (content: DraftFormsStepContentV3) =>
      setFormContents(
        applyFormsStructure(draftFormsRef.current, content),
        true
      ),
    [setFormContents]
  );

  const setDraftMeanings = useCallback(
    (content: DraftMeaningsStepContentWritableV3) => {
      if (
        !contentEditing &&
        !onlyTextAssociationsChanged(draftMeaningsRef.current, content)
      )
        return;
      supersede();
      setDraftMeaningsState(content);
      updateDirty(
        "meanings",
        v3MeaningsContentFingerprint(content) !==
          v3MeaningsContentFingerprint(cleanMeaningsRef.current)
      );
      if (!publishReconciliationRequiredRef.current) setProblem(undefined);
      setConflict(undefined);
      clearPreviewState();
    },
    [contentEditing, clearPreviewState, supersede, updateDirty]
  );

  // 刚从创建页进来的草稿：词典给几条词形就只有几条、语义区间也只有零星几个。这里
  // 一次把录入位铺齐——词形按该词性的配置铺出「新建模板」，语义区间摆够默认条数。铺完就是
  // 普通草稿数据：录入者删掉哪行就是哪行，再进草稿不会补回来。目录是异步到的，等它
  // 来了铺一次即可；走两个 setter 是为了让联动与脏标记跟着走，保存后才入库。
  // 语义区间基于「词形补齐后的 meanings」再补：setDraftForms 内部会用旧值重算一遍，
  // 这里用同样的输入算好再覆盖，免得把词性联动出来的词义冲掉。两次 ensure 拿到的新
  // 节点 ID 必须一致才不会留下假脏标记——眼下 fillFormTypeTemplate 既不增删词性也不
  // 改变化组的英美规则，ensure 必定原样返回入参，这条前提变了就得改成只算一次。
  //
  // 「刚创建」的判据跟着草稿本身走：revision 还是 1、两个步骤都没保存过。只看
  // location.state 不行——F5 后 history 会把它原样恢复，一刷新就把删掉的行铺回来。
  useEffect(() => {
    if (
      !contentEditing ||
      !prefillNewDraft ||
      sessionReadOnly ||
      newDraftPrefilledRef.current
    ) {
      return;
    }
    if (
      word.revision > 1 ||
      word.completed_steps.includes("forms") ||
      word.completed_steps.includes("meanings")
    ) {
      return;
    }
    const items = partOfSpeechCatalog?.items;
    if (!items?.length) return;
    newDraftPrefilledRef.current = true;
    const projectedForms = expandFormContents(draftForms);
    const filledForms = fillFormTypeTemplate(
      projectedForms,
      items,
      newWordNodeId
    );
    const baseMeanings =
      filledForms === projectedForms
        ? draftMeanings
        : ensureV3MeaningsForForms(
            word.id,
            filledForms,
            draftMeanings,
            newWordNodeId
          );
    const filledMeanings = fillDefaultMeaningGroups(
      baseMeanings,
      newWordNodeId
    );
    const structured = applyFormsStructure(draftForms, filledForms);
    const shared = isSharedForms(structured)
      ? applyDefaultFormSharing(
          structured,
          partOfSpeechCatalog,
          new Set(
            structured.pos.flatMap((pos) => pos.forms.map((form) => form.id))
          )
        )
      : structured;
    if (shared !== draftForms) setFormContents(shared);
    if (filledMeanings !== draftMeanings) setDraftMeanings(filledMeanings);
  }, [
    contentEditing,
    draftForms,
    draftMeanings,
    partOfSpeechCatalog,
    prefillNewDraft,
    sessionReadOnly,
    setFormContents,
    setDraftMeanings,
    word
  ]);

  const setActiveStep = useCallback(
    (step: WordCreationStep) => {
      if (sessionReadOnly) return;
      const effective = resolveV3StepAccess(
        flowRef.current.canonical(),
        step,
        allowPublishedEditing
      ).effective;
      if (effective === activeStep) return;
      const leave = () => {
        supersede();
        setActiveStepState(effective);
      };
      if (sentenceLeaveGuard.current)
        void requestSentenceLeave().then((accepted) => {
          if (accepted) leave();
        });
      else leave();
    },
    [
      activeStep,
      allowPublishedEditing,
      requestSentenceLeave,
      sessionReadOnly,
      supersede
    ]
  );

  const setActivePosId = useCallback(
    (posId: string) => {
      if (posId === activePosId) return;
      const leave = () => {
        supersede();
        setActivePosIdState(posId);
      };
      if (sentenceLeaveGuard.current)
        void requestSentenceLeave().then((accepted) => {
          if (accepted) leave();
        });
      else leave();
    },
    [activePosId, requestSentenceLeave, supersede]
  );

  const navigateTarget = useCallback(
    async (target: V3IssueNavigationTarget) => {
      if (!(await requestSentenceLeave())) return;
      await navigateToV3Target(
        resolveV3ContentIssueTarget(target, draftFormsRef.current),
        {
          activateStep: (next) => {
            if (sessionReadOnly) return;
            const effective = resolveV3StepAccess(
              flowRef.current.canonical(),
              next.step,
              allowPublishedEditing
            ).effective;
            supersede();
            setActiveStepState(effective);
          },
          activatePos: (next) => {
            if (next.pos_id) setActivePosIdState(next.pos_id);
          },
          expandGroup: navigationAdapter?.expandGroup,
          revealForm: navigationAdapter?.revealForm,
          revealVariant: navigationAdapter?.revealVariant,
          revealPronunciation: navigationAdapter?.revealPronunciation,
          focusField: (next) => {
            if (navigationAdapter?.focusField) {
              return navigationAdapter.focusField(next);
            }
            setPendingFocusTarget(next);
          }
        }
      );
    },
    [
      navigationAdapter,
      requestSentenceLeave,
      sessionReadOnly,
      allowPublishedEditing,
      supersede
    ]
  );

  const navigateIssue = useCallback(
    (issue: V3DraftValidationIssue) =>
      navigateTarget(v3IssueNavigationTarget(issue)),
    [navigateTarget]
  );

  // 用一份更新的服务端版本整体替换会话。keepDirtyDrafts 时只同步没有未保存输入的步骤，
  // 否则连同本地输入一起丢弃。
  const replaceSession = useCallback(
    (latest: AdminWordV3, keepDirtyDrafts: boolean) => {
      supersede();
      flowRef.current.dispose();
      flowRef.current = createV3SaveFlow(latest);
      resetReconciliationState();
      setWord(latest);
      if (!keepDirtyDrafts || !dirtyRef.current.forms) {
        setDraftFormsState(latest.forms);
        setActivePosIdState((current) =>
          current && latest.forms.pos.some((pos) => pos.pos_id === current)
            ? current
            : latest.forms.pos[0]?.pos_id
        );
        updateDirty("forms", false);
      }
      if (!keepDirtyDrafts || !dirtyRef.current.meanings) {
        const nextMeanings = initializedMeanings(
          latest,
          undefined,
          contentEditing
        );
        cleanMeaningsRef.current = nextMeanings.draft;
        setDraftMeaningsState(nextMeanings.draft);
        updateDirty("meanings", false);
      }
      setRemoteUpdate(undefined);
      if ((deferredNewerRef.current?.revision ?? 0) <= latest.revision) {
        deferredNewerRef.current = undefined;
      }
      setPublicationIssues([]);
      setProblem(undefined);
      setConflict(undefined);
      clearPreviewState();
    },
    [contentEditing, clearPreviewState, setRemoteUpdate, supersede, updateDirty]
  );

  // 以服务端版本为保存基线，同时保留本地输入：「刷新并比较」「保留本地修改」与识别出的
  // 自己的写入共用。
  const rebaseKeepingLocalDrafts = useCallback(
    (
      latest: AdminWordV3,
      localForms: FormsStepRepresentationV3,
      localMeanings: DraftMeaningsStepContentWritableV3
    ) => {
      // 对方可能增删了词性：本地词义先按要保留的词形对齐。
      const alignedMeanings = contentEditing
        ? ensureV3MeaningsForForms(
            latest.id,
            expandFormContents(localForms),
            localMeanings,
            newWordNodeId
          )
        : localMeanings;
      flowRef.current.dispose();
      flowRef.current = createV3SaveFlow(latest);
      scopeRef.current += 1;
      setWord(latest);
      setDraftFormsState(localForms);
      updateDirty(
        "forms",
        JSON.stringify(localForms) !== JSON.stringify(latest.forms)
      );
      cleanMeaningsRef.current = !contentEditing
        ? toWritableMeanings(latest.meanings)
        : dirtyRef.current.meanings
          ? ensureV3MeaningsForForms(
              latest.id,
              expandFormContents(localForms),
              cleanMeaningsRef.current,
              newWordNodeId,
              alignedMeanings
            )
          : alignedMeanings;
      setDraftMeaningsState(alignedMeanings);
      updateDirty(
        "meanings",
        v3MeaningsContentFingerprint(alignedMeanings) !==
          v3MeaningsContentFingerprint(cleanMeaningsRef.current)
      );
      setActivePosIdState((current) =>
        current && localForms.pos.some((pos) => pos.pos_id === current)
          ? current
          : localForms.pos[0]?.pos_id
      );
      if (
        remoteUpdateRef.current &&
        latest.revision >= remoteUpdateRef.current.revision
      ) {
        setRemoteUpdate(undefined);
      }
    },
    [contentEditing, setRemoteUpdate, updateDirty]
  );

  // 录入者知情后（或新版本就是自己写出的）继续用本地输入：基线换成该版本，之后的保存是有意覆盖。
  const adoptKeepingLocalDrafts = useCallback(
    (latest: AdminWordV3) => {
      supersede();
      resetReconciliationState();
      const localForms = dirtyRef.current.forms
        ? draftFormsRef.current
        : latest.forms;
      const localMeanings = dirtyRef.current.meanings
        ? draftMeaningsRef.current
        : initializedMeanings(latest, localForms, contentEditing).draft;
      rebaseKeepingLocalDrafts(latest, localForms, localMeanings);
      setProblem(undefined);
      setConflict(undefined);
      clearPreviewState();
    },
    [contentEditing, clearPreviewState, rebaseKeepingLocalDrafts, supersede]
  );

  // 服务端送来比当前基线更新的内容版本（刷新或对账）。保存在途就等保存结束再判定；本地没有
  // 未保存输入直接采用；新版本就是自己写出的就保留本地输入换基线；否则挂起，交给录入者决定。
  // 静默换基线会让下次保存带着旧内容宣称基于新版本，绕过乐观锁覆盖别处的改动。
  const receiveNewerRevision = useCallback(
    (latest: AdminWordV3) => {
      const canonical = flowRef.current.canonical();
      if (latest.id !== canonical.id || latest.revision <= canonical.revision) {
        return;
      }
      if (savesInFlightRef.current > 0) {
        if ((deferredNewerRef.current?.revision ?? 0) < latest.revision) {
          deferredNewerRef.current = latest;
        }
        return;
      }
      if (isFormContentOpen()) {
        if ((remoteUpdateRef.current?.revision ?? 0) < latest.revision)
          setRemoteUpdate(latest);
        return;
      }
      if (!dirtyRef.current.forms && !dirtyRef.current.meanings) {
        replaceSession(latest, true);
        return;
      }
      if (latest.revision <= ownRevisionRef.current) {
        adoptKeepingLocalDrafts(latest);
        return;
      }
      if ((remoteUpdateRef.current?.revision ?? 0) < latest.revision) {
        setRemoteUpdate(latest);
      }
    },
    [
      adoptKeepingLocalDrafts,
      isFormContentOpen,
      replaceSession,
      setRemoteUpdate
    ]
  );

  const finishSaveInFlight = useCallback(() => {
    savesInFlightRef.current = Math.max(0, savesInFlightRef.current - 1);
    if (savesInFlightRef.current > 0 || !mountedRef.current) return;
    const deferred = deferredNewerRef.current;
    deferredNewerRef.current = undefined;
    if (deferred) receiveNewerRevision(deferred);
  }, [receiveNewerRevision]);

  // 待决期间本地已经没有未保存输入（撤回了修改）：没有要保护的内容，直接采用新版本。
  useEffect(() => {
    const pending = remoteUpdateRef.current;
    if (!pending || formContentOpen || dirtySteps.forms || dirtySteps.meanings)
      return;
    if (pending.revision > flowRef.current.canonical().revision) {
      replaceSession(pending, true);
    } else {
      setRemoteUpdate(undefined);
    }
  }, [
    dirtySteps,
    formContentOpen,
    remoteUpdate,
    replaceSession,
    setRemoteUpdate
  ]);

  useEffect(() => {
    const canonical = flowRef.current.canonical();
    if (initialWord.id !== canonical.id) return;
    if (initialWord.revision > canonical.revision) {
      receiveNewerRevision(initialWord);
    } else if (
      initialWord.revision === canonical.revision &&
      initialWord.lifecycle_revision > canonical.lifecycle_revision
    ) {
      replaceSession(initialWord, true);
    }
  }, [initialWord, receiveNewerRevision, replaceSession]);

  const applyCanonical = useCallback(
    async (
      canonical: AdminWordV3,
      replacement: "forms" | "meanings" | "all"
    ) => {
      if (!mountedRef.current) return;
      const syncForms =
        replacement === "all" ||
        replacement === "forms" ||
        !dirtyRef.current.forms;
      const syncMeanings =
        replacement === "all" ||
        replacement === "meanings" ||
        !dirtyRef.current.meanings;
      const nextMeanings = syncMeanings
        ? initializedMeanings(canonical, undefined, contentEditing)
        : undefined;
      setWord(canonical);
      if (syncForms) {
        setDraftFormsState(canonical.forms);
        setActivePosIdState((current) =>
          current && canonical.forms.pos.some((pos) => pos.pos_id === current)
            ? current
            : canonical.forms.pos[0]?.pos_id
        );
      }
      if (nextMeanings) {
        cleanMeaningsRef.current = nextMeanings.draft;
        setDraftMeaningsState(nextMeanings.draft);
      }
      clearDirty(syncForms && syncMeanings ? "all" : replacement);
      // 挂起的「服务端新版本」其实是这次保存自己写出的版本（刷新先于保存响应到达），
      // 基线已经追平，冲突不成立。
      if (
        remoteUpdateRef.current &&
        canonical.revision >= remoteUpdateRef.current.revision
      ) {
        setRemoteUpdate(undefined);
      }
      setProblem(undefined);
      setConflict(undefined);
      clearPreviewState();
      await onWordChange?.(canonical);
    },
    [
      contentEditing,
      clearDirty,
      clearPreviewState,
      onWordChange,
      setRemoteUpdate
    ]
  );

  const replaceStepIssues = useCallback(
    (
      steps: readonly ("forms" | "meanings")[],
      issues: readonly V3DraftValidationIssue[]
    ) => {
      setPublicationIssues((current) => {
        const replaced = new Set<string>(steps);
        for (const issue of issues) replaced.add(issue.step);
        const next = [
          ...current.filter((issue) => !replaced.has(issue.step)),
          ...issues
        ];
        return next.length === current.length &&
          next.every((issue, index) => issue === current[index])
          ? current
          : next;
      });
    },
    []
  );

  const handleError = useCallback(
    async (
      error: unknown,
      operation: Parameters<typeof classifyV3Problem>[1],
      retry: () => Promise<void>,
      localConflict?: V3ConflictComparison,
      completionSave?: boolean
    ) => {
      if (!mountedRef.current) return;
      const nextProblem = classifyV3Problem(error, operation);
      setProblem(nextProblem);
      retryRef.current = nextProblem.retryable ? retry : undefined;
      if (nextProblem.kind === "revision_conflict" && localConflict) {
        setConflict(localConflict);
      }
      if (
        nextProblem.kind === "validation" &&
        (operation === "validate" || operation === "publish")
      ) {
        setPublicationIssues(nextProblem.issues);
        if (operation === "publish") clearPreviewState();
      } else if (
        nextProblem.kind === "validation" &&
        completionSave &&
        (operation === "save_forms" || operation === "save_meanings")
      ) {
        replaceStepIssues(
          [operation === "save_forms" ? "forms" : "meanings"],
          nextProblem.issues
        );
      }
    },
    [clearPreviewState, replaceStepIssues]
  );

  const reconcileArchivedCanonical = useCallback(async () => {
    if (
      !archivedReconciliationRequiredRef.current ||
      archivedReconciliationLockRef.current
    ) {
      return;
    }
    archivedReconciliationLockRef.current = true;
    const scope = scopeRef.current;
    const wordId = flowRef.current.canonical().id;
    const done = markPending("refresh_archived");
    let retryCurrentScope = false;
    try {
      const latest = await requests.get(wordId);
      if (!mountedRef.current) return;
      if (scope !== scopeRef.current) {
        retryCurrentScope = true;
        return;
      }
      flowRef.current.dispose();
      flowRef.current = createV3SaveFlow(latest.word);
      scopeRef.current += 1;
      publishAttemptRef.current = undefined;
      publishReconciliationRequiredRef.current = false;
      publishReconciliationLockRef.current = false;
      archivedReconciliationRequiredRef.current = false;
      retryRef.current = undefined;
      // 词条已进垃圾桶、会话只读：挂起的新版本不再有保留或放弃的意义。
      setRemoteUpdate(undefined);
      deferredNewerRef.current = undefined;
      setWord(latest.word);
      if (!dirtyRef.current.forms) {
        setDraftFormsState(latest.word.forms);
        setActivePosIdState((current) =>
          current && latest.word.forms.pos.some((pos) => pos.pos_id === current)
            ? current
            : latest.word.forms.pos[0]?.pos_id
        );
      }
      if (!dirtyRef.current.meanings) {
        const nextMeanings = initializedMeanings(
          latest.word,
          undefined,
          contentEditing
        );
        cleanMeaningsRef.current = nextMeanings.draft;
        setDraftMeaningsState(nextMeanings.draft);
        updateDirty("meanings", false);
      }
      setPublicationIssues([]);
      setProblem(undefined);
      setConflict(undefined);
      clearPreviewState();
      onWordChange?.(latest.word);
    } catch (error) {
      if (scope === scopeRef.current) {
        await handleError(error, "get", reconcileArchivedCanonical);
      } else {
        retryCurrentScope = true;
      }
    } finally {
      archivedReconciliationLockRef.current = false;
      done();
      if (
        retryCurrentScope &&
        mountedRef.current &&
        archivedReconciliationRequiredRef.current
      ) {
        void reconcileArchivedCanonical();
      }
    }
  }, [
    contentEditing,
    clearPreviewState,
    handleError,
    markPending,
    onWordChange,
    requests,
    setRemoteUpdate,
    updateDirty
  ]);

  const handleEntryArchived = useCallback(
    async (error: unknown) => {
      if (!mountedRef.current) return;
      archivedReconciliationRequiredRef.current = true;
      publishAttemptRef.current = undefined;
      publishReconciliationRequiredRef.current = false;
      publishReconciliationLockRef.current = false;
      supersede();
      clearPreviewState();
      setConflict(undefined);
      setProblem(classifyV3Problem(error, "get"));
      retryRef.current = reconcileArchivedCanonical;
      await reconcileArchivedCanonical();
    },
    [clearPreviewState, reconcileArchivedCanonical, supersede]
  );

  const saveFormsContent = useCallback(
    async (
      content: FormsStepRepresentationV3,
      intent: StepSaveIntent,
      confirmationContext?: Omit<
        V3ConfirmationContext,
        "base_revision" | "impact_content"
      >,
      options?: VoiceSaveOptions
    ) => {
      const initialFlow = flowRef.current;
      if (
        archivedReconciliationRequiredRef.current ||
        initialFlow.canonical().status === "archived"
      ) {
        return false;
      }
      if (blockedByRemoteUpdate()) return false;
      const useCurrentDraft = content === draftFormsRef.current;
      return enqueueCanonicalWrite(
        canonicalWriteQueue.current,
        async () => {
          const flow = flowRef.current;
          if (
            archivedReconciliationRequiredRef.current ||
            flow.canonical().status === "archived"
          ) {
            return false;
          }
          const meaningBindings =
            flow.canonical().capabilities.atomic_form_meaning_bindings === true
              ? formGroupBindingPatches(
                  draftMeaningsRef.current,
                  flow.canonical().meanings
                )
              : [];
          let baseRevision = flow.canonical().revision;
          let scope = scopeRef.current;
          const done = markPending("save_forms");
          const retry = async () => {
            await saveFormsContent(
              content,
              intent,
              confirmationContext,
              options
            );
          };
          savesInFlightRef.current += 1;
          try {
            if (
              !options?.skipAudioTasks &&
              audioTasks.current.size > 0 &&
              !(await waitForSelectedAudio())
            )
              return false;
            if (useCurrentDraft) {
              content = draftFormsRef.current;
              scope = scopeRef.current;
            }
            const sanitizedContent = sanitizeFormsRichText(content);
            if (JSON.stringify(sanitizedContent) !== JSON.stringify(content))
              setRichTextRepairNotice(true);
            content = sanitizedContent;
            baseRevision = flow.canonical().revision;
            if (
              scope !== scopeRef.current ||
              flow !== flowRef.current ||
              baseRevision !== flow.canonical().revision ||
              blockedByRemoteUpdate()
            )
              return false;
            let saveConfirmationContext = confirmationContext;
            // 草稿保存自动核对影响；发布仍由预览页显式确认。
            if (intent === "save" && !confirmationContext) {
              const preview = await flow.runRequest("impact", () =>
                requests.impact(flow.canonical().id, {
                  schema_version: 3,
                  base_revision: baseRevision,
                  content,
                  ...(meaningBindings.length
                    ? { meaning_bindings: meaningBindings }
                    : {})
                })
              );
              if (!preview.accepted || scope !== scopeRef.current) return false;
              const impact = preview.value;
              flow.bindImpactConfirmation(impact, content, meaningBindings);
              setImpact(impact);
              setImpactConfirmed(false);
              let page = impact.surface_match_page;
              if (page) {
                let snapshot = surfaceSnapshotReducer(
                  createEmptySurfaceSnapshotState(),
                  { type: "start", generation: 0, page }
                );
                while (snapshot.phase === "loading" && snapshot.next_cursor) {
                  const cursor = snapshot.next_cursor;
                  page = await requests.surfacePage(
                    page.snapshot_id,
                    cursor,
                    new AbortController().signal
                  );
                  if (scope !== scopeRef.current) return false;
                  snapshot = surfaceSnapshotReducer(snapshot, {
                    type: "page_loaded",
                    generation: 0,
                    requested_cursor: cursor,
                    page
                  });
                }
                if (
                  !canAcknowledgeSurfaceSnapshot(snapshot) ||
                  !flow.bindImpactSurfaceConfirmation(page)
                ) {
                  throw new Error("无法完成同形匹配核对");
                }
                saveConfirmationContext = {
                  snapshot_id: page.snapshot_id,
                  policy_name: page.policy_name,
                  policy_epoch: page.policy_epoch
                };
              }
            }
            const tokens = flow.confirmations({
              base_revision: baseRevision,
              impact_content: content,
              meaning_bindings: meaningBindings,
              ...saveConfirmationContext
            });
            const result = await flow.runCanonical("save_forms", () =>
              requests.saveForms(flow.canonical().id, {
                schema_version: 3,
                base_revision: baseRevision,
                intent,
                content,
                ...(meaningBindings.length
                  ? { meaning_bindings: meaningBindings }
                  : {}),
                ...tokens
              })
            );
            noteOwnRevision(result.value.word);
            if (result.accepted && scope === scopeRef.current) {
              if (intent === "complete") replaceStepIssues(["forms"], []);
              if (meaningBindings.length) {
                cleanMeaningsRef.current = syncFormGroupBindings(
                  cleanMeaningsRef.current,
                  result.value.word.meanings
                );
                updateDirty(
                  "meanings",
                  v3MeaningsContentFingerprint(draftMeaningsRef.current) !==
                    v3MeaningsContentFingerprint(cleanMeaningsRef.current)
                );
              }
              await applyCanonical(result.value.word, "forms");
              return true;
            }
            return false;
          } catch (error) {
            if (
              classifyV3Problem(error, "save_forms").kind === "entry_archived"
            ) {
              await handleEntryArchived(error);
            } else if (scope === scopeRef.current) {
              await handleError(
                error,
                "save_forms",
                retry,
                {
                  step: "forms",
                  baseRevision,
                  localForms: content
                },
                intent === "complete"
              );
            }
            return false;
          } finally {
            done();
            finishSaveInFlight();
          }
        },
        "save_forms"
      );
    },
    [
      applyCanonical,
      blockedByRemoteUpdate,
      finishSaveInFlight,
      handleEntryArchived,
      handleError,
      markPending,
      replaceStepIssues,
      updateDirty,
      requests,
      waitForSelectedAudio
    ]
  );

  const previewFormsImpact = useCallback(
    async (purpose: "publish" | "save" = "publish") => {
      if (purpose === "publish" && hasLiveDirtyDraft()) return undefined;
      const flow = flowRef.current;
      if (
        archivedReconciliationRequiredRef.current ||
        flow.canonical().status === "archived"
      ) {
        return undefined;
      }
      if (blockedByRemoteUpdate()) return undefined;
      const meaningBindings =
        flow.canonical().capabilities.atomic_form_meaning_bindings === true
          ? formGroupBindingPatches(
              draftMeaningsRef.current,
              flow.canonical().meanings
            )
          : [];
      const content = draftForms;
      const baseRevision = flow.canonical().revision;
      const scope = scopeRef.current;
      const done = markPending("impact");
      setImpact(undefined);
      setImpactConfirmed(false);
      const retry = async () => {
        await previewFormsImpact(purpose);
      };
      try {
        const result = await flow.runRequest("impact", () =>
          requests.impact(flow.canonical().id, {
            schema_version: 3,
            base_revision: baseRevision,
            ...(meaningBindings.length
              ? { meaning_bindings: meaningBindings }
              : {}),
            content
          })
        );
        if (!result.accepted || scope !== scopeRef.current) return undefined;
        flow.bindImpactConfirmation(result.value, content, meaningBindings);
        setImpact(result.value);
        setImpactConfirmed(
          !result.value.requires_confirmation &&
            !result.value.surface_match_page
        );
        setProblem(undefined);
        return result.value;
      } catch (error) {
        if (classifyV3Problem(error, "impact").kind === "entry_archived") {
          await handleEntryArchived(error);
        } else if (scope === scopeRef.current) {
          await handleError(error, "impact", retry, {
            step: "forms",
            baseRevision,
            localForms: content
          });
        }
        return undefined;
      } finally {
        done();
      }
    },
    [
      blockedByRemoteUpdate,
      draftForms,
      handleEntryArchived,
      handleError,
      markPending,
      requests
    ]
  );

  const saveAudioContent = useCallback(() => {
    const run = audioSaveQueue.current
      .then(async () => {
        if (!mountedRef.current || sessionReadOnly || blockedByRemoteUpdate())
          return false;
        savesInFlightRef.current += 1;
        try {
          const flow = flowRef.current;
          const scope = scopeRef.current;
          const result = await enqueueCanonicalWrite(
            canonicalWriteQueue.current,
            () =>
              flow.runCanonical("save_audio", () =>
                requests.saveAudio(flow.canonical().id, {
                  schema_version: 3,
                  base_revision: flow.canonical().revision,
                  forms: draftFormsRef.current
                })
              ),
            "save_audio"
          );
          if (
            !result.accepted ||
            scope !== scopeRef.current ||
            flow !== flowRef.current
          )
            return false;
          noteOwnRevision(result.value.word);
          await applyCanonical(result.value.word, "forms");
          return true;
        } catch (error) {
          if (mountedRef.current)
            await handleError(error, "save_audio", async () => {
              await saveAudioContent();
            });
          return false;
        } finally {
          finishSaveInFlight();
        }
      })
      .catch(() => false);
    audioSaveQueue.current = run;
    return run;
  }, [
    applyCanonical,
    blockedByRemoteUpdate,
    finishSaveInFlight,
    handleError,
    requests,
    sessionReadOnly
  ]);

  const saveMeanings = useCallback(
    async (
      content: DraftMeaningsStepContentWritableV3,
      intent: StepSaveIntent,
      saveFormsFirst = true
    ) => {
      if (blockedByRemoteUpdate()) return;
      if (
        intent === "complete" &&
        sentenceLeaveGuard.current &&
        !(await sentenceLeaveGuard.current())
      )
        return;
      // 未完成例句的确认可能停留很久，期间可能已经收到服务端新版本。
      if (blockedByRemoteUpdate()) return;
      const flow = flowRef.current;
      if (
        archivedReconciliationRequiredRef.current ||
        flow.canonical().status === "archived"
      ) {
        return;
      }
      if (
        (saveFormsFirst &&
          dirtyRef.current.forms &&
          (intent === "complete" ||
            meaningsRequireFormsSave(
              flow.canonical(),
              content,
              draftFormsRef.current
            ))) ||
        (intent === "complete" &&
          !flow.canonical().completed_steps.includes("forms"))
      ) {
        // 用当前草稿：未完成例句的确认弹窗期间词形也可能被改过。
        const formsSaved = await saveFormsContent(
          draftFormsRef.current,
          intent
        );
        if (!formsSaved) return;
        // 词形保存结束时可能处理了暂存的新版本（挂起提示或整体替换会话），不再按旧基线续发词义。
        if (blockedByRemoteUpdate() || flowRef.current !== flow) return;
      }
      return enqueueCanonicalWrite(
        canonicalWriteQueue.current,
        async () => {
          let baseRevision = flow.canonical().revision;
          // 四个译文框只是录入位，收尾提交时丢掉一个字都没填的行。放在这条所有保存
          // 都会经过的管线上，「确认影响并完成」那种旁路才不会漏掉清洗；保存失败或
          // 撞版本冲突时，回填用的本地编辑态也仍是未清洗的，录入位不会凭空少几行。
          let meaningsPayload =
            intent === "complete"
              ? dropEmptySentenceTranslations(content)
              : content;
          let scope = scopeRef.current;
          const done = markPending("save_meanings");
          const useCurrentDraft = content === draftMeaningsRef.current;
          const retry = async () => {
            await saveMeanings(content, intent, saveFormsFirst);
          };
          savesInFlightRef.current += 1;
          try {
            if (audioTasks.current.size > 0 && !(await waitForSelectedAudio()))
              return;
            if (useCurrentDraft) {
              content = draftMeaningsRef.current;
              scope = scopeRef.current;
              meaningsPayload =
                intent === "complete"
                  ? dropEmptySentenceTranslations(content)
                  : content;
            }
            baseRevision = flow.canonical().revision;
            if (
              scope !== scopeRef.current ||
              flow !== flowRef.current ||
              baseRevision !== flow.canonical().revision ||
              blockedByRemoteUpdate()
            )
              return;
            const result = await flow.runCanonical("save_meanings", () =>
              requests.saveMeanings(flow.canonical().id, {
                schema_version: 3,
                base_revision: baseRevision,
                intent,
                // 释义级成分用词只在后端声明支持时发送（无 dev 放宽）：旧后端会 400。
                content: prepareTextLinksForSave(
                  stripBlankRelations(
                    flow.canonical().capabilities.meaning_component_usages ===
                      true
                      ? meaningsPayload
                      : stripMeaningComponentUsages(meaningsPayload)
                  ),
                  flow.canonical().capabilities.text_links === true
                )
              })
            );
            noteOwnRevision(result.value.word);
            if (result.accepted && scope === scopeRef.current) {
              if (intent === "complete") {
                // meanings 完成成功隐含服务端已认可 forms 完成态（后端仅在内容
                // 通过完成校验时保留 completed_steps），两步的滞留 issues 一并失效
                replaceStepIssues(["forms", "meanings"], []);
              }
              await applyCanonical(result.value.word, "meanings");
              if (intent === "complete") {
                setActiveStepState(
                  resolveV3StepAccess(
                    result.value.word,
                    "preview",
                    allowPublishedEditing
                  ).effective
                );
              }
              return result.value.word;
            }
          } catch (error) {
            if (
              classifyV3Problem(error, "save_meanings").kind ===
              "entry_archived"
            ) {
              await handleEntryArchived(error);
            } else if (scope === scopeRef.current) {
              await handleError(
                error,
                "save_meanings",
                retry,
                {
                  step: "meanings",
                  baseRevision,
                  localMeanings: content
                },
                intent === "complete"
              );
            }
          } finally {
            done();
            finishSaveInFlight();
          }
        },
        "save_meanings"
      );
    },
    [
      applyCanonical,
      blockedByRemoteUpdate,
      allowPublishedEditing,
      finishSaveInFlight,
      handleEntryArchived,
      handleError,
      markPending,
      replaceStepIssues,
      requests,
      saveFormsContent,
      waitForSelectedAudio
    ]
  );

  const validate = useCallback(async () => {
    if (hasLiveDirtyDraft() || blockedByRemoteUpdate()) return undefined;
    const flow = flowRef.current;
    if (
      archivedReconciliationRequiredRef.current ||
      flow.canonical().status === "archived"
    ) {
      return undefined;
    }
    const baseRevision = flow.canonical().revision;
    const scope = scopeRef.current;
    const done = markPending("validate");
    setValidation(undefined);
    const retry = async () => {
      await validate();
    };
    try {
      const result = await flow.runRequest("validate", () =>
        requests.validate(flow.canonical().id, {
          schema_version: 3,
          base_revision: baseRevision
        })
      );
      if (!result.accepted || scope !== scopeRef.current) return undefined;
      setProblem(undefined);
      setValidation(result.value);
      setPublicationIssues(result.value.issues);
      if (!result.value.valid) {
        setImpact(undefined);
        setImpactConfirmed(false);
      }
      return result.value;
    } catch (error) {
      if (classifyV3Problem(error, "validate").kind === "entry_archived") {
        await handleEntryArchived(error);
      } else if (scope === scopeRef.current) {
        await handleError(error, "validate", retry);
      }
      return undefined;
    } finally {
      done();
    }
  }, [
    blockedByRemoteUpdate,
    handleEntryArchived,
    handleError,
    markPending,
    requests
  ]);

  const confirmImpactSurface = useCallback(
    (page: SurfaceMatchPageV3) => {
      if (!impact || !impact.surface_match_page) return false;
      const flow = flowRef.current;
      if (!flow.bindImpactSurfaceConfirmation(page)) {
        setImpactConfirmed(false);
        return false;
      }
      const tokens = flow.confirmations({
        base_revision: flow.canonical().revision,
        snapshot_id: impact.surface_match_page.snapshot_id,
        policy_name: impact.surface_match_page.policy_name,
        policy_epoch: impact.surface_match_page.policy_epoch,
        impact_content: draftForms,
        meaning_bindings:
          flow.canonical().capabilities.atomic_form_meaning_bindings === true
            ? formGroupBindingPatches(
                draftMeaningsRef.current,
                flow.canonical().meanings
              )
            : []
      });
      const confirmed = Boolean(
        tokens.confirmed_surface_match_token &&
        (!impact.requires_confirmation || tokens.confirmed_impact_token)
      );
      setImpactConfirmed(confirmed);
      return confirmed;
    },
    [draftForms, impact]
  );

  const confirmImpact = useCallback(() => {
    // blocked_references 不在这里拦：词形步、词义步在预检拿到它时就不进确认。发布也走这份
    // 影响确认，而发布只查例句与已发布引用，在这里拦会让「确认影响并允许发布」点了没反应；
    // 真被拒时由发布的 409 列出引用。
    if (!impact || impact.surface_match_page) {
      setImpactConfirmed(false);
      return false;
    }
    const flow = flowRef.current;
    const tokens = flow.confirmations({
      base_revision: flow.canonical().revision,
      impact_content: draftForms,
      meaning_bindings:
        flow.canonical().capabilities.atomic_form_meaning_bindings === true
          ? formGroupBindingPatches(
              draftMeaningsRef.current,
              flow.canonical().meanings
            )
          : []
    });
    const confirmed =
      !impact.requires_confirmation || Boolean(tokens.confirmed_impact_token);
    setImpactConfirmed(confirmed);
    return confirmed;
  }, [draftForms, impact]);

  const fetchSurfacePage = useCallback(
    (snapshotId: string, cursor: string, signal: AbortSignal) =>
      requests.surfacePage(snapshotId, cursor, signal),
    [requests]
  );

  const reconcilePublishConflict = useCallback(async () => {
    if (
      !publishReconciliationRequiredRef.current ||
      publishReconciliationLockRef.current
    ) {
      return;
    }
    publishReconciliationLockRef.current = true;
    const scope = scopeRef.current;
    const canonical = flowRef.current.canonical();
    const done = markPending("publish");
    try {
      const latest = await requests.get(canonical.id);
      if (!mountedRef.current) return;
      if (scope !== scopeRef.current) {
        if (publishReconciliationRequiredRef.current) {
          retryRef.current = reconcilePublishConflict;
          setProblem((current) =>
            current?.kind === "revision_conflict" ||
            current?.kind === "idempotency_conflict"
              ? { ...current, retryable: true }
              : current
          );
        }
        return;
      }
      if (
        latest.word.revision > flowRef.current.canonical().revision &&
        (dirtyRef.current.forms || dirtyRef.current.meanings)
      ) {
        // 本地有未保存输入：对账拿到的新版本同样不能静默换基线，交给统一的新版本判定。
        // 对账锁仍交给下面的 finally 释放，所以这里不复用 resetReconciliationState。
        publishAttemptRef.current = undefined;
        publishReconciliationRequiredRef.current = false;
        retryRef.current = undefined;
        setPublicationIssues([]);
        setProblem(undefined);
        setConflict(undefined);
        clearPreviewState();
        receiveNewerRevision(latest.word);
        onWordChange?.(latest.word);
        return;
      }
      flowRef.current.dispose();
      flowRef.current = createV3SaveFlow(latest.word);
      scopeRef.current += 1;
      publishAttemptRef.current = undefined;
      publishReconciliationRequiredRef.current = false;
      retryRef.current = undefined;
      setWord(latest.word);
      if (!dirtyRef.current.forms) {
        setDraftFormsState(latest.word.forms);
        setActivePosIdState((current) =>
          current && latest.word.forms.pos.some((pos) => pos.pos_id === current)
            ? current
            : latest.word.forms.pos[0]?.pos_id
        );
      }
      if (!dirtyRef.current.meanings) {
        const nextMeanings = initializedMeanings(
          latest.word,
          undefined,
          contentEditing
        );
        cleanMeaningsRef.current = nextMeanings.draft;
        setDraftMeaningsState(nextMeanings.draft);
        updateDirty("meanings", false);
      }
      setPublicationIssues([]);
      setProblem(undefined);
      setConflict(undefined);
      clearPreviewState();
      onWordChange?.(latest.word);
    } catch (error) {
      if (scope === scopeRef.current) {
        await handleError(error, "get", reconcilePublishConflict);
      }
    } finally {
      publishReconciliationLockRef.current = false;
      done();
    }
  }, [
    contentEditing,
    clearPreviewState,
    handleError,
    markPending,
    onWordChange,
    receiveNewerRevision,
    requests,
    updateDirty
  ]);

  const publishWithAttempt = useCallback(
    async (attempt: PublishAttempt): Promise<void> => {
      if (hasLiveDirtyDraft()) return;
      const flow = flowRef.current;
      const scope = scopeRef.current;
      const done = markPending("publish");
      const retry = () => publishWithAttempt(attempt);
      const finishAttempt = () => {
        if (publishAttemptRef.current !== attempt) return;
        publishAttemptRef.current = undefined;
        retryRef.current = undefined;
      };
      try {
        const result = await flow.runCanonical("publish", () =>
          requests.publish(flow.canonical().id, attempt.idempotencyKey, {
            schema_version: 3,
            base_revision: attempt.baseRevision,
            ...(attempt.confirmedSurfaceToken
              ? {
                  confirmed_surface_match_token: attempt.confirmedSurfaceToken
                }
              : {})
          })
        );
        finishAttempt();
        if (result.accepted && scope === scopeRef.current) {
          setPublicationIssues([]);
          await applyCanonical(result.value.word, "all");
        }
      } catch (error) {
        const nextProblem = classifyV3Problem(error, "publish");
        if (nextProblem.kind === "entry_archived") {
          finishAttempt();
          await handleEntryArchived(error);
        } else if (scope === scopeRef.current) {
          if (
            nextProblem.kind === "idempotency_conflict" ||
            nextProblem.kind === "revision_conflict"
          ) {
            publishReconciliationRequiredRef.current = true;
            clearPreviewState();
            await handleError(error, "publish", reconcilePublishConflict);
            await reconcilePublishConflict();
          } else {
            if (
              (nextProblem.kind === "surface_confirmation" &&
                nextProblem.requires_new_idempotency_key) ||
              nextProblem.kind === "validation"
            ) {
              finishAttempt();
            }
            await handleError(error, "publish", retry);
          }
        }
      } finally {
        done();
      }
    },
    [
      applyCanonical,
      clearPreviewState,
      handleError,
      handleEntryArchived,
      markPending,
      reconcilePublishConflict,
      requests
    ]
  );

  const publish = useCallback(
    (confirmedSurfaceToken?: string) => {
      if (
        hasLiveDirtyDraft() ||
        blockedByRemoteUpdate() ||
        archivedReconciliationRequiredRef.current ||
        flowRef.current.canonical().status === "archived" ||
        publishReconciliationRequiredRef.current ||
        publishReconciliationLockRef.current
      ) {
        return Promise.resolve();
      }
      const attempt =
        publishAttemptRef.current ??
        ({
          idempotencyKey: idempotencyKeyFactory(),
          baseRevision: flowRef.current.canonical().revision,
          ...(confirmedSurfaceToken ? { confirmedSurfaceToken } : {})
        } satisfies PublishAttempt);
      publishAttemptRef.current = attempt;
      return publishWithAttempt(attempt);
    },
    [blockedByRemoteUpdate, idempotencyKeyFactory, publishWithAttempt]
  );

  const refreshConflict = useCallback(async () => {
    if (!conflict || isFormContentOpen()) return;
    const localConflict = conflict;
    const scope = scopeRef.current;
    const done = markPending("refresh_conflict");
    try {
      const latest = await requests.get(word.id);
      if (
        !mountedRef.current ||
        scope !== scopeRef.current ||
        isFormContentOpen()
      )
        return;
      const localForms =
        localConflict.step === "forms"
          ? localConflict.localForms
          : dirtyRef.current.forms
            ? draftForms
            : latest.word.forms;
      const localMeanings =
        localConflict.step === "meanings"
          ? localConflict.localMeanings
          : dirtyRef.current.meanings
            ? draftMeanings
            : (() => {
                const next = initializedMeanings(
                  latest.word,
                  localForms,
                  contentEditing
                );
                return next.draft;
              })();
      rebaseKeepingLocalDrafts(latest.word, localForms, localMeanings);
      setConflict({ ...localConflict, serverWord: latest.word });
      clearPreviewState();
      onWordChange?.(latest.word);
    } catch (error) {
      if (scope === scopeRef.current) {
        await handleError(error, "get", refreshConflict);
      }
    } finally {
      done();
    }
  }, [
    contentEditing,
    clearPreviewState,
    conflict,
    draftForms,
    draftMeanings,
    handleError,
    isFormContentOpen,
    markPending,
    onWordChange,
    rebaseKeepingLocalDrafts,
    requests,
    word.id
  ]);

  // 录入者知情后继续用本地输入：基线换成挂起的新版本，之后的保存是有意覆盖。
  const keepLocalChanges = useCallback(() => {
    if (isFormContentOpen()) return;
    const latest = remoteUpdateRef.current;
    if (latest) adoptKeepingLocalDrafts(latest);
  }, [adoptKeepingLocalDrafts, isFormContentOpen]);

  // 放弃本地输入，整体改用服务端最新版本（挂起的新版本，或「刷新并比较」取回的版本）。
  const discardLocalChanges = useCallback(() => {
    if (isFormContentOpen()) return;
    const latest = remoteUpdateRef.current ?? conflict?.serverWord;
    if (!latest) return;
    replaceSession(latest, false);
  }, [conflict, isFormContentOpen, replaceSession]);

  const retry = useCallback(async () => {
    if (isFormContentOpen()) return;
    await retryRef.current?.();
  }, [isFormContentOpen]);

  const actions = useMemo<V3WizardActions>(
    () => ({
      saveForms: async (intent, confirmationContext) => {
        await saveFormsContent(draftForms, intent, confirmationContext);
      },
      saveDraft: async (confirmationContext) => {
        const flow = flowRef.current;
        const scope = scopeRef.current;
        const bindingsDirty =
          flow.canonical().capabilities.atomic_form_meaning_bindings === true &&
          formGroupBindingPatches(
            draftMeaningsRef.current,
            flow.canonical().meanings
          ).length > 0;
        if (dirtyRef.current.forms || bindingsDirty) {
          const saved = await saveFormsContent(
            draftFormsRef.current,
            "save",
            confirmationContext
          );
          if (!saved || scope !== scopeRef.current || flowRef.current !== flow)
            return false;
        }
        if (dirtyRef.current.meanings) {
          const saved = await saveMeanings(draftMeaningsRef.current, "save");
          if (!saved) return false;
        }
        return !hasLiveDirtyDraft();
      },
      previewFormsImpact: () => previewFormsImpact("publish"),
      previewFormsSaveImpact: () => previewFormsImpact("save"),
      saveMeanings: async (content, intent) => {
        await saveMeanings(content, intent);
      },
      validate,
      publish,
      confirmImpact,
      confirmImpactSurface,
      fetchSurfacePage,
      retry,
      refreshConflict,
      navigateIssue,
      navigateTarget
    }),
    [
      draftForms,
      confirmImpact,
      confirmImpactSurface,
      fetchSurfacePage,
      navigateIssue,
      navigateTarget,
      previewFormsImpact,
      publish,
      refreshConflict,
      retry,
      saveFormsContent,
      saveMeanings,
      validate
    ]
  );

  const requestNavigationLeave = useCallback(async () => {
    if (!(await requestSentenceLeave())) return false;
    if (!hasLiveDirtyDraft()) return true;
    return actions.saveDraft();
  }, [actions, requestSentenceLeave]);

  const reachableSteps = useMemo(
    () =>
      resolveV3StepAccess(
        word,
        activeStep,
        allowPublishedEditing,
        !sessionReadOnly
      ).reachable,
    [activeStep, allowPublishedEditing, sessionReadOnly, word]
  );
  // 服务端的缺选提示属于上次校验快照；按本地选择投影，撤销选择时仍能恢复提示。
  const currentPublicationIssues = useMemo(
    () =>
      publicationIssues.filter((issue) => {
        if (
          issue.step !== "meanings" ||
          issue.code !== "definition_invalid" ||
          issue.field !== "grammar_structure_id"
        )
          return true;
        return !draftMeanings.pos.some((pos) =>
          pos.meanings.some((meaning) =>
            meaning.definitions.some(
              (definition) =>
                definition.id === issue.node_id &&
                pos.grammar_structures.some(
                  (grammar) => grammar.id === definition.grammar_structure_id
                )
            )
          )
        );
      }),
    [draftMeanings, publicationIssues]
  );
  const context: V3WizardSlotContext = {
    registerSentenceLeaveGuard,
    requestSentenceLeave,
    word,
    formContents: draftForms,
    setFormContents: (content) => setFormContents(content, true),
    retiredContentSlots,
    partOfSpeechCatalog,
    partOfSpeechCatalogError,
    partOfSpeechCatalogPending,
    readOnly: sessionReadOnly,
    draftForms: expandFormContents(draftForms),
    setDraftForms,
    stableVariantIds: stableVariantIdsRef.current,
    pronunciationReferenceIds,
    retiredStableNodes,
    draftMeanings,
    setDraftMeanings,
    dirtySteps,
    hasUnsavedChanges: dirtySteps.forms || dirtySteps.meanings,
    activeStep,
    setActiveStep,
    ...(activePosId ? { activePosId } : {}),
    setActivePosId,
    issues: currentPublicationIssues,
    editorIssues:
      problem?.kind === "validation"
        ? [
            ...new Map(
              [
                ...(validation ? currentPublicationIssues : []),
                ...problem.issues
              ].map((issue) => [JSON.stringify(issue), issue])
            ).values()
          ]
        : validation
          ? currentPublicationIssues
          : [],
    ...(validation ? { validation } : {}),
    ...(impact ? { impact } : {}),
    impactConfirmed,
    ...(impact?.surface_match_page
      ? { impactSurfacePage: impact.surface_match_page }
      : {}),
    ...(problem?.kind === "surface_confirmation" &&
    problem.meta?.surface_match_page?.schema_version === 3
      ? { publishSurfacePage: problem.meta.surface_match_page }
      : {}),
    ...(problem ? { problem } : {}),
    isPending: (command) => pending.has(command),
    actions
  };

  const recovery = useDraftRecovery({
    entity: `word-v3:${word.id}`,
    revision: word.revision,
    savedRevision: ownRevisionRef.current,
    value: { forms: draftForms, meanings: draftMeanings },
    dirty: dirtySteps.forms || dirtySteps.meanings,
    busy: pending.size > 0,
    restoreAllowed: !sessionReadOnly && !formContentOpen,
    restore: (value) => {
      if (isFormContentOpen()) return;
      setFormContents(value.forms);
      setDraftMeanings(value.meanings);
    }
  });
  const renderedStep = (
    <>
      {routerContext && (
        <WordNavigationGuard
          wordId={word.id}
          dirty={context.hasUnsavedChanges || hasSentenceGuard}
          busy={pending.size > 0}
          requestSentenceLeave={requestSentenceLeave}
          requestLeave={requestNavigationLeave}
        />
      )}
      {recovery.notice}
      {richTextRepairNotice && (
        <Alert
          type="warning"
          showIcon
          closable
          onClose={() => setRichTextRepairNotice(false)}
          title={t("panel_legacy_rich_text_repaired")}
        />
      )}
      <VoiceSaveContext.Provider
        value={{
          audioTasks: audioTasks.current,
          saveAudio: saveAudioContent,
          failure: problem ? v3SaveProblemMessage(problem, t) : undefined,
          save: async (area, options?: VoiceSaveOptions) => {
            if (pending.size || sessionReadOnly || !word.id) return false;
            if (area === "meaning" || area === "grammar")
              return Boolean(
                await saveMeanings(draftMeaningsRef.current, "save", false)
              );
            return Boolean(
              await saveFormsContent(
                draftFormsRef.current,
                "save",
                undefined,
                options
              )
            );
          }
        }}
      >
        <ReadingSpellingSpeechContext.Provider
          value={word.capabilities.reading_spelling_speech === true}
        >
          {renderStep(context)}
        </ReadingSpellingSpeechContext.Provider>
      </VoiceSaveContext.Provider>
    </>
  );
  if (!sessionReadOnly && activeStep === "basics") {
    return (
      <>
        {renderedStep}
        <LexiconAssistant
          context={{
            word,
            step: activeStep,
            forms: draftForms,
            meanings: draftMeanings,
            dirtySteps,
            catalog: partOfSpeechCatalog,
            progress: []
          }}
        />
      </>
    );
  }

  return (
    <V3WordCreationLayout
      sharedSentenceCount={sharedSentenceCount}
      word={word}
      partOfSpeechCatalog={partOfSpeechCatalog?.items}
      assistantCatalog={partOfSpeechCatalog}
      onAssistantNavigate={(path) => {
        const target = assistantFieldTarget(
          path,
          draftFormsRef.current,
          draftMeaningsRef.current
        );
        if (target) void navigateTarget(target);
      }}
      onAssistantFormsApply={
        contentEditing && !sessionReadOnly
          ? (next, expected) => {
              if (
                pending.size ||
                isFormContentOpen() ||
                conflict ||
                remoteUpdate ||
                JSON.stringify(draftFormsRef.current) !== expected
              )
                return false;
              setFormContents(next);
              return true;
            }
          : undefined
      }
      activeStep={activeStep}
      reachableSteps={reachableSteps}
      readOnly={sessionReadOnly}
      referenceOnly={formContentOpen}
      dirtySteps={dirtySteps}
      draftForms={draftForms}
      draftMeanings={draftMeanings}
      problem={problem}
      conflict={conflict}
      remoteUpdate={remoteUpdate}
      remoteUpdateNotice={remoteUpdateNotice}
      retrying={pending.size > 0}
      refreshingConflict={pending.has("refresh_conflict")}
      onStepChange={setActiveStep}
      onIssueNavigate={(issue) => void navigateIssue(issue)}
      onRetry={() => void retry()}
      onRefreshConflict={() => void refreshConflict()}
      onKeepLocalChanges={keepLocalChanges}
      onDiscardLocalChanges={discardLocalChanges}
    >
      {renderedStep}
    </V3WordCreationLayout>
  );
}

export function V3WordCreationWizard(props: V3WordCreationWizardProps) {
  return <V3WordCreationSession key={props.initialWord.id} {...props} />;
}
