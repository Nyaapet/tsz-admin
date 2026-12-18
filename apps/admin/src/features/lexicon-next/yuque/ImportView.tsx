import { useState } from "react";
import { Button, Card, Space, Tag, Alert } from "@tsz/ui/admin/display";
import { Checkbox, Select, Segmented } from "@tsz/ui/admin/forms";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { useFormGenerationTranslation } from "../formGenerationMessages";
import { exampleLevels } from "../sentenceModel";
import type { ImportRow } from "./merge";
import type { YuqueController } from "./useYuque";
import "./yuque.css";

export function DocumentBar({
  reader,
  busy
}: {
  reader: YuqueController;
  busy: boolean;
}) {
  const { t } = useFormGenerationTranslation();
  const { state, loaded, read, applied } = reader;
  if (!state) return null;
  return (
    <div className="yuque-bar">
      {state.error ? <Alert type="error" title={t(state.error)} /> : null}
      <Space wrap>
        {state.reading ? (
          <span role="status">{t("y_reading")}</span>
        ) : (
          <strong>{loaded?.doc.title ?? state.link.url}</strong>
        )}

        {!state.reading && (
          <Button
            size="small"
            disabled={busy}
            onClick={() => void read(state.link)}
          >
            {t(state.error ? "y_retry" : "y_refresh")}
          </Button>
        )}
      </Space>
      {applied && <Alert type="success" title={t("review_filled")} />}
    </div>
  );
}
const review = (r: ImportRow) =>
  r.status === "conflict" || r.status === "review";
