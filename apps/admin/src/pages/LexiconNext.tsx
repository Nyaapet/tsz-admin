import { PreA1Context, hasPreA1 } from "@/features/lexicon-next/preA1";
import { useContext } from "react";
import { loadCatalog } from "@/features/lexicon-studio/scale";
import { ReadingSpellingSpeechContext } from "@/features/dictionary/word-creation-v3/speechSettingsContext";
import { FormQuestionContext } from "@/features/dictionary/word-creation-v3/components/formQuestionContext";

import {
  deferUnboundDraftVoice,
  deferUnboundEntryDraftVoices,
  isUnavailableDraftVoice
} from "@/features/lexicon-next/draftAudio";
import {
  SentenceDraftContext,
  SentenceDraftAudioTasks,
  useSentenceDrafts
} from "@/features/lexicon-next/sentenceDrafts";
import { partOfSpeechDataSource } from "@/features/dictionary/dataSource";
import { partOfSpeechKeys } from "@/features/dictionary/part-of-speech/api";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { flushSync } from "react-dom";
import {
  skipToken,
  useQueries,
  useQuery,
  useQueryClient
} from "@tanstack/react-query";
import {
  useBlocker,
  useLocation,
  useNavigate,
  useSearchParams,
  useParams
} from "react-router-dom";
import {
  Alert,
  Button,
  Card,
  Collapse,
  Empty,
  Space,
  Spin
} from "@tsz/ui/admin/display";
import { Segmented } from "@tsz/ui/admin/forms";
import { App, Modal, Drawer } from "@tsz/ui/admin/overlays";
import { AdminControls } from "@tsz/ui/admin/context";
import { regionalVariants } from "@tsz/shared";
import { clearVoiceAudio } from "@tsz/voice-editor/core";
import { canAdminResourceAction, hasAdminPermission } from "@tsz/shared/auth";
import { snapshotKey, useReloadProtection } from "@tsz/shared/recovery";
import { ContentEditPermissions } from "@/features/dictionary/contentEditPermissions";
import { FormsStep, emptyFormEditor } from "@/features/lexicon-next/FormsStep";
import {
  VoiceSaveContext,
  type VoiceSaveOptions
} from "@/features/dictionary/word-creation-v3/voiceSaveContext";
import { V3StepActions } from "@/features/dictionary/word-creation-v3/components/V3StepActions";
import { ArrowLeft, ArrowRight, Eye, Save } from "lucide-react";
import { EntryAssistantButton } from "@/features/lexicon-next/GenerationActions";
import {
  canRetryEntryAssistantTask,
  isEntryAssistantActive,
  isSentenceReviewIssue,
  readPendingAssistantRetry,
  storePendingAssistantCommand,
  type EntryAssistantIssue,
  type EntryAssistantRequests,
  type EntryAssistantRetry
} from "@/features/lexicon-next/entryAssistant";
import { EntryAssistantTaskPanel } from "@/features/lexicon-next/EntryAssistantTaskPanel";
import { GenerationPanel } from "@/features/lexicon-next/GenerationPanel";
import { fillGeneratedDraft } from "@/features/lexicon-next/generatedDraft";
import {
  HttpError,
  RequestTimeoutError,
  type EntryState
} from "@tsz/api-client";
import type {
  NextDraft,
  NextPublicationState,
  NextDetectionResult,
  NextEntry,
  NextWorkspaceEntry,
  NextLanguageCapability,
  V3DraftValidationIssue,
  VoiceProfileV3,
  WordCreationStep
} from "@tsz/types";
import {
  api,
  lexiconWorkspace,
  lexiconStudio,
  useAuthStore,
  usePermission
} from "@/lib/auth";
import { ContentRows } from "@/features/lexicon-next/ContentRows";
import type { NextDialectMeaning } from "@tsz/types";
import { MeaningsStep } from "@/features/lexicon-next/MeaningsStep";
import { DraftSummary, Preview } from "@/features/lexicon-next/Preview";
import {
  draftNodeCount,
  draftProblem,
  ensureMeaningTemplates,
  withoutEditorTemplates,
  generalMeaning,
  grammarDraftForSave,
  normalizeGrammarVariants,
  previewDraft,
  repairReadingSpellingDraft,
  hasDefinitionLinks,
  replaceFormEditor,
  withFormQuestionSettings
} from "@/features/lexicon-next/model";
import {
  LexiconLanguages,
  useLexiconLanguages
} from "@/features/lexicon-next/LanguageSelection";
import {
  EntryList,
  type ListPosition
} from "@/features/lexicon-next/EntryList";
import {
  lexiconLocaleLabel,
  type LexiconEditorTranslation,
  useLexiconEditorTranslation
} from "@/features/dictionary/i18n/editor";
import { sentenceQueryKey } from "@/features/lexicon-next/sentenceModel";
import { EntryLayout } from "@/features/lexicon-next/EntryLayout";
import { DictionaryReader } from "@/features/lexicon-next/DictionaryReader";
import { EntryBasicsSnapshot } from "@/features/lexicon-next/EntryBasicsSnapshot";
import {
  publicationIssueLocation,
  focusPublicationIssue
} from "@/features/lexicon-next/publicationIssueFocus";
import {
  ReviewWorkspace,
  type ReviewFeedback
} from "@/features/lexicon-next/ReviewWorkspace";
import { PublicationPanel } from "@/features/lexicon-next/PublicationPanel";
import {
  EntryStart,
  type LexiconNextCreationNavigationState
} from "@/features/lexicon-next/EntryStart";
import {
  seedRecommendedPartOfSpeech,
  type SuggestedPartOfSpeech
} from "@/features/lexicon-next/recommendedPosPrefill";
import { newWordNodeId } from "@/features/dictionary/word-model/primitives";
import { sanitizeFormsRichText } from "@/features/dictionary/word-creation-v3/operations";
import { v3IssueMessage } from "@/features/dictionary/word-creation-v3/presentationErrors";
import {
  clearNextLocalDraft,
  discardEditedLocalDraft,
  switchLocalDraftTarget,
  NEXT_LOCAL_DRAFT_SCHEMA_VERSION,
  readNextLocalDraft,
  type NextLocalDraftKey,
  type NextLocalDraftSnapshot,
  withoutRetiredContrasts,
  writeNextLocalDraft
} from "@/features/lexicon-next/localDraftStore";
import { FormComparison } from "@/features/lexicon-next/FormComparison";
import "./lexicon-next.css";
import "@/features/lexicon-next/entry-basics.css";
import "@/features/lexicon-next/entry-forms.css";

export type LexiconNextRequests = Omit<
  typeof api.lexiconNext,
  | "startEntryTask"
  | "getEntryTask"
  | "retryEntryTask"
  | "confirmReviewItem"
  | "publicationPreview"
> &
  Pick<typeof lexiconWorkspace, "publicationPreview"> &
  EntryAssistantRequests &
  Partial<Pick<typeof lexiconWorkspace, "entryStates" | "manualCapabilities">>;
const loadStudioDocument = (signal?: AbortSignal) =>
  loadCatalog(lexiconStudio, signal);
const NEXT_DRAFT_SCHEMA_VERSION = NEXT_LOCAL_DRAFT_SCHEMA_VERSION;

function sentenceRevisionStamp(entry: {
  sentence_resources?: readonly { id: string; revision: number }[];
}) {
  return JSON.stringify(
    (entry.sentence_resources ?? [])
      .map((row) => `${row.id}:${row.revision}`)
      .sort()
  );
}

function failure(
  error: unknown,
  t: LexiconEditorTranslation,
  preserveDraft = false
) {
  if (preserveDraft && error instanceof HttpError && error.status === 422) {
    const issue = error.field_issues[0];
    return t("next_editor_validation_failed", {
      detail: issue ? v3IssueMessage(issue, t) : t("next_editor_fix_required")
    });
  }
  return error instanceof Error
    ? error.message
    : t("next_editor_request_failed");
}

class DraftSaveConnectionError extends Error {
  constructor(cause: Error) {
    super(cause.message, { cause });
  }
}

function isFetchConnectionError(error: unknown): error is TypeError {
  return (
    error instanceof TypeError &&
    [
      "Failed to fetch",
      "Load failed",
      "NetworkError when attempting to fetch resource."
    ].includes(error.message)
  );
}

function sanitizeNextDraft(draft: NextDraft) {
  if (!draft.form_editor) return { draft, repaired: false };
  const form_editor = sanitizeFormsRichText(draft.form_editor) as NonNullable<
    NextDraft["form_editor"]
  >;
  const repaired =
    JSON.stringify(form_editor) !== JSON.stringify(draft.form_editor);
  // sanitizeFormsRichText 返回独立副本；只清理本次提交的词形语音配置，保留录音列表。
  const clearBindings = (field?: { voice_profile?: VoiceProfileV3 }) => {
    if (field?.voice_profile)
      field.voice_profile = clearVoiceAudio(field.voice_profile);
  };
  for (const content of form_editor.contents) {
    for (const variant of regionalVariants(content.regional_variants)) {
      clearBindings(variant.spelling_speech);
      for (const reading of variant.pronunciations) {
        clearBindings(reading);
        for (const side of [reading.synthesis?.uk, reading.synthesis?.us]) {
          clearBindings(side?.spelling_speech);
          clearBindings(side?.ipa_speech);
          clearBindings(side?.ups_speech);
        }
      }
    }
  }
  return { draft: { ...draft, form_editor }, repaired };
}
function editorStepFromSearch(search: string): WordCreationStep {
  const value = new URLSearchParams(search).get("step");
  return value === "basics" || value === "meanings" || value === "preview"
    ? value
    : "forms";
}

