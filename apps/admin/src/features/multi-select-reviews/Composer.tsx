import { useReloadProtection } from "@tsz/shared/recovery";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import type {
  ReviewCandidate,
  ReviewSelection,
  ReviewProposal,
  PrivateReview,
  SuggestedQuestion,
  ReviewInspection,
  ReviewMaterial
} from "@tsz/types";
import { Alert, Button, Card, PageHeader } from "@nyaapet/ui/admin/display";
import { SplitPane } from "@nyaapet/ui/admin/controls";
import { Form, Select } from "@nyaapet/ui/admin/forms";
import { App } from "@nyaapet/ui/admin/overlays";
import { reviewQuestions } from "@/lib/auth";
import { AdjustOptions } from "./AdjustOptions";
import { useReviewText } from "./i18n";
import { Evidence, initialProposal, Rationale, Section } from "./Material";
import { Failure, useReviewAction, type Done } from "./actions";

function prefill(suggestion: SuggestedQuestion): ReviewProposal {
  return {
    ...initialProposal(suggestion.material),
    coverage: suggestion.coverage,
    topic: suggestion.topic ?? ""
  };
}

function retain(
  old: ReviewMaterial,
  proposal: ReviewProposal,
  initial: ReviewProposal,
  next: ReviewMaterial
): ReviewProposal {
  if (
    old.prompt !== next.prompt ||
    old.selection.structure_id !== next.selection.structure_id ||
    JSON.stringify(old.catalog_revision) !==
      JSON.stringify(next.catalog_revision) ||
    JSON.stringify(old.correct) !== JSON.stringify(next.correct)
  )
    return initial;
  const unchanged = next.distractors.filter((row) =>
    old.distractors.some(
      (o) =>
        o.source.definition_id === row.source.definition_id &&
        o.fingerprint === row.fingerprint &&
        o.source.publication_id === row.source.publication_id
    )
  );
  return {
    coverage: proposal.coverage,
    topic: unchanged.length === 2 ? proposal.topic : initial.topic,
    pairs: initial.pairs.map((pair) => {
      if (
        !unchanged.some(
          (o) => o.source.definition_id === pair.distractor_definition_id
        )
      )
        return pair;
      return (
        proposal.pairs.find(
          (o) =>
            o.target_definition_id === pair.target_definition_id &&
            o.distractor_definition_id === pair.distractor_definition_id
        ) ?? pair
      );
    })
  };
}

