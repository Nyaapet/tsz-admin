import { useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import type {
  RecognitionAction,
  RecognitionDecision,
  RecognitionDraft,
  RecognitionItem
} from "@tsz/types";
import { Button, Alert, Space, Tag } from "@tsz/ui/admin/display";
import { Modal, pendingModalProps } from "@tsz/ui/admin/overlays";
import { Checkbox, Select, Input } from "@tsz/ui/admin/forms";
import { recognition } from "@/lib/auth";
import { issueEntryRoute } from "@/features/lookup-issues/issueRoutes";
import {
  emptyChecks,
  initialDraft,
  isReviewReady,
  gradeReviewed,
  higherSource,
  hasValidTarget,
  substitutions,
  corrected
} from "./review";
import { usePracticeText } from "./i18n";
import { categoryName } from "./categories";

interface Props {
  item: RecognitionItem;
  staged?: RecognitionDecision;
  canStage: boolean;
  categories: string[];
  busy: boolean;
  error: string;
  close: () => void;
  submit: (
    action: RecognitionAction | "stage",
    decision: RecognitionDecision,
    note: string
  ) => void;
}
export function RecognitionEditor({
  item,
  staged,
  canStage,
  categories,
  busy,
  error,
  close,
  submit
}: Props) {
  const { t, i18n } = usePracticeText();
  const source = item.source;
  const [form, setForm] = useState(() => staged?.draft ?? initialDraft(item));
  const [checks, setChecks] = useState(() =>
    staged
      ? {
          credible: staged.credible ?? [],
          usage_confirmed: !!staged.usage_confirmed,
          locale_confirmed: !!staged.locale_confirmed,
          unique_confirmed: !!staged.unique_confirmed
        }
      : emptyChecks
  );
  const [note, setNote] = useState("");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const reviewing = ["review", "failed"].includes(item.status);
  const writable = reviewing && item.can_edit && !item.stale && !busy;
  const allowReview = reviewing && item.can_approve && !item.stale;
  const options = useQuery({
    queryKey: ["recognition", "options", source.id, term],
    queryFn: () => recognition.options(source.id, term),
    enabled: writable,
    retry: false
  });
  const [edited, setEdited] = useState(false);
  function update(changes: Partial<RecognitionDraft>) {
    setForm((f) => {
      const next = { ...f, ...changes };
      if (next.common_text) next.gb_sentence = next.us_sentence;
      return next;
    });
    setChecks(emptyChecks);
    setEdited(true);
  }
  const replacements = form.distractors.map((_, idx) =>
    substitutions(form, item, idx)
  );
  const complete =
    corrected(item, form) &&
    isReviewReady(checks) &&
    gradeReviewed(
      source.level,
      form.distractors.map((p) => p.level),
      checks.credible
    ) &&
    hasValidTarget(
      form.us_sentence,
      form.gb_sentence,
      item.source.word,
      item.source.british_word
    ) &&
    form.distractors.length === 3 &&
    !!(
      form.short_definition.trim() &&
      form.category &&
      form.us_sentence.trim() &&
      form.gb_sentence.trim()
    );
  const commit = (action: RecognitionAction | "stage") =>
    submit(
      action,
      {
        item_id: item.id,
        revision: item.revision,
        ...(action === "reject" || action === "withdraw"
          ? {}
          : { draft: form, ...checks })
      },
      note
    );
  const labels = [
    form.short_definition,
    ...form.distractors.map((r) => r.definition)
  ];
  return (
    <Modal
      {...pendingModalProps(busy)}
      open
      title={
        <Space>
          <span className="rc-word">{source.word}</span>
          <Tag>{source.level}</Tag>
          <Tag>{source.pos}</Tag>
        </Space>
      }
      width={880}
      onCancel={() => {
        if (!busy) close();
      }}
      footer={null}
    >
      <div className="rc-editor">
        <section className="rc-origin">
          <div className="rc-row">
            <strong>{t("source")}</strong>
            <Link to={issueEntryRoute(source.entry_id, source.meaning_id)}>
              {t("entry")}
            </Link>
          </div>
          <p>
            {source.definitions.join(" / ") || source.equivalents.join(" / ")}
          </p>
          <p lang="en">{source.english.join(" / ")}</p>
          {!!source.definitions.length && !!source.equivalents.length && (
            <small>
              {t("equivalent")}　{source.equivalents.join(" / ")}
            </small>
          )}
          {source.context_only && <small>{t("contextOnly")}</small>}
          {!!source.other_meanings.length && (
            <small>
              {t("sourceNotes")}　{source.other_meanings.join(" / ")}
            </small>
          )}
          {source.examples.map((x) => (
            <div className="rc-example" key={x.variant_id}>
              <span>
                <Tag>
                  {x.locale} · {x.level}
                </Tag>{" "}
                {x.text}
              </span>
              {writable && (
                <Space>
                  <Button
                    size="small"
                    onClick={() => update({ us_sentence: x.text })}
                  >
                    {t("useUs")}
                  </Button>
                  <Button
                    size="small"
                    disabled={form.common_text}
                    onClick={() => update({ gb_sentence: x.text })}
                  >
                    {t("useGb")}
                  </Button>
                </Space>
              )}
            </div>
          ))}
        </section>
        {item.stale && <Alert type="warning" title={t("invalid")} />}
        {!!item.issues.length && (
          <Alert
            type="warning"
            title={t("reviewNote")}
            description={item.issues.join(" · ")}
          />
        )}
        {!corrected(item, form) && <Alert type="warning" title={t("adjust")} />}
        <div className="rc-pair">
          <label>
            {t("cat")}
            <Select<string>
              disabled={!writable}
              aria-label={t("cat")}
              value={form.category || undefined}
              placeholder={t("suggest")}
              options={categories.map((value) => ({
                value,
                label: categoryName(value, i18n.language)
              }))}
              onChange={(value) => update({ category: value })}
            />
          </label>
          <label>
            {t("short")}
            <Input
              disabled={!writable}
              value={form.short_definition}
              maxLength={12}
              onChange={(e) => update({ short_definition: e.target.value })}
            />
          </label>
        </div>
        <Checkbox
          disabled={!writable}
          checked={form.standalone_gloss}
          onChange={(e) => update({ standalone_gloss: e.target.checked })}
        >
          {t("independent")}
        </Checkbox>
        <label>
          {t("us")} · {source.word}
          <Input.TextArea
            disabled={!writable}
            rows={2}
            value={form.us_sentence}
            onChange={(e) => update({ us_sentence: e.target.value })}
            maxLength={160}
          />
        </label>
        <Checkbox
          disabled={!writable || source.word !== source.british_word}
          checked={form.common_text}
          onChange={(e) => update({ common_text: e.target.checked })}
        >
          {t("same")}
        </Checkbox>
        {!form.common_text && (
          <label>
            {t("gb")} · {source.british_word}
            <Input.TextArea
              disabled={!writable}
              value={form.gb_sentence}
              rows={2}
              onChange={(e) => update({ gb_sentence: e.target.value })}
              maxLength={160}
            />
          </label>
        )}
        <small>{t("cue")}</small>
        <section className="rc-question">
          <strong>{t("preview")}</strong>
          <p lang="en">{form.us_sentence || "—"}</p>
          {!form.common_text && <p lang="en">{form.gb_sentence || "—"}</p>}
          <div className="rc-answers">
            {labels.map((label, i) => (
              <span key={i}>
                {String.fromCharCode(65 + i)}　{label}
              </span>
            ))}
          </div>
        </section>
        <strong>
          {t("peers")} · {form.distractors.length}/3
        </strong>
        <small>{t("credible")}</small>
        {form.distractors.map((peer, idx) => (
          <div className="rc-row" key={peer.id}>
            <Checkbox
              disabled={!allowReview || busy}
              checked={checks.credible.includes(idx)}
              onChange={(e) =>
                setChecks({
                  ...checks,
                  credible: e.target.checked
                    ? [...checks.credible, idx]
                    : checks.credible.filter((index) => index !== idx)
                })
              }
            >
              <span className="rc-stack">
                {peer.word}
                {peer.british_word !== peer.word
                  ? " / " + peer.british_word
                  : ""}{" "}
                · {peer.definition}　{peer.level}
                {higherSource(source.level, peer.level) && (
                  <strong>{t("higherPeer")}</strong>
                )}
                {replacements[idx]?.map((text, index) => (
                  <small key={index} lang={text ? "en" : undefined}>
                    {text ? (
                      <>
                        {t("eligible")} · {text}
                      </>
                    ) : (
                      t("missingWord")
                    )}
                  </small>
                ))}
              </span>
            </Checkbox>
            {writable && (
              <Button
                size="small"
                onClick={() =>
                  update({
                    distractors: form.distractors.filter(
                      (x) => x.id !== peer.id
                    )
                  })
                }
              >
                {t("remove")}
              </Button>
            )}
          </div>
        ))}
        {writable && form.distractors.length < 3 && (
          <>
            <div className="rc-add">
              <Input
                aria-label={t("query")}
                placeholder={t("query")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                onPressEnter={() => setTerm(search.trim())}
              />
              <Button onClick={() => setTerm(search.trim())}>
                {t("find")}
              </Button>
            </div>
            <Select<string>
              aria-label={t("peerLabel")}
              placeholder={t("peerLabel")}
              value={undefined}
              key={form.distractors.length + "-" + term}
              options={(options.data ?? [])
                .filter(
                  (x) =>
                    !form.distractors.some((y) => y.entry_id === x.entry_id)
                )
                .map((x) => ({
                  value: x.id,
                  label: x.word + " · " + x.definition + " (" + x.level + ")"
                }))}
              onChange={(id) => {
                const choice = options.data?.find((x) => x.id === id);
                if (choice)
                  update({ distractors: [...form.distractors, choice] });
              }}
            />
            {options.isError && <Alert type="error" title={t("error")} />}
          </>
        )}
        {allowReview && (
          <section className="rc-checks">
            <strong>{edited ? t("reset") : t("join")}</strong>
            {(
              [
                ["usage_confirmed", "usage"],
                ["locale_confirmed", "locale"],
                ["unique_confirmed", "unique"]
              ] as const
            ).map(([key, text]) => (
              <Checkbox
                key={key}
                disabled={busy}
                checked={checks[key]}
                onChange={(e) =>
                  setChecks({ ...checks, [key]: e.target.checked })
                }
              >
                {t(text)}
              </Checkbox>
            ))}
          </section>
        )}
        {item.note && <p>{item.note}</p>}
        <Input.TextArea
          disabled={busy}
          aria-label={t("note")}
          placeholder={t("note")}
          rows={2}
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={500}
        />
        {!canStage && allowReview && (
          <Alert type="warning" title={t("stageLimit")} />
        )}
        {error && <Alert type="error" title={error} />}
        <div className="rc-row">
          <Space>
            {item.can_edit &&
              ["review", "failed", "stale", "queued"].includes(item.status) && (
                <Button
                  disabled={busy || !note.trim()}
                  onClick={() => commit("reject")}
                >
                  {t("reject")}
                </Button>
              )}
            {item.status === "approved" && item.can_approve && (
              <Button
                disabled={busy || !note.trim()}
                onClick={() => commit("withdraw")}
              >
                {t("withdraw")}
              </Button>
            )}
          </Space>
          <Space wrap>
            <Button disabled={busy} onClick={close}>
              {t("cancel")}
            </Button>
            {writable && (
              <Button disabled={busy} onClick={() => commit("save")}>
                {t("save")}
              </Button>
            )}
            {allowReview && (
              <>
                <Button
                  disabled={busy || !complete || !!note.trim() || !canStage}
                  onClick={() => commit("stage")}
                >
                  {t("pending")}
                </Button>
                <Button
                  type="primary"
                  disabled={busy || !complete}
                  onClick={() => commit("approve")}
                >
                  {t("approve")}
                </Button>
              </>
            )}
          </Space>
        </div>
      </div>
    </Modal>
  );
}
