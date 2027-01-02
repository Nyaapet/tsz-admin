import { ReplyUsage } from "./UsageDialogs";
import { suggestedSkill, planRequest, previewName } from "./studioAgent";
import { isStatusTurn } from "./entryStatus";
import { StatusAnswer } from "./StatusControls";
import type { EntryStatus } from "./useEntryStatus";
import { Modal } from "@nyaapet/ui/admin/overlays";
import { GradedPreview } from "./GradedPreview";
import { previewText } from "./graded";
import { canContinue } from "./useConversation";
import { remembered, templateLabel, scopeOf } from "./model";
import { ImageStrip } from "./ImageStrip";
import type { useGallery } from "./useGallery";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Button, Alert } from "@nyaapet/ui/admin/display";
import { Input } from "@nyaapet/ui/admin/forms";
import {
  ArrowDown,
  GitBranch,
  Pin,
  Play,
  BookOpenText,
  Copy,
  Check,
  Pencil,
  RefreshCw,
  Quote,
  ThumbsUp,
  ThumbsDown,
  FilePenLine,
  ListChecks,
  FileText
} from "lucide-react";
import { MarkdownBody } from "./MarkdownBody";
import { copyText } from "@/lib/clipboard";
import { useStudioT } from "./messages";
import type { Turn } from "./model";
import type { useConversation } from "./useConversation";

