import { useEffect, useLayoutEffect, useRef, useState } from "react";

import {
  ChevronRight,
  Layers,
  Search,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen
} from "lucide-react";

import { Button } from "@nyaapet/ui/admin/display";
import { Input } from "@nyaapet/ui/admin/forms";
import { AppearanceTools } from "./AppearanceTools";
import {
  ExamplePage,
  ControlPage,
  Overview,
  selected,
  overview,
  matches
} from "./Showcase";
import { controls, examples } from "./examples";
import "../globals.css";
import "./catalog.css";

export function Catalog() {
  const [page, setPage] = useState(selected);
  const [queries, setQueries] = useState({ controls: "", examples: "" });
  const [sidebar, toggle] = useState(true);
  const example = !!page && "icon" in page;
  const section = example ? "examples" : "controls";
  const query = queries[section];
  const filter = (value: string) =>
    setQueries((q) => ({ ...q, [section]: value }));
  const entries = example ? examples : controls;
  const groups = [...new Set(entries.map((p) => p.group))];
  const results = entries.filter((p) => matches(p, query));
  const last = useRef(page);
  const origin = useRef<{ id: string; position: number } | undefined>(
    undefined
  );
  const content = useRef<HTMLDivElement>(null);
  const navigation = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const nav = navigation.current;
    const current = nav?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!nav || !current || !current.offsetHeight) return;
    const item = current.getBoundingClientRect();
    const panel = nav.getBoundingClientRect();
    const top = panel.top + (nav.firstElementChild?.clientHeight ?? 0);
    if (item.top < top) nav.scrollTop += item.top - top;
    else if (item.bottom > panel.bottom)
      nav.scrollTop += item.bottom - panel.bottom;
  }, [page, sidebar, query]);
  useEffect(() => {
    const update = () => {
      if (!last.current) {
        const id = document.activeElement?.closest("a")?.dataset.detail;
        if (id) origin.current = { id, position: window.scrollY };
      }
      setPage(selected());
    };
    window.addEventListener("hashchange", update);
    return () => window.removeEventListener("hashchange", update);
  }, []);
  useLayoutEffect(() => {
    document.title = (page?.name ?? "组件总览") + " · 后台组件库";
    if (last.current === page) return;
    last.current = page;
    const back = !page && origin.current;
    const link =
      back &&
      Array.from(
        content.current?.querySelectorAll<HTMLAnchorElement>(
          "a[data-detail]"
        ) ?? []
      ).find((a) => a.dataset.detail === back.id);
    if (link && back) {
      window.scrollTo(0, back.position);
      link.focus({ preventScroll: true });
      link.scrollIntoView({ block: "nearest" });
      origin.current = undefined;
    } else {
      window.scrollTo(0, 0);
      const code =
        page && origin.current?.id === "code-" + page.id
          ? content.current?.querySelector<HTMLElement>("[data-code-title]")
          : null;
      if (code) code.focus();
      else content.current?.focus({ preventScroll: true });
    }
  }, [page]);
  const menuLabel = sidebar ? "收起导航" : "展开导航";
  return (
    <div className="catalog" data-sidebar={sidebar}>
      <header className="catalog-head">
        <div className="catalog-brand">
          <Layers />
          <strong>天生会背</strong>
          <span>组件库</span>
        </div>
        <div className="catalog-toolbar">
          <Button
            type="text"
            title={menuLabel}
            aria-label={menuLabel}
            aria-expanded={sidebar}
            onClick={() => toggle(!sidebar)}
            icon={sidebar ? <PanelLeftClose /> : <PanelLeftOpen />}
          />
          <nav className="catalog-mode" aria-label="示例类型">
            <a href={overview} aria-current={!example ? "page" : undefined}>
              基础组件
            </a>
            <a
              href={examples[0]!.hash}
              aria-current={example ? "page" : undefined}
            >
              业务组件
            </a>
          </nav>
          <AppearanceTools />
        </div>
      </header>
      {sidebar && (
        <nav
          ref={navigation}
          aria-label="组件目录"
          className="catalog-nav"
          key={section}
        >
          <div className="catalog-search">
            <Input
              allowClear
              type="search"
              prefix={<Search />}
              aria-label="查找组件"
              placeholder={example ? "查找业务组件" : "查找名称或 API"}
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
          </div>
          {!example && (
            <a
              className="catalog-home"
              href={overview}
              aria-current={!page ? "page" : undefined}
            >
              <LayoutGrid />
              组件总览
            </a>
          )}
          {groups.map((group) => {
            const groupEntries = results.filter((p) => p.group === group);
            return groupEntries.length ? (
              <details
                key={group}
                className="catalog-group"
                open={
                  example ||
                  !!query.trim() ||
                  page?.group === group ||
                  (!page && group === "表格与分页")
                }
              >
                <summary>
                  <ChevronRight aria-hidden />
                  {group}
                  <span>{groupEntries.length}</span>
                </summary>
                {groupEntries.map((p) => (
                  <a
                    key={p.hash}
                    href={p.hash}
                    aria-current={p === page ? "page" : undefined}
                  >
                    {"icon" in p && <p.icon />}
                    {p.name}
                  </a>
                ))}
              </details>
            ) : null;
          })}
          {!results.length && <p>没有匹配的组件</p>}
        </nav>
      )}
      <div className="catalog-body" ref={content} tabIndex={-1}>
        {!page ? (
          <Overview
            items={controls.filter((p) => matches(p, query))}
            clear={() => filter("")}
          />
        ) : "icon" in page ? (
          <ExamplePage key={page.hash} page={page} />
        ) : (
          <ControlPage key={page.hash} page={page} />
        )}
      </div>
    </div>
  );
}