function sourceLink(url: string, anchor: string) {
  return url + (anchor ? "#" + encodeURIComponent(anchor) : "");
}
function Row({ row, reader }: { row: ImportRow; reader: YuqueController }) {
  const { t } = useFormGenerationTranslation();
  const { t: editor } = useLexiconEditorTranslation();
  const { loaded, choices, decide } = reader;
  const set = (v: string) => decide((prev) => ({ ...prev, [row.key]: v }));
  const label =
    row.field === "warning" ||
    row.field === "context" ||
    row.field === "level" ||
    row.field === "sub"
      ? t(`y_${row.field}`)
      : editor(`entry_ai_${row.field}`);
  const options =
    row.choice === "level"
      ? exampleLevels.map((v) => ({ value: v, label: v }))
      : (row.options ?? []);
  const source = row.source;
  return (
    <li className="yuque-row">
      <div className="yuque-line">
        <span>{label}</span>
        <a
          href={sourceLink(loaded!.link.url, source.anchor)}
          title={source.path}
          target="_blank"
          rel="noreferrer"
        >
          {source.row ? t("y_line", { n: source.row }) : t("y_open")}
        </a>
        <Tag
          color={
            row.status === "add"
              ? "processing"
              : review(row)
                ? "warning"
                : "default"
          }
        >
          {t(`y_${row.status}`)}
        </Tag>
      </div>
      {row.before && row.before !== row.after && (
        <div className="yuque-before">
          {t("y_before")} · {row.before}
        </div>
      )}
      <div>
        {row.before && row.before !== row.after ? t("y_source") + " · " : ""}
        {row.after}
      </div>
      {row.status === "review" && !row.choice && (
        <small>{t("y_unchanged")}</small>
      )}
      {row.choice === "use" ? (
        <Checkbox
          checked={choices[row.key] === "use"}
          onChange={(e) => set(e.target.checked ? "use" : "")}
        >
          {t(row.append ? "y_append" : "y_use")}
        </Checkbox>
      ) : (
        row.choice && (
          <Select
            aria-label={label + " · " + row.after}
            size="small"
            value={choices[row.key] || ""}
            onChange={(v: string) => set(v)}
            options={[
              {
                value: "",
                label: t(row.choice === "level" ? "y_exampleLevel" : "y_review")
              },
              ...(row.choice === "sense"
                ? [{ value: "new", label: t("y_new") }]
                : []),
              ...options,
              { value: "skip", label: t("y_unassessed") }
            ]}
          />
        )
      )}
    </li>
  );
}
export function ImportView({
  reader,
  examples
}: {
  reader: YuqueController;
  examples: boolean;
}) {
  const { t } = useFormGenerationTranslation();
  const { t: editor } = useLexiconEditorTranslation();
  const [filter, setFilter] = useState<"all" | "pending">("all");
  const { loaded, plan, stale, compare, decide } = reader;
  if (!loaded) return null;
  const { doc, link, tagError } = loaded;
  const blocks = doc.blocks;
  const anchor = link.anchor
    ? blocks.find((b) => b.anchor === link.anchor)
    : undefined;
  const details = anchor
    ? blocks.filter(
        (b) =>
          b.kind !== "heading" &&
          (anchor.kind === "heading"
            ? b.path === anchor.path || b.path.startsWith(anchor.path + " / ")
            : b === anchor)
      )
    : [];
  const counts = [
    [editor("entry_ai_groups"), doc.groups.length],
    [editor("entry_ai_senses"), doc.senses.length],
    [
      editor("entry_ai_definitions"),
      doc.senses.flatMap((s) => s.definitions).length
    ],
    [
      editor("entry_ai_equivalents"),
      doc.senses.flatMap((s) => s.equivalents).length
    ],
    [editor("entry_ai_examples"), doc.senses.flatMap((s) => s.examples).length],
    [t("y_tables"), blocks.filter((b) => b.rows).length]
  ] as const;
  const scores = doc.senses
    .flatMap((s) => s.equivalents)
    .filter((r) => Number(r.score) === 100).length;
  const rows = plan?.rows ?? [];
  const pending = rows.filter(review);
  const missing = rows.filter(
    (r) => r.choice === "level" && r.status === "review"
  );
  const partCount = pending.filter((row) => row.choice === "sub").length;
  const nextSteps = [
    missing.length ? t("y_missingLevels", { count: missing.length }) : "",
    partCount ? t("y_missingParts", { count: partCount }) : ""
  ]
    .filter(Boolean)
    .join(" · ");
  const groups = [
    {
      number: undefined,
      label: editor("entry_ai_forms") + " · " + editor("entry_ai_groups")
    },
    ...doc.senses.map((s) => ({
      number: s.number,
      label: s.number + " · " + s.label
    }))
  ];
  return (
    <div
      className="yuque-preview"
      role="region"
      aria-label={t("y_preview")}
      tabIndex={0}
    >
      <div className="yuque-line">
        <h2>{doc.title}</h2>
        <a
          href={sourceLink(link.url, link.anchor)}
          target="_blank"
          rel="noreferrer"
        >
          {t("y_open")}
        </a>
      </div>
      {import.meta.env.DEV &&
        import.meta.env.VITE_YUQUE_LOCAL_PREVIEW === "true" &&
        scores > 0 && <Alert type="warning" title={t("y_local")} />}
      <dl className="yuque-stats">
        {counts.map(([name, n]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{n}</dd>
          </div>
        ))}
      </dl>
      {anchor ? (
        <Card
          size="small"
          title={
            <h2>
              {t("y_anchor")} · {anchor.section}
            </h2>
          }
        >
          <div className="yuque-excerpt">
            {details.slice(0, 10).map((b, i) => (
              <p key={i}>
                {b.text.slice(0, 1300)}
                {b.text.length > 1300 ? "…" : ""}
              </p>
            ))}
          </div>
        </Card>
      ) : link.anchor ? (
        <Alert type="info" title={t("y_missing")} />
      ) : null}
      <details className="yuque-outline">
        <summary>{t("y_outline")}</summary>
        {blocks.map((b, i) =>
          b.kind === "heading" ? (
            <h3 key={i}>{b.text}</h3>
          ) : (
            <details key={i}>
              <summary>
                {t(`y_${b.kind}`)} · {b.text.split("\n")[0]?.slice(0, 65)}
              </summary>
              <a
                href={sourceLink(link.url, b.anchor)}
                target="_blank"
                rel="noreferrer"
              >
                {b.path}
              </a>
              <p>{b.text}</p>
            </details>
          )
        )}
      </details>
      {stale && (
        <Alert
          type="warning"
          title={t("y_stale")}
          action={<Button onClick={compare}>{t("y_compare")}</Button>}
        />
      )}
      {plan?.blocked && (
        <Alert type="warning" title={plan.reason ?? t(`y_${plan.blocked}`)} />
      )}
      {plan && (!plan.blocked || plan.blocked === "limit") && (
        <>
          {tagError && <Alert type="warning" title={t("y_tags")} />}
          {!examples && counts[4][1] > 0 && (
            <Alert type="info" title={t("y_noExamples")} />
          )}
          <div className="yuque-line">
            <strong>
              {t("y_add")} {rows.filter((r) => r.status === "add").length} ·{" "}
              {t("y_same")} {rows.filter((r) => r.status === "same").length}
            </strong>
            {scores > 0 && <Tag>{t("y_scores", { count: scores })}</Tag>}
          </div>
          {!plan.changed && !pending.length && (
            <Alert type="info" title={t("y_nochange")} />
          )}
          {!!pending.length && (
            <Alert
              type="warning"
              title={nextSteps || t("y_review") + " · " + pending.length}
              description={t("y_review_help")}
            />
          )}
          <div className="yuque-line">
            <Segmented
              options={[
                { value: "all", label: t("y_all") },
                { value: "pending", label: t("y_pending") }
              ]}
              value={filter}
              onChange={(v) => setFilter(v === "pending" ? "pending" : "all")}
            />
            {missing.length > 0 && (
              <Select
                aria-label={t("y_batch")}
                value=""
                options={[
                  { value: "", label: t("y_batch") },
                  ...exampleLevels.map((v) => ({ label: v, value: v })),
                  { value: "skip", label: t("y_noGrade") }
                ]}
                onChange={(value: string) =>
                  decide((prev) => ({
                    ...prev,
                    ...Object.fromEntries(
                      missing
                        .filter((r) => !prev[r.key] || prev[r.key] === "skip")
                        .map((r) => [r.key, value])
                    )
                  }))
                }
              />
            )}
          </div>
          {groups.map((group) => {
            const items = (filter === "pending" ? pending : rows).filter(
              (r) => r.number === group.number
            );
            if (!items.length) return null;
            const reviewCount = items.filter(review).length;
            return (
              <details
                className="yuque-changes"
                key={group.number ?? "general"}
              >
                <summary>
                  {group.label} · {items.length}
                  {reviewCount > 0 && (
                    <Tag color="warning">
                      {t("y_review")} {reviewCount}
                    </Tag>
                  )}
                </summary>
                <ul>
                  {items.map((row) => (
                    <Row key={row.key} row={row} reader={reader} />
                  ))}
                </ul>
              </details>
            );
          })}
        </>
      )}
    </div>
  );
}
