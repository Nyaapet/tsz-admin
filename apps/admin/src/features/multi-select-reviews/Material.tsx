import type { ReactNode } from "react";
import { Button, Card, Space, Tag } from "@nyaapet/ui/admin/display";
import { Checkbox, Form, Input } from "@nyaapet/ui/admin/forms";
import type { ReviewMaterial, ReviewProposal, ReviewOption } from "@tsz/types";
import { useReviewText } from "./i18n";

export function Section({
  id,
  title,
  children,
  extra
}: {
  id: string;
  title: string;
  children: ReactNode;
  extra?: ReactNode;
}) {
  return (
    <Card
      role="region"
      aria-labelledby={id}
      title={<h2 id={id}>{title}</h2>}
      extra={extra}
    >
      {children}
    </Card>
  );
}

export function Note({
  label,
  value,
  onChange,
  hint,
  disabled
}: {
  label: string;
  value: string;
  onChange: (s: string) => void;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <Form.Item label={label} required>
      <Input.TextArea
        aria-label={label}
        value={value}
        maxLength={1000}
        autoSize={{ minRows: 2, maxRows: 8 }}
        onChange={(e) => onChange(e.target.value)}
        placeholder={hint}
        disabled={disabled}
      />
    </Form.Item>
  );
}

function Source({
  option,
  correct
}: {
  option: ReviewOption;
  correct: boolean;
}) {
  const { t } = useReviewText();
  return (
    <div className="msr-source">
      <div>
        <Tag color={correct ? "success" : "default"}>
          {t(correct ? "correct" : "wrong")}
        </Tag>{" "}
        <strong lang="en">{option.spelling}</strong> · {option.level}
      </div>
      <div>{option.definition}</div>
      <div className="msr-muted" lang="en">
        {option.glosses.join(" / ")}
      </div>
      <details>
        <summary>{t("source")}</summary>
        <div>{option.translations.join("、")}</div>
        <div>
          {option.dataset_version} ·{" "}
          {t("reading", { n: option.dictionary_meaning.index + 1 })}
        </div>
        <div>{option.dictionary_meaning.source_key}</div>
        <div>{option.source_locator}</div>
        {option.synset && (
          <div>
            WordNet {option.synset} · {option.synset_gloss}
          </div>
        )}
        <div>
          {t("version")} · {option.source.publication_id}
        </div>
      </details>
    </div>
  );
}

export function Evidence({ sheet }: { sheet: ReviewMaterial }) {
  const { t } = useReviewText();
  const chars = Array.from(sheet.prompt);
  const order = [
    sheet.correct[0],
    sheet.distractors[0],
    sheet.correct[1],
    sheet.distractors[1]
  ];
  return (
    <aside className="msr-stack">
      <Section id="msr-preview" title={t("preview")}>
        <div lang="en" className="msr-prompt">
          {chars.slice(0, sheet.start)}
          <mark>{chars.slice(sheet.start, sheet.end)}</mark>
          {chars.slice(sheet.end)}
        </div>
        <p className="msr-muted">{t("task")}</p>
        <ol className="msr-options" type="A">
          {order.map((o) => (
            <li key={o.source.definition_id}>{o.definition}</li>
          ))}
        </ol>
      </Section>
      <Section id="msr-evidence" title={t("evidence")}>
        {order.map((o) => (
          <Source
            key={o.source.definition_id}
            option={o}
            correct={sheet.correct.includes(o)}
          />
        ))}
      </Section>
    </aside>
  );
}

export function initialProposal(sheet: ReviewMaterial): ReviewProposal {
  return {
    coverage: "",
    topic: "",
    pairs: sheet.correct.flatMap((a) =>
      sheet.distractors.map((b) => ({
        target_definition_id: a.source.definition_id,
        distractor_definition_id: b.source.definition_id,
        reason: ""
      }))
    )
  };
}

export function Rationale({
  sheet,
  proposal,
  edit,
  checked,
  toggle,
  changes,
  disabled
}: {
  sheet: ReviewMaterial;
  proposal: ReviewProposal;
  edit?: (v: ReviewProposal) => void;
  checked?: number[];
  toggle?: (index: number) => void;
  changes?: import("@tsz/types").ReviewChanges;
  disabled?: boolean;
}) {
  const { t } = useReviewText();
  const definitions = new Map(
    [...sheet.correct, ...sheet.distractors].map((o) => [
      o.source.definition_id,
      o.definition
    ])
  );
  return (
    <div className="msr-stack">
      <Section id="msr-reasons" title={t("reasons")}>
        {(["coverage", "topic"] as const).map((key) =>
          edit ? (
            <Note
              key={key}
              label={t(key)}
              value={proposal[key]}
              disabled={disabled}
              onChange={(v) => edit({ ...proposal, [key]: v })}
            />
          ) : (
            <div className="msr-note" key={key}>
              <strong>{t(key)}</strong>{" "}
              {changes?.[key] && <Tag color="warning">{t("changed")}</Tag>}
              <div>{proposal[key]}</div>
            </div>
          )
        )}
      </Section>
      <Section
        id="msr-pairs"
        title={t("pairs")}
        extra={checked && t("progress", { n: checked.length })}
      >
        {edit && <p className="msr-muted">{t("choose_reason")}</p>}
        {proposal.pairs.map((pair, i) => (
          <div
            className="msr-pair"
            key={pair.target_definition_id + pair.distractor_definition_id}
          >
            <div>
              <Tag color="success">{t("correct")}</Tag>
              {definitions.get(pair.target_definition_id)}
            </div>
            <div>
              <Tag>{t("wrong")}</Tag>
              {definitions.get(pair.distractor_definition_id)}
            </div>
            {changes?.pairs.includes(i) && (
              <Tag color="warning">{t("changed")}</Tag>
            )}
            {edit && !pair.reason.trim() && (
              <Space wrap>
                {(["purpose", "referent"] as const).map((kind) => (
                  <Button
                    key={kind}
                    disabled={disabled}
                    size="small"
                    onClick={() => {
                      const reason = t("reasoning", {
                        left: definitions
                          .get(pair.target_definition_id)
                          ?.replace(/[。！？]+$/u, ""),
                        right: definitions
                          .get(pair.distractor_definition_id)
                          ?.replace(/[。！？]+$/u, ""),
                        why: t(kind)
                      });
                      edit({
                        ...proposal,
                        pairs: proposal.pairs.map((p, j) =>
                          i === j ? { ...p, reason } : p
                        )
                      });
                    }}
                  >
                    {t(kind)}
                  </Button>
                ))}
              </Space>
            )}
            {edit ? (
              <Note
                label={t("pair_reason", { n: i + 1 })}
                value={pair.reason}
                disabled={disabled}
                hint={t("explain")}
                onChange={(reason) =>
                  edit({
                    ...proposal,
                    pairs: proposal.pairs.map((item, j) =>
                      i === j ? { ...item, reason } : item
                    )
                  })
                }
              />
            ) : (
              <div className="msr-text">{pair.reason}</div>
            )}
            {toggle && (
              <Checkbox
                disabled={disabled}
                checked={checked?.includes(i)}
                onChange={() => toggle(i)}
                aria-label={
                  t("pair_reason", { n: i + 1 }) + " · " + t("checked")
                }
              >
                {t("checked")}
              </Checkbox>
            )}
          </div>
        ))}
      </Section>
    </div>
  );
}
