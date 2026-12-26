import { createContext, useContext, useMemo, useState } from "react";
import { ChevronDown, ChevronUp, Layers, ListTree } from "lucide-react";
import {
  expandFormContents,
  regionalVariants,
  pronunciationPlaybackSource,
  pronunciationSynthesisOrDefault,
  synthesisForLocale,
  speechAccentGroup
} from "@tsz/shared";
import type {
  NextMeaning,
  WordConcreteFormV3,
  WordPronunciationV3,
  WordCommonFormVariantV3,
  WordUkFormVariantV3,
  WordUsFormVariantV3
} from "@tsz/types";
import { Alert, Button, Empty, Tag } from "@tsz/ui/admin/display";
import { Segmented } from "@tsz/ui/admin/forms";
import { Drawer } from "@tsz/ui/admin/overlays";
import { RichTextReadOnly } from "@tsz/voice-editor/reader";
import { useLexiconEditorTranslation } from "../dictionary/i18n/editor";
import { useFormTypeLabel } from "../dictionary/part-of-speech/FormTypeLabels";
import { PronunciationPreviewControls } from "../dictionary/word-creation/PronunciationPreview";
import { preferredLocaleRows } from "./model";
import { ReviewForms } from "./Preview";
import {
  appliesToMeaning,
  applicableGroups,
  reviewFormGroups
} from "./reviewForms";
import type { ReviewProps } from "./ReviewWorkspace";
import "./review-pronunciation.css";

type Accent = "uk" | "us";
// Ephemeral, checked-revision-only references. Never attach them to the editable model.
const CheckedAudio = createContext<ReadonlyMap<string, string>>(new Map());
type Variant =
  WordCommonFormVariantV3 | WordUkFormVariantV3 | WordUsFormVariantV3;
type Panel = "forms" | "voices";
function Transcription({ text }: { text: string }) {
  return text.trim() ? (
    <span className="tsz-phonetics">
      {text.startsWith("/") ? text : "/" + text + "/"}
    </span>
  ) : (
    <>—</>
  );
}
function Reading({
  side,
  variant,
  reading,
  label,
  detail = false
}: {
  side: Accent;
  variant: Variant;
  reading: WordPronunciationV3;
  label: string;
  detail?: boolean;
}) {
  const { t } = useLexiconEditorTranslation();
  const locale = side === "uk" ? "en-GB" : "en-US";
  const { content, profile, assetId } = pronunciationPlaybackSource(
    variant.spelling,
    reading,
    variant.spelling_speech,
    locale,
    variant.dialect
  );
  const settings = synthesisForLocale(
    pronunciationSynthesisOrDefault(reading),
    locale,
    variant.dialect
  );
  const spelling =
    reading.synthesis?.[side]?.spelling_speech ?? variant.spelling_speech;
  const clips = useContext(CheckedAudio);
  const prepared =
    clips.get(reading.id + ":" + locale) ??
    (settings.use_spelling ? clips.get(variant.id + ":" + locale) : undefined);
  // The selected source owns playback. The raw list may still contain a
  // default recording from a previous source, including when sound is off.
  const selectedAsset =
    settings.source === "none" ? undefined : (prepared ?? assetId);
  const recording =
    selectedAsset &&
    (reading.audio_assets?.some((a) => a.id === selectedAsset) ||
      spelling?.audio_assets?.some((a) => a.id === selectedAsset));
  const voices =
    profile?.voices.filter(
      (v) =>
        v.enabled &&
        (!v.locale || speechAccentGroup(v.locale, v.accent) === side)
    ) ?? [];
  const source =
    recording || settings.source === "upload"
      ? t("forms_recording")
      : settings.source === "none"
        ? t("review_no_source")
        : settings.use_spelling
          ? t("spelling")
          : settings.alphabet.toUpperCase();
  const audio = (
    <span className={"review-audio " + side}>
      <PronunciationPreviewControls
        pronunciationId={reading.id}
        playbackOnly
        assetOnly
        dialect={side}
        ariaLabelPrefix={
          label + " " + t(side === "uk" ? "dialect_uk" : "dialect_us")
        }
        content={content}
        audioAssetId={selectedAsset}
        disabled={!selectedAsset}
        size="small"
      />
      <span>{t(side === "uk" ? "forms_uk_short" : "forms_us_short")}</span>
    </span>
  );
  if (!detail) return audio;
  return (
    <>
      <span role="cell">
        {reading.style ? t(`reading_${reading.style}`) : "—"}
      </span>
      <span role="cell">
        <Transcription text={reading.dict_phonetic} />
      </span>
      <span role="cell" className="tsz-phonetics">
        {reading.actual_pron_rich ? (
          <RichTextReadOnly value={reading.actual_pron_rich} emptyText="—" />
        ) : (
          <Transcription text={reading.actual_pron} />
        )}
      </span>
      <span role="cell">
        {source}
        {voices.map((v, i) => (
          <small key={i}>
            {v.version_name && v.version_name !== v.voice_id
              ? v.version_name + " · "
              : ""}
            {v.voice_id} · {(1 + v.rate_percent / 100).toFixed(2)}× ·{" "}
            {v.volume_percent ?? 100}%
          </small>
        ))}
      </span>
      <span role="cell">{audio}</span>
    </>
  );
}
function Readings({
  form,
  side
}: {
  form: WordConcreteFormV3 & { ordinal?: number };
  side: Accent;
}) {
  const { t } = useLexiconEditorTranslation();
  const type = useFormTypeLabel()(form.form_type);
  const label = (
    <>
      {type}
      {form.ordinal && <sup>{form.ordinal}</sup>}
    </>
  );
  const variants = regionalVariants(form.regional_variants, side);
  return (
    <>
      {variants.map((v) =>
        v.pronunciations.length ? (
          v.pronunciations.map((r, i) => (
            <div role="row" className="review-form-row" key={v.id + ":" + r.id}>
              <span role="cell">
                {label}{" "}
                <strong className="tsz-words">{v.spelling || "—"}</strong>
              </span>
              <Reading
                side={side}
                detail
                variant={v}
                reading={r}
                label={[type, form.ordinal, v.spelling, i + 1]
                  .filter(Boolean)
                  .join(" ")}
              />
            </div>
          ))
        ) : (
          <p key={v.id}>
            {label} · {v.spelling} · {t("no_pronunciation")}
          </p>
        )
      )}
      {!variants.length && (
        <p>
          {label} · {t("no_pronunciation")}
        </p>
      )}
    </>
  );
}