function targets(rows: ReviewCandidate[]) {
  const groups = new Map<string, ReviewCandidate[]>();
  for (const row of rows) {
    if (!row.structure_text || !row.structure_id) continue;
    const key = row.source.entry_id + ":" + row.structure_id;
    const group = groups.get(key) ?? [];
    if (!group.some((o) => o.source.meaning_id === row.source.meaning_id))
      group.push(row);
    groups.set(key, group);
  }
  return [...groups]
    .flatMap(([value, rows]) => {
      const [a, b] = rows;
      if (!a || !b || rows.length !== 2 || !a.structure_id) return [];
      return [
        {
          value,
          label: a.structure_text + " · " + a.definition + " / " + b.definition,
          target_entry_id: a.source.entry_id,
          structure_id: a.structure_id
        }
      ];
    })
    .sort((a, b) => a.label.localeCompare(b.label));
}
export function Composer({
  batch,
  queryKey,
  back,
  done,
  entry,
  previous,
  recommended,
  enableReplace
}: {
  batch: string;
  queryKey: string[];
  back: () => void;
  done: Done;
  entry?: string;
  previous?: PrivateReview;
  recommended?: SuggestedQuestion;
  enableReplace?: boolean;
}) {
  const { t } = useReviewText();
  const { modal } = App.useApp();
  const [manual, setManual] = useState(false);
  const [current, setCurrent] = useState<ReviewInspection | undefined>(
    recommended
  );
  const client = useQueryClient();
  const [flagged, setFlagged] = useState<string[]>([]);
  const [swapping, setSwapping] = useState(false);
  const [replaced, setReplaced] = useState(false);
  const catalog = useQuery({
    queryKey: [...queryKey, "catalog"],
    enabled: !recommended || manual,
    queryFn: ({ signal }) =>
      reviewQuestions({ action: "catalog" }, batch, signal),
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false
  });
  const rows = catalog.data?.candidates ?? [];
  const options = targets(rows);
  const prior = recommended?.material.selection ?? previous?.material.selection;
  const [selected, setSelected] = useState(
    prior && prior.target_entry_id + ":" + prior.structure_id
  );
  const target = options.find((o) =>
    selected ? o.value === selected : o.target_entry_id === entry
  );
  const [wrong, setWrong] = useState<string[]>(
    prior?.distractor_definition_ids ?? []
  );
  const [proposal, setProposal] = useState<ReviewProposal | undefined>(() =>
    recommended ? prefill(recommended) : undefined
  );
  const [baseline, setBaseline] = useState(proposal);
  const [last, setLast] = useState<
    | {
        sheet: ReviewMaterial;
        proposal: ReviewProposal;
        baseline: ReviewProposal;
      }
    | undefined
  >();
  const inspect = useMutation({
    mutationFn: (selection: ReviewSelection) =>
      reviewQuestions({ action: "inspect", selection }, batch),
    onSuccess: (result) => {
      setCurrent(result);
      const same = previous?.material_hash === result.material_hash;
      const initial = initialProposal(result.material);
      const original = same ? previous.proposal : initial;
      setProposal(
        last
          ? retain(last.sheet, last.proposal, initial, result.material)
          : original
      );
      setBaseline(
        last
          ? retain(last.sheet, last.baseline, initial, result.material)
          : original
      );
    },
    retry: false
  });
  const save = useReviewAction(batch, done);
  const proposalChanged = proposal
    ? JSON.stringify(proposal) !== JSON.stringify(baseline)
    : !!last && JSON.stringify(last.proposal) !== JSON.stringify(last.baseline);
  const selectionChanged =
    selected !== (prior && prior.target_entry_id + ":" + prior.structure_id) ||
    JSON.stringify(wrong) !==
      JSON.stringify(prior?.distractor_definition_ids ?? []);
  useReloadProtection(
    "multi-select-composer",
    save.busy
      ? "saving"
      : proposalChanged || selectionChanged
        ? "dirty"
        : "clean"
  );
  const busy = inspect.isPending || save.busy || swapping;
  const sheet = current?.material;
  const held = sheet?.distractors.some((o) =>
    flagged.includes(o.source.definition_id)
  );
  function replaceOption(next: SuggestedQuestion) {
    if (!sheet || !proposal) return;
    const initial = prefill(next);
    setProposal(retain(sheet, proposal, initial, next.material));
    setBaseline(
      retain(sheet, baseline ?? initialProposal(sheet), initial, next.material)
    );
    setCurrent(next);
    setWrong(next.material.selection.distractor_definition_ids);
    setReplaced(true);
    save.reset();
  }
  const available = rows.filter(
    (o) => o.distractor && o.source.entry_id !== target?.target_entry_id
  );
  const selectedRows = wrong.map((id) =>
    available.find((o) => o.source.definition_id === id)
  );
  const ready =
    target &&
    selectedRows[0] &&
    selectedRows[1] &&
    selectedRows[0].source.entry_id !== selectedRows[1].source.entry_id;
  const valid =
    !held &&
    proposal?.coverage.trim() &&
    proposal.topic.trim() &&
    proposal.pairs.every((p) => p.reason.trim()) &&
    new Set(proposal.pairs.map((p) => p.reason.trim())).size === 4;
  function leave(action: () => void) {
    if (
      !proposal ||
      (!proposal.coverage &&
        !proposal.topic &&
        !proposal.pairs.some((p) => p.reason))
    )
      return action();
    modal.confirm({
      title: t("discard"),
      content: t("discard_text"),
      okText: t("discard"),
      cancelText: t("cancel"),
      okButtonProps: { danger: true },
      onOk: action
    });
  }
  function change() {
    if (sheet && proposal)
      setLast({
        sheet,
        proposal,
        baseline: baseline ?? initialProposal(sheet)
      });
    setManual(true);
    setCurrent(undefined);
    setProposal(undefined);
    inspect.reset();
    save.reset();
  }
  function check() {
    if (!target || !ready || busy) return;
    inspect.mutate({
      target_entry_id: target.target_entry_id,
      structure_id: target.structure_id,
      distractor_definition_ids: wrong
    });
  }
  function store() {
    if (!current || !proposal || !valid) return;
    save.submit({
      action: "save",
      selection: current.material.selection,
      material_hash: current.material_hash,
      ...(recommended ? { recommended: true } : {}),
      ...(previous &&
      previous.material.selection.target_entry_id ===
        current.material.selection.target_entry_id &&
      previous.material.selection.structure_id ===
        current.material.selection.structure_id
        ? { previous_id: previous.id }
        : {}),
      ...proposal
    });
  }
  return (
    <>
      <PageHeader
        title={t("create")}
        actions={
          <>
            <Button disabled={busy} onClick={() => leave(back)}>
              {t("back")}
            </Button>
            {sheet && (
              <Button disabled={busy} onClick={() => leave(change)}>
                {t("change")}
              </Button>
            )}
            <Button
              type="primary"
              loading={busy}
              disabled={sheet ? !valid : !ready}
              onClick={sheet ? store : check}
            >
              {t(sheet ? "save" : "inspect")}
            </Button>
          </>
        }
      >
        {t("profile")} · {t("batch", { run: batch })}
      </PageHeader>
      {save.error && (
        <Failure
          error={save.error}
          retry={save.retry}
          refresh={() => leave(change)}
        />
      )}
      {inspect.error && <Failure error={inspect.error} retry={check} />}
      {previous?.withdrawal_reason && (
        <Alert
          type="warning"
          title={t("reason")}
          description={previous.withdrawal_reason}
        />
      )}
      {previous?.review_comment && (
        <Alert title={t("comment")} description={previous.review_comment} />
      )}
      {sheet && proposal ? (
        <Form layout="vertical" colon={false}>
          <SplitPane
            className="msr-layout"
            align="start"
            side="end"
            aside={<Evidence sheet={sheet} />}
          >
            <div className="msr-stack">
              {(recommended || enableReplace) && current && (
                <AdjustOptions
                  batch={batch}
                  current={current}
                  disabled={busy}
                  changed={replaceOption}
                  pending={setSwapping}
                  flagged={(id) => {
                    setFlagged((prev) => [...prev, id]);
                    void client.invalidateQueries({ queryKey, exact: true });
                    save.reset();
                  }}
                />
              )}
              {held ? (
                <Alert title={t("flagged")} type="warning" />
              ) : replaced ? (
                <Alert title={t("replaced")} type="info" />
              ) : (
                !valid && <Alert title={t("need_notes")} type="info" />
              )}
              <Rationale
                sheet={sheet}
                proposal={proposal}
                disabled={busy}
                edit={(next) => {
                  save.reset();
                  setProposal(next);
                }}
              />
            </div>
          </SplitPane>
        </Form>
      ) : catalog.isError ? (
        <Failure error={catalog.error} retry={() => void catalog.refetch()} />
      ) : catalog.isPending ? (
        <Card loading />
      ) : (
        <Section id="msr-choose" title={t("materials")}>
          {!options.length ? (
            <Alert type="warning" title={t("no_target")} />
          ) : (
            <Form
              layout="vertical"
              colon={false}
              disabled={busy}
              className="msr-picker"
            >
              {entry && !target && (
                <Alert type="warning" title={t("no_match")} />
              )}
              <Form.Item label={t("target")} required>
                <Select<string>
                  aria-label={t("target")}
                  showSearch
                  optionFilterProp="label"
                  placeholder={t("pick")}
                  options={options}
                  value={target?.value}
                  onChange={(v) => {
                    setSelected(v);
                    setWrong([]);
                    inspect.reset();
                  }}
                />
              </Form.Item>
              {target && (
                <>
                  <p className="msr-muted">{t("select_two")}</p>
                  {[0, 1].map((i) => {
                    const label = t("distractor_n", { n: i + 1 });
                    return (
                      <Form.Item key={i} label={label} required>
                        <Select<string>
                          aria-label={label}
                          showSearch
                          optionFilterProp="label"
                          placeholder={t("pick")}
                          value={selectedRows[i]?.source.definition_id}
                          options={available
                            .filter(
                              (o) =>
                                o.source.entry_id !==
                                selectedRows[1 - i]?.source.entry_id
                            )
                            .map((o) => ({
                              label: o.spelling + " · " + o.definition,
                              value: o.source.definition_id
                            }))
                            .sort((a, b) => a.label.localeCompare(b.label))}
                          onChange={(id) => {
                            const next = [...wrong];
                            next[i] = id;
                            setWrong(next);
                            inspect.reset();
                          }}
                        />
                      </Form.Item>
                    );
                  })}
                </>
              )}
            </Form>
          )}
        </Section>
      )}
    </>
  );
}
