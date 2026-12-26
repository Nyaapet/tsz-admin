import { CheckListPicker } from "@tsz/ui/admin/controls";
import { useRef, useState } from "react";
import type {
  LexiconTaxonomy,
  NextEquivalent,
  NextEquivalentCatalog,
  NextMeaning
} from "@tsz/types";
import { MeaningEmptyState } from "./MeaningEmptyState";
import {
  Alert,
  Button,
  Skeleton,
  Space,
  RetryAlert
} from "@tsz/ui/admin/display";
import { Input, Select } from "@tsz/ui/admin/forms";
import { Tooltip } from "@tsz/ui/admin/overlays";
import { Languages, Plus, Trash2 } from "lucide-react";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { MeaningSection } from "@/features/dictionary/word-creation-v3/components/V3MeaningSection";
import {
  commonnessUnits,
  emptyEquivalentMetadata,
  equivalentKey,
  equivalentScore,
  parseEquivalentBatch,
  setEquivalentScore,
  sortedEquivalents
} from "./equivalents";
import "./equivalents.css";

function TaxonomyPicker({
  values,
  options,
  label,
  disabled,
  onChange
}: {
  values: string[];
  options: LexiconTaxonomy[];
  label: string;
  disabled: boolean;
  onChange: (ids: string[]) => void;
}) {
  const { t, i18n } = useLexiconEditorTranslation();
  return (
    <CheckListPicker
      className="lexicon-next-taxonomy-trigger"
      label={label}
      value={values}
      options={options.map((item) => ({
        value: item.id,
        label: i18n.language.startsWith("en") ? item.name_en : item.name_zh
      }))}
      disabled={disabled}
      onChange={onChange}
      allText={t("eq_general")}
      closeText={t("eq_close")}
      placeholder={t("eq_unselected")}
      unavailableText={t("eq_unavailable_tag")}
    />
  );
}