export function ReviewPronunciation({
  dialectDraft: draft,
  playbackForms,
  view,
  activePos,
  glosses,
  spellingChanged,
  feedback,
  dirty,
  selectAccent,
  meaning,
  selectPos,
  selectMeaning,
  posName,
  formQuestionsAvailable,
  onEditForms,
  revision,
  published
}: ReviewProps & {
  activePos?: string;
  glosses: string[];
  selectAccent: (locale: "en-GB" | "en-US") => void;
  meaning?: NextMeaning;
  selectPos: (code: string) => void;
  selectMeaning: (id: string) => void;
  posName: (code: string) => string;
}) {
  const { t } = useLexiconEditorTranslation();
  const formName = useFormTypeLabel();
  const tracks = feedback?.formAudio;
  const clips = useMemo(
    () =>
      new Map(
        !published && !dirty
          ? tracks?.map(
              (c) => [c.target_id + ":" + c.locale, c.asset_id] as const
            )
          : []
      ),
    [tracks, dirty, published]
  );
  const [panel, show] = useState<Panel>();
  const [collapsed, collapse] = useState(false);
  const [preferred, setGroup] = useState<{ id: string; meaningId?: string }>();
  const editor = playbackForms ?? draft.form_editor;
  const parts = useMemo(
    () =>
      editor
        ? expandFormContents(editor).pos.map((p) => ({
            ...p,
            groups: reviewFormGroups(p)
          }))
        : [],
    [editor]
  );
  const pos = parts.find((p) => p.pos === activePos) ?? parts[0];
  const [side, selectSide] = useState<Accent>();
  const current: Accent = view.target_locale === "en-US" ? "us" : "uk";
  const detailSide = side ?? current;
  const legacy = preferredLocaleRows(draft.forms, view.target_locale);
  if (!pos)
    return (
      <div className="review-legacy">
        {spellingChanged && (
          <Alert type="warning" title={t("review_spelling_changed")} />
        )}
        <h2>{t("review_forms_title")}</h2>
        <ReviewForms rows={view.forms} />
      </div>
    );
  const groups = pos.groups;
  const relevant = applicableGroups(
    groups,
    meaning?.part_of_speech === pos.pos ? meaning.form_group_ids : undefined
  );
  const group =
    groups.find(
      (g) => g.id === preferred?.id && preferred.meaningId === meaning?.id
    ) ??
    relevant[0] ??
    groups[0];
  const forms = group?.forms ?? [];
  const distinct = forms.some((f) => f.regional_variants.mode !== "common");
  const options = [
    { value: "uk" as const, label: t("dialect_uk") },
    { value: "us" as const, label: t("dialect_us") }
  ];
  const groupLabel = (g: (typeof groups)[number]) =>
    g.number
      ? t("review_group_name", { index: g.number }) +
        " · " +
        t(g.scope === "dedicated" ? "review_dedicated" : "review_general")
      : t("review_ungrouped");
  const exclusions = new Set(
    draft.form_question_eligibility
      ?.filter((r) => !r.eligible)
      .map((r) => r.form_id)
  );
  const bindings =
    draft.form_editor?.pos.flatMap((p) =>
      p.forms.map((f) => ({ ...f, pos: p.pos }))
    ) ?? [];
  const cells =
    panel === "forms"
      ? [
          t("form_name"),
          t("review_uk_form"),
          t("review_us_form"),
          t("review_regular_label"),
          t("review_form_shared"),
          ...(formQuestionsAvailable ? [t("review_question")] : [])
        ]
      : [
          t("spelling"),
          t("reading"),
          t("dictionary_phonetic"),
          t("actual_pronunciation"),
          [t("forms_source"), t("rate"), t("volume")].join(" · "),
          t("voice_source")
        ];
  return (
    <CheckedAudio.Provider value={clips}>
      <div className="review-form-tools">
        <Button
          type="text"
          size="small"
          icon={<Layers />}
          onClick={() => {
            selectSide(current);
            show("forms");
          }}
        >
          {t("review_forms")}
        </Button>
        <Button
          type="text"
          size="small"
          icon={<ListTree />}
          onClick={() => {
            selectSide(current);
            show("voices");
          }}
        >
          {t("review_voices")}
        </Button>
      </div>
      {spellingChanged && (
        <Alert type="warning" title={t("review_spelling_changed")} />
      )}
      <section
        aria-label={t("review_forms_title")}
        className={
          "review-pronunciation" +
          (groups.length > 1 || distinct || parts.length > 2
            ? " has-options"
            : "") +
          (collapsed ? " folded" : "")
        }
      >
        <div className="review-form-select">
          <h2>
            <Button
              type="text"
              aria-expanded={!collapsed}
              onClick={() => collapse(!collapsed)}
            >
              {t("review_forms_title")}
              {collapsed ? <ChevronDown /> : <ChevronUp />}
            </Button>
          </h2>
          {parts.length > 1 ? (
            <Segmented
              aria-label={t("review_form_pos")}
              value={pos.pos}
              options={parts.map((p) => ({
                value: p.pos,
                label: posName(p.pos) + " " + p.forms.length
              }))}
              onChange={(v) => {
                setGroup(undefined);
                selectPos(v);
                collapse(false);
              }}
            />
          ) : (
            <Tag>{posName(pos.pos)}</Tag>
          )}
          {groups.length > 1 && group && (
            <Segmented
              aria-label={t("review_group_scope")}
              value={group.id}
              options={groups.map((g) => ({
                value: g.id,
                label: groupLabel(g)
              }))}
              onChange={(id) => {
                const g = groups.find((g) => g.id === id);
                const m = draft.meanings.find(
                  (m) =>
                    m.part_of_speech === pos.pos &&
                    g &&
                    appliesToMeaning(g, m.form_group_ids)
                );
                if (m && m.id !== meaning?.id) selectMeaning(m.id);
                setGroup({ id, meaningId: m?.id ?? meaning?.id });
              }}
            />
          )}
          {distinct && (
            <Segmented
              aria-label={t("forms_dialect")}
              value={current}
              options={options}
              onChange={(v) => selectAccent(v === "uk" ? "en-GB" : "en-US")}
            />
          )}
        </div>
        {!collapsed &&
          (forms.length ? (
            <ul className="review-form-strip">
              {forms.map((form) => {
                const variants = regionalVariants(
                    form.regional_variants,
                    current
                  ),
                  v = variants[0],
                  r = v?.pronunciations[0];
                const label = formName(form.form_type);
                const count = variants.reduce(
                  (sum, x) => sum + x.pronunciations.length,
                  0
                );
                return (
                  <li key={form.id}>
                    <span className="review-form-type">
                      {label}
                      {form.ordinal && <sup>{form.ordinal}</sup>}
                    </span>
                    <div className="review-form-spelling">
                      <strong className="tsz-words">
                        {v?.spelling || "—"}
                      </strong>
                      <Transcription text={r?.dict_phonetic ?? ""} />
                      {(count > 1 || variants.length > 1) && (
                        <Button
                          type="link"
                          size="small"
                          onClick={() => {
                            selectSide(current);
                            show("voices");
                          }}
                        >
                          {t("review_reading_count", { count })}
                        </Button>
                      )}
                    </div>
                    <div className="review-form-plays">
                      {v && r ? (
                        (v.dialect === "common"
                          ? (["uk", "us"] as const)
                          : [current]
                        ).map((a) => (
                          <Reading
                            key={a}
                            label={[label, form.ordinal, v.spelling]
                              .filter(Boolean)
                              .join(" ")}
                            reading={r}
                            variant={v}
                            side={a}
                          />
                        ))
                      ) : (
                        <small>{t("no_pronunciation")}</small>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty description={t("review_forms_empty")} />
          ))}
      </section>
      {legacy.length > 0 && <ReviewForms rows={legacy} />}
      <Drawer
        title={t(panel === "forms" ? "review_forms" : "review_voices")}
        titleNote={
          t(published ? "review_frozen" : "review_current") + " v" + revision
        }
        open={!!panel}
        onClose={() => show(undefined)}
        size={960}
        rootClassName="review-drawer"
        destroyOnHidden
        footer={
          onEditForms && (
            <Button
              onClick={() => {
                show(undefined);
                onEditForms(pos.pos);
              }}
            >
              {t("review_forms_edit")}
            </Button>
          )
        }
      >
        <div className="review-form-tabs">
          <Segmented<Panel>
            value={panel ?? "forms"}
            options={[
              { value: "forms", label: t("review_forms") },
              { value: "voices", label: t("review_voice_settings") }
            ]}
            onChange={show}
            aria-label={t("review_forms_title")}
          />
          {panel === "voices" && (
            <Segmented
              aria-label={t("forms_dialect")}
              value={detailSide}
              options={options}
              onChange={selectSide}
            />
          )}
        </div>
        {panel &&
          parts.map((p) => (
            <section key={p.pos_id} aria-label={posName(p.pos)}>
              {p.groups.map((g) => {
                const members = draft.meanings.filter(
                  (m) =>
                    m.part_of_speech === p.pos &&
                    appliesToMeaning(g, m.form_group_ids)
                );
                return (
                  <section
                    className="review-form-group"
                    aria-label={groupLabel(g)}
                    key={g.id}
                  >
                    <h3>
                      {posName(p.pos)}　{groupLabel(g)}{" "}
                      <small>
                        {g.forms.length} {t("form")}
                      </small>
                    </h3>
                    <div className="review-form-bindings">
                      {t("review_group_usages")}
                      {members.length
                        ? members.map((m) => {
                            const i = draft.meanings.indexOf(m);
                            const title = [
                              t("review_meaning", { index: i + 1 }),
                              glosses[i]
                            ]
                              .filter(Boolean)
                              .join(" · ");
                            return (
                              <Button
                                title={title}
                                key={m.id}
                                size="small"
                                type="link"
                                onClick={() => {
                                  show(undefined);
                                  selectMeaning(m.id);
                                }}
                              >
                                <span>{title}</span>
                              </Button>
                            );
                          })
                        : "—"}
                    </div>
                    <div
                      role="table"
                      aria-label={posName(p.pos) + " " + groupLabel(g)}
                      className={
                        "review-form-table " +
                        panel +
                        (formQuestionsAvailable ? " eligible" : "")
                      }
                    >
                      <div role="row" className="review-form-row columns">
                        {cells.map((c) => (
                          <span role="columnheader" key={c}>
                            {c}
                          </span>
                        ))}
                      </div>
                      {g.forms.map((f) => {
                        if (panel === "voices")
                          return (
                            <Readings form={f} side={detailSide} key={f.id} />
                          );
                        const binding = bindings.find((b) => b.id === f.id);
                        const shared = bindings.filter(
                          (b) =>
                            b.id !== f.id &&
                            b.content_id === binding?.content_id
                        );
                        const spell = (side: Accent) =>
                          regionalVariants(f.regional_variants, side)
                            .map((v) => v.spelling)
                            .join(" / ") || "—";
                        const flags = [
                          ...new Set(
                            regionalVariants(f.regional_variants).map((v) =>
                              t(
                                v.is_regular
                                  ? "review_regular"
                                  : "review_irregular"
                              )
                            )
                          )
                        ];
                        return (
                          <div
                            role="row"
                            className="review-form-row"
                            key={f.id}
                          >
                            <span role="cell">
                              {formName(f.form_type)}
                              {f.ordinal && <sup>{f.ordinal}</sup>}
                            </span>
                            <span role="cell" className="tsz-words">
                              {spell("uk")}
                            </span>
                            <span role="cell" className="tsz-words">
                              {spell("us")}
                            </span>
                            <span role="cell">{flags.join(" / ") || "—"}</span>
                            <span role="cell">
                              {shared
                                .map(
                                  (b) =>
                                    posName(b.pos) + " " + formName(b.form_type)
                                )
                                .join(" · ") || t("review_independent")}
                            </span>
                            {formQuestionsAvailable && (
                              <span role="cell">
                                {t(
                                  exclusions.has(f.id)
                                    ? "question_excluded"
                                    : "question_eligible"
                                )}
                              </span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </section>
                );
              })}
            </section>
          ))}
      </Drawer>
    </CheckedAudio.Provider>
  );
}
