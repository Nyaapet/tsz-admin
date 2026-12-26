import { NavItem, ItemPager, DisclosureButton, SplitPane } from "../controls";
import { useEffect, useRef, type ReactNode } from "react";
import { Search } from "lucide-react";
import { Card, Empty } from "../display";
import { Input } from "../forms";
import "./review.css";

export function ReviewLayout({
  directory,
  children
}: {
  directory?: ReactNode;
  children: ReactNode;
}) {
  return (
    <SplitPane
      className={"review-columns" + (directory ? "" : " is-single")}
      aside={directory}
    >
      {children}
    </SplitPane>
  );
}

export interface ReviewItem {
  id: string;
  index: number;
  title: ReactNode;
  label?: string;
  tooltip?: string;
  note?: ReactNode;
  badge?: ReactNode;
  flag?: ReactNode;
}
export function ReviewDirectory({
  title,
  total,
  items: matches,
  activeId,
  search,
  onSearch,
  onSelect,
  labels = {}
}: {
  title: string;
  total: number;
  items: readonly ReviewItem[];
  activeId?: string;
  search: string;
  onSearch: (value: string) => void;
  onSelect: (id: string) => void;
  labels?: Partial<
    Record<
      "search" | "empty" | "previous" | "next" | "previousLabel" | "nextLabel",
      string
    >
  >;
}) {
  const nav = useRef<HTMLElement>(null);
  const term = search.trim().toLocaleLowerCase();
  const k = matches.findIndex((row) => row.id === activeId);
  useEffect(() => {
    const list = nav.current,
      button = list?.querySelector("[aria-current]");
    if (!list || !button) return;
    const r = button.getBoundingClientRect(),
      b = list.getBoundingClientRect();
    if (r.top < b.top) list.scrollTop += r.top - b.top;
    else if (r.bottom > b.bottom) list.scrollTop += r.bottom - b.bottom;
  }, [k, term]);
  return (
    <Card className="review-directory">
      <h2>
        {title}{" "}
        <small>
          {term ? matches.length + " / " : ""}
          {total}
        </small>
      </h2>
      {total >= 8 && (
        <Input
          type="search"
          prefix={<Search size={15} />}
          placeholder={labels.search ?? "搜索"}
          aria-label={labels.search ?? "搜索"}
          allowClear
          value={search}
          onChange={(e) => onSearch(e.target.value)}
        />
      )}
      <nav ref={nav} aria-label={title}>
        <ol>
          {matches.map((row) => (
            <li key={row.id}>
              <NavItem
                title={row.title}
                marker={row.index + 1}
                description={row.note}
                badge={row.badge}
                meta={row.flag}
                active={row.id === activeId}
                label={row.label}
                tooltip={row.tooltip}
                onClick={() => onSelect(row.id)}
              />
            </li>
          ))}
        </ol>
        {!matches.length && <Empty description={labels.empty ?? "无匹配项"} />}
      </nav>
      <ItemPager
        className="review-dir-foot"
        current={k + 1}
        total={matches.length}
        previous={labels.previous}
        next={labels.next}
        previousLabel={labels.previousLabel}
        nextLabel={labels.nextLabel}
        onChange={(page) => onSelect(matches[page - 1]!.id)}
      />
    </Card>
  );
}

export function ReviewFilters({
  title,
  collapsed,
  onToggle,
  filters,
  wide = true,
  children
}: {
  title: string;
  collapsed: boolean;
  onToggle: () => void;
  filters?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      aria-label={title}
      className={
        "review-pronunciation" +
        (wide ? " has-options" : "") +
        (collapsed ? " folded" : "")
      }
    >
      <div className="review-form-select">
        <h2>
          <DisclosureButton
            expanded={!collapsed}
            onExpandedChange={onToggle}
            expandText={title}
            collapseText={title}
          />
        </h2>
        {filters}
      </div>
      {!collapsed && children}
    </section>
  );
}
