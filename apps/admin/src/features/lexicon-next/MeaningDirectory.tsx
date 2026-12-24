import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from "react";
import { CircleAlert, GripVertical, Redo2, Search, Undo2 } from "lucide-react";
import { Button, Card, Tag } from "@tsz/ui/admin/display";
import { CEFR_LEVELS, cefrColor } from "@/features/dictionary/labels";
import { Input } from "@tsz/ui/admin/forms";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { moveItem } from "@/features/dictionary/word-creation-v3/sortableRows";
import { definitionRowsForLocale } from "./model";
import { useMeaningDrag } from "./useMeaningDrag";
import type { NextMeaning } from "@tsz/types";

type Move = { from: number; to: number };
type History = { order: string; undo: Move[]; redo: Move[] };
export function MeaningDirectory({
  meanings,
  summary,
  groupLabels,
  activeId,
  onSelect,
  onOrder,
  disabled,
  add,
  active,
  focusIssue
}: {
  meanings: NextMeaning[];
  summary: (row: NextMeaning) => string;
  groupLabels: Map<string, string>;
  activeId?: string;
  onSelect: (id: string) => void;
  onOrder: (ordered: NextMeaning[]) => void;
  disabled: boolean;
  add: ReactNode;
  active: boolean;
  focusIssue?: { meaningId?: string };
}) {
  const { t } = useLexiconEditorTranslation();
  const [query, setQuery] = useState("");
  const count = meanings.length;
  const [history, setHistory] = useState<History>();
  const [message, setMessage] = useState("");
  const returning = useRef<string | null>(null);
  const help = useId();
  const order = JSON.stringify(meanings.map((m) => m.id));
  const canSort = !disabled && meanings.length > 1 && !query.trim();
  const searchable = meanings.length >= 8;
  // History contains moves only. Never put an old copy of a definition back.
  const current = history?.order === order ? history : undefined;
  function apply({ from, to }: Move, method: "undo" | "redo" | "drag") {
    if (!canSort || !active) return;
    const rows = meanings.slice();
    moveItem(rows, from, to);
    const undo = current?.undo.slice() ?? [];
    const redo = current?.redo.slice() ?? [];
    if (method === "undo") redo.push(undo.pop()!);
    else if (method === "redo") undo.push(redo.pop()!);
    else {
      undo.push({ from, to });
      redo.length = 0;
    }
    setHistory({ order: JSON.stringify(rows.map((m) => m.id)), undo, redo });
    if (method === "drag") returning.current = rows[to]!.id;
    setMessage(
      t("meaning_moved", { label: summary(rows[to]!), index: to + 1 })
    );
    onOrder(rows);
  }
  const drag = useMeaningDrag(order, canSort && active, (from, to) =>
    apply({ from, to }, "drag")
  );
  const term = query.trim().toLowerCase();
  const rows = meanings.flatMap((m, index) => {
    const title = summary(m);
    const group = groupLabels.get(m.meaning_group_id ?? "");
    if (
      term &&
      ![
        title,
        group,
        ...m.definitions.map((d) => d.text),
        ...m.equivalents.map((e) => e.text)
      ].some((text) => text?.toLowerCase().includes(term))
    )
      return [];
    return [{ m, index, title, group }];
  });
  useLayoutEffect(() => {
    setQuery("");
  }, [focusIssue, count]);
  useLayoutEffect(() => {
    if (history && history.order !== order) setHistory(undefined);
  }, [history, order]);
  useLayoutEffect(() => {
    if (!active) return;
    const id = returning.current;
    returning.current = null;
    const nav = drag.list.current;
    if (!nav) return;
    if (id) {
      const handle = Array.from(
        nav.querySelectorAll<HTMLButtonElement>("[data-grip]")
      ).find((el) => el.dataset.grip === id);
      handle?.focus({ preventScroll: true });
    }
    const item = id
      ? nav.querySelector<HTMLElement>("[data-grip]:focus")?.closest("li")
      : nav.querySelector<HTMLElement>('[aria-current="true"]')?.closest("li");
    if (item) {
      const bounds = nav.getBoundingClientRect(),
        r = item.getBoundingClientRect();
      if (r.top < bounds.top) nav.scrollTop += r.top - bounds.top;
      else if (r.bottom > bounds.bottom)
        nav.scrollTop += r.bottom - bounds.bottom;
    }
  }, [active, activeId, order, drag.list, term]);
  const undo = current?.undo.at(-1),
    redo = current?.redo.at(-1);
  const { preview } = drag;
  function undoOrder() {
    if (undo) apply({ from: undo.to, to: undo.from }, "undo");
  }
  function redoOrder() {
    if (redo) apply(redo, "redo");
  }
  return (
    <Card className="meaning-directory" size="small">
      <div className="meaning-directory-head">
        <h3>
          {t("entry_ai_meanings")}{" "}
          <span>
            {term ? rows.length + " / " : null}
            {meanings.length}
          </span>
        </h3>
        <div className="meaning-history">
          {preview ? (
            <span className="meaning-drop-label" role="status">
              {preview.target < 0
                ? t("meaning_cancel_drop")
                : t("meaning_destination", { index: preview.target + 1 })}
            </span>
          ) : term && !disabled ? (
            <span>{t("meaning_filter_order")}</span>
          ) : canSort && (undo || redo) ? (
            <>
              <Button
                aria-label={t("meaning_undo")}
                title={t("meaning_undo")}
                type="text"
                icon={<Undo2 />}
                disabled={!undo}
                onClick={undoOrder}
              />
              <Button
                aria-label={t("meaning_redo")}
                title={t("meaning_redo")}
                type="text"
                icon={<Redo2 />}
                disabled={!redo}
                onClick={redoOrder}
              />
            </>
          ) : null}
        </div>
      </div>
      {searchable && (
        <Input
          type="search"
          allowClear
          prefix={<Search size={15} />}
          aria-label={t("meaning_search")}
          placeholder={t("meaning_search")}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <span className="sr-only" id={help}>
        {t("meaning_grip_help")}
      </span>
      <span role="status" className="sr-only">
        {message}
      </span>
      <nav
        aria-label={t("entry_ai_meanings")}
        onKeyDown={(event) => {
          if (
            !canSort ||
            !active ||
            preview ||
            event.altKey ||
            !(event.metaKey || event.ctrlKey) ||
            event.key.toLowerCase() !== "z"
          )
            return;
          if (event.shiftKey ? !redo : !undo) return;
          event.preventDefault();
          if (event.shiftKey) redoOrder();
          else undoOrder();
        }}
      >
        <ol
          ref={drag.list}
          className="meaning-index"
          data-sorting={preview ? "" : undefined}
        >
          {rows.map(({ m, index, title, group }) => {
            const lifted = preview?.source === index,
              offset = drag.offset(index);
            const missing = !definitionRowsForLocale(m.definitions, "en").some(
              (d) => d.text.trim()
            );
            const level = CEFR_LEVELS.find((value) => value === m.level);
            const note = [
              group,
              t("meaning_example_count", { count: m.sentence_ids?.length ?? 0 })
            ]
              .filter(Boolean)
              .join(" · ");
            const number =
              (lifted && preview.target >= 0
                ? preview.target
                : index + offset) + 1;
            const label = [
              `${number}. ${title}`,
              note,
              missing && t("meaning_missing_en"),
              level ?? t("next_editor_preview_no_level")
            ]
              .filter(Boolean)
              .join(" · ");
            return (
              <li
                key={m.id}
                data-slot={preview?.target === index ? "" : undefined}
                data-lifted={lifted ? "" : undefined}
                data-shift={offset || undefined}
              >
                <div
                  className="meaning-index-face"
                  data-selected={m.id === activeId ? "" : undefined}
                >
                  {canSort && (
                    <Button
                      type="text"
                      className="meaning-grip"
                      aria-label={t("drag_meaning", { index: index + 1 })}
                      title={t("meaning_drag_title")}
                      aria-describedby={help}
                      aria-pressed={lifted}
                      data-grip={m.id}
                      {...drag.grip(index)}
                    >
                      <span aria-hidden="true">{number}</span>
                      <GripVertical aria-hidden="true" />
                    </Button>
                  )}
                  <Button
                    type="text"
                    className="meaning-choice"
                    aria-current={m.id === activeId ? "true" : undefined}
                    aria-label={label}
                    title={label}
                    onClick={(event) => {
                      onSelect(m.id);
                      const workspace =
                        event.currentTarget.closest(".meaning-workspace");
                      if (
                        workspace &&
                        workspace.getBoundingClientRect().top < 0
                      )
                        workspace.scrollIntoView({ block: "start" });
                    }}
                  >
                    <span className="meaning-choice-title">
                      {canSort ? title : `${number}. ${title}`}
                    </span>
                    {missing ? (
                      <span className="meaning-needs">
                        <CircleAlert size={13} aria-hidden="true" />
                        <span>{t("meaning_missing_en")}</span>
                      </span>
                    ) : (
                      <span className="meaning-choice-note">{note}</span>
                    )}
                    <Tag
                      className="meaning-grade"
                      color={level ? cefrColor(level) : undefined}
                      data-level={level}
                    >
                      <span>{level ?? "—"}</span>
                    </Tag>
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
        {rows.length === 0 && (
          <div className="meaning-no-match">
            {term ? t("meaning_no_match") : t("meaning_empty")}
          </div>
        )}
      </nav>
      {add && <div className="meaning-directory-add">{add}</div>}
    </Card>
  );
}
