import { useState, useEffect } from "react";
import { Button, Alert, Skeleton } from "@tsz/ui/admin/display";
import { Modal, Popconfirm } from "@tsz/ui/admin/overlays";
import { useStudioT } from "./messages";
import { decode, type Studio, type Thread } from "./model";
import { readBackup, type Revision } from "./useStudio";
import { changedThreads, conflictCopies } from "./workspace";
import { cloneImages } from "./BranchDialog";

export function downloadDocument(document: string, name: string) {
  const link = window.document.createElement("a");
  link.download = name + ".json";
  link.href = URL.createObjectURL(
    new Blob([document], { type: "application/json" })
  );
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
export function BackupDialog({
  account,
  saved,
  close,
  convert,
  locked
}: {
  account: string;
  saved: Revision;
  close: () => void;
  convert: (backup?: Studio) => void;
  locked: boolean;
}) {
  const t = useStudioT();
  const format = saved.data.format;
  const [previous, setPrevious] =
    useState<Awaited<ReturnType<typeof readBackup>>>();
  const [recovery, setRecovery] =
    useState<Awaited<ReturnType<typeof readBackup>>>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let alive = true;
    Promise.all([
      readBackup(account, format === 2 ? 1 : 2),
      readBackup(account, "repair")
    ])
      .then(([r, original]) => {
        if (!alive) return;
        setPrevious(r);
        setRecovery(original);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [account, format]);
  const canRestore = previous && previous.revision + 1 === saved.revision;
  return (
    <Modal
      open
      title={t("compatibility")}
      width={480}
      onCancel={close}
      footer={<Button onClick={close}>{t("close")}</Button>}
    >
      <div className="studio-branch">
        <strong>{t("formatInfo", { format, revision: saved.revision })}</strong>
        <p>{t(format === 2 ? "downgradeHint" : "oldFormat")}</p>
        <Button
          onClick={() =>
            downloadDocument(JSON.stringify(saved.data), "lexicon-studio")
          }
        >
          {t("download")}
        </Button>
        {failed ? (
          <Alert type="error" title={t("localOnly")} />
        ) : previous ? (
          <Button
            onClick={() =>
              downloadDocument(
                previous.document,
                "lexicon-studio-" + previous.revision
              )
            }
          >
            {t("downloadBackup")}
          </Button>
        ) : (
          !recovery && <span>{t("noBackup")}</span>
        )}
        {recovery && (
          <Button
            onClick={() =>
              downloadDocument(
                recovery.document,
                "lexicon-studio-original-" + recovery.revision
              )
            }
          >
            {t("downloadOriginal")}
          </Button>
        )}
        {format === 2 ? (
          <Popconfirm
            title={t("downgradeHint")}
            okText={t("downgrade")}
            cancelText={t("cancel")}
            onConfirm={() => convert()}
          >
            <Button disabled={locked || failed}>{t("downgrade")}</Button>
          </Popconfirm>
        ) : (
          previous &&
          (canRestore ? (
            <Button
              disabled={locked}
              onClick={() => {
                try {
                  convert(decode(previous.document));
                } catch {
                  setFailed(true);
                }
              }}
            >
              {t("restoreV2")}
            </Button>
          ) : (
            <p>{t("disabledRestore")}</p>
          ))
        )}
      </div>
    </Modal>
  );
}

export function ConflictDialog({
  base,
  local,
  account,
  read,
  close,
  commit
}: {
  base: Studio;
  local: Studio;
  account: string;
  read: () => Promise<Revision>;
  close: () => void;
  commit: (
    latest: Revision,
    combined: Studio,
    pairs: { source: Thread; copy: Thread }[]
  ) => void;
}) {
  const t = useStudioT();
  const [latest, setLatest] = useState<Revision>();
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [pending, setPending] = useState(false);
  const [load] = useState(() => read);
  useEffect(() => {
    let alive = true;
    load()
      .then((next) => {
        if (alive) setLatest(next);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
    };
  }, [load, attempt]);
  const changes = changedThreads(base, local);
  const versions = local.templates.filter(
    (v) => !base.templates.some((t) => t.id === v.id)
  );
  const items = local.library.filter(
    (v) => !base.library.some((t) => t.text === v.text && t.name === v.name)
  );
  async function copy() {
    if (!latest || pending) return;
    setPending(true);
    try {
      const result = conflictCopies(base, local, latest.data, t("copySuffix"));
      for (const pair of result.pairs)
        await cloneImages(account, pair.source, pair.copy, false);
      commit(latest, result.data, result.pairs);
    } catch {
      setPending(false);
      setFailed(true);
    }
  }
  function show(c?: Thread) {
    if (!c) return <div>{t("missingRemote")}</div>;
    return (
      <div>
        <strong>{c.title || t("newChat")}</strong>
        <div>
          {t("revisionInfo", {
            count: c.turns.length,
            items: c.references.length
          })}
        </div>
        <pre>{c.rules}</pre>
        <details>
          <summary>{t("history")}</summary>
          {c.turns.map((r, i) => (
            <p key={i}>
              {r.question}
              <br />
              {r.answer}
            </p>
          ))}
        </details>
      </div>
    );
  }
  return (
    <Modal
      open
      width={800}
      title={t("compareCloud")}
      onCancel={() => {
        if (!pending) close();
      }}
      cancelText={t("cancel")}
      okButtonProps={{
        loading: pending,
        disabled: !latest || !(changes.length + versions.length + items.length)
      }}
      okText={t("copies")}
      onOk={() => void copy()}
    >
      <p>{t("conflictHint")}</p>
      {failed && (
        <Alert
          type="error"
          title={t(latest ? "branchError" : "loadFailed")}
          action={
            <Button
              onClick={() => {
                setFailed(false);
                if (latest) void copy();
                else setAttempt((n) => n + 1);
              }}
            >
              {t("retry")}
            </Button>
          }
        />
      )}
      {!latest && !failed && <Skeleton active />}
      {latest && (
        <>
          <p>
            {t("changesCount", {
              count: changes.length,
              versions: versions.length,
              items: items.length
            })}
          </p>
          <div className="studio-differences">
            {changes.map((c) => (
              <div key={c.id} className="studio-diff-pair">
                <div>
                  <h3>{t("latestCloud")}</h3>
                  {show(latest.data.threads.find((r) => r.id === c.id))}
                </div>
                <div>
                  <h3>{t("thisTab")}</h3>
                  {show(c)}
                </div>
              </div>
            ))}
            {versions.map((v) => (
              <details key={v.id}>
                <summary>
                  {v.name} V{v.version}
                </summary>
                <pre>{v.text}</pre>
              </details>
            ))}
            {items.map((r, i) => (
              <details key={i}>
                <summary>{r.name}</summary>
                <pre>{r.text}</pre>
              </details>
            ))}
          </div>
        </>
      )}
    </Modal>
  );
}
