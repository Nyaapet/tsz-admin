import { InspectionReport } from "./InspectionReport";
import { inspectionSkills, type InspectionKind } from "./entryInspection";
import { Alert, Button, Tag } from "@nyaapet/ui/admin/display";
import { Dropdown } from "@nyaapet/ui/admin/overlays";
import type { EntryState } from "@tsz/api-client";
import { Link } from "react-router-dom";
import { BookOpen, Ellipsis, RefreshCw, X } from "lucide-react";
import { EntryPicker } from "./EntrySource";
import {
  entryLabel,
  publicationResult,
  statusText,
  statusIntent,
  versionNotice,
  type EntryTarget
} from "./entryStatus";
import { useStudioT } from "./messages";
import type { Reference, Turn } from "./model";
import type { EntryStatus } from "./useEntryStatus";

export function StatusControls({ status }: { status: EntryStatus }) {
  const t = useStudioT();
  const { pending, picker, error, unlinked } = status.state;
  if (picker)
    return (
      <EntryPicker
        key={picker.scope?.current}
        initial={picker}
        linkedIds={status.state.query?.reference ? status.linkedIds : undefined}
        cancel={status.cancel}
        choose={status.choose}
      />
    );
  if (error)
    return (
      <Alert
        type="error"
        title={t(error)}
        action={
          status.state.query ? (
            <Button onClick={status.retry}>{t("retry")}</Button>
          ) : undefined
        }
        closable
        onClose={status.cancel}
      />
    );
  if (unlinked)
    return (
      <Alert
        type="warning"
        title={t("missingBindings", { words: unlinked.join("、") })}
        closable
        onClose={status.cancel}
      />
    );
  if (!pending) return null;
  return (
    <div className="studio-status-progress" role="status">
      {t(status.state.query?.intent.inspect ? "inspecting" : "checkingEntry")}
      <Button size="small" type="link" onClick={status.cancel}>
        {t("statusCancel")}
      </Button>
    </div>
  );
}

function EntryLink({ entry }: { entry: EntryTarget }) {
  const t = useStudioT();
  return (
    <Link
      className="studio-entry-link"
      to={`/lexicon-next/${entry.id}`}
      target="_blank"
      rel="noopener noreferrer"
      title={t("viewEntry") + " " + entry.headword}
      aria-label={t("viewEntry") + " " + entry.headword}
    >
      {entry.headword}
    </Link>
  );
}

function PublicationTag({
  row,
  compact = false
}: {
  row?: EntryState;
  compact?: boolean;
}) {
  const t = useStudioT();
  const kind = publicationResult(row);
  const label = {
    live: "statusPublished",
    newDraft: "statusPublished",
    changed: "statusPublished",
    draft: "statusPending",
    archived: "statusCompactArchived",
    unknown: "statusUnverified",
    missing: "statusUnavailable"
  } as const;
  const changed = kind === "newDraft" || kind === "changed";
  const color =
    kind === "live" || (!compact && changed)
      ? "success"
      : kind === "archived"
        ? "default"
        : kind === "missing"
          ? "error"
          : "warning";
  return (
    <Tag color={color}>
      {compact && row && kind !== "unknown"
        ? statusText(t, row, true)
        : t(label[kind])}
    </Tag>
  );
}

