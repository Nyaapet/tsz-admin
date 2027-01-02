import { useState } from "react";
import { Button, Alert } from "@nyaapet/ui/admin/display";
import { Modal } from "@nyaapet/ui/admin/overlays";
import { Input, Segmented } from "@nyaapet/ui/admin/forms";
import { ListFilter } from "lucide-react";
import {
  fixedRequirements,
  scopeOf,
  memoryOverflow,
  type Thread,
  type Turn
} from "./model";
import { useStudioT } from "./messages";

export function Memory({
  thread,
  latest,
  update,
  busy,
  pinnedOnly
}: {
  thread: Thread;
  latest: Turn["context"];
  update: (patch: Partial<Thread>) => void;
  busy: boolean;
  pinnedOnly: boolean;
}) {
  const t = useStudioT();
  const [visible, setVisible] = useState(32);
  const [open, setOpen] = useState(false);
  const [changes, setChanges] = useState<Map<number, Turn>>(new Map());
  const selected = fixedRequirements(thread);
  if (!thread.turns.length) return null;
  const turns = open ? thread.turns.map((r, i) => changes.get(i) ?? r) : [];
  const emptyInstruction = turns.some(
    (r) => scopeOf(r) === "fixed" && !(r.instruction ?? r.question).trim()
  );
  const invalid =
    emptyInstruction || memoryOverflow(fixedRequirements({ ...thread, turns }));
  function change(i: number, r: Turn) {
    setChanges((prev) => new Map(prev).set(i, r));
  }
  return (
    <>
      <Button
        type="text"
        size="small"
        title={t("reviewMemory")}
        aria-label={t("reviewMemory")}
        icon={<ListFilter />}
        onClick={() => {
          setChanges(new Map());
          setVisible(32);
          setOpen(true);
        }}
      >
        {t("pinnedCount", { count: selected.length })}
      </Button>
      <Modal
        open={open}
        title={t("reviewMemory")}
        width={640}
        onCancel={() => setOpen(false)}
        okText={t("confirm")}
        cancelText={t("cancel")}
        okButtonProps={{ disabled: invalid || busy }}
        onOk={() => {
          if (!invalid && !busy) {
            if (changes.size) update({ turns });
            setOpen(false);
          }
        }}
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
          <p>{t("memoryHelp")}</p>
          {pinnedOnly && <p>{t("fixedInfo")}</p>}
          {turns.length > visible && (
            <Button type="link" onClick={() => setVisible((n) => n + 32)}>
              {t("earlier")}
            </Button>
          )}
          {turns.slice(-visible).map((r, j) => {
            const i = j + Math.max(0, turns.length - visible);
            const scope = scopeOf(r);
            return (
              <div key={i}>
                <div className="studio-memory-choice">
                  <strong>{t("turnNumber", { count: i + 1 })}</strong>
                  <Segmented<NonNullable<Turn["scope"]>>
                    value={scope}
                    disabled={busy}
                    aria-label={t("turnNumber", { count: i + 1 })}
                    options={[
                      {
                        value: "history",
                        label: t("asHistory"),
                        disabled: r.status !== "done"
                      },
                      { value: "fixed", label: t("fixed") },
                      { value: "exclude", label: t("exclude") }
                    ]}
                    onChange={(next) =>
                      change(i, {
                        ...r,
                        scope: next,
                        remember: undefined,
                        instruction:
                          next === "fixed"
                            ? (r.instruction ?? r.question)
                            : undefined
                      })
                    }
                  />
                </div>
                <div>{r.question}</div>
                {scope === "fixed" && (
                  <Input.TextArea
                    aria-label={t("excerptLabel", { count: i + 1 })}
                    disabled={busy}
                    maxLength={4000}
                    value={r.instruction ?? r.question}
                    autoSize={{ minRows: 1, maxRows: 5 }}
                    onChange={(e) =>
                      change(i, {
                        ...r,
                        scope,
                        remember: undefined,
                        instruction: e.target.value
                      })
                    }
                  />
                )}
              </div>
            );
          })}
        </div>
        {invalid && (
          <Alert
            type="error"
            title={t(emptyInstruction ? "requiredInstruction" : "contextLimit")}
          />
        )}
      </Modal>
    </>
  );
}
