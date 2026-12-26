import { useAdminDisabled } from "../context";
import { SplitPane, UndoRedo } from "../controls";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from "react";
import { CircleAlert, GripVertical, Search } from "lucide-react";
import { Button, Card, Tag } from "../display";
import { Input } from "../forms";
import { moveItem } from "./sortableRows";
import { useDirectoryDrag } from "./useDirectoryDrag";
import "./directory.css";

export function DirectoryLayout({
  directory,
  children
}: {
  directory: ReactNode;
  children: ReactNode;
}) {
  return (
    <SplitPane align="start" className="meaning-workspace" aside={directory}>
      <div className="meaning-content">{children}</div>
    </SplitPane>
  );
}

export function DirectoryBadge({
  color,
  children,
  level
}: {
  color?: string;
  children: ReactNode;
  level?: string;
}) {
  return (
    <Tag className="meaning-grade" color={color} data-level={level}>
      <span>{children}</span>
    </Tag>
  );
}

export interface DirectoryEntry {
  title: string;
  note?: string;
  warning?: string;
  badge?: ReactNode;
  badgeLabel?: string;
  keywords?: readonly (string | undefined)[];
}
export interface DirectoryLabels {
  moved: (title: string, index: number) => string;
  destination: (index: number) => string;
  handle: (index: number) => string;
  cancel: string;
  filtered: string;
  undo: string;
  redo: string;
  search: string;
  help: string;
  drag: string;
  noMatch: string;
  empty: string;
}
const defaults: DirectoryLabels = {
  moved: (title, index) => title + " 已移至第 " + index + " 项",
  destination: (index) => "移至第 " + index + " 项",
  handle: (index) => "拖动第 " + index + " 项",
  cancel: "取消移动",
  filtered: "筛选中无法排序",
  undo: "撤销排序",
  redo: "重做排序",
  search: "搜索",
  help: "按空格开始，上下键移动，再按空格放下，Esc 取消",
  drag: "拖动排序",
  noMatch: "无匹配项",
  empty: "暂无内容"
};
type Move = { from: number; to: number };
type History = { order: string; undo: Move[]; redo: Move[] };

export function SortableDirectory<T extends { id: string }>({
  items,
  describe,
  title: heading,
  activeId,
  onSelect,
  onOrder,
  disabled = false,
  active = true,
  add,
  resetSearchKey,
  labels: translations
}: {
  items: readonly T[];
  describe: (item: T) => DirectoryEntry;
  title: string;
  activeId?: string;
  onSelect: (id: string) => void;
  onOrder: (items: T[]) => void;
  disabled?: boolean;
  active?: boolean;
  add?: ReactNode;
  resetSearchKey?: unknown;
  labels?: Partial<DirectoryLabels>;
}) {
  const labels = { ...defaults, ...translations };
  const [query, setQuery] = useState("");
  const count = items.length;
  const [history, setHistory] = useState<History>();
  const [message, setMessage] = useState("");
  const returning = useRef<string | null>(null);
  const help = useId();
  const order = JSON.stringify(items.map((m) => m.id));
  const canSort =
    !useAdminDisabled() && !disabled && items.length > 1 && !query.trim();
  const searchable = items.length >= 8;
  // History contains moves only. Never put an old copy of a definition back.
  const current = history?.order === order ? history : undefined;
  function apply({ from, to }: Move, method: "undo" | "redo" | "drag") {
    if (!canSort || !active) return;
    const rows = items.slice();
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
    setMessage(labels.moved(describe(rows[to]!).title, to + 1));
    onOrder(rows);
  }
  const drag = useDirectoryDrag(order, canSort && active, (from, to) =>
    apply({ from, to }, "drag")
  );
  const term = query.trim().toLowerCase();
  const rows = items.flatMap((m, index) => {
    const entry = describe(m);
    if (
      term &&
      ![entry.title, ...(entry.keywords ?? [])].some((text) =>
        text?.toLowerCase().includes(term)
      )
    )
      return [];
    return [{ ...entry, m, index }];
  });
  useLayoutEffect(() => {
    setQuery("");
  }, [resetSearchKey, count]);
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
          {heading}{" "}
          <span>
            {term ? rows.length + " / " : null}
            {items.length}
          </span>
        </h3>
        <div className="meaning-history">
          {preview ? (
            <span className="meaning-drop-label" role="status">
              {preview.target < 0
                ? labels.cancel
                : labels.destination(preview.target + 1)}
            </span>
          ) : term && !disabled ? (
            <span>{labels.filtered}</span>
          ) : canSort && (undo || redo) ? (
            <UndoRedo
              undoLabel={labels.undo}
              redoLabel={labels.redo}
              onUndo={undo ? undoOrder : undefined}
              onRedo={redo ? redoOrder : undefined}
            />
          ) : null}
        </div>
      </div>
      {searchable && (
        <Input
          type="search"
          allowClear
          prefix={<Search size={15} />}
          aria-label={labels.search}
          placeholder={labels.search}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}
      <span className="sr-only" id={help}>
        {labels.help}
      </span>
      <span role="status" className="sr-only">
        {message}
      </span>
      <nav
        aria-label={heading}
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
          {rows.map(({ m, index, title, note, warning, badge, badgeLabel }) => {
            const lifted = preview?.source === index,
              offset = drag.offset(index);
            const number =
              (lifted && preview.target >= 0
                ? preview.target
                : index + offset) + 1;
            const label = [`${number}. ${title}`, note, warning, badgeLabel]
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
                      aria-label={labels.handle(index + 1)}
                      title={labels.drag}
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
                    {warning ? (
                      <span className="meaning-needs">
                        <CircleAlert size={13} aria-hidden="true" />
                        <span>{warning}</span>
                      </span>
                    ) : (
                      <span className="meaning-choice-note">{note}</span>
                    )}
                    {badge}
                  </Button>
                </div>
              </li>
            );
          })}
        </ol>
        {rows.length === 0 && (
          <div className="meaning-no-match">
            {term ? labels.noMatch : labels.empty}
          </div>
        )}
      </nav>
      {add && <div className="meaning-directory-add">{add}</div>}
    </Card>
  );
}
