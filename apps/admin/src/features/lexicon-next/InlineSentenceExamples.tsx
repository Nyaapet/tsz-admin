import { useMeaningRemoval } from "./useMeaningRemoval";
import { useEditableLevels } from "@/features/lexicon-next/preA1";
import { useReloadProtection } from "@tsz/shared/recovery";
import { localizedCatalogName } from "@/features/dictionary/part-of-speech/catalog";
import {
  useLexiconEditorTranslation,
  lexiconLocaleLabel
} from "@/features/dictionary/i18n/editor";
import {
  lazy,
  Suspense,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import type { ComponentType } from "react";
import type {
  NextSentence,
  NextSentenceVariant,
  RichTextV2,
  SharedSentenceAnnotation
} from "@tsz/types";
import { MeaningEmptyState } from "./MeaningEmptyState";
import { Alert, Button, Card, Space, Tag } from "@tsz/ui/admin/display";
import {
  Checkbox,
  Input,
  InputNumber,
  Select,
  Slider
} from "@tsz/ui/admin/forms";
import { App, Popover } from "@tsz/ui/admin/overlays";
import {
  ChevronDown,
  MessageSquareText,
  Pencil,
  Plus,
  Trash2,
  Volume2
} from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { canAdminResourceAction } from "@tsz/shared/auth";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import {
  editRichText,
  toRichTextV2,
  withDefaultVoiceProfile
} from "@tsz/voice-editor/core";
import {
  PronunciationPreviewControls,
  PronunciationPreviewProvider
} from "@/features/dictionary/word-creation/PronunciationPreview";
import { VoiceEditorModal } from "@/features/dictionary/word-creation-v3/components/VoiceEditorModal";
import {
  SharedSentenceAssociationPicker,
  type SentenceTargetLabel
} from "@/features/sentences/SharedSentenceAssociationPicker";
import type { VoiceEditorProps } from "@tsz/voice-editor/types";
import { EntryDialectContext } from "@/features/settings/useDialectPreference";
import {
  adminAudioUploadAdapter,
  adminVoicePreviewAdapter,
  loadAdminVoiceRecommendations,
  voicePreviewIsMock
} from "@/features/dictionary/voice-editor/dataSource";
import { useAuthStore, usePermission } from "@/lib/auth";
import { env } from "@/lib/env";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import { MeaningSection } from "@/features/dictionary/word-creation-v3/components/V3MeaningSection";
import {
  freedomCategory,
  sentenceStyles,
  translationStyle,
  sentenceError
} from "./sentenceModel";
import {
  cleanSentenceVariant,
  newSentenceVariant,
  scopedSentenceVariant,
  useSentenceDraftWorkspace
} from "./sentenceDrafts";
import "./sentences.css";
const VoiceEditor = lazy(() =>
  import("@tsz/voice-editor/editor").then((m) => ({ default: m.VoiceEditor }))
);
const SentenceVoiceEditor = VoiceEditor as unknown as ComponentType<
  VoiceEditorProps<SharedSentenceAnnotation>
>;

function Taxonomy({
  showNames = false,
  values,
  options,
  label,
  disabled,
  onChange
}: {
  showNames?: boolean;
  values: string[];
  options: { id: string; name_zh: string; name_en: string }[];
  label: string;
  disabled: boolean;
  onChange: (ids: string[]) => void;
}) {
  const { t, i18n } = useLexiconEditorTranslation();
  const [open, setOpen] = useState(false);
  const names = new Map(
    options.map((item) => [item.id, localizedCatalogName(item, i18n.language)])
  );
  const selected = values
    .map((id) => names.get(id) ?? t("next_sentence_missing_option"))
    .join(i18n.language.startsWith("en") ? ", " : "、");
  const all = options.length > 0 && options.every((v) => values.includes(v.id));
  return (
    <label className="next-sentence-taxonomy">
      <span>{label}</span>
      <Popover
        title={label}
        trigger="click"
        open={open}
        onOpenChange={setOpen}
        content={
          <div className="lexicon-next-taxonomy-options">
            <Checkbox
              checked={all}
              indeterminate={!all && values.length > 0}
              disabled={disabled || !options.length}
              onChange={(e) =>
                onChange(e.target.checked ? options.map((v) => v.id) : [])
              }
            >
              {showNames ? t("lex_all_tags") : t("next_sentence_all_general")}
            </Checkbox>
            {options.map((v) => (
              <Checkbox
                key={v.id}
                checked={values.includes(v.id)}
                disabled={disabled}
                onChange={(e) =>
                  onChange(
                    e.target.checked
                      ? [...values, v.id]
                      : values.filter((id) => id !== v.id)
                  )
                }
              >
                {localizedCatalogName(v, i18n.language)}
              </Checkbox>
            ))}
            <Button size="small" onClick={() => setOpen(false)}>
              {t("next_sentence_confirm_selection")}
            </Button>
          </div>
        }
      >
        <Button
          aria-label={t("next_sentence_choose", { label })}
          disabled={disabled}
          aria-expanded={open}
        >
          {!values.length ? (
            t("next_editor_unselected")
          ) : showNames ? (
            <span className="next-sentence-tag-names" title={selected}>
              {selected}
            </span>
          ) : all ? (
            t("next_sentence_general")
          ) : values.length === 1 ? (
            selected
          ) : (
            t("next_sentence_partly_selected")
          )}
          <ChevronDown size={14} />
        </Button>
      </Popover>
    </label>
  );
}

function InlineSentenceCard({
  index: exampleIndex,
  source,
  target,
  medium,
  requests,
  disabled,
  associationsAvailable,
  onRemove,
  registerLeaveGuard
}: {
  index: number;
  source: NextSentence;
  target: string;
  medium: string;
  requests: LexiconNextRequests;
  disabled: boolean;
  associationsAvailable: boolean;
  onRemove: () => void;
  registerLeaveGuard?: (guard?: () => Promise<boolean>) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const fieldId = useId();
  const removal = useMeaningRemoval();
  const [details, setDetails] = useState(false);
  const workspace = useSentenceDraftWorkspace()!;
  const actor = useAuthStore((s) => s.profile);
  const canCreate = usePermission("sentences.create");
  const editableLevels = useEditableLevels();
  const editable =
    !disabled &&
    (source.revision === 0
      ? canCreate
      : canAdminResourceAction(actor, "sentences", "edit", source.owner_id));
  const catalog = useQuery({
    queryKey: ["admin-lexicon-next", "equivalent-catalog"],
    queryFn: requests.equivalentCatalog,
    staleTime: 5 * 60 * 1000,
    retry: false
  });
  const saved = source.draft.variants.find((v) => v.locale === target);
  const [blank] = useState(() => newSentenceVariant(target));
  const [translationPlaceholder] = useState(() => ({
    id: crypto.randomUUID(),
    locale: medium,
    style: "word_for_word" as const,
    content: { version: 2 as const, text: "", annotations: [] },
    metadata: { freedom: 0, sources: [] }
  }));
  const scoped = saved ? scopedSentenceVariant(saved, medium) : blank;
  const value = scoped.translations.length
    ? scoped
    : { ...scoped, translations: [translationPlaceholder] };

  const metadata = value.metadata ?? {
    register_ids: [],
    domain_ids: [],
    tag_ids: [],
    sources: []
  };
  const update = (next: NextSentenceVariant) => workspace.update(source, next);
  const [advanced, setAdvanced] = useState<NextSentenceVariant>();
  const [advancedDirty, setAdvancedDirty] = useState(false);
  useReloadProtection(
    "inline-sentence-editor",
    advanced && advancedDirty ? "dirty" : "clean"
  );
  const advancedInitial = useRef("");
  const { modal } = App.useApp();
  const [localError, setLocalError] = useState<string>();
  const [targetLabels, setTargetLabels] = useState<
    Record<string, SentenceTargetLabel>
  >({});
  const canUpload = usePermission("speech.upload_audio");
  const previewAdapter = useMemo(
    () => ({ ...adminVoicePreviewAdapter, generateAudio: undefined }),
    []
  );
  useLayoutEffect(() => {
    if (!advanced || !registerLeaveGuard) return;
    registerLeaveGuard(async () => {
      if (!advancedDirty) {
        setAdvanced(undefined);
        return true;
      }
      return new Promise<boolean>((resolve) =>
        modal.confirm({
          title: t("next_sentence_discard_unapplied"),
          okText: t("next_editor_discard_edits"),
          cancelText: t("next_editor_continue"),
          onOk: () => {
            setAdvanced(undefined);
            resolve(true);
          },
          onCancel: () => resolve(false)
        })
      );
    });
    return () => registerLeaveGuard(undefined);
  }, [advanced, advancedDirty, modal, registerLeaveGuard, t]);
  const setAdvancedValue = (patch: Partial<NextSentenceVariant>) =>
    setAdvanced((current) => (current ? { ...current, ...patch } : current));
  useLayoutEffect(() => {
    if (advanced)
      setAdvancedDirty(JSON.stringify(advanced) !== advancedInitial.current);
  }, [advanced]);
  const original = workspace.base
    .find((v) => v.id === source.id)
    ?.draft.variants.find((v) => v.locale === target);
  const fieldError = workspace.attempted
    ? !value.content.text.trim()
      ? t("next_sentence_original_required")
      : sentenceError(cleanSentenceVariant(value), t)
    : undefined;
  const canCompact =
    source.revision > 0 &&
    !!value.content.text.trim() &&
    !!value.level &&
    value.translations.length === 1 &&
    !!value.translations[0]?.content.text.trim() &&
    !fieldError &&
    !catalog.isError;
  const compact = canCompact && !details;
  const changed =
    !original ||
    JSON.stringify([
      original.content,
      original.voice_profile,
      original.associations
    ]) !==
      JSON.stringify([value.content, value.voice_profile, value.associations]);
  const openOriginalEditor = () => {
    const next = structuredClone(value);
    advancedInitial.current = JSON.stringify(next);
    setLocalError(undefined);
    setAdvanced(next);
    setAdvancedDirty(false);
  };
  return (
    <Card
      size="small"
      className="next-sentence-inline-card"
      data-compact={compact || undefined}
      data-sentence-id={source.id}
      data-sentence-variant-id={value.id}
      data-v3-node-id={source.id}
      tabIndex={-1}
    >
      <div className="next-sentence-entry-content">
        <div className="next-sentence-field-heading">
          <label htmlFor={`${fieldId}-original`}>
            {t("next_sentence_original")}
          </label>
          {canCompact && (
            <Button
              type="text"
              size="small"
              aria-expanded={!compact}
              onClick={() => setDetails(!details)}
            >
              {t(
                compact ? "meaning_sentence_options" : "meaning_sentence_less"
              )}
            </Button>
          )}
          <Button
            type="text"
            danger
            size="small"
            aria-label={t("next_sentence_unreference")}
            title={t("next_sentence_unreference")}
            disabled={disabled}
            icon={<Trash2 />}
            onClick={() =>
              removal.example({
                source,
                index: exampleIndex,
                target,
                medium,
                remove: onRemove,
                catalog: catalog.data,
                workspace
              })
            }
          />
        </div>
        <Space.Compact block>
          {changed ? (
            <Button
              icon={<Volume2 />}
              disabled
              aria-label={t("next_sentence_pending_save")}
            />
          ) : (
            <PronunciationPreviewControls
              pronunciationId={value.id}
              recommendationArea="example"
              playbackOnly
              assetOnly
              dialect={target === "en-GB" ? "uk" : "us"}
              ariaLabelPrefix={t("next_sentence_example")}
              content={toRichTextV2(value.content)}
              voiceProfile={value.voice_profile}
              audioAssets={value.audio_assets}
            />
          )}
          <Button
            id={`${fieldId}-original`}
            data-v3-field="audio_assets"
            className={`next-sentence-original-trigger${workspace.attempted && !value.content.text.trim() ? " is-invalid" : ""}`}
            block
            icon={<Pencil />}
            iconPlacement="end"
            aria-label={t("next_sentence_edit_original", {
              locale: lexiconLocaleLabel(target, t)
            })}
            aria-invalid={workspace.attempted && !value.content.text.trim()}
            disabled={!editable}
            onClick={openOriginalEditor}
          >
            <RichTextReadOnly
              className={`next-sentence-original-content ${value.content.text ? "lexicon-next-sentence-text is-reading-size" : "is-empty"}`}
              value={value.content}
              emptyText={t("next_sentence_enter_example", {
                locale: lexiconLocaleLabel(target, t)
              })}
            />
          </Button>
        </Space.Compact>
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
        <div className="next-sentence-taxonomies">
          <label className="next-sentence-grade">
            <span>{t("next_sentence_difficulty")}</span>
            <Select
              aria-label={t("next_sentence_level")}
              data-v3-field="level"
              virtual={false}
              value={value.level || undefined}
              placeholder={t("next_sentence_select_level")}
              aria-invalid={workspace.attempted && !value.level}
              status={workspace.attempted && !value.level ? "error" : undefined}
              disabled={!editable}
              options={editableLevels.map((value) => ({
                value,
                label: value
              }))}
              onChange={(level) => update({ ...value, level })}
            />
          </label>
          <Taxonomy
            label={t("next_sentence_register")}
            values={metadata.register_ids}
            options={catalog.data?.registers ?? []}
            disabled={!editable || !catalog.data}
            onChange={(register_ids) =>
              update({ ...value, metadata: { ...metadata, register_ids } })
            }
          />
          <Taxonomy
            label={t("next_sentence_domain")}
            values={metadata.domain_ids}
            options={catalog.data?.domains ?? []}
            disabled={!editable || !catalog.data}
            onChange={(domain_ids) =>
              update({ ...value, metadata: { ...metadata, domain_ids } })
            }
          />
          <Taxonomy
            showNames
            label={t("lex_tags")}
            values={metadata.tag_ids ?? []}
            options={catalog.data?.tags ?? []}
            disabled={!editable || !catalog.data?.tags?.length}
            onChange={(tag_ids) =>
              update({ ...value, metadata: { ...metadata, tag_ids } })
            }
          />
        </div>
        <div className="next-sentence-translation-stack">
          {value.translations.map((row, index) => {
            const kind = translationStyle(row);
            const freedom = row.metadata?.freedom ?? 0;
            const setFreedom = (freedom: number | null) =>
              update({
                ...value,
                translations: value.translations.map((v) =>
                  v.id === row.id
                    ? {
                        ...v,
                        style: freedomCategory(freedom ?? 0) ?? v.style,
                        metadata: {
                          sources: v.metadata?.sources ?? [],
                          freedom: freedom ?? 0
                        }
                      }
                    : v
                )
              });
            return (
              <div className="next-sentence-inline-translation" key={row.id}>
                <div className="next-sentence-translation-heading">
                  <div className="next-sentence-translation-label">
                    <label htmlFor={`${fieldId}-translation-${row.id}`}>
                      {t("next_sentence_chinese_translation_index", {
                        index: index + 1
                      })}
                    </label>
                    <Tag>
                      {kind
                        ? t(sentenceStyles[kind])
                        : t("next_sentence_translation_invalid_freedom")}
                    </Tag>
                  </div>
                  <div className="next-sentence-inline-freedom">
                    <label htmlFor={`${fieldId}-freedom-${row.id}`}>
                      {t("next_sentence_freedom")}
                    </label>
                    <div className="next-sentence-freedom-slider">
                      <Slider
                        ariaLabelForHandle={t("next_sentence_freedom_slider", {
                          index: index + 1
                        })}
                        min={0}
                        max={100}
                        step={0.1}
                        value={freedom}
                        disabled={!editable}
                        onChange={setFreedom}
                      />
                    </div>
                    <InputNumber
                      id={`${fieldId}-freedom-${row.id}`}
                      suffix="%"
                      controls={false}
                      aria-label={t("next_sentence_freedom_index", {
                        index: index + 1
                      })}
                      aria-invalid={
                        workspace.attempted &&
                        freedom != null &&
                        !freedomCategory(freedom)
                      }
                      status={
                        workspace.attempted &&
                        freedom != null &&
                        !freedomCategory(freedom)
                          ? "error"
                          : undefined
                      }
                      value={freedom}
                      min={0}
                      max={100}
                      step={0.1}
                      disabled={!editable}
                      onChange={(v) =>
                        setFreedom(v === null ? null : Number(v))
                      }
                    />
                  </div>
                  <Button
                    type="text"
                    size="small"
                    danger
                    icon={<Trash2 />}
                    aria-label={t("next_sentence_remove_translation_index", {
                      index: index + 1
                    })}
                    disabled={!editable}
                    onClick={() =>
                      removal.translation(row, index, () =>
                        update({
                          ...value,
                          translations: value.translations.filter(
                            (v) => v.id !== row.id
                          )
                        })
                      )
                    }
                  />
                </div>
                <div>
                  <Input.TextArea
                    id={`${fieldId}-translation-${row.id}`}
                    data-v3-node-id={row.id}
                    data-v3-field="translations"
                    autoSize={{ minRows: compact ? 1 : 2 }}
                    aria-label={t("next_sentence_translation_body", {
                      index: index + 1,
                      locale: lexiconLocaleLabel(medium, t)
                    })}
                    aria-invalid={
                      workspace.attempted &&
                      !row.content.text.trim() &&
                      (freedom !== 0 || !!row.metadata?.sources.length)
                    }
                    value={row.content.text}
                    disabled={!editable}
                    onChange={(e) =>
                      update({
                        ...value,
                        translations: value.translations.map((v) =>
                          v.id === row.id
                            ? {
                                ...v,
                                content: editRichText(v.content, e.target.value)
                              }
                            : v
                        )
                      })
                    }
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>
      <Button
        block
        type="dashed"
        className="word-section-add-button"
        icon={<Plus />}
        disabled={!editable}
        onClick={() =>
          update({
            ...value,
            translations: [
              ...value.translations,
              {
                id: crypto.randomUUID(),
                locale: medium,
                style: "word_for_word",
                content: { version: 2, text: "", annotations: [] },
                metadata: { freedom: 0, sources: [] }
              }
            ]
          })
        }
      >
        {t("next_sentence_add_translation")}
      </Button>
      {fieldError && <Alert type="error" title={fieldError} />}
      {!editable && !disabled && (
        <span className="lexicon-next-muted">{t("next_sentence_no_edit")}</span>
      )}
      <VoiceEditorModal
        entryText
        open={!!advanced}
        title={t("next_sentence_edit_for_locale", {
          locale: lexiconLocaleLabel(target, t)
        })}
        width={960}
        onCancel={() => setAdvanced(undefined)}
      >
        {advanced && (
          <Suspense
            fallback={
              <span className="forms-editor-loading" role="status">
                {t("next_editor_loading_editor")}
              </span>
            }
          >
            <SentenceVoiceEditor
              mode="grammar"
              textRole="example"
              contextLabel={t("next_sentence_original_for_locale", {
                locale: lexiconLocaleLabel(target, t)
              })}
              locale={target as "en-GB" | "en-US"}
              recommendationArea="example"
              value={toRichTextV2(advanced.content)}
              textLinks={
                associationsAvailable
                  ? (advanced.associations ?? [])
                  : undefined
              }
              renderAssociationPicker={
                associationsAvailable
                  ? (pickerProps) => (
                      <SharedSentenceAssociationPicker
                        {...pickerProps}
                        dialect={target === "en-GB" ? "uk" : "us"}
                        nextRequests={requests}
                        matchByKind
                        nextTargetLocale={target}
                        nextMediumLocale={medium}
                        labels={targetLabels}
                        onTargetLabel={(key, label) =>
                          setTargetLabels((current) => ({
                            ...current,
                            [key]: label
                          }))
                        }
                      />
                    )
                  : undefined
              }
              voiceProfile={withDefaultVoiceProfile(
                advanced.voice_profile,
                "example"
              )}
              onChange={(content: RichTextV2, associations) =>
                setAdvancedValue({
                  content,
                  ...(associationsAvailable
                    ? { associations: associations ?? [] }
                    : {})
                })
              }
              onVoiceProfileChange={(voice_profile) =>
                setAdvancedValue({ voice_profile })
              }
              speechSettingsEnabled
              previewEnabled={env.VOICE_PREVIEW}
              previewAdapter={previewAdapter}
              previewIsMock={voicePreviewIsMock}
              loadRecommendations={loadAdminVoiceRecommendations}
              showAudioUpload
              audioUploadAllowed={canUpload}
              audioUploadAdapter={
                env.VOICE_AUDIO_UPLOAD ? adminAudioUploadAdapter : undefined
              }
              audioAssets={advanced.audio_assets}
              onAudioAssetsChange={(audio_assets) =>
                setAdvancedValue({ audio_assets })
              }
              allowTextOnlyCompletion
              renderActions={(ready, prepare, capture) => (
                <Space>
                  <Button onClick={() => setAdvanced(undefined)}>
                    {t("cancel")}
                  </Button>
                  <Button
                    type="primary"
                    disabled={!ready}
                    onClick={() => {
                      if (prepare && !prepare()) return;
                      try {
                        const next = capture?.();
                        update({
                          ...advanced,
                          content: next?.value ?? advanced.content,
                          ...(associationsAvailable
                            ? {
                                associations:
                                  advanced.associations ?? next?.textLinks ?? []
                              }
                            : {}),
                          voice_profile:
                            next?.voiceProfile ?? advanced.voice_profile,
                          audio_assets:
                            next?.audioAssets ?? advanced.audio_assets
                        });
                        setAdvanced(undefined);
                      } catch {
                        setLocalError(t("next_sentence_edit_incomplete"));
                      }
                    }}
                  >
                    {t("next_sentence_apply")}
                  </Button>
                  {localError && <span role="alert">{localError}</span>}
                </Space>
              )}
            />
          </Suspense>
        )}
      </VoiceEditorModal>
    </Card>
  );
}

export function InlineSentenceExamples({
  ids = [],
  target,
  medium,
  requests,
  disabled,
  associationsAvailable = false,
  onChange,
  onPick,
  registerLeaveGuard
}: {
  ids?: string[];
  target: string;
  medium: string;
  requests: LexiconNextRequests;
  disabled: boolean;
  associationsAvailable?: boolean;
  onChange: (ids: string[]) => void;
  onPick: () => void;
  registerLeaveGuard?: (guard?: () => Promise<boolean>) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const catalog = useQuery({
    queryKey: ["admin-lexicon-next", "equivalent-catalog"],
    queryFn: requests.equivalentCatalog,
    staleTime: 5 * 60 * 1000,
    retry: false
  });
  const workspace = useSentenceDraftWorkspace()!;
  const actor = useAuthStore((s) => s.profile);
  const canRead = usePermission("sentences.access");
  const canCreate = usePermission("sentences.create");
  const [collapsed, setCollapsed] = useState(false);
  return (
    <MeaningSection
      headerAction={
        <div className="next-sentence-section-actions">
          <Button
            type="default"
            size="small"
            className="meaning-add-row"
            icon={<Plus />}
            disabled={disabled || !canRead || !canCreate || catalog.isPending}
            onClick={() => {
              const id = workspace.add(target, actor?.id ?? "", catalog.data);
              onChange([...ids, id]);
              setCollapsed(false);
            }}
          >
            {t("panel_add_example")}
          </Button>
          <Button
            type="default"
            size="small"
            className="meaning-add-row"
            disabled={disabled || !canRead}
            onClick={() => {
              setCollapsed(false);
              onPick();
            }}
          >
            {t("next_sentence_pick_existing")}
          </Button>
        </div>
      }
      label={t("next_sentence_section_title")}
      count={ids.length}
      unit={t(
        ids.length === 1 ? "meaning_content_one" : "next_editor_content_unit"
      )}
      collapsed={collapsed}
      onToggle={() => setCollapsed(!collapsed)}
    >
      <EntryDialectContext.Provider
        value={target === "en-GB" ? "en-GB" : "en-US"}
      >
        <PronunciationPreviewProvider>
          <div className="next-sentence-inline-list">
            {!canRead ? (
              <Alert type="warning" title={t("next_sentence_no_read")} />
            ) : (
              ids.map((id, index) =>
                workspace.resources[id] ? (
                  <InlineSentenceCard
                    index={index}
                    key={`${id}:${target}:${medium}`}
                    source={workspace.resources[id]!}
                    target={target}
                    medium={medium}
                    requests={requests}
                    disabled={disabled}
                    associationsAvailable={associationsAvailable}
                    onRemove={() => onChange(ids.filter((v) => v !== id))}
                    registerLeaveGuard={registerLeaveGuard}
                  />
                ) : (
                  <Alert
                    key={id}
                    type="error"
                    title={t("next_sentence_linked_not_loaded")}
                  />
                )
              )
            )}
          </div>
          {disabled && canRead && !ids.length && (
            <MeaningEmptyState
              icon={MessageSquareText}
              description={t("panel_no_linked_examples_yet")}
            />
          )}
        </PronunciationPreviewProvider>
      </EntryDialectContext.Provider>
    </MeaningSection>
  );
}
