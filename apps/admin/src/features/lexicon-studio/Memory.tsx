import { useState } from "react";
import { Button } from "@tsz/ui/admin/display";
import { Modal } from "@tsz/ui/admin/overlays";
import { Checkbox } from "@tsz/ui/admin/forms";
import { ListFilter } from "lucide-react";
import { remembered, requirements, memoryOverflow, type Thread } from "./model";
import { useStudioT } from "./messages";

export function Memory({
  thread,
  update,
  busy
}: {
  thread: Thread;
  update: (patch: Partial<Thread>) => void;
  busy: boolean;
}) {
  const t = useStudioT();
  const [open, setOpen] = useState(false);
  const selected = requirements(thread);
  const latest = thread.turns.at(-1)?.context;
  if (!thread.turns.length) return null;
  return (
    <>
      <Button
        type="text"
        size="small"
        title={t("reviewMemory")}
        aria-label={t("reviewMemory")}
        icon={<ListFilter />}
        onClick={() => setOpen(true)}
      >
        {t("memoryCount", { count: selected.length })}
      </Button>
      <Modal
        open={open}
        title={t("reviewMemory")}
        width={640}
        onCancel={() => setOpen(false)}
        footer={<Button onClick={() => setOpen(false)}>{t("close")}</Button>}
      >
        <div className="studio-memory">
          <strong>{t("contextHead")}</strong>
          <p>{t("contextPolicy")}</p>
          {latest && (
            <p>
              {latest.compressed
                ? t("compacted", {
                    before: latest.input_tokens.toLocaleString(),
                    after: latest.sent_tokens.toLocaleString()
                  })
                : t("inputCount", {
                    sent: latest.sent_tokens.toLocaleString()
                  })}
            </p>
          )}
          <p>{t("memoryHint")}</p>
          {memoryOverflow(selected) && <p role="alert">{t("contextLimit")}</p>}
          {thread.turns.map((turn, i) => (
            <div key={i}>
              <Checkbox
                checked={remembered(turn)}
                disabled={busy}
                onChange={(e) =>
                  update({
                    turns: thread.turns.map((row, j) =>
                      i === j ? { ...row, remember: e.target.checked } : row
                    )
                  })
                }
              >
                {t("turnNumber", { count: i + 1 })}
                {turn.status !== "done" && " · " + t("questionOnly")}
              </Checkbox>
              <div>{turn.question}</div>
            </div>
          ))}
        </div>
      </Modal>
    </>
  );
}