export function LexiconNextPage({
  requests = lexiconWorkspace
}: { requests?: LexiconNextRequests } = {}) {
  return (
    <App>
      <LexiconNextWorkspace requests={requests} />
    </App>
  );
}
function LexiconNextWorkspace({ requests }: { requests: LexiconNextRequests }) {
  const { t } = useLexiconEditorTranslation();
  const { entryId } = useParams();
  const capability = useQuery({
    queryKey: ["admin-lexicon-next", "capabilities"],
    queryFn: requests.manualCapabilities ?? requests.capabilities,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false
  });
  const account = useAuthStore((state) => state.profile?.id);
  const [listPosition, rememberListPosition] = useState<ListPosition>();
  const generation = useQuery({
    queryKey: ["admin-lexicon-next", "generation-capabilities", account],
    queryFn: requests.capabilities,
    enabled:
      !!requests.manualCapabilities &&
      capability.isSuccess &&
      !!entryId &&
      entryId !== "trash",
    // Once enabled, don't interrupt an in-progress generation on transient failures.
    staleTime: (query) => (query.state.data?.generation ? Infinity : 15_000),
    retry: false
  });
  const ai = requests.manualCapabilities ? generation.data : capability.data;
  const assistantTasksAvailable =
    capability.data != null &&
    "entry_assistant_tasks" in capability.data &&
    capability.data.entry_assistant_tasks === true;
  const startEntryTask = assistantTasksAvailable
    ? requests.startEntryTask
    : undefined;
  const sentenceReviewAvailable =
    capability.data != null &&
    "sentence_review_items" in capability.data &&
    capability.data.sentence_review_items === true;
  const language = capability.data?.languages.find(
    (item) => item.target_language === "en"
  );
  const supported =
    capability.data?.manual_drafts &&
    capability.data.medium_ownership === true &&
    language &&
    ["en-GB", "en-US"].every((locale) =>
      language.target_locales.includes(locale)
    ) &&
    ["zh-Hans", "zh-Hant"].every((locale) =>
      language.medium_locales.includes(locale)
    );
  const workspace = (
    <div className="lexicon-next-workspace">
      {capability.isPending ? (
        <Spin aria-label={t("next_editor_loading_capabilities")} />
      ) : !supported ? (
        <Alert
          type="warning"
          showIcon
          title={t("next_editor_manual_unavailable")}
          description={
            capability.error
              ? failure(capability.error, t)
              : t("next_editor_manual_language")
          }
          action={
            <Button onClick={() => void capability.refetch()}>
              {t("next_editor_check_again")}
            </Button>
          }
        />
      ) : (
        <LexiconLanguages language={language}>
          {entryId === "trash" ? (
            <EntryList
              key="trash"
              requests={requests}
              trashMode
              partOfSpeechCodes={language.part_of_speech_codes}
            />
          ) : entryId === "new" ? (
            <EntryStart
              requests={requests}
              startEntryTask={startEntryTask}
              createIdempotency={capability.data?.create_idempotency === true}
            />
          ) : entryId ? (
            <EntryLoader
              key={entryId}
              id={entryId}
              requests={requests}
              assistantTasksAvailable={assistantTasksAvailable}
              sentenceReviewAvailable={sentenceReviewAvailable}
              language={language}
              generationAvailable={ai?.generation === true}
              refreshReference={
                ai?.dictionary_refresh === true
                  ? requests.refreshDictionaryReference
                  : undefined
              }
              publishingAvailable={capability.data?.publishing === true}
              relationsAvailable={capability.data?.relations === true}
              componentUsagesAvailable={
                capability.data?.meaning_component_usages === true
              }
              formQuestionsAvailable={
                capability.data?.form_question_eligibility === true
              }
              formEditorAvailable={capability.data?.form_editor === true}
              dedicatedFormsAvailable={
                capability.data && "dedicated_forms" in capability.data
                  ? capability.data.dedicated_forms === true
                  : false
              }
              meaningGroupsAvailable={capability.data?.meaning_groups === true}
              meaningGroupSubtitlesAvailable={
                capability.data?.meaning_group_subtitles === true
              }
              meaningMetadataAvailable={
                capability.data?.meaning_metadata === true
              }
              equivalentMetadataAvailable={
                capability.data?.equivalent_metadata === true
              }
              equivalentSuggestionsAvailable={
                capability.data?.equivalent_metadata === true &&
                ai?.equivalent_suggestions === true
              }
              grammarAvailable={capability.data?.grammar_structures === true}
              grammarMultiSubPos={
                capability.data?.grammar_multi_sub_pos === true
              }
              grammarAudioAvailable={capability.data?.grammar_audio === true}
              grammarFormLinksAvailable={
                capability.data?.grammar_form_links === true
              }
              sentencesAvailable={capability.data?.sentences === true}
              sentenceAssociationsAvailable={
                capability.data?.sentence_associations === true
              }
              sentenceDraftsAvailable={
                capability.data?.sentence_drafts === true
              }
              sentenceDetailsAvailable={
                capability.data?.sentence_details === true
              }
              definitionAssociationsAvailable={
                capability.data?.definition_associations === true
              }
              definitionDetailsAvailable={
                capability.data?.definition_details === true
              }
            />
          ) : (
            <EntryList
              key="library"
              savedPosition={listPosition}
              rememberPosition={rememberListPosition}
              publishingAvailable={capability.data?.publishing === true}
              requests={requests}
              partOfSpeechCodes={language.part_of_speech_codes}
            />
          )}
        </LexiconLanguages>
      )}
    </div>
  );
  return (
    <ReadingSpellingSpeechContext.Provider
      value={capability.data?.reading_spelling_speech === true}
    >
      <PreA1Context.Provider value={capability.data}>
        {workspace}
      </PreA1Context.Provider>
    </ReadingSpellingSpeechContext.Provider>
  );
}
function EntryLoader({
  id,
  requests,
  assistantTasksAvailable,
  sentenceReviewAvailable,
  language,
  generationAvailable,
  refreshReference,
  formEditorAvailable,
  dedicatedFormsAvailable,
  formQuestionsAvailable,
  meaningGroupsAvailable,
  meaningGroupSubtitlesAvailable,
  meaningMetadataAvailable,
  equivalentMetadataAvailable,
  equivalentSuggestionsAvailable,
  grammarAvailable,
  grammarMultiSubPos,
  grammarAudioAvailable,
  grammarFormLinksAvailable,
  definitionDetailsAvailable,
  definitionAssociationsAvailable,
  sentencesAvailable,
  sentenceAssociationsAvailable,
  sentenceDetailsAvailable,
  sentenceDraftsAvailable,
  relationsAvailable,
  componentUsagesAvailable,
  publishingAvailable
}: {
  formQuestionsAvailable: boolean;
  formEditorAvailable: boolean;
  dedicatedFormsAvailable: boolean;
  meaningGroupsAvailable: boolean;
  meaningGroupSubtitlesAvailable: boolean;
  meaningMetadataAvailable: boolean;
  equivalentMetadataAvailable: boolean;
  equivalentSuggestionsAvailable: boolean;
  grammarAvailable: boolean;
  grammarMultiSubPos: boolean;
  grammarAudioAvailable: boolean;
  grammarFormLinksAvailable: boolean;
  definitionDetailsAvailable: boolean;
  definitionAssociationsAvailable: boolean;
  sentencesAvailable: boolean;
  sentenceAssociationsAvailable: boolean;
  sentenceDetailsAvailable: boolean;
  sentenceDraftsAvailable: boolean;
  relationsAvailable: boolean;
  componentUsagesAvailable: boolean;
  publishingAvailable: boolean;
  generationAvailable: boolean;
  refreshReference?: LexiconNextRequests["refreshDictionaryReference"];
  id: string;
  requests: LexiconNextRequests;
  assistantTasksAvailable: boolean;
  sentenceReviewAvailable: boolean;
  language: NextLanguageCapability;
}) {
  const { medium, search: languageSearch } = useLexiconLanguages();
  const editorAccount = useAuthStore((state) => state.profile?.id);
  const location = useLocation();
  const navigate = useNavigate();
  const query = useQuery({
    queryKey: ["admin-lexicon-next", "entry", id],
    queryFn: () => requests.get(id),
    retry: false,
    refetchOnWindowFocus: false,
    staleTime: Infinity,
    gcTime: 0,
    refetchOnReconnect: false
  });
  const metadata = useQuery({
    queryKey: ["admin-lexicon-next", "workspace-entry", id],
    queryFn: async () => {
      if (publishingAvailable && requests.entryStates) {
        const rows = await requests.entryStates([id]);
        if (rows?.[0]) return rows[0];
      }
      return requests.workspaceEntry(id);
    },
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: Infinity,
    gcTime: 0
  });
  const { t } = useLexiconEditorTranslation();
  const draftSchema = useQuery({
    queryKey: ["admin-lexicon-next", "draft-schema"],
    queryFn: requests.draftSchema,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000
  });
  if (query.isPending || metadata.isPending || draftSchema.isPending)
    return <Spin aria-label={t("next_editor_opening")} />;
  if (metadata.isError)
    return (
      <Alert
        type="error"
        title={t("next_editor_state_failed")}
        description={failure(metadata.error, t)}
        action={
          <Button onClick={() => void metadata.refetch()}>{t("retry")}</Button>
        }
      />
    );
  if (query.error)
    return (
      <Alert
        type="error"
        showIcon
        title={t("next_editor_open_failed")}
        description={failure(query.error, t)}
        action={
          <Button onClick={() => void query.refetch()}>{t("retry")}</Button>
        }
      />
    );
  if (draftSchema.isError)
    return (
      <Alert
        type="error"
        showIcon
        title={t("next_editor_compatibility_unknown")}
        description={t("next_editor_compatibility_unknown_help")}
        action={
          <Button onClick={() => void draftSchema.refetch()}>
            {t("retry")}
          </Button>
        }
      />
    );
  if (
    !draftSchema.data.supported_draft_schema_versions.includes(
      NEXT_DRAFT_SCHEMA_VERSION
    )
  )
    return (
      <Alert
        type="warning"
        showIcon
        title={t("next_editor_incompatible")}
        description={t("next_editor_incompatible_help")}
      />
    );
  if (query.data.target_language !== "en")
    return (
      <Alert type="warning" title={t("next_editor_language_unavailable")} />
    );
  const preserveEditor = location.state?.lexiconMediumSwitch === true;
  const creationState =
    location.state as LexiconNextCreationNavigationState | null;
  if (query.data.medium_locale !== medium && !preserveEditor) {
    const selection = new URLSearchParams(languageSearch);
    if (query.data.medium_locale)
      selection.set("medium_locale", query.data.medium_locale);
    return (
      <Alert
        type="warning"
        title={t("next_editor_medium_mismatch")}
        action={
          query.data.medium_locale && (
            <Button
              onClick={() => navigate(`/lexicon-next/${id}?${selection}`)}
            >
              {t("next_editor_switch_medium")}
            </Button>
          )
        }
      />
    );
  }
  return (
    <EntryEditor
      key={`${editorAccount}:${id}:${medium}`}
      initial={query.data}
      initialSummary={"entry_id" in metadata.data ? metadata.data : undefined}
      suggestedPartOfSpeech={creationState?.lexiconNextSuggestedPartOfSpeech}
      entryMedium={query.data.medium_locale ?? medium}
      requests={requests}
      assistantTasksAvailable={assistantTasksAvailable}
      sentenceReviewAvailable={sentenceReviewAvailable}
      language={language}
      generationAvailable={generationAvailable}
      refreshReference={refreshReference}
      workspaceStatus={metadata.data.status}
      publishingAvailable={publishingAvailable}
      relationsAvailable={relationsAvailable}
      componentUsagesAvailable={componentUsagesAvailable}
      formEditorAvailable={formEditorAvailable}
      dedicatedFormsAvailable={dedicatedFormsAvailable}
      formQuestionsAvailable={formQuestionsAvailable}
      meaningGroupsAvailable={meaningGroupsAvailable}
      meaningGroupSubtitlesAvailable={meaningGroupSubtitlesAvailable}
      meaningMetadataAvailable={meaningMetadataAvailable}
      equivalentMetadataAvailable={equivalentMetadataAvailable}
      equivalentSuggestionsAvailable={equivalentSuggestionsAvailable}
      grammarAvailable={grammarAvailable}
      grammarMultiSubPos={grammarMultiSubPos}
      grammarAudioAvailable={grammarAudioAvailable}
      grammarFormLinksAvailable={grammarFormLinksAvailable}
      definitionDetailsAvailable={definitionDetailsAvailable}
      definitionAssociationsAvailable={definitionAssociationsAvailable}
      sentenceDraftsAvailable={sentenceDraftsAvailable}
      sentenceDetailsAvailable={sentenceDetailsAvailable}
      sentencesAvailable={sentencesAvailable}
      sentenceAssociationsAvailable={sentenceAssociationsAvailable}
    />
  );
}
function EntryEditor({
  generationAvailable,
  refreshReference,
  initial,
  initialSummary,
  suggestedPartOfSpeech,
  entryMedium,
  requests,
  assistantTasksAvailable,
  sentenceReviewAvailable,
  language,
  workspaceStatus,
  formEditorAvailable,
  dedicatedFormsAvailable,
  formQuestionsAvailable,
  meaningGroupsAvailable,
  meaningGroupSubtitlesAvailable,
  meaningMetadataAvailable,
  equivalentMetadataAvailable,
  equivalentSuggestionsAvailable,
  grammarAvailable,
  grammarMultiSubPos,
  grammarAudioAvailable,
  grammarFormLinksAvailable,
  definitionDetailsAvailable,
  definitionAssociationsAvailable,
  sentencesAvailable,
  sentenceAssociationsAvailable,
  sentenceDetailsAvailable,
  sentenceDraftsAvailable,
  relationsAvailable,
  componentUsagesAvailable,
  publishingAvailable
}: {
  formQuestionsAvailable: boolean;
  formEditorAvailable: boolean;
  dedicatedFormsAvailable: boolean;
  meaningGroupsAvailable: boolean;
  meaningGroupSubtitlesAvailable: boolean;
  meaningMetadataAvailable: boolean;
  equivalentMetadataAvailable: boolean;
  equivalentSuggestionsAvailable: boolean;
  grammarAvailable: boolean;
  grammarMultiSubPos: boolean;
  grammarAudioAvailable: boolean;
  grammarFormLinksAvailable: boolean;
  definitionDetailsAvailable: boolean;
  definitionAssociationsAvailable: boolean;
  sentencesAvailable: boolean;
  sentenceAssociationsAvailable: boolean;
  sentenceDetailsAvailable: boolean;
  sentenceDraftsAvailable: boolean;
  relationsAvailable: boolean;
  componentUsagesAvailable: boolean;
  publishingAvailable: boolean;
  generationAvailable: boolean;
  refreshReference?: LexiconNextRequests["refreshDictionaryReference"];
  workspaceStatus: NextWorkspaceEntry["status"];
  initial: NextEntry;
  initialSummary?: EntryState;
  suggestedPartOfSpeech?: readonly SuggestedPartOfSpeech[];
  entryMedium: string;
  requests: LexiconNextRequests;
  assistantTasksAvailable: boolean;
  sentenceReviewAvailable: boolean;
  language: NextLanguageCapability;
}) {
  const { t } = useLexiconEditorTranslation();
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const grammarCatalog = useQuery({
    queryKey: partOfSpeechKeys.catalog(),
    queryFn: () => partOfSpeechDataSource.catalog(),
    enabled:
      formEditorAvailable || grammarAvailable || meaningMetadataAvailable,
    staleTime: 5 * 60 * 1000
  });
  const navigate = useNavigate();
  const routeLocation = useLocation();
  const [params] = useSearchParams();
  const linked = params.get("meaning") ?? params.get("sense");
  const linkedIssue = initial.draft.meanings.some((s) => s.id === linked)
    ? publicationIssueLocation(
        initial.draft,
        { node_id: linked!, field: "dialect_pairs", message: "" },
        params.get("target_locale") ?? "en-GB"
      )
    : undefined;
  const publishedMeaning =
    params.get("published_meaning") ?? params.get("published_sense");
  const [selectedVersion, setReviewVersion] = useState<
    "draft" | "published" | undefined
  >(publishedMeaning ? "published" : undefined);
  const [reviewChoice, chooseReviewMeaning] = useState<string>();
  const reviewVersion = selectedVersion ?? "draft";
  const requestedStep = editorStepFromSearch(routeLocation.search);
  const [issueFocus, setIssueFocus] = useState<
    ReturnType<typeof publicationIssueLocation> | undefined
  >(linkedIssue);
  const [step, setStep] = useState<WordCreationStep>(
    publishedMeaning ? "preview" : linkedIssue ? "meanings" : requestedStep
  );
  const [saved, setSaved] = useState(initial);
  const [assistantPreviewRequest, setAssistantPreviewRequest] = useState(0);
  const followReviewedTask = useRef<string | undefined>(undefined);
  const canAccessSentence = usePermission("sentences.access");
  const savedSentenceRevisions = sentenceRevisionStamp(saved);
  const publicationRequests = useMemo<
    Pick<LexiconNextRequests, "publicationPreview" | "publish">
  >(
    () => ({
      async publicationPreview(id, input) {
        const preview = await requests.publicationPreview(id, input);
        if (
          sentenceReviewAvailable &&
          (preview.can_publish || preview.issues.some(isSentenceReviewIssue))
        ) {
          // Shared examples can change without advancing the entry revision.
          const rows = canAccessSentence
            ? await requests.entryStates?.([id], true)
            : undefined;
          const summary = rows?.[0];
          const current =
            rows === undefined
              ? await requests.get(id)
              : summary && {
                  id: summary.entry_id,
                  medium_locale: summary.medium_locale,
                  revision: summary.revision,
                  sentence_resources: summary.sentence_revisions
                };
          if (
            !current ||
            current.id !== id ||
            current.medium_locale !== entryMedium ||
            current.revision !== input.base_revision ||
            (summary &&
              summary.lifecycle_revision !== input.base_lifecycle_revision) ||
            sentenceRevisionStamp(current) !== savedSentenceRevisions
          ) {
            throw new HttpError(
              409,
              t("review_related_content_changed"),
              [],
              "revision_conflict"
            );
          }
        }
        return preview;
      },
      publish: requests.publish
    }),
    [
      canAccessSentence,
      entryMedium,
      requests,
      savedSentenceRevisions,
      sentenceReviewAvailable,
      t
    ]
  );
  const profile = useAuthStore((state) => state.profile);
  const canEdit = usePermission("words.edit");
  const canAssociate = usePermission("words.associate");
  const editOthers = usePermission("words.edit_others");
  const archived = workspaceStatus === "archived";
  const preA1 = useContext(PreA1Context);
  const starter = hasPreA1(saved);
  const writable =
    (!starter || preA1?.pre_a1_editing === true) &&
    !archived &&
    canEdit &&
    (saved.owner_id === profile?.id || editOthers);
  // 旧稿缺少词义或语法时，空模板属于编辑初始值。保留服务器原稿用于版本与保存校验。
  const editorBaseline = useMemo(
    () =>
      writable
        ? ensureMeaningTemplates(saved.draft, {
            grammarAvailable,
            meaningGroupsAvailable,
            meaningMetadataAvailable
          })
        : saved.draft,
    [
      saved.draft,
      writable,
      grammarAvailable,
      meaningGroupsAvailable,
      meaningMetadataAvailable
    ]
  );
  const [currentDraft, setCurrentDraft] = useState<NextDraft>(initial.draft);
  const draft = currentDraft === saved.draft ? editorBaseline : currentDraft;
  const setDraft = useCallback<typeof setCurrentDraft>(
    (update) => {
      setCurrentDraft((current) => {
        if (typeof update !== "function") return update;
        const base = current === saved.draft ? editorBaseline : current;
        const next = update(base);
        return next === base ? current : next;
      });
    },
    [saved.draft, editorBaseline]
  );
  const [basicsDetection, setBasicsDetection] = useState<NextDetectionResult>();
  const [basicsDetectionLoading, setBasicsDetectionLoading] = useState(
    () => step === "basics"
  );
  const [basicsDetectionError, setBasicsDetectionError] = useState<unknown>();
  const [basicsDetectionAttempt, setBasicsDetectionAttempt] = useState(0);
  const basicsDetectionRequest = useRef(0);
  const [editedPairs, setEditedPairs] = useState<
    Record<string, NextDialectMeaning>
  >({});
  const dialectMeanings = draft.meanings.flatMap((s) => {
    const row =
      editedPairs[s.id] ??
      saved.dialect_meanings?.find((v) => v.meaning_id === s.id);
    return row ? [row] : [];
  });
  const dialectUsageFor =
    definitionDetailsAvailable && saved.dialect_meanings
      ? (id: string) =>
          dialectMeanings.find((row) => row.meaning_id === id)?.usage ??
          "general"
      : undefined;
  const pairChanges = dialectMeanings
    .filter((row) => editedPairs[row.meaning_id])
    .map((row) => {
      const peer = row.target;
      return {
        meaning_id: row.meaning_id,
        usage: row.usage,
        no_equivalent: row.no_equivalent,
        note: row.note,
        target: peer
          ? {
              entry_id: peer.entry_id,
              meaning_id: peer.meaning_id,
              revision: peer.revision
            }
          : null,
        previous_target_revision:
          saved.dialect_meanings?.find((s) => s.meaning_id === row.meaning_id)
            ?.target?.revision ?? null
      };
    });
  const [selectedPos, setSelectedPos] = useState<string | undefined>(
    () => linkedIssue?.pos ?? initial.draft.form_editor?.pos[0]?.pos
  );
  const activePos = selectedPos ?? draft.form_editor?.pos[0]?.pos;
  const savedImport = useRef<
    { source: NextDraft; revision: number } | undefined
  >(undefined);
  const draftRef = useRef(draft);
  useLayoutEffect(() => {
    draftRef.current = draft;
  }, [draft]);
  const [formContentOpen, setFormContentOpen] = useState(false);
  const [formContentBlocksNavigation, setFormContentBlocksNavigation] =
    useState(false);
  const contentLeaveGuard = useRef<
    ((discardConfirmed?: boolean) => Promise<boolean>) | undefined
  >(undefined);
  const [emptyEditor] = useState(emptyFormEditor);
  const registerContentLeaveGuard = useCallback(
    (guard?: () => Promise<boolean>, blocksNavigation = true) => {
      contentLeaveGuard.current = guard;
      setFormContentOpen(!!guard);
      setFormContentBlocksNavigation(!!guard && blocksNavigation);
    },
    []
  );
  const {
    target,
    medium: selectedMedium,
    search: languageSearch,
    setLocked,
    cancelLanguageChange
  } = useLexiconLanguages();
  const medium = entryMedium;
  const sentenceWorkspace = useSentenceDrafts(
    saved.sentence_resources ?? [],
    draft,
    medium,
    target
  );
  const [saving, setBusy] = useState(false);
  const [publicationBusy, setPublicationBusy] = useState(false);
  const busy = saving || publicationBusy;
  const viewingSnapshot = reviewVersion === "published";
  const compact = !!requests.entryStates && !viewingSnapshot;
  const publicationKey = [
    "admin-lexicon-next",
    "publication",
    saved.id,
    profile?.id,
    canAccessSentence,
    compact
  ] as const;
  // Metadata and publication status come from the same read on initial open.
  // Never seed a later switch back to the draft with that old response.
  const seed =
    compact &&
    selectedVersion === undefined &&
    initialSummary?.revision === saved.revision
      ? initialSummary
      : undefined;
  const publication = useQuery<EntryState | NextPublicationState>({
    queryKey: publicationKey,
    initialData: seed,
    refetchOnMount: !seed,
    queryFn: async () => {
      if (compact) {
        const rows = await requests.entryStates?.([saved.id]);
        if (rows?.[0]) return rows[0];
      }
      return requests.publication(saved.id);
    },
    enabled: publishingAvailable,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
  });
  // An uncertain publish and a successful publish both need the full, current
  // server response. Never infer completion from the optimistic draft state.
  async function refreshPublication() {
    if (!compact) return publication.refetch();
    await queryClient.cancelQueries({ queryKey: publicationKey, exact: true });
    const data = await requests.publication(saved.id);
    queryClient.setQueryData(publicationKey, data);
    return { data, error: null };
  }
  const lock = useRef(false);
  const [operationError, setError] = useState<
    string | DraftSaveConnectionError
  >();
  const saveConnectionError =
    operationError instanceof DraftSaveConnectionError;
  const error = saveConnectionError
    ? t("draft_save_connection_failure")
    : operationError;
  const [assistantError, setAssistantError] = useState<string>();
  const [retryingAssistant, setRetryingAssistant] = useState(false);
  const [retryDeniedTask, setRetryDeniedTask] = useState<string>();
  const assistantRetry = useRef<{ key: string; input: EntryAssistantRetry }>(
    undefined
  );
  const [richTextRepairNotice, setRichTextRepairNotice] = useState(false);
  const [staleSentenceRestoreNotice, setStaleSentenceRestoreNotice] =
    useState(false);
  const [formIssues, setFormIssues] = useState<V3DraftValidationIssue[]>([]);
  const [conflictBaseRevision, setConflictBaseRevision] = useState<number>();
  const conflict = conflictBaseRevision !== undefined;
  const onPublicationConflict = useCallback(
    () => setConflictBaseRevision((current) => current ?? saved.revision),
    [saved.revision]
  );
  const [peerConflict, setPeerConflict] = useState(false);
  const [comparison, setComparison] = useState<{
    remote: NextEntry;
    discard?: () => void;
  }>();
  const remote = comparison?.remote;
  const comparingForms = !!comparison?.discard;
  async function compareDrafts(discard?: () => void) {
    return run(async () => {
      const [remote, state, metadata] = await Promise.all([
        requests.get(saved.id),
        publishingAvailable ? refreshPublication() : undefined,
        publishingAvailable ? requests.workspaceEntry(saved.id) : undefined
      ]);
      if (state?.error) throw state.error;
      if (metadata) {
        queryClient.setQueryData(
          ["admin-lexicon-next", "workspace-entry", saved.id],
          metadata
        );
      }
      setComparison({ remote, discard });
    });
  }
  const localDraftKey = useMemo<NextLocalDraftKey | undefined>(
    () =>
      profile?.id
        ? {
            account_id: profile.id,
            entry_id: initial.id,
            target_locale: target,
            medium_locale: medium
          }
        : undefined,
    [initial.id, medium, profile?.id, target]
  );
  const [localWriterId] = useState(newWordNodeId);
  const pendingSource = useRef<NextLocalDraftKey>(undefined);
  const transferredSnapshot = useRef<string>(undefined);
  const restoredLocalSnapshot = useRef<NextLocalDraftSnapshot>(undefined);
  const localWriteTimer = useRef<number>(undefined);
  const [discarding, setDiscarding] = useState(false);
  const [localSnapshot, setLocalSnapshot] = useState<NextLocalDraftSnapshot>();
  const [localSnapshotKey, setLocalSnapshotKey] = useState<string>();
  const [localSnapshotLoadedKey, setLocalSnapshotLoadedKey] =
    useState<string>();
  const [localSnapshotChecked, setLocalSnapshotChecked] = useState(false);
  const localKeyIdentity = localDraftKey
    ? JSON.stringify(localDraftKey)
    : undefined;
  const currentLocalSnapshot =
    localSnapshot && localSnapshotKey === localKeyIdentity
      ? localSnapshot
      : undefined;
  const recommendedPosPrefilledRef = useRef(false);
  useEffect(() => {
    if (
      recommendedPosPrefilledRef.current ||
      !suggestedPartOfSpeech?.length ||
      !formEditorAvailable ||
      !grammarCatalog.data ||
      !localSnapshotChecked ||
      currentLocalSnapshot
    )
      return;
    const emptyNewDraft =
      initial.revision === 1 &&
      !initial.draft.form_editor?.pos.length &&
      initial.draft.forms.length === 0 &&
      initial.draft.meanings.length === 0;
    recommendedPosPrefilledRef.current = true;
    if (!emptyNewDraft) return;
    const seeded = seedRecommendedPartOfSpeech(
      draft,
      initial.kind,
      suggestedPartOfSpeech,
      grammarCatalog.data
    );
    if (seeded === draft) return;
    setDraft(
      formQuestionsAvailable
        ? withFormQuestionSettings(
            draft,
            seeded,
            grammarCatalog.data.form_types
          )
        : seeded
    );
    setSelectedPos(seeded.form_editor?.pos[0]?.pos);
    const state = (routeLocation.state ?? {}) as Record<string, unknown>;
    const restState = { ...state };
    delete restState.lexiconNextSuggestedPartOfSpeech;
    navigate(`${routeLocation.pathname}${routeLocation.search}`, {
      replace: true,
      state: Object.keys(restState).length > 0 ? restState : null
    });
  }, [
    currentLocalSnapshot,
    draft,
    formEditorAvailable,
    formQuestionsAvailable,
    grammarCatalog.data,
    initial.draft.form_editor?.pos.length,
    initial.draft.forms.length,
    initial.draft.meanings.length,
    initial.kind,
    initial.revision,
    localSnapshotChecked,
    navigate,
    routeLocation.pathname,
    routeLocation.search,
    routeLocation.state,
    setDraft,
    suggestedPartOfSpeech
  ]);
  const canPublish = usePermission("words.publish");
  const canCreate = usePermission("words.create");
  const canCreateSentence = usePermission("sentences.create");
  // Translate only local or singly referenced sentences this editor can modify.
  const referencedSentenceIds = new Set(
    draft.meanings.flatMap((s) => s.sentence_ids ?? [])
  );
  const [overviewOpened, setOverviewOpened] = useState(false);
  const canViewExamples = sentencesAvailable && canAccessSentence;
  const legacyOverviewExamples = useQueries({
    queries:
      canViewExamples && overviewOpened && !sentenceDraftsAvailable
        ? [...referencedSentenceIds].map((id) => ({
            queryKey: sentenceQueryKey(profile?.id, id),
            queryFn: () => requests.sentence(id),
            staleTime: Infinity,
            retry: false
          }))
        : []
  });
  const overviewExamples = canViewExamples
    ? {
        ...Object.fromEntries(
          legacyOverviewExamples.flatMap(({ data }) =>
            data ? [[data.id, data]] : []
          )
        ),
        ...sentenceWorkspace.resources
      }
    : undefined;
  const existingExamples = Object.values(sentenceWorkspace.resources).filter(
    (s) => {
      const v = s.draft.variants.find((row) => row.locale === target);
      return (
        referencedSentenceIds.has(s.id) &&
        s.reference_count <= 1 &&
        v?.content.text.trim() &&
        v.content.text.length <= 500 &&
        !v.translations.some(
          (t) => t.locale === medium && t.content.text.trim()
        ) &&
        (s.revision === 0
          ? canCreateSentence
          : canAdminResourceAction(profile, "sentences", "edit", s.owner_id))
      );
    }
  );
  const readOnlyReason = archived
    ? t("next_editor_archived")
    : !canEdit
      ? t("next_editor_read_only")
      : saved.owner_id !== profile?.id && !editOthers
        ? t("next_editor_read_only_owner")
        : undefined;
  const disabled = busy || !writable || !!currentLocalSnapshot;
  // 旧词义、语法结构本身也会生成词性标签，不能覆盖其编辑入口。
  const addingFirstPos =
    formEditorAvailable &&
    !disabled &&
    !draft.form_editor?.pos.length &&
    (step === "forms" ||
      (!draft.meanings.length && !draft.grammar_structures?.length)) &&
    grammarCatalog.isSuccess &&
    grammarCatalog.data.items.some((item) => item.kind === saved.kind);
  const dirty =
    pairChanges.length > 0 ||
    JSON.stringify(draft) !== JSON.stringify(editorBaseline) ||
    (sentenceDraftsAvailable && sentenceWorkspace.dirty);
  const getEntryTask =
    assistantTasksAvailable && writable && canAccessSentence && profile?.id
      ? requests.getEntryTask
      : undefined;
  const assistantTaskKey = [
    "admin-lexicon-next",
    "assistant-task",
    profile?.id,
    saved.id
  ] as const;
  const taskQuery = useQuery({
    queryKey: assistantTaskKey,
    queryFn: getEntryTask
      ? ({ signal }) => getEntryTask(saved.id, signal)
      : skipToken,
    staleTime: 0,
    refetchInterval: (query) =>
      query.state.status !== "error" &&
      isEntryAssistantActive(query.state.data?.task)
        ? 2000
        : false,
    retry: false
  });
  const assistantTask = getEntryTask ? (taskQuery.data?.task ?? null) : null;
  const taskChangesDraft =
    assistantTask &&
    (assistantTask.stage === "audio" ||
      assistantTask.stage === "publication_check" ||
      !isEntryAssistantActive(assistantTask));
  const assistantDraft = useQuery({
    queryKey: [
      "admin-lexicon-next",
      "assistant-draft",
      profile?.id,
      saved.id,
      assistantTask?.task_id,
      assistantTask?.base_revision,
      assistantTask?.status,
      assistantTask?.stage,
      assistantTask?.audio_ready,
      assistantTask?.audio_total
    ],
    queryFn: async () => {
      const entry = await requests.get(saved.id);
      if (entry.id !== saved.id || entry.medium_locale !== medium)
        throw new Error(t("entry_ai_task_sync_error"));
      return entry;
    },
    enabled:
      !!taskChangesDraft && !taskQuery.isError && localSnapshotChecked && !busy,
    gcTime: 0,
    retry: false,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
  });
  const appliedAssistantDraft = useRef<NextEntry>(undefined);
  const applyAssistantDraft = useEffectEvent((next: NextEntry) => {
    if (
      lock.current ||
      contentLeaveGuard.current ||
      appliedAssistantDraft.current === next ||
      next.revision < saved.revision
    )
      return;
    appliedAssistantDraft.current = next;
    const oldSentences = new Map(
      saved.sentence_resources?.map((row) => [row.id, row.revision])
    );
    const newSentences = next.sentence_resources ?? [];
    const changed =
      next.revision !== saved.revision ||
      newSentences.length !== oldSentences.size ||
      newSentences.some((row) => oldSentences.get(row.id) !== row.revision);
    if (changed) {
      if (dirty || currentLocalSnapshot || conflict) {
        if (dirty && !currentLocalSnapshot) writeLocalDraft();
        setConflictBaseRevision((current) => current ?? saved.revision);
        setError(t("entry_ai_task_updated_draft"));
      } else {
        setSaved(next);
        replaceDraft(next.draft);
        sentenceWorkspace.reset();
        queryClient.setQueryData(
          ["admin-lexicon-next", "entry", next.id],
          next
        );
      }
    }
    void Promise.all([
      ...[
        "list",
        "stats",
        "sentence-list",
        "sentence",
        "sentence-referencing-entries"
      ].map((key) =>
        queryClient.invalidateQueries({ queryKey: ["admin-lexicon-next", key] })
      ),
      queryClient.invalidateQueries({
        queryKey: ["admin-lexicon-next", "publication", next.id]
      })
    ]);
  });
  useEffect(() => {
    if (
      assistantDraft.data &&
      taskChangesDraft &&
      !busy &&
      !formContentOpen &&
      localSnapshotChecked
    )
      applyAssistantDraft(assistantDraft.data);
  }, [
    assistantDraft.data,
    busy,
    formContentOpen,
    localSnapshotChecked,
    taskChangesDraft
  ]);
  useEffect(() => {
    let active = true;
    restoredLocalSnapshot.current = undefined;
    setLocalSnapshot(undefined);
    setLocalSnapshotKey(undefined);
    setLocalSnapshotLoadedKey(undefined);
    setLocalSnapshotChecked(false);
    if (!localDraftKey) return;
    void readNextLocalDraft(localDraftKey)
      .then((snapshot) => {
        if (
          active &&
          snapshot?.draft_schema_version === NEXT_DRAFT_SCHEMA_VERSION &&
          !(
            snapshot.writer_id === localWriterId &&
            snapshot.updated_at === transferredSnapshot.current
          )
        ) {
          setLocalSnapshot(snapshot);
          setLocalSnapshotKey(localKeyIdentity);
        }
        if (active) {
          setLocalSnapshotLoadedKey(localKeyIdentity);
          setLocalSnapshotChecked(true);
        }
      })
      .catch(() => {
        if (active) setLocalSnapshotChecked(true);
      });
    return () => {
      active = false;
    };
  }, [localDraftKey, localKeyIdentity, localWriterId]);
  function makeSnapshot(key: NextLocalDraftKey) {
    return {
      ...key,
      snapshot_version: 1,
      writer_id: localWriterId,
      base_revision: conflictBaseRevision ?? saved.revision,
      draft_schema_version: NEXT_DRAFT_SCHEMA_VERSION,
      draft: draftRef.current,
      edited_pairs: editedPairs,
      sentence_resources: Object.values(sentenceWorkspace.resources),
      updated_at: new Date().toISOString()
    } satisfies NextLocalDraftSnapshot;
  }
  const writeLocalDraft = useEffectEvent(() => {
    if (!localDraftKey || localSnapshotLoadedKey !== localKeyIdentity) return;
    void writeNextLocalDraft(localDraftKey, makeSnapshot(localDraftKey)).catch(
      () => undefined
    );
  });
  useEffect(() => {
    if (
      !localDraftKey ||
      !localSnapshotChecked ||
      localSnapshotLoadedKey !== localKeyIdentity ||
      !dirty ||
      discarding ||
      currentLocalSnapshot
    )
      return;
    const timer = window.setTimeout(() => writeLocalDraft(), 500);
    localWriteTimer.current = timer;
    return () => window.clearTimeout(timer);
  }, [
    dirty,
    draft,
    discarding,
    localWriterId,
    conflictBaseRevision,
    editedPairs,
    localDraftKey,
    localSnapshotChecked,
    localSnapshotLoadedKey,
    localKeyIdentity,
    currentLocalSnapshot,
    saved.revision,
    sentenceWorkspace.resources
  ]);
  function replaceDraft(next: NextDraft) {
    setDraft(next);
    if (next.form_editor) {
      const positions = next.form_editor.pos;
      setSelectedPos((current) =>
        positions.some((pos) => pos.pos === current)
          ? current
          : positions[0]?.pos
      );
    }
  }
  function restoreLocalSnapshot(snapshot: NextLocalDraftSnapshot) {
    pendingSource.current = undefined;
    restoredLocalSnapshot.current = snapshot;
    replaceDraft(
      repairReadingSpellingDraft(withoutRetiredContrasts(snapshot.draft))
    );
    setEditedPairs(snapshot.edited_pairs);
    let skippedStaleSentence = false;
    for (const resource of snapshot.sentence_resources) {
      const base = sentenceWorkspace.base.find(
        (item) => item.id === resource.id
      );
      // The snapshot includes untouched sentences, so its contents cannot be
      // reapplied to a newer revision as if they were deliberate edits.
      if (base && base.revision !== resource.revision) {
        skippedStaleSentence = true;
        continue;
      }
      if (base || resource.revision === 0) {
        for (const variant of resource.draft.variants)
          sentenceWorkspace.update(base ?? resource, variant);
      } else {
        sentenceWorkspace.importResource(resource);
      }
    }
    setStaleSentenceRestoreNotice(skippedStaleSentence);
    setLocalSnapshot(undefined);
    setLocalSnapshotKey(undefined);
    if (snapshot.base_revision !== saved.revision) {
      setConflictBaseRevision(snapshot.base_revision);
      setError(
        t("next_editor_restore_conflict", {
          base: snapshot.base_revision,
          current: saved.revision
        })
      );
    } else {
      // 新稿不继承上一份旧草稿的冲突，但仍保留当前保存基线已知的服务端冲突。
      setConflictBaseRevision((current) =>
        current === saved.revision ? current : undefined
      );
      setError(undefined);
    }
  }
  async function discardLocalSnapshot() {
    const source = pendingSource.current;
    if (source && source.target_locale !== target && currentLocalSnapshot) {
      setDiscarding(true);
      try {
        await switchLocalDraftTarget(
          source,
          target,
          makeSnapshot(source),
          undefined,
          currentLocalSnapshot
        );
        pendingSource.current = undefined;
      } catch {
        message.error(t("next_editor_clear_failed"));
        return;
      } finally {
        setDiscarding(false);
      }
    } else if (localDraftKey) {
      void clearNextLocalDraft(localDraftKey).catch(() => undefined);
    }
    setLocalSnapshot(undefined);
    setLocalSnapshotKey(undefined);
  }
  useEffect(() => {
    if (!dirty && !conflict) setError(undefined);
  }, [dirty, conflict]);
  useEffect(() => {
    if (
      !localDraftKey ||
      !localSnapshotChecked ||
      localSnapshotLoadedKey !== localKeyIdentity ||
      dirty ||
      conflict ||
      currentLocalSnapshot
    )
      return;
    void clearNextLocalDraft(localDraftKey).catch(() => undefined);
  }, [
    conflict,
    currentLocalSnapshot,
    dirty,
    localDraftKey,
    localSnapshotChecked,
    localSnapshotLoadedKey,
    localKeyIdentity
  ]);
  useEffect(() => {
    setLocked(busy || formContentOpen);
    return () => setLocked(false);
  }, [busy, formContentOpen, setLocked]);
  const unsaved = dirty;
  const leaveState = useRef({
    busy,
    formContentBlocksNavigation,
    dirty: unsaved,
    target,
    medium: selectedMedium
  });
  useLayoutEffect(() => {
    leaveState.current = {
      busy,
      formContentBlocksNavigation,
      dirty: unsaved,
      target,
      medium: selectedMedium
    };
  }, [busy, formContentBlocksNavigation, unsaved, selectedMedium, target]);
  const blocker = useBlocker(({ currentLocation, nextLocation }) => {
    const current = leaveState.current;
    const nextSearch = new URLSearchParams(nextLocation.search);
    const requestedTarget = nextSearch.get("target_locale");
    const nextTarget = language.target_locales.includes(requestedTarget ?? "")
      ? requestedTarget
      : undefined;
    const requestedMedium = nextSearch.get("medium_locale");
    const nextMedium = language.medium_locales.includes(requestedMedium ?? "")
      ? requestedMedium
      : undefined;
    return (
      current.busy ||
      current.formContentBlocksNavigation ||
      (current.dirty &&
        (currentLocation.pathname !== nextLocation.pathname ||
          nextTarget !== current.target ||
          nextMedium !== current.medium))
    );
  });
  useEffect(() => {
    if (blocker.state === "unblocked") setDiscarding(false);
    if (
      blocker.state === "blocked" &&
      !unsaved &&
      !busy &&
      !formContentBlocksNavigation
    ) {
      blocker.proceed();
    }
  }, [blocker, busy, unsaved, formContentBlocksNavigation]);
  const blockedSearch =
    blocker.state === "blocked"
      ? new URLSearchParams(blocker.location.search)
      : undefined;
  const nextTarget = blockedSearch?.get("target_locale");
  const switchTarget =
    blocker.state === "blocked" &&
    blocker.location.pathname === routeLocation.pathname &&
    blockedSearch?.get("medium_locale") === selectedMedium &&
    nextTarget &&
    nextTarget !== target &&
    language.target_locales.includes(nextTarget)
      ? nextTarget
      : undefined;
  async function confirmNavigation() {
    if (blocker.state !== "blocked" || busy || discarding) return;
    if (
      contentLeaveGuard.current &&
      !(await contentLeaveGuard.current(!switchTarget))
    )
      return;
    if (
      dirty &&
      !currentLocalSnapshot &&
      localDraftKey &&
      localSnapshotLoadedKey === localKeyIdentity
    ) {
      window.clearTimeout(localWriteTimer.current);
      setDiscarding(true);
      try {
        if (switchTarget) {
          const snapshot = makeSnapshot(localDraftKey);
          const moved = await switchLocalDraftTarget(
            localDraftKey,
            switchTarget,
            snapshot,
            restoredLocalSnapshot.current
          );
          pendingSource.current = moved ? undefined : localDraftKey;
          transferredSnapshot.current = moved ? snapshot.updated_at : undefined;
        } else
          await discardEditedLocalDraft(
            localDraftKey,
            localWriterId,
            restoredLocalSnapshot.current
          );
      } catch {
        setDiscarding(false);
        message.error(
          t(
            switchTarget
              ? "next_editor_switch_failed"
              : "next_editor_clear_failed"
          )
        );
        return;
      }
    }
    blocker.proceed();
  }
  useReloadProtection(
    "lexicon-entry",
    busy ? "saving" : unsaved ? "dirty" : "clean"
  );
  async function run(
    operation: () => Promise<void>,
    options: { preserveDraft?: boolean } = {}
  ) {
    if (lock.current) return false;
    lock.current = true;
    setBusy(true);
    setError(undefined);
    setFormIssues([]);
    try {
      await operation();
      setPeerConflict(false);
      return true;
    } catch (error) {
      if (error instanceof HttpError) setFormIssues(error.field_issues);
      if (error instanceof DraftSaveConnectionError) {
        setError(error);
      } else if (
        error instanceof HttpError &&
        error.status === 409 &&
        error.code === "entry_archived"
      ) {
        queryClient.setQueryData<NextWorkspaceEntry | EntryState>(
          ["admin-lexicon-next", "workspace-entry", saved.id],
          (current) => (current ? { ...current, status: "archived" } : current)
        );
        setConflictBaseRevision(undefined);
        setError(t("next_editor_archived_error"));
        await Promise.all(
          ["list", "stats"].map((key) =>
            queryClient.invalidateQueries({
              queryKey: ["admin-lexicon-next", key]
            })
          )
        );
      } else if (
        error instanceof HttpError &&
        error.status === 409 &&
        error.problem?.field === "dialect_changes"
      ) {
        setPeerConflict(true);
        setError(t("next_editor_pair_conflict"));
      } else if (
        options.preserveDraft &&
        error instanceof HttpError &&
        error.status === 409 &&
        error.code === "revision_conflict" &&
        (error.meta?.code === "speech_recommendation_changed" ||
          (error.problem && error.problem.field == null && !error.meta))
      ) {
        // Older servers share a fieldless conflict between audio and other save checks.
        const recovery =
          error.meta?.code === "speech_recommendation_changed"
            ? t("next_editor_voice_conflict")
            : error.message;
        setPeerConflict(false);
        setError(t("next_editor_kept_error", { detail: recovery }));
      } else if (error instanceof HttpError && error.status === 409) {
        setConflictBaseRevision((current) => current ?? saved.revision);
        setError(t("next_editor_server_conflict"));
      } else if (error instanceof HttpError && error.status === 403) {
        setError(t("next_editor_forbidden"));
      } else {
        setError(failure(error, t, options.preserveDraft));
      }
      return false;
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function save(options?: VoiceSaveOptions, withSentenceAudio = false) {
    if (
      !writable ||
      conflict ||
      currentLocalSnapshot ||
      (withSentenceAudio &&
        (!sentenceDraftsAvailable ||
          dirty ||
          formContentOpen ||
          sentenceWorkspace.audioQueue.length === 0)) ||
      (contentLeaveGuard.current &&
        !options?.allowContentSave &&
        !options?.skipAudioTasks)
    )
      return false;
    return run(
      async () => {
        // 只补例句配音时沿用服务器原稿，避免持久化编辑器补出的空模板。
        const source = withSentenceAudio
          ? saved.draft
          : withoutEditorTemplates(
              draftRef.current,
              editorBaseline,
              saved.draft
            );
        const original = repairReadingSpellingDraft(source);
        if (original !== source) {
          flushSync(() => setDraft(original));
        }
        const validation =
          draftProblem(original, equivalentMetadataAvailable, t) ||
          (sentenceDraftsAvailable && sentenceWorkspace.validate());
        if (validation) {
          requestAnimationFrame(() =>
            document
              .querySelector<HTMLElement>(
                '.next-sentence-inline-card [aria-invalid="true"]'
              )
              ?.focus()
          );
          throw new Error(validation);
        }
        const current = withoutRetiredContrasts(original);
        const sanitized = sanitizeNextDraft(current);
        const normalized = normalizeGrammarVariants(sanitized.draft);
        const payload = grammarDraftForSave(
          normalized,
          grammarMultiSubPos,
          t,
          saved.draft.grammar_structures
        );
        if (sanitized.repaired) {
          draftRef.current = normalized;
          setDraft(normalized);
          setRichTextRepairNotice(true);
        } else if (normalized !== sanitized.draft || current !== original) {
          draftRef.current = normalized;
          setDraft(normalized);
        }
        const problem = draftProblem(
          normalized,
          equivalentMetadataAvailable,
          t
        );
        if (problem) throw new Error(problem);
        const { changes, incomplete } = withSentenceAudio
          ? await sentenceWorkspace.generateAudio()
          : {
              changes: sentenceDraftsAvailable ? sentenceWorkspace.changes : [],
              incomplete: false
            };
        if (withSentenceAudio && !changes.length) {
          sentenceWorkspace.reset();
          void message.warning(t("next_editor_audio_pending"));
          return;
        }
        let deferredVoice = false;
        const persist = (draft: NextDraft, sentenceChanges: typeof changes) =>
          requests.save(saved.id, {
            expected_revision: saved.revision,
            ...(pairChanges.length ? { dialect_changes: pairChanges } : {}),
            draft,
            ...(sentenceChanges.length
              ? { sentence_changes: sentenceChanges }
              : {})
          });
        const result = await persist(payload, changes)
          .catch((error: unknown) => {
            if (withSentenceAudio || !isUnavailableDraftVoice(error))
              throw error;
            const textDraft = deferUnboundEntryDraftVoices(
              saved.draft,
              payload
            );
            const textChanges = changes.map((change) => {
              const previous = saved.sentence_resources
                ?.find((source) => source.id === change.id)
                ?.draft.variants.find(
                  (variant) => variant.locale === change.target_locale
                );
              const variant = deferUnboundDraftVoice(previous, change.variant);
              return variant === change.variant
                ? change
                : { ...change, variant };
            });
            if (
              textDraft === payload &&
              textChanges.every((change, i) => change === changes[i])
            )
              throw error;
            deferredVoice = true;
            return persist(textDraft, textChanges);
          })
          .catch((error: unknown) => {
            if (
              error instanceof RequestTimeoutError ||
              isFetchConnectionError(error)
            )
              throw new DraftSaveConnectionError(error);
            throw error;
          });
        setEditedPairs({});
        savedImport.current = { source, revision: result.revision };
        setSaved(result);
        setDraft(result.draft);
        sentenceWorkspace.reset();
        setConflictBaseRevision(undefined);
        setComparison(undefined);
        if (localDraftKey)
          void clearNextLocalDraft(localDraftKey).catch(() => undefined);
        if (publishingAvailable)
          await publication.refetch().catch(() => undefined);
        void Promise.all(
          [
            "list",
            "stats",
            "creators",
            "updaters",
            "sentence-list",
            "sentence",
            "sentence-referencing-entries"
          ].map((key) =>
            queryClient.invalidateQueries({
              queryKey: ["admin-lexicon-next", key]
            })
          )
        );
        if (getEntryTask)
          void queryClient.invalidateQueries({ queryKey: assistantTaskKey });
        if (deferredVoice) void message.warning(t("next_editor_text_saved"));
        else if (incomplete)
          void message.warning(t("next_editor_partial_audio_saved"));
        else if (withSentenceAudio)
          void message.success(t("next_editor_audio_saved"));
        else void message.success(t("next_editor_saved"));
      },
      { preserveDraft: true }
    );
  }
  const saveDraft = () => void save();
  const retryEntryTask =
    !starter &&
    assistantTasksAvailable &&
    assistantTask &&
    canRetryEntryAssistantTask(assistantTask, saved.revision) &&
    retryDeniedTask !== assistantTask.task_id &&
    canAdminResourceAction(profile, "words", "publish", saved.owner_id)
      ? requests.retryEntryTask
      : undefined;
  const assistantRetryDisabled =
    busy ||
    dirty ||
    conflict ||
    peerConflict ||
    formContentOpen ||
    !localSnapshotChecked ||
    !!currentLocalSnapshot ||
    !taskQuery.isSuccess ||
    assistantDraft.isFetching ||
    assistantDraft.isError ||
    (assistantTask != null && assistantTask.base_revision > saved.revision);

  async function retryAssistantTask() {
    if (
      !retryEntryTask ||
      !assistantTask ||
      assistantRetryDisabled ||
      lock.current
    )
      return;
    const actor = useAuthStore.getState().profile;
    if (
      !actor ||
      actor.id !== profile?.id ||
      !hasAdminPermission(actor, "sentences.access") ||
      !canAdminResourceAction(actor, "words", "edit", saved.owner_id) ||
      !canAdminResourceAction(actor, "words", "publish", saved.owner_id)
    )
      return;
    const id = assistantTask.task_id;
    const key = snapshotKey(actor.id, `lexicon-assistant-retry:${id}`);
    setAssistantError(undefined);
    setRetryingAssistant(true);
    const retry = async () => {
      try {
        const latest = await taskQuery.refetch({ throwOnError: true });
        const task = latest.data?.task;
        if (
          !task ||
          task.task_id !== id ||
          !canRetryEntryAssistantTask(task, saved.revision)
        )
          return;
        const refreshed = await assistantDraft.refetch({ throwOnError: true });
        const current = refreshed.data;
        if (!current) return;
        if (current.revision !== saved.revision) {
          setAssistantError(t("entry_ai_task_retry_after_reload"));
          return;
        }
        const profile = useAuthStore.getState().profile;
        if (
          profile?.id !== actor.id ||
          !hasAdminPermission(profile, "sentences.access") ||
          !canAdminResourceAction(profile, "words", "edit", current.owner_id) ||
          !canAdminResourceAction(profile, "words", "publish", current.owner_id)
        )
          return;
        const input = (assistantRetry.current?.key === key
          ? assistantRetry.current.input
          : readPendingAssistantRetry(key)) ?? {
          request_id: newWordNodeId(),
          base_revision: current.revision
        };
        assistantRetry.current = { key, input };
        storePendingAssistantCommand(key, input);
        const queued = await retryEntryTask(saved.id, id, input);
        storePendingAssistantCommand(key);
        assistantRetry.current = undefined;
        await queryClient.cancelQueries({ queryKey: assistantTaskKey });
        queryClient.setQueryData(assistantTaskKey, { task: queued });
        void queryClient.invalidateQueries({ queryKey: assistantTaskKey });
      } catch (error) {
        if (
          error instanceof HttpError &&
          (error.status === 409 || error.status === 403)
        ) {
          storePendingAssistantCommand(key);
          assistantRetry.current = undefined;
          if (error.status === 403) setRetryDeniedTask(id);
          else {
            void taskQuery.refetch();
            void assistantDraft.refetch();
          }
        }
        setAssistantError(failure(error, t));
      }
    };
    try {
      await run(async () => {
        if (navigator.locks) {
          await navigator.locks.request(key, { ifAvailable: true }, (lock) => {
            if (lock) return retry();
            setAssistantError(t("entry_ai_task_retry_busy"));
          });
        } else {
          await retry();
        }
      });
    } finally {
      setRetryingAssistant(false);
    }
  }

  function changeStep(next: WordCreationStep) {
    const nextStep = next;
    setMeaningPreviewOpen(false);
    if (next === "preview") setReviewVersion("draft");
    if (nextStep === "basics") {
      setBasicsDetectionLoading(true);
      setBasicsDetectionError(undefined);
    }
    if (
      nextStep === "forms" &&
      !draft.form_editor?.pos.some((pos) => pos.pos === selectedPos)
    ) {
      setSelectedPos(draft.form_editor?.pos[0]?.pos);
    }
    setStep(nextStep);
    const query = new URLSearchParams(routeLocation.search);
    query.set("step", nextStep);
    navigate(`${routeLocation.pathname}?${query}`, {
      replace: true,
      state: routeLocation.state
    });
  }
  function locateIssue(issue: EntryAssistantIssue) {
    const issueLocation = publicationIssueLocation(
      draft,
      issue,
      target,
      sentenceWorkspace.resources
    );
    const nextStep =
      issueLocation.step === "basics" ? "forms" : issueLocation.step;
    setMeaningPreviewOpen(false);
    setStep(nextStep);
    setSelectedPos(issueLocation.pos);
    setIssueFocus(issueLocation);
    const query = new URLSearchParams(routeLocation.search);
    query.set("step", nextStep);
    if (issueLocation.locale !== target)
      query.set("target_locale", issueLocation.locale);
    navigate(`?${query}`, {
      replace: true,
      state: routeLocation.state
    });
  }
  function locateAssistantIssue(issue: EntryAssistantIssue) {
    if (
      !issue.variant_id ||
      (issue.field !== "assistant_audio_failed" &&
        issue.field !== "audio_assets")
    )
      return {};
    const audioIssue = {
      ...issue,
      node_id: issue.variant_id,
      field: "audio_assets"
    };
    const location = publicationIssueLocation(
      draft,
      audioIssue,
      target,
      sentenceWorkspace.resources,
      undefined,
      t
    );
    const linked =
      issue.sentence_id && sentenceWorkspace.resources[issue.sentence_id];
    return {
      label: location.warning?.label,
      onLocate:
        linked &&
        location.warning?.canLocate &&
        sentenceDraftsAvailable &&
        !dirty &&
        !busy &&
        !formContentOpen &&
        !currentLocalSnapshot
          ? () => locateIssue(audioIssue)
          : undefined
    };
  }
  useEffect(() => {
    if (!issueFocus || step !== issueFocus.step || target !== issueFocus.locale)
      return;
    const controller = new AbortController();
    focusPublicationIssue(issueFocus, controller.signal, () =>
      setIssueFocus(undefined)
    );
    return () => controller.abort();
  }, [issueFocus, step, target]);
  useEffect(() => {
    if (step !== "basics") return;
    const requestId = ++basicsDetectionRequest.current;
    setBasicsDetection(undefined);
    setBasicsDetectionError(undefined);
    setBasicsDetectionLoading(true);
    if (!canCreate) {
      setBasicsDetection(saved.creation_detection);
      setBasicsDetectionError(
        saved.creation_detection
          ? undefined
          : new Error(t("next_editor_dictionary_forbidden"))
      );
      setBasicsDetectionLoading(false);
      return () => {
        basicsDetectionRequest.current += 1;
      };
    }
    void requests
      .detect({
        target_language: language.target_language,
        surface: draft.headword
      })
      .then((result) => {
        if (requestId !== basicsDetectionRequest.current) return;
        setBasicsDetection(result);
      })
      .catch((error: unknown) => {
        if (requestId !== basicsDetectionRequest.current) return;
        setBasicsDetectionError(error);
      })
      .finally(() => {
        if (requestId === basicsDetectionRequest.current)
          setBasicsDetectionLoading(false);
      });
    return () => {
      basicsDetectionRequest.current += 1;
    };
  }, [
    basicsDetectionAttempt,
    draft.headword,
    language.target_language,
    canCreate,
    requests,
    saved.creation_detection,
    step,
    t
  ]);
  const currentPublication = publication.data?.current;
  const publishedVersion =
    viewingSnapshot && currentPublication && "snapshot" in currentPublication
      ? currentPublication
      : undefined;
  const versionControl = (viewingSnapshot || publication.data?.current) && (
    <Segmented<"draft" | "published">
      aria-label={t("review_version")}
      value={reviewVersion}
      disabled={busy}
      onChange={setReviewVersion}
      options={[
        {
          value: "draft",
          label: (
            <>
              {t("review_current")}{" "}
              <span aria-hidden="true">v{saved.revision}</span>
            </>
          )
        },
        {
          value: "published",
          label: (
            <>
              <span className="sr-only">{t("review_published")}</span>
              <span aria-hidden="true">{t("panel_published")}</span>
              {currentPublication && (
                <span aria-hidden="true"> v{currentPublication.revision}</span>
              )}
            </>
          )
        }
      ]}
    />
  );
  const reviewDraft =
    publishedVersion?.snapshot.draft ??
    (step === "preview"
      ? withoutEditorTemplates(draft, editorBaseline, saved.draft)
      : draft);
  // Published synthesis belongs to the frozen forms, never to the mutable draft.
  // The compact read has only a receipt. Resolve that exact publication only
  // for an unmodified Step 4 with form audio, and discard late or stale replies.
  const sameRevision =
    step === "preview" &&
    !viewingSnapshot &&
    !dirty &&
    !publication.error &&
    !!draft.form_editor?.contents.length &&
    publication.data?.status === "published" &&
    publication.data.entry_id === saved.id &&
    publication.data.has_unpublished_changes === false &&
    currentPublication?.revision === saved.revision;
  const fullReceipt =
    currentPublication && "snapshot" in currentPublication
      ? currentPublication
      : undefined;
  const needsFrozenAudio = sameRevision && !fullReceipt;
  const frozenAudio = useQuery({
    queryKey: [
      "admin-lexicon-next",
      "published-form-audio",
      saved.id,
      profile?.id,
      canAccessSentence,
      currentPublication?.id,
      publication.data?.lifecycle_revision
    ],
    enabled: needsFrozenAudio,
    queryFn: async () => {
      const result = await requests.publication(saved.id);
      if (
        result.entry_id !== saved.id ||
        result.status !== "published" ||
        result.has_unpublished_changes ||
        !result.current ||
        result.current.id !== currentPublication?.id ||
        result.current.revision !== saved.revision ||
        result.lifecycle_revision !== publication.data?.lifecycle_revision
      ) {
        throw new HttpError(409, t("review_publication_changed"));
      }
      return result.current.snapshot.draft.form_editor ?? null;
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false
  });
  async function retryFrozenAudio() {
    // Refresh the receipt before retrying. A new publication may share the draft revision.
    const fresh = await publication.refetch();
    if (
      !fresh.error &&
      fresh.data?.current?.id === currentPublication?.id &&
      fresh.data?.lifecycle_revision === publication.data?.lifecycle_revision &&
      fresh.data?.status === "published" &&
      !fresh.data.has_unpublished_changes
    )
      return frozenAudio.refetch();
    return fresh;
  }
  const playbackForms =
    sameRevision && !frozenAudio.isError
      ? (fullReceipt?.snapshot.draft.form_editor ??
        frozenAudio.data ??
        undefined)
      : undefined;
  const reviewSnapshot = step === "preview" && viewingSnapshot;
  const snapshotExamples =
    publishedVersion && canAccessSentence
      ? Object.fromEntries(
          publishedVersion.snapshot.sentence_resources.map((row) => [
            row.id,
            row
          ])
        )
      : undefined;
  const reviewDialects = publishedVersion
    ? publication.data && "dialect_meanings" in publication.data
      ? publication.data.dialect_meanings
      : undefined
    : dialectMeanings;
  const grammarCatalogStatus =
    grammarAvailable && !grammarCatalog.data
      ? grammarCatalog.isError
        ? "error"
        : "loading"
      : undefined;
  const retryGrammarCatalog = () => void grammarCatalog.refetch();
  const saveAction = (
    <Button
      type={dirty || !publishingAvailable ? "primary" : "default"}
      icon={<Save aria-hidden="true" />}
      loading={saving}
      disabled={busy || !writable || !dirty || conflict || formContentOpen}
      onClick={saveDraft}
    >
      {t("next_editor_save_full")}
    </Button>
  );
  const assistantDraftState =
    !assistantDraft.isError &&
    !taskQuery.isError &&
    (assistantDraft.isFetching || taskQuery.isFetching)
      ? "loading"
      : !dirty &&
          !conflict &&
          !currentLocalSnapshot &&
          taskQuery.isSuccess &&
          assistantTask?.base_revision === saved.revision &&
          assistantDraft.data?.revision === saved.revision
        ? "current"
        : "outdated";
  const canPublishSentences =
    !sentenceReviewAvailable ||
    (saved.sentence_resources ?? []).every((sentence) =>
      canAdminResourceAction(profile, "sentences", "publish", sentence.owner_id)
    );
  useEffect(() => {
    if (
      assistantTask?.status !== "ready" ||
      assistantTask.task_id !== followReviewedTask.current ||
      assistantDraftState !== "current" ||
      step !== "preview"
    )
      return;
    followReviewedTask.current = undefined;
    setAssistantPreviewRequest((value) => value + 1);
  }, [assistantTask, assistantDraftState, step]);
  const readerDetection =
    step === "basics" &&
    !basicsDetectionLoading &&
    !basicsDetectionError &&
    basicsDetection &&
    basicsDetection.matches.length > 1
      ? basicsDetection
      : undefined;
  const [meaningPreviewOpen, setMeaningPreviewOpen] = useState(false);
  const draftPreview =
    step === "basics" || step === "meanings" ? (
      <Preview
        catalog={grammarCatalog.data}
        grammarCatalogStatus={grammarCatalogStatus}
        retryGrammarCatalog={retryGrammarCatalog}
        requests={requests}
        sentenceDetailsAvailable={sentenceDetailsAvailable}
        onEditSentenceLevel={
          sentenceDraftsAvailable && !disabled && !formContentOpen
            ? (meaningId, variantId) =>
                locateIssue({
                  node_id: variantId,
                  meaning_id: meaningId,
                  field: "sentence_level",
                  message: ""
                })
            : undefined
        }
        sentenceResources={
          sentenceDraftsAvailable
            ? sentenceWorkspace.previewResources
            : undefined
        }
        dialectMeanings={dialectMeanings}
        dialectDraft={draft}
        view={previewDraft(draft, target, medium, grammarCatalog.data, {
          sharedDefinitions: definitionDetailsAvailable
        })}
      />
    ) : null;
  const entryStatus = archived
    ? "archived"
    : (publication.data?.status ?? workspaceStatus);
  const reviewContent = (feedback?: ReviewFeedback) =>
    step !== "preview" ? null : viewingSnapshot && !publishedVersion ? (
      <Card
        title={<h2>{t("review_published")}</h2>}
        extra={versionControl}
        loading={publishingAvailable && publication.isPending}
      >
        {!publication.error && (
          <Empty description={t("review_no_publication")} />
        )}
      </Card>
    ) : (
      <ReviewWorkspace
        key={(publishedVersion?.id ?? "draft") + ":" + target}
        feedback={feedback}
        initialChoice={reviewChoice}
        onChoose={chooseReviewMeaning}
        revision={publishedVersion?.revision ?? saved.revision}
        status={entryStatus}
        dirty={!publishedVersion && dirty}
        unpublished={!!publication.data?.has_unpublished_changes}
        spellingChanged={
          !publishedVersion && draft.headword !== saved.draft.headword
        }
        onEditForms={
          !publishedVersion &&
          !disabled &&
          !formContentOpen &&
          formEditorAvailable
            ? (pos) => {
                changeStep("forms");
                setSelectedPos(pos);
              }
            : undefined
        }
        catalog={grammarCatalog.data}
        grammarCatalogStatus={grammarCatalogStatus}
        retryGrammarCatalog={retryGrammarCatalog}
        heading={t(publishedVersion ? "review_published" : "review_draft")}
        versionControl={versionControl}
        onHeadword={
          publishedVersion
            ? undefined
            : (headword) => setDraft({ ...draft, headword })
        }
        disabled={disabled}
        published={!!publishedVersion}
        formQuestionsAvailable={formQuestionsAvailable}
        focusMeaning={
          publishedVersion && step === "preview" ? publishedMeaning : undefined
        }
        onEditMeaning={
          !publishedVersion && !disabled && !formContentOpen
            ? (id) =>
                locateIssue({
                  node_id: id,
                  field: draft.meanings.find((meaning) => meaning.id === id)
                    ?.part_of_speech
                    ? "definitions"
                    : "part_of_speech",
                  message: ""
                })
            : undefined
        }
        onEditSentenceLevel={
          sentenceDraftsAvailable &&
          !publishedVersion &&
          !disabled &&
          !formContentOpen
            ? (meaningId, variantId) =>
                locateIssue({
                  node_id: variantId,
                  meaning_id: meaningId,
                  field: "sentence_level",
                  message: ""
                })
            : undefined
        }
        requests={requests}
        sentenceDetailsAvailable={sentenceDetailsAvailable}
        relationTargets={publishedVersion?.snapshot.relation_targets}
        publishedSentenceTexts={publishedVersion?.sentence_texts}
        sentenceResources={
          publishedVersion
            ? (snapshotExamples ?? {})
            : sentenceDraftsAvailable
              ? sentenceWorkspace.previewResources
              : undefined
        }
        dialectMeanings={reviewDialects}
        dialectDraft={reviewDraft}
        playbackForms={playbackForms}
        canReadSentences={canAccessSentence}
        targetLocale={target}
        mediumLocale={medium}
        sharedDefinitions={definitionDetailsAvailable && !publishedVersion}
      />
    );
  const editor = (
    <EntryLayout
      entryKind={saved.kind}
      headerAction={
        writable && !(step === "preview" && viewingSnapshot) ? (
          <EntryAssistantButton basics />
        ) : undefined
      }
      language={language.target_language}
      target={target}
      medium={medium}
      catalog={grammarCatalog.data}
      dialectUsageFor={
        reviewSnapshot
          ? (id) =>
              reviewDialects?.find((d) => d.meaning_id === id)?.usage ??
              "general"
          : dialectUsageFor
      }
      sentenceResources={reviewSnapshot ? snapshotExamples : overviewExamples}
      examplesLoading={
        !reviewSnapshot &&
        legacyOverviewExamples.some((query) => query.isPending)
      }
      onOverviewOpen={() => setOverviewOpened(true)}
      publicationStatus={entryStatus}
      showFormsHeading={!formEditorAvailable}
      draft={
        reviewSnapshot
          ? publishedVersion?.snapshot.draft
          : step === "preview"
            ? reviewDraft
            : draft
      }
      languageSearch={languageSearch}
      step={step}
      onStepChange={
        busy
          ? undefined
          : (next) => {
              void (async () => {
                if (
                  contentLeaveGuard.current &&
                  !(await contentLeaveGuard.current())
                )
                  return;
                changeStep(next);
              })();
            }
      }
    >
      <div
        data-testid="lexicon-next-editor"
        data-step={step}
        className={`lexicon-next lexicon-next-editor${step === "forms" ? " lexicon-next-forms" : step === "meanings" ? " lexicon-meaning-editor" : ""}`}
      >
        {!writable && readOnlyReason && (
          <Alert type="info" title={readOnlyReason} />
        )}
        {entryMedium !== selectedMedium && (
          <Alert
            type="info"
            title={t("next_editor_entry_medium", {
              locale: lexiconLocaleLabel(entryMedium, t)
            })}
          />
        )}
        {getEntryTask && (
          <EntryAssistantTaskPanel
            task={assistantTask}
            loading={taskQuery.isPending}
            refreshing={taskQuery.isFetching}
            error={taskQuery.error ? failure(taskQuery.error, t) : undefined}
            draftState={assistantDraftState}
            onRefresh={() => void taskQuery.refetch()}
            onRetry={
              retryEntryTask ? () => void retryAssistantTask() : undefined
            }
            retrying={retryingAssistant}
            retryDisabled={assistantRetryDisabled}
            onPreview={
              !busy &&
              !formContentOpen &&
              (assistantTask?.status === "needs_review" ||
                (assistantTask?.status === "ready" &&
                  assistantDraftState === "current"))
                ? () => {
                    setAssistantPreviewRequest((value) => value + 1);
                    changeStep("preview");
                  }
                : undefined
            }
            locateIssue={locateAssistantIssue}
          />
        )}
        {taskChangesDraft && assistantDraft.error && (
          <Alert
            type="error"
            showIcon
            title={t("entry_ai_task_sync_error")}
            description={failure(assistantDraft.error, t)}
            action={
              <Button
                disabled={busy}
                loading={assistantDraft.isFetching}
                onClick={() => void assistantDraft.refetch()}
              >
                {t("entry_ai_task_sync_retry")}
              </Button>
            }
          />
        )}
        {assistantError && (
          <Alert type="error" showIcon title={assistantError} />
        )}
        {(error || conflict) && (
          <Alert
            className="lexicon-save-feedback"
            type="error"
            showIcon
            title={error ?? t("next_editor_server_conflict")}
            action={
              peerConflict && !conflict ? (
                <Button
                  disabled={busy || formContentOpen}
                  onClick={() =>
                    void run(async () => {
                      const current = await requests.get(saved.id);
                      if (current.revision !== saved.revision) {
                        setConflictBaseRevision(saved.revision);
                        return;
                      }
                      // Reload pair metadata without changing the baseline used
                      // to identify locally edited sentence variants.
                      setSaved((previous) => ({
                        ...previous,
                        dialect_meanings: current.dialect_meanings
                      }));
                      setEditedPairs({});
                      await queryClient.invalidateQueries({
                        queryKey: ["admin-lexicon-next", "pair-candidate"]
                      });
                    })
                  }
                >
                  {t("next_editor_reload_pairs")}
                </Button>
              ) : conflict ? (
                <Button
                  disabled={busy || formContentOpen}
                  onClick={() => void compareDrafts()}
                >
                  {t("next_editor_compare_server")}
                </Button>
              ) : (
                saveConnectionError &&
                !formContentOpen && (
                  <Button
                    disabled={disabled}
                    loading={saving}
                    onClick={saveDraft}
                  >
                    {t("retry_draft_save")}
                  </Button>
                )
              )
            }
          />
        )}
        {writable &&
          !viewingSnapshot &&
          canAccessSentence &&
          sentenceDraftsAvailable &&
          sentenceWorkspace.hasPendingAudio && (
            <Alert
              type="warning"
              title={t("next_editor_example_audio_needed")}
              action={
                sentenceWorkspace.audioQueue.length > 0 && (
                  <Button
                    disabled={disabled || dirty || conflict || formContentOpen}
                    onClick={() => void save(undefined, true)}
                  >
                    {t("next_editor_generate_example_audio")}
                  </Button>
                )
              }
              description={
                sentenceWorkspace.audioQueue.length > 0
                  ? t("next_editor_audio_quota")
                  : undefined
              }
            />
          )}
        {richTextRepairNotice && (
          <Alert
            type="warning"
            showIcon
            closable
            onClose={() => setRichTextRepairNotice(false)}
            title={t("next_editor_repair_notice")}
          />
        )}
        {staleSentenceRestoreNotice && (
          <Alert
            type="warning"
            showIcon
            closable
            onClose={() => setStaleSentenceRestoreNotice(false)}
            title={t("next_editor_stale_examples")}
            description={t("next_editor_stale_examples_help")}
          />
        )}
        {currentLocalSnapshot && (
          <Alert
            type="warning"
            showIcon
            title={
              currentLocalSnapshot.base_revision === saved.revision
                ? t("next_editor_local_found")
                : t("next_editor_local_found_revision", {
                    revision: currentLocalSnapshot.base_revision
                  })
            }
            description={t("next_editor_local_help")}
            action={
              <Space>
                <Button
                  onClick={() => restoreLocalSnapshot(currentLocalSnapshot)}
                  disabled={busy || discarding || formContentOpen}
                >
                  {t("next_editor_restore_local")}
                </Button>
                <Button
                  danger
                  onClick={() => void discardLocalSnapshot()}
                  disabled={busy || discarding || formContentOpen}
                >
                  {t("next_editor_discard_local")}
                </Button>
              </Space>
            }
          />
        )}
        {readerDetection ? (
          <DictionaryReader
            detection={readerDetection}
            snapshot={!canCreate}
            draft={draftPreview}
          />
        ) : (
          step === "basics" && (
            <div>
              <EntryBasicsSnapshot
                detection={basicsDetection}
                loading={basicsDetectionLoading}
                error={basicsDetectionError}
                onRetry={
                  canCreate
                    ? () => setBasicsDetectionAttempt((value) => value + 1)
                    : undefined
                }
              />
            </div>
          )
        )}
        <div hidden={step !== "forms"} inert={step !== "forms"}>
          {formEditorAvailable ? (
            <>
              <VoiceSaveContext.Provider
                value={{
                  save: (_area, options) => save(options),
                  failure: error,
                  retryableFailure: saveConnectionError,
                  compareForms: conflict ? compareDrafts : undefined,
                  comparingForms
                }}
              >
                <ContentEditPermissions.Provider
                  value={{ edit: writable, associate: false }}
                >
                  <AdminControls componentDisabled={disabled}>
                    <FormQuestionContext.Provider
                      value={
                        formQuestionsAvailable
                          ? {
                              settings: new Map(
                                draft.form_question_eligibility?.map((row) => [
                                  row.form_id,
                                  row.eligible
                                ])
                              ),
                              disabled,
                              change: (id, enabled) =>
                                setDraft((current) => ({
                                  ...current,
                                  form_question_eligibility: [
                                    ...(
                                      current.form_question_eligibility ?? []
                                    ).filter((row) => row.form_id !== id),
                                    { form_id: id, eligible: enabled }
                                  ]
                                }))
                            }
                          : null
                      }
                    >
                      <FormsStep
                        headword={draft.headword}
                        status={entryStatus}
                        deletePosDisabledReason={(code) =>
                          !(definitionAssociationsAvailable && canAssociate) &&
                          draft.meanings.some(
                            (meaning) =>
                              meaning.part_of_speech === code &&
                              hasDefinitionLinks(meaning)
                          )
                            ? t("definition_link_permission_required")
                            : undefined
                        }
                        selectedPos={activePos}
                        onSelectedPosChange={setSelectedPos}
                        value={draft.form_editor ?? emptyEditor}
                        saved={saved.draft.form_editor}
                        kind={saved.kind}
                        locale={target === "en-US" ? "en-US" : "en-GB"}
                        issues={formIssues}
                        onChange={(form_editor) =>
                          setDraft((current) =>
                            replaceFormEditor(
                              current,
                              form_editor,
                              formQuestionsAvailable
                                ? grammarCatalog.data?.form_types
                                : undefined
                            )
                          )
                        }
                        bindings={
                          dedicatedFormsAvailable && !disabled
                            ? {
                                meanings: draft.meanings,
                                savedMeanings: saved.draft.meanings,
                                onGoToMeanings: () => changeStep("meanings"),
                                onChange: (formEditor, bindings) =>
                                  setDraft((current) =>
                                    replaceFormEditor(
                                      {
                                        ...current,
                                        meanings: current.meanings.map(
                                          (meaning) =>
                                            bindings.has(meaning.id)
                                              ? {
                                                  ...meaning,
                                                  form_group_ids: bindings.get(
                                                    meaning.id
                                                  )
                                                }
                                              : meaning
                                        )
                                      },
                                      formEditor,
                                      formQuestionsAvailable
                                        ? grammarCatalog.data?.form_types
                                        : undefined
                                    )
                                  )
                              }
                            : undefined
                        }
                        registerLeaveGuard={registerContentLeaveGuard}
                      />
                    </FormQuestionContext.Provider>
                  </AdminControls>
                </ContentEditPermissions.Provider>
              </VoiceSaveContext.Provider>
              {step === "forms" && (
                <V3StepActions
                  inline
                  className={`lexicon-next-step-actions lexicon-forms-actions${dirty ? " is-dirty" : ""}`}
                >
                  <Button
                    type="text"
                    disabled={busy || formContentOpen}
                    onClick={() => changeStep("basics")}
                  >
                    {t("previous")}
                  </Button>
                  <Button
                    loading={busy}
                    disabled={
                      !writable || !dirty || conflict || formContentOpen
                    }
                    onClick={saveDraft}
                  >
                    {t("save_draft")}
                  </Button>
                  <Button
                    type={addingFirstPos ? "default" : "primary"}
                    icon={<ArrowRight aria-hidden="true" />}
                    iconPlacement="end"
                    disabled={busy || formContentOpen}
                    onClick={() => changeStep("meanings")}
                  >
                    {t("next_editor_next_meanings")}
                  </Button>
                </V3StepActions>
              )}
            </>
          ) : (
            <Alert type="warning" title={t("next_editor_forms_unavailable")} />
          )}
          {draft.forms.length > 0 && (
            <Collapse
              items={[
                {
                  key: "legacy-forms",
                  label: t("next_editor_existing_forms"),
                  children: (
                    <>
                      {["en", "en-GB", "en-US"].map((locale) => (
                        <ContentRows
                          key={locale}
                          rows={draft.forms}
                          textClassName="tsz-words"
                          locale={locale}
                          label={t("next_editor_forms_for_locale", {
                            locale: lexiconLocaleLabel(locale, t)
                          })}
                          disabled={disabled || !draft.form_editor?.pos.length}
                          onChange={(forms) =>
                            setDraft((current) => ({ ...current, forms }))
                          }
                        />
                      ))}
                    </>
                  )
                }
              ]}
            />
          )}
        </div>
        <div hidden={step !== "meanings"} inert={step !== "meanings"}>
          <MeaningsStep
            active={step === "meanings"}
            publicationStatus={entryStatus}
            revision={saved.revision}
            getDialectProps={
              saved.dialect_meanings === undefined
                ? undefined
                : (id) => {
                    const baseline =
                      saved.dialect_meanings?.find(
                        (s) => s.meaning_id === id
                      ) ?? generalMeaning(id);
                    return {
                      row: editedPairs[id] ?? baseline,
                      draft,
                      localTargets: dialectMeanings
                        .filter((s) => s.meaning_id !== id && s.target)
                        .map((s) => s.target!.meaning_id),
                      entryId: saved.id,
                      requests,
                      medium,
                      disabled,
                      onChange: (row) =>
                        setEditedPairs((current) => {
                          const next = { ...current };
                          if (JSON.stringify(row) === JSON.stringify(baseline))
                            delete next[id];
                          else next[id] = row;
                          return next;
                        })
                    };
                  }
            }
            focusIssue={issueFocus}
            entryId={saved.id}
            relationsAvailable={relationsAvailable}
            componentUsagesAvailable={componentUsagesAvailable}
            selectedPos={activePos}
            onSelectedPosChange={setSelectedPos}
            value={draft}
            requests={requests}
            registerLeaveGuard={registerContentLeaveGuard}
            kind={saved.kind}
            formEditorAvailable={formEditorAvailable}
            formQuestionsAvailable={formQuestionsAvailable}
            target={target}
            medium={medium}
            partOfSpeechCodes={language.part_of_speech_codes}
            meaningGroupsAvailable={meaningGroupsAvailable}
            meaningGroupSubtitlesAvailable={meaningGroupSubtitlesAvailable}
            meaningMetadataAvailable={meaningMetadataAvailable}
            meaningLabels
            equivalentMetadataAvailable={equivalentMetadataAvailable}
            grammarAvailable={grammarAvailable}
            grammarMultiSubPos={grammarMultiSubPos}
            grammarAudioAvailable={grammarAudioAvailable}
            grammarFormLinksAvailable={grammarFormLinksAvailable}
            definitionDetailsAvailable={definitionDetailsAvailable}
            definitionAssociationsAvailable={
              definitionAssociationsAvailable && canAssociate
            }
            sentenceDetailsAvailable={sentenceDetailsAvailable}
            sentencesAvailable={sentencesAvailable}
            sentenceAssociationsAvailable={sentenceAssociationsAvailable}
            disabled={disabled}
            onChange={setDraft}
          />
          {step === "meanings" && (
            <>
              <Drawer
                rootClassName="meaning-drawer meaning-preview-drawer"
                open={meaningPreviewOpen}
                title={t("next_editor_unsaved_preview")}
                onClose={() => setMeaningPreviewOpen(false)}
                destroyOnHidden
                size={640}
              >
                {draftPreview}
              </Drawer>
              <V3StepActions
                inline
                className="lexicon-next-step-actions lexicon-forms-actions meaning-actions"
              >
                <Button
                  type="text"
                  icon={<ArrowLeft />}
                  disabled={busy || formContentOpen}
                  onClick={() => changeStep("forms")}
                >
                  {t("previous")}
                </Button>
                <Button
                  type="text"
                  aria-label={t("next_editor_unsaved_preview")}
                  icon={<Eye />}
                  onClick={() => setMeaningPreviewOpen(true)}
                >
                  {t("meaning_preview")}
                </Button>
                <Button
                  loading={busy}
                  disabled={!writable || !dirty || conflict || formContentOpen}
                  onClick={saveDraft}
                >
                  {t("next_editor_save_full")}
                </Button>
                <Button
                  type={addingFirstPos ? "default" : "primary"}
                  icon={<ArrowRight aria-hidden="true" />}
                  iconPlacement="end"
                  loading={busy}
                  disabled={busy || formContentOpen}
                  onClick={() => changeStep("preview")}
                >
                  {t("next_editor_next_preview")}
                </Button>
              </V3StepActions>
            </>
          )}
        </div>
        <div
          className="lexicon-review"
          hidden={step !== "preview"}
          inert={step !== "preview"}
        >
          {publishingAvailable ? (
            <PublicationPanel
              accountId={profile?.id}
              active={step === "preview"}
              renderPreview={reviewContent}
              headword={draft.headword}
              onReturnDraft={() => setReviewVersion("draft")}
              onViewPublished={() => setReviewVersion("published")}
              onPrevious={() => changeStep("meanings")}
              saveAction={saveAction}
              viewingSnapshot={viewingSnapshot}
              entryId={saved.id}
              revision={saved.revision}
              state={publication.data}
              loading={
                publication.isPending ||
                (needsFrozenAudio && frozenAudio.isPending)
              }
              stateError={
                publication.error ??
                (needsFrozenAudio ? frozenAudio.error : null)
              }
              dirty={dirty}
              disabled={busy || conflict || archived || formContentOpen}
              canPublish={
                canPublish &&
                (!starter || preA1?.pre_a1_publishing === true) &&
                canPublishSentences &&
                (profile?.role === "super_admin" ||
                  saved.owner_id === profile?.id)
              }
              publishPermissionReason={
                canPublishSentences
                  ? undefined
                  : t("review_sentence_publish_permission")
              }
              requests={publicationRequests}
              sentenceRevisionKey={savedSentenceRevisions}
              previewRequest={assistantPreviewRequest}
              confirmReviewItem={
                sentenceReviewAvailable && writable && canAccessSentence
                  ? requests.confirmReviewItem
                  : undefined
              }
              describeReview={
                sentenceReviewAvailable
                  ? (issue) =>
                      publicationIssueLocation(
                        draft,
                        issue,
                        target,
                        sentenceWorkspace.resources,
                        {
                          definitions: definitionDetailsAvailable,
                          grammar: grammarAvailable && grammarAudioAvailable,
                          sentences: sentenceDraftsAvailable,
                          forms: formEditorAvailable,
                          relations: relationsAvailable
                        },
                        t
                      ).review
                  : undefined
              }
              onReviewConfirmed={() => {
                if (
                  assistantTask?.stage === "publication_check" &&
                  (assistantTask.status === "needs_review" ||
                    isEntryAssistantActive(assistantTask))
                ) {
                  followReviewedTask.current = assistantTask.task_id;
                }
                void queryClient.invalidateQueries({
                  queryKey: assistantTaskKey
                });
              }}
              onBusyChange={setPublicationBusy}
              onRefresh={
                publication.isError
                  ? publication.refetch
                  : needsFrozenAudio && frozenAudio.isError
                    ? retryFrozenAudio
                    : refreshPublication
              }
              onLocateIssue={locateIssue}
              describeWarning={(issue) =>
                publicationIssueLocation(
                  draft,
                  issue,
                  target,
                  sentenceWorkspace.resources,
                  {
                    definitions: definitionDetailsAvailable,
                    grammar: grammarAvailable && grammarAudioAvailable,
                    sentences: sentenceDraftsAvailable,
                    forms: formEditorAvailable,
                    relations: relationsAvailable
                  },
                  t
                ).warning
              }
              onConflict={onPublicationConflict}
              onPublished={async (result) => {
                const refreshed = await refreshPublication();
                if (refreshed.error) throw refreshed.error;
                if (!refreshed.data)
                  throw new Error(t("next_editor_publication_state_failed"));
                queryClient.setQueryData<NextWorkspaceEntry | EntryState>(
                  ["admin-lexicon-next", "workspace-entry", saved.id],
                  (current) =>
                    current
                      ? {
                          ...current,
                          status: refreshed.data!.status,
                          lifecycle_revision: refreshed.data!.lifecycle_revision
                        }
                      : current
                );
                await Promise.all(
                  ["list", "stats"].map((key) =>
                    queryClient.invalidateQueries({
                      queryKey: ["admin-lexicon-next", key]
                    })
                  )
                );
                if (
                  refreshed.data.current?.id === result.id &&
                  refreshed.data.status === "published"
                ) {
                  void message.success(t("next_editor_published"));
                } else {
                  void message.info(t("next_editor_publication_changed"));
                }
              }}
            />
          ) : (
            <>
              {reviewContent()}
              <div className="review-footer">
                <Button
                  type="text"
                  disabled={busy}
                  onClick={() => changeStep("meanings")}
                >
                  {t("review_previous_step")}
                </Button>
                {!viewingSnapshot && saveAction}
              </div>
              <Alert
                type="info"
                title={t("next_editor_publication_unavailable")}
              />
            </>
          )}
        </div>
        {step === "basics" && draftPreview && !readerDetection && (
          <Collapse
            className="lexicon-next-draft-preview"
            items={[
              {
                key: "preview",
                label: t("next_editor_unsaved_preview"),
                children: draftPreview
              }
            ]}
          />
        )}
        {step === "basics" && (
          <V3StepActions
            className="lexicon-next-step-actions lexicon-lookup-next"
            status={busy ? t("next_editor_saving") : undefined}
          >
            <Button
              type="primary"
              disabled={busy || formContentOpen}
              onClick={() => changeStep("forms")}
            >
              {t("next_editor_next_forms")}
            </Button>
          </V3StepActions>
        )}
        <Modal
          open={!!remote}
          className={comparingForms ? "forms-comparison-modal" : undefined}
          title={t("next_editor_compare_title")}
          width={960}
          onCancel={() => setComparison(undefined)}
          footer={
            <Space>
              <Button
                type="primary"
                disabled={busy || (formContentOpen && !comparingForms)}
                onClick={() => {
                  if (!remote || (contentLeaveGuard.current && !comparingForms))
                    return;
                  modal.confirm({
                    title: t("next_editor_keep_title"),
                    content: t("next_editor_keep_help", {
                      revision: remote.revision
                    }),
                    okText: t("next_editor_keep_confirm"),
                    cancelText: t("cancel"),
                    onOk: () => {
                      if (
                        !remote ||
                        (contentLeaveGuard.current && !comparingForms)
                      )
                        return;
                      sentenceWorkspace.keepEditsAgainstComparedSentences(
                        remote.sentence_resources ?? []
                      );
                      setSaved(remote);
                      setComparison(undefined);
                      setConflictBaseRevision(undefined);
                      setError(undefined);
                    }
                  });
                }}
              >
                {t("next_editor_keep_action")}
              </Button>
              <Button
                danger
                disabled={busy || (formContentOpen && !comparingForms)}
                onClick={() =>
                  modal.confirm({
                    title: t("next_editor_discard_reload_title"),
                    content: t("next_editor_discard_reload_help"),
                    okText: t("next_editor_discard_reload_confirm"),
                    cancelText: t("cancel"),
                    onOk: () => {
                      if (
                        remote &&
                        (!contentLeaveGuard.current || comparingForms)
                      ) {
                        comparison?.discard?.();
                        setEditedPairs({});
                        setSaved(remote);
                        replaceDraft(remote.draft);
                        sentenceWorkspace.reset();
                        setComparison(undefined);
                        setConflictBaseRevision(undefined);
                        setError(undefined);
                        if (localDraftKey)
                          void clearNextLocalDraft(localDraftKey).catch(
                            () => undefined
                          );
                      }
                    }
                  })
                }
              >
                {t("next_editor_discard_reload_action")}
              </Button>
            </Space>
          }
        >
          {remote && formEditorAvailable && (
            <FormComparison
              local={draft}
              server={remote.draft}
              catalog={grammarCatalog.data}
            />
          )}
          {remote && (
            <div className="lexicon-next-columns draft-comparison">
              <details open={!comparingForms}>
                <summary>
                  {t("next_editor_compare_local", {
                    revision: conflictBaseRevision ?? saved.revision
                  })}
                </summary>
                <DraftSummary
                  dialectMeanings={dialectMeanings}
                  draft={draft}
                  sentenceResources={
                    sentenceDraftsAvailable
                      ? sentenceWorkspace.resources
                      : undefined
                  }
                  requests={requests}
                  target={target}
                  medium={medium}
                />
              </details>
              <details open={!comparingForms}>
                <summary>
                  {t("next_editor_compare_remote", {
                    revision: remote.revision
                  })}
                </summary>
                <DraftSummary
                  dialectMeanings={remote.dialect_meanings}
                  draft={remote.draft}
                  sentenceResources={
                    remote.sentence_resources
                      ? Object.fromEntries(
                          remote.sentence_resources.map((v) => [v.id, v])
                        )
                      : undefined
                  }
                  requests={requests}
                  target={target}
                  medium={medium}
                />
              </details>
            </div>
          )}
        </Modal>
        <Modal
          open={blocker.state === "blocked"}
          zIndex={1500}
          title={busy ? t("next_editor_busy") : t("next_editor_unsaved")}
          closable={false}
          footer={
            <Space>
              <Button
                disabled={discarding}
                onClick={() => {
                  if (blocker.state === "blocked") {
                    blocker.reset();
                    cancelLanguageChange();
                  }
                }}
              >
                {t("next_editor_continue")}
              </Button>
              <Button
                danger={!switchTarget}
                disabled={
                  busy ||
                  discarding ||
                  (!!switchTarget && !!localDraftKey && !localSnapshotChecked)
                }
                onClick={() => void confirmNavigation()}
              >
                {t(
                  switchTarget
                    ? "next_editor_keep_switch"
                    : "next_editor_discard_leave"
                )}
              </Button>
            </Space>
          }
        >
          {t(
            switchTarget
              ? "next_editor_keep_switch_help"
              : "next_editor_leave_help"
          )}
        </Modal>
      </div>
    </EntryLayout>
  );
  return (
    <SentenceDraftContext.Provider
      value={sentenceDraftsAvailable ? sentenceWorkspace : null}
    >
      {sentenceDraftsAvailable && (
        <SentenceDraftAudioTasks workspace={sentenceWorkspace} />
      )}
      <GenerationPanel
        loadStudio={loadStudioDocument}
        chat={lexiconStudio.chat}
        visible={writable && !(step === "preview" && viewingSnapshot)}
        available={generationAvailable}
        catalog={grammarCatalog.data}
        entryId={saved.id}
        revision={saved.revision}
        draft={draft}
        target={target}
        medium={medium}
        sections={[
          ...(formEditorAvailable ? ["forms" as const] : []),
          "meanings",
          ...(meaningGroupsAvailable ? ["groups" as const] : []),
          ...(grammarAvailable ? ["grammar" as const] : []),
          "definitions",
          "equivalents",
          ...(saved.dialect_meanings ? ["dialect" as const] : []),
          ...(relationsAvailable ? ["relations" as const] : []),
          ...(sentenceDraftsAvailable && canCreateSentence && canAccessSentence
            ? ["examples" as const, "translations" as const]
            : sentenceDraftsAvailable &&
                canAccessSentence &&
                existingExamples.length
              ? ["translations" as const]
              : [])
        ]}
        disabled={
          !grammarCatalog.data ||
          busy ||
          conflict ||
          formContentOpen ||
          !!currentLocalSnapshot ||
          !localSnapshotChecked
        }
        disabledReason={
          currentLocalSnapshot
            ? t("entry_ai_restore_first")
            : conflict
              ? t("entry_ai_conflict_first")
              : undefined
        }
        configuredExamples={
          canAccessSentence
            ? Object.values(sentenceWorkspace.resources).map((resource) => {
                const variant = resource.draft.variants.find(
                  (v) => v.locale === target
                );
                return {
                  id: resource.id,
                  text: variant?.content.text ?? "",
                  level: variant?.level ?? "",
                  translation:
                    variant?.translations
                      .filter((row) => row.locale === medium)
                      .map((row) => row.content.text)
                      .join(" / ") ?? ""
                };
              })
            : undefined
        }
        examples={existingExamples.map((s) => ({
          id: s.id,
          text: s.draft.variants.find((v) => v.locale === target)!.content.text
        }))}
        contextVersion={JSON.stringify([
          existingExamples.map((s) => [s.id, s.revision]),
          sentenceWorkspace.changes,
          pairChanges,
          grammarCatalog.data?.catalog_version
        ])}
        importer={
          profile && writable
            ? {
                actor: profile.id,
                kind: saved.kind,
                metadata: meaningMetadataAvailable,
                subtitles: meaningGroupSubtitlesAvailable,
                details: definitionDetailsAvailable,
                scores: equivalentMetadataAvailable,
                formQuestions: formQuestionsAvailable,
                resources: canAccessSentence ? sentenceWorkspace.resources : {},
                dirty,
                persisted: saved.draft,
                save: () => save(),
                savedImport: savedImport.current,
                undo: (before, ids) => {
                  sentenceWorkspace.discardUnsaved(ids);
                  replaceDraft(before);
                },
                apply: (plan) => {
                  for (const resource of plan.sentences)
                    sentenceWorkspace.update(
                      resource,
                      resource.draft.variants[0]!
                    );
                  replaceDraft(plan.draft);
                }
              }
            : undefined
        }
        generate={requests.generate}
        equivalentSuggestionsAvailable={equivalentSuggestionsAvailable}
        loadEquivalentCatalog={requests.equivalentCatalog}
        refreshReference={refreshReference}
        onFill={(result, exampleIds) => {
          if (!grammarCatalog.data)
            throw new Error(t("local_candidate_catalog_loading"));
          const next = fillGeneratedDraft(
            draft,
            result,
            grammarCatalog.data,
            target,
            medium,
            profile!.id,
            existingExamples.filter((s) => exampleIds.includes(s.id)),
            sentenceWorkspace.resources,
            dialectMeanings,
            undefined,
            result.run_id,
            undefined,
            grammarMultiSubPos
          );
          const nextCount = draftNodeCount(next.draft);
          if (nextCount > 500 && nextCount > draftNodeCount(draft))
            throw new Error(t("local_candidate_draft_limit"));
          if (
            !Object.keys(next.dialect).length &&
            !next.resources.length &&
            JSON.stringify(next.draft) === JSON.stringify(draft)
          )
            return { changed: false, skippedForms: next.skippedForms };
          for (const resource of next.resources)
            sentenceWorkspace.update(
              sentenceWorkspace.resources[resource.id] ?? resource,
              resource.draft.variants[0]!
            );
          if (Object.keys(next.dialect).length)
            setEditedPairs((current) => ({
              ...current,
              ...next.dialect
            }));
          replaceDraft(
            formQuestionsAvailable && result.proposals.forms.length > 0
              ? withFormQuestionSettings(
                  draft,
                  next.draft,
                  grammarCatalog.data.form_types
                )
              : next.draft
          );
          return { changed: true, skippedForms: next.skippedForms };
        }}
      >
        {editor}
      </GenerationPanel>
    </SentenceDraftContext.Provider>
  );
}
