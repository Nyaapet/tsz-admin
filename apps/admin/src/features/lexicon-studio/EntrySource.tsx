import { clipStudioText } from "./text";
import { useState, useRef } from "react";
import { BookOpen } from "lucide-react";
import { Alert, Button, Space, Empty } from "@tsz/ui/admin/display";
import { Modal } from "@tsz/ui/admin/overlays";
import { Input } from "@tsz/ui/admin/forms";
import { Link } from "react-router-dom";
import { api } from "@/lib/auth";
import { HttpError } from "@tsz/api-client";
import type { Reference } from "./model";
import type { EntryTarget } from "./entryStatus";
import { useStudioT } from "./messages";

export function findEntries(word: string, page = 1) {
  return api.lexiconNext.list({ headword: word, page, page_size: 20 });
}
type Results = Awaited<ReturnType<typeof findEntries>>;
export type Selection = {
  word?: string;
  results?: Results;
  choices?: EntryTarget[];
  reconnect?: boolean;
  scope?: { current: number; total: number; selected: string[] };
};

export function EntryPicker({
  initial,
  choose,
  cancel,
  disabled = false,
  linkedIds = []
}: {
  initial?: Selection;
  linkedIds?: string[];
  choose: (row: EntryTarget) => void;
  cancel: () => void;
  disabled?: boolean;
}) {
  const t = useStudioT();
  const [query, setQuery] = useState(initial?.word ?? "");
  const [results, setResults] = useState(initial?.results);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<"statusDenied" | "entryFailed">();
  const page = useRef(1);
  async function search(next = 1) {
    if (!query.trim() || busy) return;
    page.current = next;
    setBusy(true);
    setError(undefined);
    try {
      setResults(await findEntries(query.trim(), next));
    } catch (e) {
      setResults(undefined);
      setError(
        e instanceof HttpError && e.status === 403
          ? "statusDenied"
          : "entryFailed"
      );
    } finally {
      setBusy(false);
    }
  }
  const rows =
    initial?.choices ??
    (initial?.reconnect
      ? results?.items.filter(
          (row) =>
            row.headword.toLowerCase() === initial.word?.toLowerCase() ||
            clipStudioText(row.headword, 135) === initial.word
        )
      : results?.items);
  const paging = results?.pagination;
  return (
    <Modal
      open
      width={640}
      title={
        initial?.scope
          ? t("confirmScope", initial.scope)
          : t(initial ? "selectEntry" : "entry")
      }
      onCancel={cancel}
      footer={null}
    >
      <Space direction="vertical" className="studio-ref-review">
        {!initial?.choices && (
          <Space.Compact>
            <Input
              placeholder={t("headword")}
              aria-label={t("headword")}
              maxLength={200}
              value={query}
              readOnly={initial?.reconnect}
              disabled={busy}
              onChange={(e) => {
                setQuery(e.target.value);
                setResults(undefined);
                setError(undefined);
              }}
              onPressEnter={() => void search()}
            />
            <Button
              loading={busy}
              disabled={!query.trim()}
              onClick={() => void search()}
            >
              {t("find")}
            </Button>
          </Space.Compact>
        )}
        {error && (
          <Alert
            type="error"
            title={t(error)}
            action={
              <Button onClick={() => void search(page.current)}>
                {t("retry")}
              </Button>
            }
          />
        )}
        {rows && !rows.length && (
          <Empty description={t(initial ? "statusNoMatch" : "noMatches")} />
        )}
        {rows?.map((row) => (
          <div key={row.id} className="studio-entry-choice">
            <Button
              type="text"
              disabled={
                disabled ||
                busy ||
                linkedIds.includes(row.id) ||
                initial?.scope?.selected.includes(row.id)
              }
              onClick={() => choose(row)}
            >
              {[
                row.headword,
                row.gloss,
                row.part_of_speech.join(", "),
                row.target_language,
                row.kind
                  ? t(row.kind === "word" ? "entryWord" : "entryPhrase")
                  : null,
                "v" + row.revision,
                linkedIds.includes(row.id)
                  ? t("alreadyLinked")
                  : initial?.scope?.selected.includes(row.id)
                    ? t("noDuplicate")
                    : null
              ]
                .filter(Boolean)
                .join(" · ")}
            </Button>
            <Link
              to={`/lexicon-next/${row.id}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t("viewEntry")}
            </Link>
          </div>
        ))}
        {paging && paging.total_pages > 1 && (
          <Space>
            <Button
              size="small"
              disabled={busy || paging.page <= 1}
              onClick={() => void search(paging.page - 1)}
            >
              {t("prevPage")}
            </Button>
            <span>
              {paging.page} / {paging.total_pages}
            </span>
            <Button
              size="small"
              disabled={busy || paging.page >= paging.total_pages}
              onClick={() => void search(paging.page + 1)}
            >
              {t("nextPage")}
            </Button>
          </Space>
        )}
      </Space>
    </Modal>
  );
}

export function EntrySource({
  disabled,
  choose,
  linkedIds
}: {
  disabled: boolean;
  linkedIds: string[];
  choose: (r: Reference, row: EntryTarget) => void;
}) {
  const t = useStudioT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="text"
        disabled={disabled}
        title={t("entry")}
        aria-label={t("entry")}
        icon={<BookOpen />}
        onClick={() => setOpen(true)}
      />
      {open && (
        <EntryPicker
          linkedIds={linkedIds}
          disabled={disabled}
          cancel={() => setOpen(false)}
          choose={(row) => {
            choose(
              {
                name: clipStudioText(row.headword, 135) + " · v" + row.revision,
                text: [row.headword, row.part_of_speech.join(", "), row.gloss]
                  .filter(Boolean)
                  .join("\n")
              },
              row
            );
            setOpen(false);
          }}
        />
      )}
    </>
  );
}