type EntryRowProps = {
  status: EntryStatus;
  reference?: Reference;
  disabled: boolean;
  remove: () => void;
  edit?: () => void;
  pin?: () => void;
};
export function EntryRow({
  status,
  reference,
  disabled,
  remove,
  edit,
  pin
}: EntryRowProps) {
  const t = useStudioT();
  const label = reference && entryLabel(reference.name);
  const target = reference ? status.targetOf(reference) : status.state.focus;
  if (!label && !target) return null;
  const { rows, pending, focus } = status.state;
  const word = target?.headword ?? label!.word;
  const active = target && focus?.id === target.id;
  const close = reference
    ? t("remove") + " " + reference.name
    : t("statusClearFocus") + " " + word;
  return (
    <div
      role="group"
      aria-label={t(reference ? "entryRef" : "focusLabel") + " " + word}
      className="studio-entry-row"
    >
      <BookOpen aria-hidden="true" />
      <div className="studio-entry-info">
        {target ? <EntryLink entry={target} /> : <strong>{word}</strong>}
        {target && status.hasNamesake(target) && (
          <span
            className="studio-entry-meaning"
            title={target.gloss ?? undefined}
          >
            {target.gloss ||
              t(target.kind === "word" ? "entryWord" : "entryPhrase")}
          </span>
        )}
        {label && <span>{t("entryRevision", { version: label.version })}</span>}
        {(!reference || (active && status.multiple)) && (
          <span>{t("focusLabel")}</span>
        )}
        {target && rows?.has(target.id) && (
          <PublicationTag row={rows.get(target.id)} compact />
        )}
      </div>
      <div className="studio-entry-tools">
        {target ? (
          <Button
            type="text"
            size="small"
            aria-label={t("statusRefresh") + " " + word}
            title={t("statusRefresh")}
            disabled={disabled || pending}
            icon={<RefreshCw />}
            onClick={() =>
              reference ? status.check(reference) : status.refreshFocus()
            }
          />
        ) : (
          <Button
            type="link"
            size="small"
            aria-label={t("reconnectEntry") + " " + word}
            disabled={disabled || pending}
            onClick={() => status.check(reference)}
          >
            {t("reconnectEntry")}
          </Button>
        )}
        {edit && (
          <Dropdown
            trigger={["click"]}
            placement="bottomRight"
            menu={{
              items: [
                ...(target
                  ? Object.entries(inspectionSkills).map(([key, skill]) => ({
                      key,
                      label: t(skill.label)
                    }))
                  : []),
                { key: "edit", label: t("excerpt") },
                ...(pin ? [{ key: "pin", label: t("pin") }] : [])
              ],
              onClick: ({ key }) => {
                if (key === "edit") edit();
                else if (key === "pin") pin?.();
                else if (Object.hasOwn(inspectionSkills, key))
                  status.inspect(key as InspectionKind, reference);
              }
            }}
          >
            <Button
              type="text"
              size="small"
              disabled={disabled}
              title={t("entryMenu")}
              aria-label={t("entryMenu") + " " + word}
              icon={<Ellipsis />}
            />
          </Dropdown>
        )}
        <Button
          type="text"
          size="small"
          disabled={disabled}
          title={close}
          aria-label={close}
          icon={<X />}
          onClick={remove}
        />
      </div>
    </div>
  );
}

