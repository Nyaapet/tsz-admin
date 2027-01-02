import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Alert, Button, Space } from "@nyaapet/ui/admin/display";
import { App } from "@nyaapet/ui/admin/overlays";
import { reviewQuestions } from "@/lib/auth";
import type { ReviewInspection, SuggestedQuestion } from "@tsz/types";
import { Section } from "./Material";
import { Failure, useFeedback } from "./actions";
import { useReviewText } from "./i18n";
export function AdjustOptions({
  batch,
  current,
  disabled,
  changed,
  flagged,
  pending
}: {
  batch: string;
  current: ReviewInspection;
  disabled: boolean;
  changed: (next: SuggestedQuestion) => void;
  flagged: (id: string) => void;
  pending: (busy: boolean) => void;
}) {
  const { t } = useReviewText();
  const { modal } = App.useApp();
  const [skipped, setSkipped] = useState<string[]>([]);
  const { material_hash, material } = current;
  const { selection, distractors } = material;
  const { target_entry_id, structure_id } = selection;
  const feedback = useFeedback(
    batch,
    (op) => {
      if ("definition_id" in op) flagged(op.definition_id);
    },
    pending
  );
  const swap = useMutation({
    mutationFn: (i: number) =>
      reviewQuestions(
        {
          action: "replace",
          selection,
          material_hash,
          keep_definition_id: distractors[i === 0 ? 1 : 0].source.definition_id,
          excluded: skipped
        },
        batch
      ),
    onMutate: () => pending(true),
    onSettled: () => pending(false),
    onSuccess: (data, i) => {
      const next = data.suggestions[0];
      if (!next) return;
      setSkipped((prev) => [
        ...prev,
        distractors[i === 0 ? 0 : 1].source.definition_id
      ]);
      changed(next);
      feedback.reset();
    },
    retry: false
  });
  const busy = disabled || swap.isPending || feedback.isPending;
  function report(kind: "dispute" | "unrelated", definition_id: string) {
    modal.confirm({
      title: t(kind),
      content: kind === "dispute" ? t("concern") : t("unrelated"),
      okText: t(kind),
      cancelText: t("cancel"),
      onOk: () =>
        feedback.send({
          action: "feedback",
          kind,
          selection,
          target: { target_entry_id, structure_id },
          material_hash,
          definition_id
        })
    });
  }
  return (
    <Section id="msr-adjust" title={t("edit_pair")}>
      {distractors.map((o, i) => (
        <div className="msr-pair" key={o.source.definition_id}>
          <div>
            <strong lang="en">{o.spelling}</strong> · {o.definition}
          </div>
          <Space wrap>
            <Button size="small" disabled={busy} onClick={() => swap.mutate(i)}>
              {t("replace", { name: o.spelling })}
            </Button>
            <Button
              type="link"
              size="small"
              disabled={busy}
              onClick={() => report("unrelated", o.source.definition_id)}
            >
              {t("unrelated")}
            </Button>
            <Button
              type="link"
              danger
              size="small"
              disabled={busy}
              onClick={() => report("dispute", o.source.definition_id)}
            >
              {t("dispute")}
            </Button>
          </Space>
        </div>
      ))}
      {swap.isError && (
        <Failure error={swap.error} retry={() => swap.mutate(swap.variables)} />
      )}
      {feedback.isError && (
        <Failure error={feedback.error} retry={feedback.retry} />
      )}
      {swap.data && !swap.data.suggestions.length && (
        <Alert type="warning" title={t("no_replacement")} />
      )}
    </Section>
  );
}
