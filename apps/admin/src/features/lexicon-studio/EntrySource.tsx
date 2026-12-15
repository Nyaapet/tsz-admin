import { clipStudioText } from "./text";
import { useState } from "react";
import { BookOpen } from "lucide-react";
import { Alert, Button, Space } from "@tsz/ui/admin/display";
import { Modal } from "@tsz/ui/admin/overlays";
import { Input } from "@tsz/ui/admin/forms";
import { api } from "@/lib/auth";
import type { NextEntrySummary } from "@tsz/types";
import type { Reference } from "./model";
import { useStudioT } from "./messages";

export function EntrySource({
  disabled,
  choose
}: {
  disabled: boolean;
  choose: (r: Reference) => void;
}) {
  const t = useStudioT();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<NextEntrySummary[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function search() {
    if (!query.trim() || busy) return;
    setBusy(true);
    setError(false);
    setResults(undefined);
    try {
      setResults(
        (await api.lexiconNext.list({ headword: query.trim(), page_size: 20 }))
          .items
      );
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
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
      <Modal
        open={open}
        width={480}
        title={t("entry")}
        onCancel={() => setOpen(false)}
        footer={null}
      >
        <Space direction="vertical" className="studio-ref-review">
          <Space.Compact>
            <Input
              placeholder={t("headword")}
              aria-label={t("headword")}
              maxLength={200}
              value={query}
              disabled={busy}
              onChange={(e) => {
                setQuery(e.target.value);
                setResults(undefined);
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
          {error && (
            <Alert
              type="error"
              title={t("entryFailed")}
              action={
                <Button onClick={() => void search()}>{t("retry")}</Button>
              }
            />
          )}
          {results && !results.length && <p>{t("noMatches")}</p>}
          {results?.map((row) => (
            <Button
              type="text"
              key={row.id}
              disabled={disabled}
              onClick={() => {
                choose({
                  name:
                    clipStudioText(row.headword, 135) + " · v" + row.revision,
                  text: [row.headword, row.part_of_speech.join(", "), row.gloss]
                    .filter(Boolean)
                    .join("\n")
                });
                setOpen(false);
              }}
            >
              {[
                row.headword,
                row.gloss || row.part_of_speech.join(", "),
                "v" + row.revision
              ]
                .filter(Boolean)
                .join(" · ")}
            </Button>
          ))}
        </Space>
      </Modal>
    </>
  );
}