function StatusResult({
  target,
  row,
  distinguish,
  version
}: {
  target: EntryTarget;
  version?: number;
  row?: EntryState;
  distinguish: boolean;
}) {
  const t = useStudioT();
  const kind = publicationResult(row);
  const notice = versionNotice(t, row, version);
  const live = row?.status === "published" && row.current;
  const previous = row?.status === "archived" && row.current;
  return (
    <div
      className="studio-state-result"
      role="group"
      aria-label={target.headword + " " + t("statusGroup")}
    >
      <div className="studio-state-heading">
        {row ? (
          <EntryLink entry={target} />
        ) : (
          <strong>{target.headword}</strong>
        )}
        <PublicationTag row={row} />
        {distinguish && (
          <span>
            {[
              target.target_language,
              t(target.kind === "word" ? "entryWord" : "entryPhrase"),
              target.gloss || target.part_of_speech.join(", ")
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        )}
      </div>
      {!row || kind === "unknown" ? (
        <p>{statusText(t, row)}</p>
      ) : (
        <div className="studio-state-details">
          {live && (
            <span>
              {t("statusCurrent")} <b>v{live.revision}</b>
            </span>
          )}
          {previous && (
            <span>
              {t("statusLast")} <b>v{previous.revision}</b>
            </span>
          )}
          <span>
            {t("statusLatestDraft")} <b>v{row.revision}</b>
          </span>
          {live && (
            <span>
              {t(
                row.has_unpublished_changes
                  ? "statusHasChanges"
                  : "statusNoChanges"
              )}
            </span>
          )}
          {notice && <span>{notice}</span>}
          {target.referenceVersion &&
            row.revision !== target.referenceVersion && (
              <span>
                {t("statusReferenced", { version: target.referenceVersion })}
              </span>
            )}
        </div>
      )}
    </div>
  );
}

export function StatusAnswer({
  status,
  turn,
  busy,
  onCopy,
  onBranch
}: {
  status: EntryStatus;
  turn: Turn;
  busy: boolean;
  onCopy: (text: string) => void;
  onBranch: () => void;
}) {
  const t = useStudioT();
  const snapshot = status.original(turn);
  const historical = status.state.latest !== turn;
  const intent = statusIntent(turn.question);
  const split = turn.answer.lastIndexOf("\n");
  const time = snapshot
    ? snapshot.time
    : split >= 0
      ? turn.answer.slice(split + 1)
      : "";
  const body = split >= 0 ? turn.answer.slice(0, split) : turn.answer;
  const changed =
    snapshot &&
    snapshot.text.slice(0, snapshot.text.lastIndexOf("\n")) !== body;
  const timestamp =
    time.match(/\d{4}-\d{2}-\d{2} (\d{2}:\d{2}):\d{2}$/)?.[0] ?? time;
  return (
    <div className="studio-status-answer">
      {snapshot ? (
        <>
          {snapshot.inspection && snapshot.targets[0] ? (
            <InspectionReport
              key={snapshot.time + snapshot.text}
              report={snapshot.inspection}
              target={snapshot.targets[0]}
              selection={status.selection}
              startReview={status.startReview}
              busy={busy}
            />
          ) : (
            snapshot.targets.map((target) => (
              <StatusResult
                key={target.id}
                target={target}
                version={intent?.version}
                row={snapshot.rows.find((row) => row.entry_id === target.id)}
                distinguish={
                  snapshot.targets.filter((r) => r.headword === target.headword)
                    .length > 1
                }
              />
            ))
          )}
          {!snapshot.inspection && intent?.details && (
            <p>{t("statusDetails")}</p>
          )}
          {intent?.follow && <p>{t("statusSavedOnly")}</p>}
          {changed && (
            <details>
              <summary>{t("statusOld")}</summary>
              {turn.answer}
            </details>
          )}
        </>
      ) : (
        <div className="studio-state-saved">{body}</div>
      )}
      <div className="studio-state-footer">
        <span title={time}>
          {t(historical ? "statusHistory" : "statusFrom")}
          {timestamp && (
            <>
              {" "}
              ·{" "}
              <time>
                {timestamp.replace(/^(\d{4}-\d\d-\d\d \d\d:\d\d):\d\d$/, "$1")}
              </time>
            </>
          )}
        </span>
        {(snapshot || turn.sources.length > 1) && (
          <Button
            type="text"
            size="small"
            disabled={busy}
            title={t("recheckStatus")}
            aria-label={t("recheckStatus")}
            icon={<RefreshCw />}
            onClick={() => status.repeat(turn)}
          />
        )}
        <Dropdown
          trigger={["click"]}
          placement="bottomRight"
          menu={{
            items: [
              { key: "copy", label: t("copy") },
              { key: "branch", label: t("fromHere"), disabled: busy }
            ],
            onClick: ({ key }) =>
              key === "copy"
                ? onCopy(snapshot?.text ?? turn.answer)
                : onBranch()
          }}
        >
          <Button
            type="text"
            size="small"
            icon={<Ellipsis />}
            aria-label={t("more") + " · " + t("statusRecord")}
          />
        </Dropdown>
      </div>
    </div>
  );
}