export function EquivalentRows({
  compact = false,
  meaning,
  locale,
  disabled,
  catalog,
  loading,
  catalogError,
  remaining,
  onRetry,
  onChange
}: {
  compact?: boolean;
  meaning: NextMeaning;
  locale: string;
  disabled: boolean;
  catalog?: NextEquivalentCatalog;
  loading: boolean;
  catalogError: boolean;
  remaining: number;
  onRetry: () => void;
  onChange: (patch: Partial<NextMeaning>) => void;
}) {
  const { t, i18n } = useLexiconEditorTranslation();
  const [collapsed, setCollapsed] = useState(
    () =>
      compact &&
      meaning.equivalents.some(
        (row) => row.locale === locale && row.text.trim()
      )
  );
  const [input, setInput] = useState("");
  const [error, setError] = useState<"text" | "count" | undefined>();
  const [domain, setDomain] = useState("");
  const [editing, setEditing] = useState(false);
  const pinnedOrder = useRef<string[]>([]);
  const composing = useRef(false);
  const visible = meaning.equivalents.filter((row) => row.locale === locale);
  const noEquivalents = meaning.no_equivalents?.includes(locale) ?? false;
  const inputHint = t("eq_input_hint");
  const sorted = sortedEquivalents(visible, domain || undefined);
  const rows = editing
    ? [...visible].sort(
        (a, b) =>
          pinnedOrder.current.indexOf(a.id) - pinnedOrder.current.indexOf(b.id)
      )
    : sorted;
  const update = (row: NextEquivalent) =>
    onChange({
      equivalents: meaning.equivalents.map((item) =>
        item.id === row.id ? row : item
      )
    });
  const remove = (id: string) =>
    onChange({
      equivalents: meaning.equivalents.filter((row) => row.id !== id)
    });
  const title = t("eq_title");
  const missing =
    catalog &&
    visible.some(
      (row) =>
        row.metadata?.register_ids.some(
          (id) => !catalog.registers.some((option) => option.id === id)
        ) ||
        row.metadata?.domain_ids.some(
          (id) => !catalog.domains.some((option) => option.id === id)
        ) ||
        row.metadata?.commonness.some(
          (score) =>
            score.domain_id &&
            !catalog.domains.some((option) => option.id === score.domain_id)
        )
    );
  function add(value = input) {
    const batch = parseEquivalentBatch(value, meaning.equivalents, locale);
    if (batch.error) {
      setInput(value);
      setError("text");
      return;
    }
    if (batch.words.length > remaining) {
      setInput(value);
      setError("count");
      return;
    }
    if (batch.words.length)
      onChange({
        equivalents: [
          ...meaning.equivalents,
          ...batch.words.map((text) => ({
            id: crypto.randomUUID(),
            locale,
            text,
            metadata: emptyEquivalentMetadata()
          }))
        ],
        no_equivalents: (meaning.no_equivalents ?? []).filter(
          (item) => item !== locale
        )
      });
    setInput("");
    setError(undefined);
  }
  function focusRow() {
    pinnedOrder.current = sorted.map((row) => row.id);
    setEditing(true);
  }
  return (
    <MeaningSection
      label={title}
      count={visible.length}
      unit={t(
        visible.length === 1
          ? "meaning_content_one"
          : "next_editor_content_unit"
      )}
      extra={
        collapsed && compact ? (
          <span className="meaning-overview-text">
            {visible.map((row) => row.text).join("、")}
          </span>
        ) : undefined
      }
      collapsed={collapsed && !missing && !catalogError}
      onToggle={() => setCollapsed(!collapsed)}
    >
      <div className="lexicon-next-equivalents">
        {catalogError && (
          <RetryAlert
            title={t("eq_catalog_error")}
            retryLabel={t("eq_retry")}
            onRetry={onRetry}
          />
        )}
        {loading && <Skeleton active paragraph={{ rows: 1 }} />}
        {missing && (
          <RetryAlert
            title={t("eq_catalog_missing")}
            retryLabel={t("eq_retry")}
            onRetry={onRetry}
          />
        )}
        {catalog && !catalog.registers.length && !catalog.domains.length && (
          <Alert type="info" title={t("eq_catalog_empty")} />
        )}
        <div className="lexicon-next-equivalent-toolbar">
          <div className="lexicon-next-equivalent-add">
            <Space.Compact block>
              <Input
                aria-label={t("eq_input")}
                aria-description={inputHint}
                placeholder={inputHint}
                title={inputHint}
                value={input}
                disabled={disabled}
                onChange={(event) => {
                  setInput(event.target.value);
                  setError(undefined);
                }}
                onCompositionStart={() => {
                  composing.current = true;
                }}
                onCompositionEnd={() => {
                  composing.current = false;
                }}
                onKeyDown={(event) => {
                  if (
                    event.key === "Enter" &&
                    !composing.current &&
                    !event.nativeEvent.isComposing &&
                    event.keyCode !== 229
                  ) {
                    event.preventDefault();
                    add();
                  }
                }}
                onPaste={(event) => {
                  const text = event.clipboardData.getData("text");
                  if (/[,，、;；\n\r]/u.test(text) && !input) {
                    event.preventDefault();
                    add(text);
                  }
                }}
                onBlur={() => {
                  if (!composing.current && input.trim()) add();
                }}
              />
              <Button
                icon={<Plus aria-hidden size={14} />}
                disabled={disabled || !input.trim()}
                onClick={() => add()}
              >
                {t("eq_add")}
              </Button>
            </Space.Compact>
            {error && (
              <Alert
                type="error"
                title={t(error === "text" ? "eq_invalid_text" : "eq_too_many")}
              />
            )}
          </div>
          <div className="lexicon-next-equivalent-domain">
            <label>
              {t("eq_domain")}
              <Select
                aria-label={t("eq_domain")}
                value={domain}
                onChange={setDomain}
                options={[
                  { value: "", label: t("eq_general") },
                  ...(catalog?.domains ?? []).map((option) => ({
                    value: option.id,
                    label: i18n.language.startsWith("en")
                      ? option.name_en
                      : option.name_zh
                  }))
                ]}
              />
            </label>
          </div>
        </div>
        {!visible.length ? (
          disabled &&
          !loading &&
          !catalogError && (
            <MeaningEmptyState
              icon={Languages}
              description={t(noEquivalents ? "eq_no_suitable" : "eq_empty")}
            />
          )
        ) : (
          <div className="lexicon-next-equivalent-scroll">
            <table className="lexicon-next-equivalent-table">
              <colgroup>
                <col />
                <col className="equivalent-col-score" />
                <col className="equivalent-col-tags" />
                <col className="equivalent-col-tags" />
                <col className="equivalent-col-action" />
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">{t("eq_word")}</th>
                  <th scope="col">
                    {t("eq_commonness")}{" "}
                    <span className="lexicon-next-equivalent-score-range">
                      0.1–100
                    </span>
                  </th>
                  <th scope="col">{t("eq_registers")}</th>
                  <th scope="col">{t("eq_domains")}</th>
                  <th scope="col" aria-label={t("eq_actions")} />
                </tr>
              </thead>
              <tbody>
                {rows.map((row, index) => {
                  const score = equivalentScore(row, domain || undefined);
                  const duplicate = visible.some(
                    (other) =>
                      other.id !== row.id &&
                      equivalentKey(other.text) === equivalentKey(row.text)
                  );
                  const textError = !row.text.trim()
                    ? "eq_required_text"
                    : [...row.text].length > 200 || /\p{Cc}/u.test(row.text)
                      ? "eq_invalid_text"
                      : duplicate
                        ? "eq_duplicate"
                        : undefined;
                  const invalidScore =
                    !!score.value && commonnessUnits(score.value) === undefined;
                  return (
                    <tr key={row.id}>
                      <td>
                        <Input
                          aria-label={t("eq_edit", { index: index + 1 })}
                          value={row.text}
                          disabled={disabled}
                          status={textError ? "error" : undefined}
                          onFocus={focusRow}
                          onBlur={() => setEditing(false)}
                          onChange={(event) =>
                            update({ ...row, text: event.target.value })
                          }
                        />
                        {textError && <span role="alert">{t(textError)}</span>}
                      </td>
                      <td>
                        <Tooltip
                          trigger={["hover", "focus"]}
                          title={
                            score.inherited ? t("eq_inherited_hint") : undefined
                          }
                        >
                          <Input
                            className="lexicon-next-commonness-input"
                            aria-label={t("eq_score_label", {
                              word: row.text
                            })}
                            aria-description={
                              score.inherited
                                ? t("eq_inherited_hint")
                                : undefined
                            }
                            data-inherited={score.inherited || undefined}
                            inputMode="decimal"
                            value={score.value}
                            placeholder={t("eq_unassessed")}
                            disabled={disabled}
                            status={invalidScore ? "error" : undefined}
                            onFocus={focusRow}
                            onChange={(event) =>
                              update(
                                setEquivalentScore(
                                  row,
                                  domain || undefined,
                                  event.target.value
                                )
                              )
                            }
                            onBlur={() => {
                              const own = row.metadata?.commonness.find(
                                (item) =>
                                  item.domain_id === (domain || undefined)
                              );
                              const units = own && commonnessUnits(own.score);
                              if (units !== undefined)
                                update(
                                  setEquivalentScore(
                                    row,
                                    domain || undefined,
                                    (units / 10).toFixed(1)
                                  )
                                );
                              setEditing(false);
                            }}
                          />
                        </Tooltip>
                        {invalidScore && (
                          <span role="alert">{t("eq_invalid_score")}</span>
                        )}
                      </td>
                      {(["register_ids", "domain_ids"] as const).map(
                        (field) => (
                          <td key={field}>
                            <TaxonomyPicker
                              values={row.metadata?.[field] ?? []}
                              options={
                                catalog?.[
                                  field === "register_ids"
                                    ? "registers"
                                    : "domains"
                                ] ?? []
                              }
                              label={t("eq_select", {
                                word: row.text,
                                kind: t(
                                  field === "register_ids"
                                    ? "eq_registers"
                                    : "eq_domains"
                                )
                              })}
                              disabled={disabled || loading || catalogError}
                              onChange={(ids) =>
                                update({
                                  ...row,
                                  metadata: {
                                    ...(row.metadata ??
                                      emptyEquivalentMetadata()),
                                    [field]: ids
                                  }
                                })
                              }
                            />
                          </td>
                        )
                      )}
                      <td>
                        <Button
                          type="link"
                          size="small"
                          danger
                          disabled={disabled}
                          aria-label={t("eq_remove", { word: row.text })}
                          icon={<Trash2 aria-hidden size={14} />}
                          onClick={() => remove(row.id)}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </MeaningSection>
  );
}
