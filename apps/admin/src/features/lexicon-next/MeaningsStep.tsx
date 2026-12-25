import { Relations } from "./Relations";
import { PhraseComponentWords } from "./PhraseComponentWords";
import { MeaningSentenceExamples } from "./MeaningSentenceExamples";
import "./sentences.css";
import { EquivalentRows } from "./EquivalentRows";
import {
  dialectHeadword,
  definitionSpelling,
  meaningSummary,
  draftNodeCount,
  remainingComponentUsages,
  ensureMeaningTemplates,
  newMeaning,
  defaultDefinitionGrammar,
  fillNewGrammarDefaults,
  grammarNumbers,
  grammarText,
  grammarSelectMatchesMeaning,
  hasDefinitionLinks,
  replaceFormEditor,
  withDefaultDefinitionGrammar
} from "./model";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import {
  useEffect,
  useRef,
  useMemo,
  useId,
  useState,
  type Dispatch,
  type SetStateAction
} from "react";
import { useQuery } from "@tanstack/react-query";
import { expandFormContents, isSharedForms } from "@tsz/shared";
import { Button, Alert, Card, Flex, Space } from "@tsz/ui/admin/display";
import { AdminControls } from "@tsz/ui/admin/context";
import { MeaningGroupEditor } from "./MeaningGroupEditor";
import { DialectEditor } from "./DialectPairs";
import { MeaningDetail } from "./MeaningDetail";
import { MeaningDirectory } from "./MeaningDirectory";
import { Drawer } from "@tsz/ui/admin/overlays";
import "./meaning-editor-drawer.css";
import { PublicationStatusTag } from "./PublicationStatusTag";
import "./entry-meanings.css";
import {
  V3MeaningMetadataFields,
  V3MeaningAdvancedFields
} from "@/features/dictionary/word-creation-v3/components/V3MeaningMetadataFields";
import { Select } from "@tsz/ui/admin/forms";
import { CirclePlus, Layers3, ListTree } from "lucide-react";
import type {
  DraftFormsStepContentV3,
  NextDefinition,
  NextGrammarStructure,
  NextPhraseComponentUsage,
  NextDraft,
  NextMeaning,
  PartOfSpeechCatalogItem
} from "@tsz/types";
import { partOfSpeechLabel } from "@/features/dictionary/word-creation-v3/presentation";
import {
  lexiconLocaleLabel,
  useLexiconEditorTranslation
} from "@/features/dictionary/i18n/editor";
import { GrammarStructures } from "./GrammarStructures";
import { PartOfSpeechLabelsProvider } from "@/features/dictionary/part-of-speech/PartOfSpeechLabels";
import { DefinitionRows } from "./DefinitionRows";
import { ContentRows } from "./ContentRows";
import { emptyFormEditor } from "./FormsStep";
import { DEFAULT_DEFINITION_PLAN } from "@/features/dictionary/word-creation-v3/meaningsModel";
import { partOfSpeechDataSource } from "@/features/dictionary/dataSource";
import { partOfSpeechKeys } from "@/features/dictionary/part-of-speech/api";
import { localizedCatalogName } from "@/features/dictionary/part-of-speech/catalog";
import { V3AddBasicPosSelect } from "@/features/dictionary/word-creation-v3/components/V3AddBasicPosSelect";
import { V3BasicPosTabs } from "@/features/dictionary/word-creation-v3/components/V3BasicPosTabs";
import {
  addPartOfSpeech,
  deletePartOfSpeech,
  fillFormTypeTemplate,
  reorderPos
} from "@/features/dictionary/word-creation-v3/operations";
import { applyFormsStructure } from "@/features/dictionary/word-creation-v3/sharedFormsModel";
import { applyDefaultFormSharing } from "@/features/dictionary/word-creation-v3/defaultFormSharing";
import {
  useSortableRows,
  reorderVisibleRows
} from "@/features/dictionary/word-creation-v3/sortableRows";