type Props = {
  status: EntryStatus;
  inspect?: (requestId: string, index: number) => void;
  jump?: { index: number };
  branch: (index: number) => void;
  pin: (index: number, text: string) => void;
  busy: boolean;
  turns: Turn[];
  latestIndex: number;
  rules: string;
  resume: (index: number) => void;
  gallery: ReturnType<typeof useGallery>;
  live: ReturnType<typeof useConversation>["live"];
  edit: (value: string) => void;
  send: (
    q: string,
    mode: Turn["mode"],
    prior?: Turn,
    onAccepted?: () => void
  ) => boolean;
  suggest: (command: string) => void;
  tryRules: (rules: string, targets: string[]) => void;
  adopt: (text: string) => void;
  rate: (index: number, rating: Turn["rating"]) => void;
};
export function Transcript({
  status,
  inspect,
  jump,
  branch,
  pin,
  busy,
  turns,
  latestIndex,
  rules,
  resume,
  live,
  edit,
  send,
  suggest,
  tryRules,
  adopt,
  rate,
  gallery
}: Props) {
  const t = useStudioT();
  const [draft, setDraft] = useState<{
    text: string;
    original: string;
    incomplete: boolean;
  }>();
  const [notice, setNotice] = useState("");
  const [editing, setEditing] = useState<{ index: number; text: string }>();
  const list = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  // Mount at most one chunk of long answers on entry. Older content stays
  // in the conversation and is still available for search and generation.
  const [visible, setVisible] = useState(() => {
    let bytes = 0;
    for (let i = 0; i < Math.min(24, turns.length); i++) {
      const turn = turns[turns.length - 1 - i]!;
      bytes += turn.answer.length + turn.question.length;
      if (i && bytes > 48000) return i;
    }
    return 24;
  });
  const [after, setAfter] = useState(12);
  const end =
    jump && !live ? Math.min(turns.length, jump.index + after) : turns.length;
  const anchor = useRef<number | undefined>(undefined);
  const offset = Math.max(0, Math.min(end - visible, jump?.index ?? end));
  useLayoutEffect(() => {
    const box = list.current;
    if (anchor.current !== undefined && box) {
      box.scrollTop = box.scrollHeight - anchor.current;
      anchor.current = undefined;
    }
  }, [visible]);
  const [away, setAway] = useState(false);
  const [selected, setSelected] = useState("");
  const [selectedIndex, setSelectedIndex] = useState<number>();
  const [noticeId, setNoticeId] = useState(0);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(""), 2000);
    return () => clearTimeout(timer);
  }, [notice, noticeId]);
  useEffect(() => {
    function update() {
      const selection = window.getSelection();
      const inside =
        selection &&
        content.current?.contains(selection.anchorNode) &&
        content.current?.contains(selection.focusNode);
      const start = selection?.anchorNode?.parentElement?.closest("article");
      const end = selection?.focusNode?.parentElement?.closest("article");
      setSelectedIndex(
        inside && start && start === end && start.dataset.turn !== undefined
          ? Number(start.dataset.turn)
          : undefined
      );
      setSelected(inside ? selection.toString().trim() : "");
    }
    document.addEventListener("selectionchange", update);
    return () => document.removeEventListener("selectionchange", update);
  }, []);
  function latest() {
    const box = list.current;
    if (!box) return;
    follow.current = true;
    setAway(false);
    box.scrollTop = box.scrollHeight;
  }
  const previous = useRef(0);
  useLayoutEffect(() => {
    const box = list.current;
    if (!box) return;
    const length =
      turns.length + (live && live.replaceIndex === undefined ? 1 : 0);
    if (previous.current === 0 && !live) {
      // Keep the most recent question in view when reopening a long answer.
      const last = content.current?.lastElementChild;
      if (last) {
        box.scrollTop = Math.max(
          0,
          last.getBoundingClientRect().top -
            box.getBoundingClientRect().top -
            24
        );
        follow.current =
          box.scrollHeight - box.clientHeight - box.scrollTop < 55;
        setAway(!follow.current);
      }
    } else if (length > previous.current || follow.current) latest();
    previous.current = length;
  }, [turns, live]);
  useLayoutEffect(() => {
    if (!jump || !list.current) return;
    const match = content.current?.querySelector<HTMLElement>(
      '[data-turn="' + jump.index + '"]'
    );
    if (!match) return;
    follow.current = false;
    setAway(true);
    list.current.scrollTop +=
      match.getBoundingClientRect().top -
      list.current.getBoundingClientRect().top -
      16;
    match.focus({ preventScroll: true });
  }, [jump]);
  useEffect(() => {
    const box = list.current;
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (follow.current) box.scrollTop = box.scrollHeight;
      else setAway(box.scrollHeight - box.clientHeight - box.scrollTop > 55);
    });
    observer.observe(box);
    if (content.current) observer.observe(content.current);
    return () => observer.disconnect();
  }, []);
  async function copy(text: string) {
    setNotice(t((await copyText(text)) ? "copied" : "copyFailed"));
    setNoticeId((x) => x + 1);
  }
  function author(mode: Turn["mode"], word?: string) {
    return (
      <div className="studio-author">
        {mode === "template" ? (
          <FilePenLine />
        ) : mode === "preview" ? (
          <ListChecks />
        ) : (
          <BookOpenText />
        )}
        {t(
          mode === "template"
            ? "templateAnswer"
            : mode === "preview"
              ? "generatePreview"
              : "assistant"
        )}
        {word && " · " + word}
      </div>
    );
  }
  return (
    <div className="studio-stream">
      <div
        className="studio-transcript"
        ref={list}
        tabIndex={0}
        aria-label={t("chat")}
        onScroll={(e) => {
          const box = e.currentTarget;
          follow.current =
            box.scrollHeight - box.scrollTop - box.clientHeight < 55;
          setAway(!follow.current);
        }}
      >
        <div className="studio-reading" ref={content}>
          {offset > 0 && (
            <Button
              type="text"
              block
              onClick={() => {
                const box = list.current;
                if (box) {
                  anchor.current = box.scrollHeight - box.scrollTop;
                  follow.current = false;
                }
                setVisible(end - offset + 24);
              }}
            >
              {t("earlier")}
            </Button>
          )}
          {turns.slice(offset, end).map((turn, index) => {
            const i = index + offset;
            const lookup = isStatusTurn(turn);
            const previewWord =
              turn.mode === "preview" ? previewName(turn.question) : undefined;
            const suggestion = !lookup ? suggestedSkill(turn) : undefined;
            const answer = suggestion
              ? turn.answer
                  .trimEnd()
                  .slice(0, -suggestion.command.length)
                  .trimEnd()
              : turn.answer;
            const task =
              turn.mode === "template" &&
              turn.status === "done" &&
              turn.answer.trim() &&
              turn.answer.length <= 4000 &&
              scopeOf(turn) !== "exclude"
                ? planRequest(turn.question)
                : undefined;
            const next = task?.skill === "template" ? task.then : undefined;
            return (
              <article
                key={i}
                className="studio-turn"
                data-status={lookup || undefined}
                data-turn={i}
                data-match={jump?.index === i}
                tabIndex={-1}
              >
                {!previewWord &&
                  !(
                    lookup &&
                    turn.sources.length === 1 &&
                    ["查状态", "查狀態", "Check status"].includes(turn.question)
                  ) && (
                    <div className="studio-user">
                      {turn.images && (
                        <ImageStrip
                          items={turn.images}
                          originals={gallery.originals}
                          selected={gallery.images}
                          disabled={busy}
                          add={(image) =>
                            gallery.select([...gallery.images, image])
                          }
                        />
                      )}
                      {!lookup && turn.sources.length > 0 && (
                        <div className="studio-sources">
                          {turn.sources.map((name, k) => (
                            <span key={k}>
                              <FileText />
                              {name}
                            </span>
                          ))}
                        </div>
                      )}
                      {editing?.index === i ? (
                        <div className="studio-revise">
                          <Input.TextArea
                            autoFocus
                            autoSize={{ minRows: 2, maxRows: 7 }}
                            value={editing.text}
                            aria-label={t("edit")}
                            maxLength={4000}
                            onKeyDown={(e) => {
                              if (e.key === "Escape") setEditing(undefined);
                            }}
                            onChange={(e) =>
                              setEditing({ index: i, text: e.target.value })
                            }
                          />
                          <div className="studio-actions">
                            <Button
                              type="text"
                              onClick={() => setEditing(undefined)}
                            >
                              {t("cancel")}
                            </Button>
                            <Button
                              disabled={!!live || !editing.text.trim()}
                              onClick={() => {
                                if (
                                  send(
                                    editing.text.trim(),
                                    turn.mode,
                                    undefined,
                                    () =>
                                      setEditing((current) =>
                                        current === editing
                                          ? undefined
                                          : current
                                      )
                                  )
                                )
                                  setEditing(undefined);
                              }}
                            >
                              {t("editSend")}
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <>
                          <div className="studio-question">{turn.question}</div>
                          <div className="studio-actions studio-asked">
                            <Button
                              type="text"
                              title={t("copy")}
                              aria-label={t("copy")}
                              icon={<Copy />}
                              onClick={() => void copy(turn.question)}
                            />
                            <Button
                              type="text"
                              title={t("edit")}
                              aria-label={t("edit")}
                              icon={<Pencil />}
                              disabled={busy}
                              onClick={() =>
                                setEditing({ index: i, text: turn.question })
                              }
                            />
                          </div>
                        </>
                      )}
                    </div>
                  )}
                {lookup ? (
                  <StatusAnswer
                    busy={busy}
                    status={status}
                    turn={turn}
                    onCopy={(text) => void copy(text)}
                    onBranch={() => branch(i)}
                  />
                ) : (
                  <div className="studio-reply" data-kind={turn.mode}>
                    {author(turn.mode, previewWord)}
                    {turn.versionRef && (
                      <small className="studio-result-version">
                        {templateLabel(
                          turn.versionRef.name,
                          turn.versionRef.version
                        )}{" "}
                        · {t(turn.versionRef.section)}
                      </small>
                    )}
                    {scopeOf(turn) === "fixed" && (
                      <p className="studio-fixed-prompt">
                        {t("instructions")} ·{" "}
                        {turn.instruction ?? turn.question}
                      </p>
                    )}
                    {turn.context?.compressed && (
                      <div className="studio-context-note">
                        {t("compacted", {
                          before: turn.context.input_tokens.toLocaleString(),
                          after: turn.context.sent_tokens.toLocaleString()
                        })}
                      </div>
                    )}
                    {live?.replaceIndex === i ? (
                      <>
                        <div className="studio-busy" role="status">
                          {t(
                            live.mode === "template"
                              ? "templateBusy"
                              : live.mode === "preview"
                                ? "trialBusy"
                                : "busy"
                          )}
                          …
                        </div>
                        {!live.graded && <MarkdownBody text={live.answer} />}
                      </>
                    ) : turn.graded && turn.answer ? (
                      turn.status === "done" ||
                      turn.error === "invalidPreview" ? (
                        <GradedPreview
                          answer={turn.answer}
                          question={turn.question}
                        />
                      ) : (
                        <details>
                          <summary>{t("sourceData")}</summary>
                          <pre>{turn.answer}</pre>
                        </details>
                      )
                    ) : (
                      answer && <MarkdownBody text={answer} />
                    )}
                    {suggestion && (
                      <Button
                        size="small"
                        type="link"
                        disabled={busy}
                        onClick={() => suggest(suggestion.command)}
                      >
                        {t("nextSuggestion", { command: suggestion.command })}
                      </Button>
                    )}
                    {next && (
                      <Button
                        type="link"
                        size="small"
                        disabled={busy}
                        onClick={() => tryRules(turn.answer, next)}
                      >
                        {t("tryCandidate", { count: next.length })}
                      </Button>
                    )}
                    {live?.replaceIndex !== i &&
                      turn.error !== "invalidPreview" &&
                      (turn.status === "failed" ? (
                        <Alert
                          type="error"
                          title={t(turn.error ?? "failed")}
                          description={
                            remembered(turn) ? t("unsentDraft") : undefined
                          }
                        />
                      ) : turn.status === "stopped" ? (
                        <div className="studio-stopped">{t("stopped")}</div>
                      ) : null)}
                    {canContinue(turn) && live?.replaceIndex !== i && (
                      <div className="studio-resume">
                        <Button
                          icon={<Play />}
                          disabled={busy}
                          onClick={() => resume(i)}
                        >
                          {t("resume")}
                        </Button>
                        <small>{t("resumeHint")}</small>
                      </div>
                    )}
                    <div className="studio-actions">
                      <Button
                        icon={<GitBranch />}
                        type="text"
                        title={t("fromHere")}
                        aria-label={
                          t("fromHere") + " · " + t("matchAt", { count: i + 1 })
                        }
                        disabled={busy}
                        onClick={() => branch(i)}
                      />
                      {turn.answer && (
                        <Button
                          type="text"
                          title={t("copy")}
                          aria-label={t("copy")}
                          icon={<Copy />}
                          onClick={() =>
                            void copy(
                              turn.graded
                                ? previewText(turn.answer, turn.question)
                                : turn.answer
                            )
                          }
                        />
                      )}
                      <Button
                        type="text"
                        title={t("regenerate")}
                        aria-label={t("regenerate")}
                        icon={<RefreshCw />}
                        disabled={busy}
                        onClick={() => send(turn.question, turn.mode, turn)}
                      />
                      {turn.mode === "template" &&
                        turn.answer &&
                        (turn.status !== "done" ||
                          turn.answer.length > 4000) && (
                          <Button
                            type="text"
                            icon={<FilePenLine />}
                            disabled={busy}
                            onClick={() =>
                              setDraft({
                                text: turn.answer,
                                original: turn.answer,
                                incomplete: turn.status !== "done"
                              })
                            }
                          >
                            {t("refine")}
                          </Button>
                        )}
                      {turn.status === "done" && (
                        <>
                          {(["good", "bad"] as const).map((r) => (
                            <Button
                              key={r}
                              type="text"
                              title={t(r)}
                              aria-label={t(r)}
                              aria-pressed={turn.rating === r}
                              icon={
                                r === "good" ? <ThumbsUp /> : <ThumbsDown />
                              }
                              onClick={() =>
                                rate(i, turn.rating === r ? undefined : r)
                              }
                            />
                          ))}
                          {answer.trim() &&
                            answer.length <= 4000 &&
                            turn.mode !== "preview" && (
                              <Button
                                className="studio-adopt"
                                icon={
                                  rules === answer ? <Check /> : <FilePenLine />
                                }
                                type="text"
                                disabled={busy}
                                onClick={() => adopt(answer)}
                              >
                                {t(
                                  rules === answer
                                    ? "inUse"
                                    : turn.mode === "template"
                                      ? "adoptTrial"
                                      : "apply"
                                )}
                              </Button>
                            )}
                        </>
                      )}
                      {turn.runId && inspect && live?.replaceIndex !== i && (
                        <ReplyUsage
                          key={turn.runId}
                          id={turn.runId}
                          active={i === latestIndex}
                          label={t("matchAt", { count: i + 1 })}
                          inspect={() => inspect(turn.runId!, i)}
                        />
                      )}{" "}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
          {end < turns.length && (
            <Button
              block
              type="text"
              onClick={() => {
                setAfter((n) => n + 24);
                setVisible((n) => n + 24);
              }}
            >
              {t("later")}
            </Button>
          )}
          {live && live.replaceIndex === undefined && (
            <article className="studio-turn">
              {!(live.mode === "preview" && previewName(live.question)) && (
                <div className="studio-user">
                  <ImageStrip items={live.images} originals={live.images} />
                  <div className="studio-question">{live.question}</div>
                </div>
              )}
              <div className="studio-reply" data-kind={live.mode}>
                {author(
                  live.mode,
                  live.mode === "preview"
                    ? previewName(live.question)
                    : undefined
                )}
                {live.context?.compressed && (
                  <div className="studio-context-note" role="status">
                    {t("compacted", {
                      before: live.context.input_tokens.toLocaleString(),
                      after: live.context.sent_tokens.toLocaleString()
                    })}
                  </div>
                )}
                <div role="status" className="studio-busy">
                  {live.total > 1 && live.index + " / " + live.total + " · "}
                  {t(
                    live.mode === "template"
                      ? "templateBusy"
                      : live.mode === "preview"
                        ? "trialBusy"
                        : "busy"
                  )}
                  …
                </div>
                {live.graded ? (
                  <div>{t("checking", { count: live.answer.length })}</div>
                ) : (
                  live.answer && <MarkdownBody text={live.answer} />
                )}
              </div>
            </article>
          )}
        </div>
      </div>
      {draft && (
        <Modal
          open
          width={800}
          title={t("refine")}
          okText={t("apply")}
          cancelText={t("cancel")}
          onCancel={() => setDraft(undefined)}
          okButtonProps={{
            disabled:
              !draft.text.trim() ||
              draft.text.length > 4000 ||
              (draft.incomplete && draft.text.trim() === draft.original.trim())
          }}
          onOk={() => {
            adopt(draft.text.trim());
            setDraft(undefined);
          }}
        >
          <p>
            {draft.incomplete ? t("partialHint") + " " : ""}
            {t("trimHint")}
          </p>
          <Input.TextArea
            aria-label={t("rules")}
            rows={15}
            value={draft.text}
            onChange={(e) => setDraft({ ...draft, text: e.target.value })}
          />
          <span role="status">{draft.text.length} / 4000</span>
        </Modal>
      )}
      <div className="studio-floating">
        {notice && <span role="status">{notice}</span>}
        {selected && selectedIndex !== undefined && (
          <Button
            disabled={busy}
            icon={<Pin />}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              pin(selectedIndex, selected);
              window.getSelection()?.removeAllRanges();
            }}
          >
            {t("pinSelection")}
          </Button>
        )}
        {selected && (
          <Button
            icon={<Quote />}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              edit("> " + selected.split("\n").join("\n> ") + "\n\n");
              window.getSelection()?.removeAllRanges();
              setSelected("");
            }}
          >
            {t("quote")}
          </Button>
        )}
        {away && (
          <Button
            shape="circle"
            icon={<ArrowDown />}
            aria-label={t("latest")}
            title={t("latest")}
            onClick={latest}
          />
        )}
      </div>
    </div>
  );
}
