import { clipStudioText } from "./text";
import { useState } from "react";
import { Button, Alert } from "@tsz/ui/admin/display";
import { Checkbox, Input, Select } from "@tsz/ui/admin/forms";
import { Modal } from "@tsz/ui/admin/overlays";
import { useStudioT } from "./messages";
import { branch } from "./workspace";
import { scopeOf, type Thread } from "./model";
import { recall, remember } from "./images";

export async function cloneImages(
  account: string,
  source: Thread,
  copy: Thread,
  strict = true
) {
  const ids = new Set(
    copy.turns.flatMap((t) => t.images?.map((img) => img.id) ?? [])
  );
  if (!ids.size) return;
  const originals = (await recall(account, source.id)).filter((img) =>
    ids.has(img.id)
  );
  if (strict && originals.length !== ids.size)
    throw new Error("missing originals");
  if (originals.length) await remember(account, copy.id, originals);
}

export function BranchDialog({
  source,
  through,
  account,
  close,
  create
}: {
  source: Thread;
  through: number;
  account: string;
  close: () => void;
  create: (thread: Thread) => void;
}) {
  const t = useStudioT();
  const [title, setTitle] = useState(
    clipStudioText(
      clipStudioText(source.title || t("newChat"), 70) +
        " · " +
        t(through ? "forkLabel" : "ruleCopy"),
      100
    )
  );
  const [count, setCount] = useState(through);
  const [fixed, setFixed] = useState(false);
  const [refs, setRefs] = useState(false);
  const [images, setImages] = useState(false);
  const [copying, setCopying] = useState(false);
  const [failed, setFailed] = useState(false);
  const included = source.turns.slice(0, count);
  async function submit() {
    if (copying || !title.trim()) return;
    setCopying(true);
    const copy = branch(source, count, fixed, refs, title);
    try {
      if (images) await cloneImages(account, source, copy);
      create(copy);
    } catch {
      setFailed(true);
      setCopying(false);
    }
  }
  return (
    <Modal
      open
      width={480}
      title={t(through ? "branch" : "rulesOnly")}
      okText={t(through ? "branch" : "rulesOnly")}
      cancelText={t("cancel")}
      onCancel={() => {
        if (!copying) close();
      }}
      onOk={() => void submit()}
      okButtonProps={{ loading: copying, disabled: !title.trim() }}
    >
      <div className="studio-branch">
        <label>
          {t("branchTitle")}
          <Input
            maxLength={100}
            disabled={copying}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </label>
        <small>{t("branchHint")}</small>
        {through > 0 && (
          <>
            <label>
              {t("cutoff")}
              <Select
                value={count}
                disabled={copying}
                aria-label={t("cutoff")}
                onChange={setCount}
                options={source.turns.slice(0, through).map((turn, i) => ({
                  value: i + 1,
                  label:
                    t("matchAt", { count: i + 1 }) +
                    " · " +
                    clipStudioText(turn.question, 40)
                }))}
              />
            </label>
            <Checkbox
              disabled={
                copying || !included.some((r) => scopeOf(r) === "fixed")
              }
              checked={fixed}
              onChange={(e) => setFixed(e.target.checked)}
            >
              {t("withFixed")}
            </Checkbox>
            <Checkbox
              disabled={copying || !source.references.length}
              checked={refs}
              onChange={(e) => setRefs(e.target.checked)}
            >
              {t("withRefs")}
            </Checkbox>
            <Checkbox
              disabled={copying || !included.some((r) => r.images?.length)}
              checked={images}
              onChange={(e) => setImages(e.target.checked)}
            >
              {t("withImages")}
            </Checkbox>
          </>
        )}
        {failed && (
          <Alert
            type="error"
            title={t("branchError")}
            action={<Button onClick={() => void submit()}>{t("retry")}</Button>}
          />
        )}
      </div>
    </Modal>
  );
}