export function MeaningsStep({
  value,
  getDialectProps,
  active = true,
  revision,
  publicationStatus = "draft",
  focusIssue,
  entryId,
  relationsAvailable = false,
  componentUsagesAvailable = false,
  kind,
  formEditorAvailable,
  formQuestionsAvailable = false,
  target,
  medium,
  partOfSpeechCodes,
  disabled,
  meaningGroupsAvailable = false,
  meaningGroupSubtitlesAvailable = false,
  meaningMetadataAvailable = false,
  equivalentMetadataAvailable = false,
  meaningLabels = false,
  requests,
  grammarAvailable = false,
  grammarMultiSubPos = false,
  grammarAudioAvailable = false,
  grammarFormLinksAvailable = false,
  definitionDetailsAvailable = false,
  definitionAssociationsAvailable = false,
  sentencesAvailable = false,
  sentenceAssociationsAvailable = false,
  sentenceDetailsAvailable = false,
  registerLeaveGuard,
  selectedPos: sharedSelectedPos,
  onSelectedPosChange,
  onChange
}: {
  value: NextDraft;
  getDialectProps?: (id: string) => React.ComponentProps<typeof DialectEditor>;
  focusIssue?: {
    meaningId?: string;
    focusNodeId?: string;
    focusField?: string;
    locale?: string;
  };
  active?: boolean;
  revision?: number;
  publicationStatus?: "draft" | "published" | "archived";
  entryId?: string;
  relationsAvailable?: boolean;
  componentUsagesAvailable?: boolean;
  kind: "word" | "phrase";
  formEditorAvailable: boolean;
  formQuestionsAvailable?: boolean;
  target: string;
  medium: string;
  partOfSpeechCodes: string[];
  disabled: boolean;
  meaningGroupsAvailable?: boolean;
  meaningGroupSubtitlesAvailable?: boolean;
  meaningMetadataAvailable?: boolean;
  equivalentMetadataAvailable?: boolean;
  meaningLabels?: boolean;
  requests?: LexiconNextRequests;
  grammarAvailable?: boolean;
  grammarMultiSubPos?: boolean;
  grammarAudioAvailable?: boolean;
  grammarFormLinksAvailable?: boolean;
  definitionDetailsAvailable?: boolean;
  definitionAssociationsAvailable?: boolean;
  sentencesAvailable?: boolean;
  sentenceAssociationsAvailable?: boolean;
  sentenceDetailsAvailable?: boolean;
  registerLeaveGuard?: (guard?: () => Promise<boolean>) => void;
  selectedPos?: string;
  onSelectedPosChange?: (code: string) => void;
  onChange: Dispatch<SetStateAction<NextDraft>>;
}) {
  const { t, i18n } = useLexiconEditorTranslation();
  const catalog = useQuery({
    queryKey: partOfSpeechKeys.catalog(),
    queryFn: () => partOfSpeechDataSource.catalog(),
    enabled:
      formEditorAvailable || grammarAvailable || meaningMetadataAvailable,
    staleTime: 5 * 60 * 1000
  });
  const equivalentCatalog = useQuery({
    queryKey: ["admin-lexicon-next", "equivalent-catalog"],
    queryFn: () => requests!.equivalentCatalog(),
    enabled:
      !!requests &&
      (equivalentMetadataAvailable ||
        relationsAvailable ||
        meaningMetadataAvailable),
    staleTime: 5 * 60 * 1000,
    retry: false
  });
  const editor = value.form_editor ?? emptyFormEditor();
  const forms = expandFormContents(editor);
  const remainingNodes = 500 - draftNodeCount(value);
  useEffect(() => {
    if (disabled) return;
    onChange((current) =>
      ensureMeaningTemplates(current, {
        grammarAvailable,
        meaningGroupsAvailable,
        meaningMetadataAvailable
      })
    );
  }, [
    disabled,
    grammarAvailable,
    meaningGroupsAvailable,
    meaningMetadataAvailable,
    value.form_editor,
    onChange
  ]);
  const [emptyGroup] = useState(() => ({
    id: crypto.randomUUID(),
    name_zh: "",
    name_en: ""
  }));
  const groups = useMemo(
    () => value.meaning_groups ?? [emptyGroup],
    [value.meaning_groups, emptyGroup]
  );
  const groupOptions = groups.flatMap((group) => {
    const label = group.name_zh.trim() || group.name_en.trim();
    return label ? [{ value: group.id, label }] : [];
  });
  const fallbackPosId = useId();
  const [localSelectedPos, setLocalSelectedPos] = useState<string>();
  const selectedPos = sharedSelectedPos ?? localSelectedPos;
  function setSelectedPos(code: string) {
    setLocalSelectedPos(code);
    onSelectedPosChange?.(code);
  }
  const [selected, setSelected] = useState<Record<string, string>>({});
  const propertiesPrefix = useId();
  const [properties, setProperties] = useState<string>();
  const [panel, setPanel] = useState<"groups" | "grammar">();
  const groupsTrigger = useRef<HTMLButtonElement>(null);
  const grammarTrigger = useRef<HTMLButtonElement>(null);
  const previousPanel = useRef(panel);
  useEffect(() => {
    // 等抽屉卸载并释放焦点锁后，再让键盘回到对应入口。
    const previous = previousPanel.current;
    previousPanel.current = panel;
    if (!active || panel || !previous) return;
    const trigger = previous === "groups" ? groupsTrigger : grammarTrigger;
    trigger.current?.focus();
  }, [active, panel]);
  function closePanel() {
    setPanel(undefined);
  }
  const handled = useRef<typeof focusIssue>(undefined);
  useEffect(() => {
    if (!active) {
      setPanel(undefined);
      return;
    }
    if (
      !focusIssue ||
      handled.current === focusIssue ||
      (focusIssue.locale && focusIssue.locale !== target)
    )
      return;
    handled.current = focusIssue;
    const meaning = value.meanings.find((m) => m.id === focusIssue.meaningId);
    if (meaning) {
      setSelected((current) => ({
        ...current,
        [meaning.part_of_speech ?? ""]: meaning.id
      }));
      if (
        [
          "frequency",
          "depends_on_context",
          "tag_ids",
          "dialect_pairs"
        ].includes(focusIssue.focusField ?? "")
      )
        setProperties(meaning.id);
    }
    const node = focusIssue.focusNodeId;
    if (
      node &&
      value.grammar_structures?.some(
        (row) =>
          row.id === node || row.variants.some((variant) => variant.id === node)
      )
    )
      setPanel("grammar");
    else if (
      (node && groups.some((g) => g.id === node)) ||
      focusIssue.focusField === "meaning_groups"
    )
      setPanel("groups");
    else setPanel(undefined);
  }, [
    focusIssue,
    active,
    target,
    value.meanings,
    value.grammar_structures,
    groups
  ]);
  const numbers = grammarNumbers(value.grammar_structures);
  const codes = [
    ...new Set([
      ...(value.form_editor?.pos.map((pos) => pos.pos) ?? []),
      ...(!formEditorAvailable && selectedPos ? [selectedPos] : []),
      ...value.meanings.map((meaning) => meaning.part_of_speech ?? ""),
      ...(value.grammar_structures?.map((grammar) => grammar.part_of_speech) ??
        [])
    ])
  ];
  const missingPosMessage = t("next_editor_pos_first");
  const showEmptyAddButton = formEditorAvailable && codes.length === 0;
  if (!codes.length && !formEditorAvailable) codes.push("");
  const activePos = codes.includes(selectedPos ?? "")
    ? (selectedPos ?? "")
    : (codes[0] ?? "");
  const label = (code: string) => {
    const item = catalog.data?.items.find((item) => item.code === code);
    return item
      ? localizedCatalogName(item, i18n.language)
      : code
        ? partOfSpeechLabel(code, t)
        : t("next_editor_pos_unspecified");
  };
  function updateForms(next: DraftFormsStepContentV3) {
    onChange((current) => {
      const updated = applyFormsStructure(
        current.form_editor ?? emptyFormEditor(),
        next
      );
      return isSharedForms(updated)
        ? replaceFormEditor(current, updated)
        : current;
    });
  }
  function addPos(item: PartOfSpeechCatalogItem) {
    const result = addPartOfSpeech(forms, item);
    if (!result.ok) return;
    const added = result.value.pos.at(-1)!;
    const filled = fillFormTypeTemplate(
      result.value,
      catalog.data?.items,
      undefined,
      added.pos_id
    );
    const updated = applyFormsStructure(editor, filled);
    if (!isSharedForms(updated)) return;
    const shared = applyDefaultFormSharing(
      updated,
      catalog.data,
      new Set(filled.pos.at(-1)!.forms.map((form) => form.id))
    );
    onChange((current) =>
      replaceFormEditor(
        current,
        shared,
        formQuestionsAvailable ? catalog.data?.form_types : undefined
      )
    );
    setSelectedPos(item.code);
  }
  function removePos(posId: string) {
    onChange((current) => {
      const currentEditor = current.form_editor ?? emptyFormEditor();
      const result = deletePartOfSpeech(
        expandFormContents(currentEditor),
        posId
      );
      if (!result.ok) return current;
      const updated = applyFormsStructure(currentEditor, result.value);
      return isSharedForms(updated)
        ? replaceFormEditor(current, updated)
        : current;
    });
  }

  const posSorting = useSortableRows({
    items:
      formEditorAvailable && !disabled && forms.pos.length === codes.length
        ? forms.pos
        : [],
    scopeId: "lexicon-next-meanings-pos-tabs",
    dragType: "application/x-tsz-v3-pos",
    onChange: (next) =>
      updateForms(
        reorderPos(
          forms,
          next.map((pos) => pos.pos_id)
        )
      )
  });
  function updateMeaning(
    id: string,
    changes:
      Partial<NextMeaning> | ((meaning: NextMeaning) => Partial<NextMeaning>)
  ) {
    onChange((current) => {
      const meaning = current.meanings.find((row) => row.id === id);
      if (!meaning) return current;
      const patch = typeof changes === "function" ? changes(meaning) : changes;
      const next = { ...meaning, ...patch };
      const scopeChanged =
        next.part_of_speech !== meaning.part_of_speech ||
        (next.sub_pos ?? "") !== (meaning.sub_pos ?? "");
      if (grammarAvailable && (scopeChanged || patch.definitions)) {
        const grammar = defaultDefinitionGrammar(
          current.grammar_structures,
          next,
          catalog.data
        );
        if (grammar) {
          const existing = new Set(meaning.definitions.map((row) => row.id));
          next.definitions = next.definitions.map((row) =>
            scopeChanged || !existing.has(row.id)
              ? withDefaultDefinitionGrammar(row, grammar.id)
              : row
          );
        }
      }
      return {
        ...current,
        ...(grammarAvailable
          ? { grammar_structures: current.grammar_structures ?? [] }
          : {}),
        ...(meaningGroupsAvailable && patch.meaning_group_id
          ? { meaning_groups: current.meaning_groups ?? groups }
          : {}),
        meanings: current.meanings.map((row) => (row.id === id ? next : row))
      };
    });
  }
  function updateGrammarStructures(
    update: (rows: NextGrammarStructure[]) => NextGrammarStructure[]
  ) {
    onChange((current) => {
      const previous = current.grammar_structures ?? [];
      const grammar_structures = update(previous);
      const present = new Set(grammar_structures.map((row) => row.id));
      const removed = new Set(
        previous.filter((row) => !present.has(row.id)).map((row) => row.id)
      );
      return {
        ...current,
        grammar_structures,
        meanings: current.meanings.map((meaning) => {
          const filled = fillNewGrammarDefaults(
            meaning,
            previous,
            grammar_structures,
            catalog.data
          );
          if (!removed.size) return filled;
          return {
            ...filled,
            definitions: filled.definitions.map((definition) => {
              if (
                !definition.grammar_structure_id ||
                !removed.has(definition.grammar_structure_id)
              )
                return definition;
              const next = { ...definition };
              delete next.grammar_structure_id;
              return next;
            })
          };
        })
      };
    });
  }
  function updateMeaningPos(id: string, next: string | undefined) {
    const change: Partial<NextMeaning> & { form_group_ids?: string[] } = {
      part_of_speech: next ?? null
    };
    const meaning = value.meanings.find((meaning) => meaning.id === id);
    if (
      meaning &&
      "form_group_ids" in meaning &&
      meaning.part_of_speech !== change.part_of_speech
    ) {
      change.form_group_ids = [];
    }
    updateMeaning(id, change);
    setSelectedPos(next ?? "");
    setSelected((current) => ({ ...current, [next ?? ""]: id }));
  }
  const addControl = formEditorAvailable && (
    <AdminControls componentDisabled={disabled}>
      <V3AddBasicPosSelect
        firstPosStep={showEmptyAddButton ? "meanings" : undefined}
        onRetry={() => void catalog.refetch()}
        compact={!showEmptyAddButton}
        labeled
        catalog={catalog.data}
        forms={forms}
        entryKind={kind}
        isError={catalog.isError}
        isPending={catalog.isPending}
        onAdd={addPos}
      />
    </AdminControls>
  );
  const groupLabels = new Map(groupOptions.map((g) => [g.value, g.label]));
  const summaryFor = (m: NextMeaning) =>
    meaningSummary(
      m,
      target,
      medium,
      definitionDetailsAvailable
        ? definitionSpelling(value, m.id, target)
        : undefined
    ) || t("dialect_pair_missing");
  const heading = (
    <div className="forms-heading">
      <h2 className="tsz-words" title={value.headword}>
        {value.headword}
      </h2>
      <PublicationStatusTag status={publicationStatus} />
    </div>
  );
  const controls = (
    <div className="meaning-tools">
      {meaningGroupsAvailable && (
        <Button
          ref={groupsTrigger}
          aria-haspopup="dialog"
          type="text"
          icon={<Layers3 />}
          aria-label={t("meaning_groups")}
          onClick={() => setPanel("groups")}
        >
          {t("meaning_groups")} <span>{groups.length}</span>
        </Button>
      )}
      {grammarAvailable && codes.length > 0 && (
        <Button
          ref={grammarTrigger}
          aria-haspopup="dialog"
          type="text"
          icon={<ListTree />}
          aria-label={t("next_editor_grammar_structure")}
          onClick={() => setPanel("grammar")}
        >
          {t("next_editor_grammar_structure")}{" "}
          <span>
            {value.grammar_structures?.filter(
              (row) => row.part_of_speech === activePos
            ).length ?? 0}
          </span>
        </Button>
      )}
    </div>
  );
  return (
    <Flex
      vertical
      gap={16}
      className="word-meanings-step v3-meanings-v2 lexicon-next-meanings"
    >
      {(formEditorAvailable || grammarAvailable) && catalog.isError && (
        <Alert
          type="error"
          title={t("catalog_unavailable")}
          action={
            <Button onClick={() => void catalog.refetch()}>{t("retry")}</Button>
          }
        />
      )}
      {active && panel === "groups" && meaningGroupsAvailable && (
        <MeaningGroupEditor
          onClose={closePanel}
          registerLeaveGuard={registerLeaveGuard}
          groups={groups}
          meanings={value.meanings}
          subtitlesAvailable={meaningGroupSubtitlesAvailable}
          disabled={disabled}
          onChange={onChange}
          label={label}
          summary={summaryFor}
        />
      )}
      {active && panel === "grammar" && grammarAvailable && (
        <Drawer
          open
          rootClassName="meaning-drawer meaning-editor-drawer lexicon-next-meanings v3-meanings-v2"
          closeText={t("done")}
          title={t("next_editor_grammar_structure")}
          titleNote={label(activePos) + " · " + lexiconLocaleLabel(target, t)}
          size={800}
          onClose={closePanel}
        >
          <GrammarStructures
            rows={value.grammar_structures ?? []}
            registerLeaveGuard={registerLeaveGuard}
            pos={activePos}
            catalog={catalog.data?.items.find(
              (item) => item.code === activePos
            )}
            multiSubPos={grammarMultiSubPos}
            audioAvailable={grammarAudioAvailable}
            formLinksAvailable={grammarFormLinksAvailable}
            requests={requests}
            target={target}
            medium={medium}
            disabled={disabled || catalog.isPending || catalog.isError}
            referenceCount={(id) =>
              value.meanings.reduce(
                (count, meaning) =>
                  count +
                  meaning.definitions.filter(
                    (d) => d.grammar_structure_id === id
                  ).length,
                0
              )
            }
            onChange={updateGrammarStructures}
          />
        </Drawer>
      )}

      {showEmptyAddButton && (
        <div className="meaning-empty-tools">
          {heading}
          {controls}
        </div>
      )}
      {showEmptyAddButton && addControl}
      <V3BasicPosTabs
        variant="pill"
        entryHeading={showEmptyAddButton ? undefined : heading}
        activeKey={activePos}
        onChange={setSelectedPos}
        sorting={posSorting}
        deleteDescription={t("next_editor_remove_pos")}
        addControl={
          showEmptyAddButton ? undefined : (
            <div className="meaning-extra" lang={i18n.language}>
              {addControl}
              {controls}
            </div>
          )
        }
        items={codes.map((code) => {
          const contentDisabled = disabled || !code;
          const formPos = forms.pos.find((pos) => pos.pos === code);
          const meanings = value.meanings.filter(
            (meaning) => (meaning.part_of_speech ?? "") === code
          );
          const lockedPos =
            !definitionAssociationsAvailable &&
            meanings.some(hasDefinitionLinks);
          const selectedId =
            meanings.find((m) => m.id === selected[code])?.id ??
            meanings[0]?.id;
          const selectMeaning = (id: string) =>
            setSelected((current) => ({ ...current, [code]: id }));

          return {
            key: code,
            label: label(code),
            badges: (
              <span aria-hidden="true" className="meaning-count">
                {meanings.length}
              </span>
            ),
            posId: formPos?.pos_id,
            fallbackControl:
              !formEditorAvailable && !code ? (
                <Select
                  id={fallbackPosId}
                  aria-label={t("next_editor_select_pos")}
                  placeholder={t("next_editor_select_pos")}
                  disabled={disabled}
                  options={partOfSpeechCodes.map((value) => ({
                    value,
                    label: label(value)
                  }))}
                  onChange={setSelectedPos}
                />
              ) : undefined,
            remove:
              formEditorAvailable && formPos && forms.pos.length > 1
                ? {
                    disabled: disabled || lockedPos,
                    hint: lockedPos
                      ? t("definition_link_permission_required")
                      : undefined,
                    onConfirm: () => removePos(formPos.pos_id)
                  }
                : undefined,
            children: (
              <Flex vertical gap={16}>
                {!code && <Alert type="info" title={missingPosMessage} />}

                <div className="meaning-workspace">
                  <MeaningDirectory
                    key={revision}
                    meanings={meanings}
                    activeId={selectedId}
                    active={active && activePos === code}
                    focusIssue={focusIssue}
                    summary={summaryFor}
                    groupLabels={groupLabels}
                    disabled={disabled}
                    onSelect={selectMeaning}
                    onOrder={(next) => {
                      if (selectedId) selectMeaning(selectedId);
                      onChange((current) => {
                        const scope = current.meanings.filter(
                          (m) => (m.part_of_speech ?? "") === code
                        );
                        if (
                          scope.length !== meanings.length ||
                          scope.some((m, i) => m.id !== meanings[i]?.id)
                        )
                          return current;
                        return {
                          ...current,
                          meanings: reorderVisibleRows(current.meanings, next)
                        };
                      });
                    }}
                    add={
                      !disabled && (
                        <Button
                          className="meaning-create"

                          type="text"
                          icon={<CirclePlus aria-hidden />}
                          disabled={contentDisabled || remainingNodes <= 0}
                          onClick={() => {
                            const id = crypto.randomUUID();
                            const inheritedGroup =
                              [...meanings]
                                .reverse()
                                .find((meaning) => meaning.meaning_group_id)
                                ?.meaning_group_id ?? groups[0]?.id;
                            onChange({
                              ...value,
                              ...(meaningGroupsAvailable
                                ? {
                                    meaning_groups:
                                      value.meaning_groups ?? groups
                                  }
                                : {}),
                              meanings: [
                                ...value.meanings,
                                newMeaning(
                                  code,
                                  meaningGroupsAvailable
                                    ? inheritedGroup
                                    : undefined,
                                  meaningMetadataAvailable,
                                  () => id
                                )
                              ]
                            });
                            selectMeaning(id);
                          }}
                        >
                          {t("add_meaning")}
                        </Button>
                      )
                    }
                  />
                  <div className="meaning-content">
                    {remainingNodes <= 0 && (
                      <Alert type="warning" title={t("meaning_draft_limit")} />
                    )}
                    {meanings.map((meaning, index) => {
                      const definitionPlan =
                        DEFAULT_DEFINITION_PLAN[
                          (meaning.level ??
                            "A1") as keyof typeof DEFAULT_DEFINITION_PLAN
                        ] ?? [];
                      const spelling = definitionDetailsAvailable
                        ? definitionSpelling(value, meaning.id, target)
                        : undefined;
                      const summary =
                        meaningSummary(meaning, target, medium, spelling) ||
                        t("dialect_pair_missing");
                      const meaningLabel = t("review_meaning", {
                        index: index + 1
                      });
                      const grammars = grammarAvailable
                        ? (value.grammar_structures ?? [])
                            .filter((g) =>
                              grammarSelectMatchesMeaning(g, meaning)
                            )
                            .map((g) => ({
                              value: g.id,
                              label: `${numbers.get(g.id)}. ${grammarText(g, target) || t("next_editor_no_dialect_content")}`
                            }))
                        : undefined;
                      const isExpanded = selectedId === meaning.id;
                      const dialect = getDialectProps?.(meaning.id);
                      const tags = equivalentCatalog.data?.tags;
                      const propertiesId =
                        dialect || meaningMetadataAvailable || tags?.length
                          ? `${propertiesPrefix}-${meaning.id}`
                          : undefined;
                      const open = !!propertiesId && properties === meaning.id;
                      const lockedMeaning =
                        !definitionAssociationsAvailable &&
                        hasDefinitionLinks(meaning);
                      return (
                        <MeaningDetail
                          key={meaning.id}
                          id={meaning.id}
                          index={index}
                          summary={summary}
                          active={isExpanded}
                          propertiesId={propertiesId}
                          dialect={dialect?.row}
                          propertiesOpen={open}
                          onToggleProperties={() =>
                            setProperties(open ? undefined : meaning.id)
                          }
                          deleteReason={
                            lockedMeaning
                              ? t("definition_link_permission_required")
                              : undefined
                          }
                          canDelete={
                            !disabled &&
                            !lockedMeaning &&
                            ((!meaningMetadataAvailable && !formPos) ||
                              meanings.length > 1)
                          }
                          onDelete={() => {
                            const other =
                              meanings[index + 1] ?? meanings[index - 1];
                            if (other) selectMeaning(other.id);
                            onChange((current) => ({
                              ...current,
                              meanings: current.meanings.filter(
                                (item) => item.id !== meaning.id
                              )
                            }));
                          }}
                        >
                          <div className="meaning-fields">
                            {meaningMetadataAvailable ? (
                              <AdminControls componentDisabled={disabled}>
                                {!meaning.part_of_speech && (
                                  <Space wrap>
                                    <span>{t("pos")}</span>
                                    <Select
                                      data-v3-field="part_of_speech"
                                      aria-label={`${meaningLabel} ${t("pos")}`}
                                      placeholder={t(
                                        "next_editor_pos_unspecified"
                                      )}
                                      options={partOfSpeechCodes.map(
                                        (value) => ({
                                          value,
                                          label: label(value)
                                        })
                                      )}
                                      onChange={(next: string) =>
                                        updateMeaningPos(meaning.id, next)
                                      }
                                    />
                                  </Space>
                                )}
                                <V3MeaningMetadataFields
                                  meaning={meaning}
                                  index={index}
                                  meaningLabels={meaningLabels}
                                  showAdvanced={false}
                                  catalogPos={catalog.data?.items.find(
                                    (part) =>
                                      part.code === meaning.part_of_speech
                                  )}
                                  groupOptions={groupOptions}
                                  groupsAvailable={meaningGroupsAvailable}
                                  subPosAvailable={grammarAvailable}
                                  onChange={(patch) =>
                                    updateMeaning(meaning.id, patch)
                                  }
                                />
                              </AdminControls>
                            ) : (
                              <Space wrap>
                                <span>{t("pos")}</span>
                                <Select
                                  data-v3-field="part_of_speech"
                                  aria-label={`${meaningLabel} ${t("pos")}`}
                                  placeholder={t("next_editor_pos_unspecified")}
                                  allowClear
                                  value={meaning.part_of_speech ?? undefined}
                                  disabled={disabled}
                                  options={partOfSpeechCodes.map((value) => ({
                                    value,
                                    label: label(value)
                                  }))}
                                  onChange={(next) => {
                                    updateMeaningPos(meaning.id, next);
                                  }}
                                />
                                {grammarAvailable && (
                                  <>
                                    <span>{t("sub_pos")}</span>
                                    <Select
                                      aria-label={`${meaningLabel} ${t("sub_pos")}`}
                                      disabled={disabled}
                                      placeholder={t(
                                        "next_editor_select_subpos"
                                      )}
                                      value={meaning.sub_pos || undefined}
                                      options={(() => {
                                        const item = catalog.data?.items.find(
                                          (part) =>
                                            part.code === meaning.part_of_speech
                                        );
                                        const parts = item?.sub_parts ?? [];
                                        return [
                                          ...(!item?.sub_pos_required
                                            ? [
                                                {
                                                  value: "",
                                                  label: t(
                                                    "next_editor_no_subpos"
                                                  )
                                                }
                                              ]
                                            : []),
                                          ...(meaning.sub_pos &&
                                          !parts.some(
                                            (part) =>
                                              part.code === meaning.sub_pos
                                          )
                                            ? [
                                                {
                                                  value: meaning.sub_pos,
                                                  label: t(
                                                    "next_editor_invalid_subpos"
                                                  ),
                                                  disabled: true
                                                }
                                              ]
                                            : []),
                                          ...parts.map((part) => ({
                                            value: part.code,
                                            label: localizedCatalogName(
                                              part,
                                              i18n.language
                                            )
                                          }))
                                        ];
                                      })()}
                                      onChange={(sub_pos: string) =>
                                        updateMeaning(meaning.id, {
                                          sub_pos
                                        })
                                      }
                                    />
                                  </>
                                )}
                                {meaningGroupsAvailable && (
                                  <span>{t("meaning_groups")}</span>
                                )}
                                {meaningGroupsAvailable && (
                                  <Select
                                    aria-label={t(
                                      meaningLabels
                                        ? "meaning_group_label"
                                        : "legacy_meaning_group_label",
                                      { index: index + 1 }
                                    )}
                                    disabled={disabled}
                                    placeholder={t("select_group")}
                                    value={
                                      meaning.meaning_group_id &&
                                      !groupOptions.some(
                                        (group) =>
                                          group.value ===
                                          meaning.meaning_group_id
                                      )
                                        ? undefined
                                        : (meaning.meaning_group_id ?? "")
                                    }
                                    options={[
                                      {
                                        value: "",
                                        label: t("no_meaning_group")
                                      },
                                      ...groupOptions
                                    ]}
                                    onChange={(id) => {
                                      const next = { ...meaning };
                                      if (id) next.meaning_group_id = id;
                                      else delete next.meaning_group_id;
                                      onChange({
                                        ...value,
                                        meaning_groups:
                                          value.meaning_groups ?? groups,
                                        meanings: value.meanings.map((row) =>
                                          row.id === meaning.id ? next : row
                                        )
                                      });
                                    }}
                                  />
                                )}
                              </Space>
                            )}

                            {propertiesId && (
                              <Card
                                id={propertiesId}
                                role="group"
                                aria-label={t("meaning_properties")}
                                className="meaning-properties"
                                size="small"
                                hidden={!open}
                              >
                                {open &&
                                  (meaningMetadataAvailable ||
                                    !!tags?.length) && (
                                    <div className="meaning-property-fields">
                                      {!!tags?.length && (
                                        <div className="meaning-property-tags">
                                          <span>{t("lex_meaning_tags")}</span>
                                          <Select
                                            mode="multiple"
                                            aria-label={
                                              meaningLabel + " " + t("lex_tags")
                                            }
                                            data-v3-field="tag_ids"
                                            data-v3-node-id={meaning.id}
                                            placeholder={t("lex_choose_tags")}
                                            disabled={contentDisabled}
                                            value={meaning.tag_ids ?? []}
                                            options={tags.map((tag) => ({
                                              value: tag.id,
                                              label: i18n.language.startsWith(
                                                "en"
                                              )
                                                ? tag.name_en
                                                : tag.name_zh
                                            }))}
                                            onChange={(tag_ids: string[]) =>
                                              updateMeaning(meaning.id, {
                                                tag_ids
                                              })
                                            }
                                          />
                                        </div>
                                      )}
                                      {meaningMetadataAvailable && (
                                        <AdminControls
                                          componentDisabled={disabled}
                                        >
                                          <V3MeaningAdvancedFields
                                            meaning={meaning}
                                            index={index}
                                            meaningLabels={meaningLabels}
                                            onChange={(patch) =>
                                              updateMeaning(meaning.id, patch)
                                            }
                                          />
                                        </AdminControls>
                                      )}
                                    </div>
                                  )}
                                {open && dialect && (
                                  <DialectEditor {...dialect} />
                                )}
                              </Card>
                            )}

                            {definitionDetailsAvailable ? (
                              <PartOfSpeechLabelsProvider
                                items={catalog.data?.items}
                              >
                                {[target, medium].map((locale) => (
                                  <DefinitionRows
                                    spelling={spelling}
                                    associationContext={
                                      definitionAssociationsAvailable &&
                                      requests &&
                                      locale === target
                                        ? { requests, mediumLocale: medium }
                                        : undefined
                                    }
                                    key={locale}
                                    scopeId={`${meaning.id}:${locale}`}
                                    rows={meaning.definitions}
                                    locale={locale}
                                    label={t(
                                      locale === target
                                        ? "snapshot_definition_en"
                                        : "snapshot_definition_zh"
                                    )}
                                    disabled={contentDisabled}
                                    remaining={remainingNodes}
                                    grammars={grammars}
                                    grammarDisabled={
                                      catalog.isPending || catalog.isError
                                    }
                                    registerLeaveGuard={registerLeaveGuard}
                                    onChange={(update) =>
                                      updateMeaning(meaning.id, (row) => ({
                                        definitions: update(row.definitions)
                                      }))
                                    }
                                  />
                                ))}
                              </PartOfSpeechLabelsProvider>
                            ) : (
                              <>
                                <ContentRows
                                  grouped
                                  rows={meaning.definitions}
                                  locale={target}
                                  label={t("snapshot_definition_en")}
                                  definition
                                  definitionTemplates={definitionPlan.filter(
                                    (plan) => plan.language === "en"
                                  )}
                                  grammars={grammars}
                                  textClassName="lexicon-next-sentence-text is-reading-size"
                                  disabled={contentDisabled}
                                  onChange={(definitions) =>
                                    updateMeaning(meaning.id, {
                                      definitions:
                                        definitions as NextDefinition[]
                                    })
                                  }
                                />
                                <ContentRows
                                  grouped
                                  rows={meaning.definitions}
                                  locale={medium}
                                  label={t("snapshot_definition_zh")}
                                  definition
                                  definitionTemplates={definitionPlan.filter(
                                    (plan) => plan.language === "zh"
                                  )}
                                  grammars={grammars}
                                  disabled={contentDisabled}
                                  onChange={(definitions) =>
                                    updateMeaning(meaning.id, {
                                      definitions:
                                        definitions as NextDefinition[]
                                    })
                                  }
                                />
                              </>
                            )}
                            {kind === "phrase" && componentUsagesAvailable && (
                              <PhraseComponentWords
                                spelling={dialectHeadword(
                                  value,
                                  meaning.id,
                                  target,
                                  "group-members"
                                )}
                                rows={meaning.component_usages ?? []}
                                canAdd={
                                  remainingComponentUsages(
                                    remainingNodes,
                                    meaning
                                  ) > 0
                                }
                                entryId={entryId}
                                target={target}
                                medium={medium}
                                requests={requests}
                                disabled={contentDisabled || !isExpanded}
                                onSelect={(literal, choice) => {
                                  const newId = crypto.randomUUID();
                                  onChange((current) => ({
                                    ...current,
                                    meanings: current.meanings.map((row) => {
                                      if (row.id !== meaning.id) return row;
                                      const component_usages = [
                                        ...(row.component_usages ?? [])
                                      ];
                                      const index = component_usages.findIndex(
                                        ({ usage }) => usage.literal === literal
                                      );
                                      if (
                                        index < 0 &&
                                        (!choice ||
                                          remainingComponentUsages(
                                            500 - draftNodeCount(current),
                                            row
                                          ) <= 0)
                                      )
                                        return row;
                                      const next: NextPhraseComponentUsage[] =
                                        choice
                                          ? [
                                              {
                                                target_source: "lexicon_next",
                                                usage: {
                                                  ...choice,
                                                  id:
                                                    component_usages[index]
                                                      ?.usage.id ?? newId,
                                                  literal
                                                }
                                              }
                                            ]
                                          : [];
                                      component_usages.splice(
                                        index < 0
                                          ? component_usages.length
                                          : index,
                                        index < 0 ? 0 : 1,
                                        ...next
                                      );
                                      return {
                                        ...row,
                                        component_usages
                                      };
                                    })
                                  }));
                                }}
                              />
                            )}
                            {equivalentMetadataAvailable ? (
                              <EquivalentRows
                                compact
                                key={medium}
                                meaning={meaning}
                                locale={medium}
                                disabled={contentDisabled}
                                catalog={equivalentCatalog.data}
                                loading={equivalentCatalog.isPending}
                                catalogError={equivalentCatalog.isError}
                                remaining={remainingNodes}
                                onRetry={() => {
                                  void equivalentCatalog.refetch();
                                }}
                                onChange={(patch) =>
                                  updateMeaning(meaning.id, patch)
                                }
                              />
                            ) : (
                              <ContentRows
                                grouped
                                rows={meaning.equivalents}
                                locale={medium}
                                label={t("eq_title")}
                                disabled={contentDisabled}
                                onChange={(equivalents) =>
                                  updateMeaning(meaning.id, { equivalents })
                                }
                              />
                            )}
                            {sentencesAvailable && requests && (
                              <MeaningSentenceExamples
                                detailsAvailable={sentenceDetailsAvailable}
                                associationsAvailable={
                                  sentenceAssociationsAvailable
                                }
                                ids={meaning.sentence_ids}
                                target={target}
                                medium={medium}
                                disabled={contentDisabled}
                                requests={requests}
                                registerLeaveGuard={registerLeaveGuard}
                                onChange={(sentence_ids) =>
                                  updateMeaning(meaning.id, {
                                    sentence_ids
                                  })
                                }
                              />
                            )}
                            {relationsAvailable && requests && entryId && (
                              <Relations
                                compact
                                rows={meaning.relations ?? []}
                                tags={equivalentCatalog.data?.tags}
                                assignments={meaning.relation_tags}
                                onTagsChange={(relation_tags) =>
                                  updateMeaning(meaning.id, {
                                    relation_tags
                                  })
                                }
                                entryId={entryId}
                                meaningId={meaning.id}
                                target={target}
                                medium={medium}
                                requests={requests}
                                disabled={contentDisabled}
                                onChange={(update) =>
                                  onChange((current) => ({
                                    ...current,
                                    meanings: current.meanings.map((row) =>
                                      row.id === meaning.id
                                        ? withRelations(
                                            row,
                                            update(row.relations ?? [])
                                          )
                                        : row
                                    )
                                  }))
                                }
                              />
                            )}
                          </div>
                        </MeaningDetail>
                      );
                    })}
                  </div>
                </div>
              </Flex>
            )
          };
        })}
      />
    </Flex>
  );
}

function withRelations(
  row: NextMeaning,
  relations: NonNullable<NextMeaning["relations"]>
): NextMeaning {
  const ids = new Set(relations.map((r) => r.id));
  return {
    ...row,
    relations,
    ...(row.relation_tags
      ? {
          relation_tags: row.relation_tags.filter((r) => ids.has(r.relation_id))
        }
      : {})
  };
}
