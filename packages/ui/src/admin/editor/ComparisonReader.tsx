import { ItemPager } from "../controls";
import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode
} from "react";
import { ChevronRight, FileText, List } from "lucide-react";
import { Button, Card } from "../display";
import "./reader.css";
export interface ComparisonItem {
  id: string;
  title: ReactNode;
  prefix?: ReactNode;
  count?: ReactNode;
  excerpt: string;
  detail: ReactNode;
  footer?: ReactNode;
}
export function ComparisonReader({
  items: matches,
  title,
  summary,
  comparison,
  labels = {}
}: {
  items: readonly ComparisonItem[];
  title: string;
  summary?: ReactNode;
  comparison: ReactNode;
  labels?: Partial<
    Record<
      "comparison" | "note" | "list" | "previous" | "next" | "back" | "compare",
      string
    >
  >;
}) {
  const [selected, select] = useState<string>();
  const [compare, setCompare] = useState(false);
  const uid = useId();
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const index = Math.max(
    0,
    matches.findIndex((m) => m.id === selected)
  );
  const current = matches[index];
  // 只调整目录自己的滚动位置，避免把整个编辑页面带走。
  const list = useRef<HTMLDivElement>(null);
  const scrollTop = useRef(0);
  useLayoutEffect(() => {
    const container = list.current;
    const tab = tabs.current[index];
    if (!container || !tab) return;
    container.scrollTop = scrollTop.current;
    const bottom = tab.offsetTop + tab.offsetHeight;
    if (tab.offsetTop < container.scrollTop)
      container.scrollTop = tab.offsetTop;
    else if (bottom > container.scrollTop + container.clientHeight)
      container.scrollTop = bottom - container.clientHeight;
    scrollTop.current = container.scrollTop;
  }, [compare, index]);
  const move = (to: number, focus = false) => {
    const n = (to + matches.length) % matches.length;
    select(matches[n]!.id);
    if (focus) tabs.current[n]?.focus({ preventScroll: true });
  };
  if (!current) return null;
  return (
    <Card className="dictionary-reader">
      <div className="dictionary-sidebar">
        <div className="dictionary-bar">
          <h2>{compare ? (labels.comparison ?? "对照") : title}</h2>
          <span className="dictionary-muted">
            {compare ? labels.note : (summary ?? matches.length)}
          </span>
        </div>
        {compare ? (
          <div key="draft" className="dictionary-draft">
            {comparison}
          </div>
        ) : (
          <div
            className="dictionary-tabs"
            ref={list}
            onScroll={(e) => {
              scrollTop.current = e.currentTarget.scrollTop;
            }}
            role="tablist"
            aria-label={labels.list ?? title}
            aria-orientation="vertical"
          >
            {matches.map((match, i) => {
              return (
                <Button
                  ref={(el) => {
                    tabs.current[i] = el;
                  }}
                  key={match.id}
                  type="text"
                  role="tab"
                  id={uid + i}
                  tabIndex={i === index ? 0 : -1}
                  aria-selected={i === index}
                  aria-controls={uid + "-panel"}
                  title={match.excerpt}
                  onClick={() => select(match.id)}
                  onKeyDown={(e) => {
                    const to = {
                      ArrowDown: i + 1,
                      ArrowUp: i - 1,
                      Home: 0,
                      End: matches.length - 1
                    }[e.key];
                    if (to === undefined) return;
                    e.preventDefault();
                    move(to, true);
                  }}
                >
                  <span className="dictionary-item-label">
                    {match.prefix}
                    <b>{match.title}</b>
                    {match.count && <small>{match.count}</small>}
                    {i === index && <ChevronRight size={14} aria-hidden />}
                  </span>
                  <span className="dictionary-excerpt">{match.excerpt}</span>
                </Button>
              );
            })}
          </div>
        )}
      </div>
      <div
        className="dictionary-pane"
        role={compare ? "region" : "tabpanel"}
        id={uid + "-panel"}
        aria-label={compare ? title : undefined}
        aria-labelledby={compare ? undefined : uid + index}
      >
        <div className="dictionary-bar">
          <ItemPager
            compact
            loop
            current={index + 1}
            total={matches.length}
            previous={labels.previous}
            next={labels.next}
            onChange={(page) => move(page - 1)}
          />
          <Button
            className="dictionary-compare"
            aria-pressed={compare}
            icon={compare ? <List aria-hidden /> : <FileText aria-hidden />}
            onClick={() => setCompare(!compare)}
          >
            {compare ? (labels.back ?? "返回列表") : (labels.compare ?? "对照")}
          </Button>
        </div>
        <div key={current.id} className="dictionary-detail" tabIndex={0}>
          {current.detail}
        </div>
      </div>
      {current.footer != null && (
        <footer className="dictionary-source">{current.footer}</footer>
      )}
    </Card>
  );
}
