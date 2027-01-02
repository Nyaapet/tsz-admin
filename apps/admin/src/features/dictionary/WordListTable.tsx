import { useLexiconListTranslation } from "@/features/dictionary/i18n/list";
import {
  Fragment,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode
} from "react";
import { ChevronLeftIcon, ChevronRightIcon, Settings2Icon } from "lucide-react";
import { Button, Skeleton } from "@nyaapet/ui/admin/display";
import { Checkbox, Select } from "@nyaapet/ui/admin/forms";
import { LexiconTable, type LexiconColumn } from "@/components/LexiconTable";
import { AdminTableToolbar } from "@/components/AdminTable";
import { ColumnSettings } from "@/components/ColumnSettings";
import { useColumnSettings } from "@/components/useColumnSettings";
import type { ColumnFixed } from "@/components/column-settings";
import type { AdminWordListItemAny } from "@tsz/types";

export interface WordColumn<Row = AdminWordListItemAny> {
  key: string;
  title: string;
  width: number;
  desktopWidth?: number;
  fixed?: ColumnFixed;
  wideOnly?: boolean;
  defaultVisible?: boolean;
  ellipsis?: boolean;
  render: (row: Row, narrow: boolean) => ReactNode;
}

export interface ActionColumnMeasurement {
  primary: number;
  more: number;
  gap: number;
  padding: number;
}

export function resolveActionColumnWidth(
  measurements: readonly ActionColumnMeasurement[],
  fallback: number
) {
  if (!measurements.length) return fallback;
  return measurements.reduce(
    (max, measurement) =>
      Math.max(
        max,
        Math.ceil(
          measurement.primary +
            measurement.more +
            measurement.gap +
            measurement.padding
        )
      ),
    0
  );
}

interface WordListTableProps<Row extends { id: string }> {
  tableId: string;
  ariaLabel?: string;
  filtered?: boolean;
  columns: WordColumn<Row>[];
  rows: Row[];
  rowLabel: (row: Row) => string;
  loading: boolean;
  toolbar: ReactNode;
  toolbarExtra?: ReactNode;
  emptyText: ReactNode;
  page: number;
  pageSize: number;
  total: number;
  onPageChange: (page: number, size: number) => void;
  selection?: {
    toolbar?: ReactNode;
    keys: string[];
    onChange: (keys: string[], selected: Row[]) => void;
    disabled: (row: Row) => boolean;
  };
}

const CHECKBOX_WIDTH = 44;

function distributeExtraWidth(
  columns: Array<{ width: number }>,
  extraWidth: number
) {
  if (!columns.length || extraWidth <= 0) return;
  const share = Math.floor(extraWidth / columns.length);
  let remainder = extraWidth % columns.length;
  for (const column of columns) {
    column.width += share;
    if (remainder > 0) {
      column.width += 1;
      remainder -= 1;
    }
  }
}

export function WordListTable<Row extends { id: string }>({
  tableId,
  ariaLabel,
  filtered,
  columns,
  rows,
  rowLabel,
  toolbar,
  toolbarExtra,
  loading,
  emptyText,
  page,
  pageSize,
  total,
  onPageChange,
  selection
}: WordListTableProps<Row>) {
  const { t, i18n } = useLexiconListTranslation();
  const container = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const showBatchBar = !!selection?.toolbar;
  const [width, setWidth] = useState(0);
  const [actionContentWidth, setActionContentWidth] = useState<number>();
  const library = tableId === "lexicon-next";
  const preferences = useColumnSettings(
    tableId,
    columns.map((column) => ({
      key: column.key,
      label: column.title,
      visible:
        (column.defaultVisible ?? true) &&
        !(
          library &&
          width > 0 &&
          ((column.key === "updated_at" && width < 1100) ||
            (column.key === "kind" && width < 934))
        ),
      fixed: column.fixed ?? false
    }))
  );
  const [compact, setCompact] = useState(
    () => !window.matchMedia("(min-width: 576px)").matches
  );
  useLayoutEffect(() => {
    const el = container.current!;
    const topbar = library
      ? el
          .closest(".console-shell")
          ?.querySelector<HTMLElement>(".console-topbar")
      : null;
    const bar = toolbarRef.current;
    const measure = () => {
      setWidth(el.clientWidth);
      if (library) {
        const top = topbar?.offsetHeight ?? 0;
        bar?.style.setProperty("--lexicon-header-offset", `${top}px`);
        el.style.setProperty(
          "--lexicon-header-offset",
          `${top + (bar?.offsetHeight ?? 0)}px`
        );
      }
    };
    const media = window.matchMedia("(min-width: 576px)");
    const viewport = () => setCompact(!media.matches);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    if (topbar) observer.observe(topbar);
    if (bar) observer.observe(bar);
    media.addEventListener("change", viewport);
    return () => {
      observer.disconnect();
      media.removeEventListener("change", viewport);
    };
  }, [library, showBatchBar]);
  useLayoutEffect(() => {
    if (!library || !container.current) return;
    const root = container.current;
    const measure = () => {
      const measurements = [
        ...root.querySelectorAll<HTMLElement>(
          '[data-column-key="action"] .word-list-row-actions'
        )
      ]
        .map((actions) => {
          const primary = actions.querySelector<HTMLElement>(
            ".word-list-primary-actions"
          );
          const more = actions.querySelector<HTMLElement>(
            ".word-list-more-action"
          );
          if (!primary || !more) return undefined;
          const cell = actions.closest<HTMLElement>(
            '[data-column-key="action"]'
          );
          const actionStyle = getComputedStyle(actions);
          const cellStyle = cell ? getComputedStyle(cell) : undefined;
          const gap =
            Number.parseFloat(actionStyle.columnGap) ||
            Number.parseFloat(actionStyle.gap) ||
            8;
          const cellPadding = cellStyle
            ? (Number.parseFloat(cellStyle.paddingLeft) || 0) +
              (Number.parseFloat(cellStyle.paddingRight) || 0)
            : 0;
          return {
            primary: primary.getBoundingClientRect().width,
            more: more.getBoundingClientRect().width,
            gap,
            padding: cellPadding || 12
          } satisfies ActionColumnMeasurement;
        })
        .filter((measurement): measurement is ActionColumnMeasurement =>
          Boolean(measurement)
        );
      const next = resolveActionColumnWidth(measurements, 0);
      setActionContentWidth((current) =>
        next > 0 ? (current === next ? current : next) : undefined
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    root
      .querySelectorAll<HTMLElement>(
        '[data-column-key="action"] .word-list-primary-actions, [data-column-key="action"] .word-list-more-action'
      )
      .forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [library, rows.length, compact, width, i18n.language]);
  const visible = preferences.columns.flatMap((pref) => {
    const column = columns.find((item) => item.key === pref.key)!;
    if (
      !pref.visible ||
      (compact && !preferences.customized && column.wideOnly)
    )
      return [];
    return [{ ...column, fixed: pref.fixed }];
  });
  const selectionWidth = selection ? CHECKBOX_WIDTH : 0;
  // 仅在可见列全部放得下时使用桌面稿列宽，兼顾长译文和自定义列。
  if (
    library &&
    !compact &&
    width >=
      visible.reduce(
        (sum, col) => sum + (col.desktopWidth ?? col.width),
        selectionWidth
      )
  ) {
    for (const col of visible) col.width = col.desktopWidth ?? col.width;
  }
  const narrow = width > 0 && width < (library ? 858 : 840);
  if (
    !compact &&
    narrow &&
    (tableId === "lexicon-next" || tableId === "lexicon-next-trash")
  ) {
    const label = visible.find((column) => column.key === "label");
    const actions = visible.find((column) => column.key === "action");
    if (label) label.width = Math.min(label.width, 148);
    if (actions && !i18n.language.startsWith("en"))
      actions.width =
        actionContentWidth ?? (tableId === "lexicon-next-trash" ? 168 : 140);
  }
  // 小屏优先让操作按钮完整落在首屏，保留自定义列的横向滚动。
  if (compact && width > 0) {
    const label = visible.find((column) => column.key === "label");
    const actions = visible.find((column) => column.key === "action");
    if (label && actions) {
      if (!i18n.language.startsWith("en"))
        actions.width =
          actionContentWidth ?? (tableId === "dictionary-trash" ? 168 : 132);
      const middleColumns = visible.some(
        (column) => column.key !== "label" && column.key !== "action"
      );
      label.width = Math.max(
        84,
        width - selectionWidth - actions.width - (middleColumns ? 80 : 0)
      );
      // 细屏保留操作入口；空间不足时让名称参与横向滚动，避免左右固定列相互覆盖。
      if (
        middleColumns &&
        width - selectionWidth - actions.width - label.width < 48
      )
        label.fixed = false;
    }
  }
  const action = visible.find((column) => column.key === "action");
  if (library && action && actionContentWidth) {
    action.width = actionContentWidth;
  }
  const baseWidth = visible.reduce(
    (sum, col) => sum + col.width,
    selectionWidth
  );
  const extraWidth = Math.max(0, width - baseWidth);
  // 常见词义适合承接宽屏余量；隐藏后均衡分配，避免基本词性等中间列变宽。
  const gloss = visible.find((column) => column.key === "gloss");
  if (gloss) gloss.width += extraWidth;
  else if (library) {
    const flexible = visible.filter((column) => !column.fixed);
    distributeExtraWidth(flexible, extraWidth);
  } else {
    const fill = visible.find((column) => !column.fixed) ?? visible.at(-1);
    if (fill) fill.width += extraWidth;
  }
  const fixedWidth = visible.reduce(
    (sum, col) => sum + (col.fixed ? col.width : 0),
    selectionWidth
  );
  const overflow = width > 0 && fixedWidth >= width && baseWidth > width;
  let left = selectionWidth;
  let right = visible.reduce(
    (sum, col) => sum + (col.fixed === "right" ? col.width : 0),
    0
  );
  const tableColumns: LexiconColumn<Row>[] = visible.map((column) => {
    let pin: CSSProperties | undefined;
    if (!overflow && column.fixed === "left") {
      pin = { position: "sticky", left, zIndex: 1 };
      left += column.width;
    } else if (!overflow && column.fixed === "right") {
      right -= column.width;
      pin = { position: "sticky", right, zIndex: 1 };
    }
    return {
      key: column.key,
      title: column.title,
      width: column.width,
      ellipsis: column.ellipsis,
      pin,
      render: (row) => column.render(row, narrow)
    };
  });
  const checkboxStyle: CSSProperties | undefined = overflow
    ? undefined
    : { position: "sticky", left: 0, zIndex: 1 };
  const selectable = selection
    ? rows.filter((row) => !selection.disabled(row))
    : [];
  const count = selectable.filter((row) =>
    selection!.keys.includes(row.id)
  ).length;
  const toggle = (changed: Row[], checked: boolean) => {
    if (!selection) return;
    const keys = new Set(selection.keys);
    for (const row of changed) {
      if (checked) keys.add(row.id);
      else keys.delete(row.id);
    }
    selection.onChange(
      [...keys],
      rows.filter((row) => keys.has(row.id))
    );
  };

  if (selection) {
    tableColumns.unshift({
      key: "selection",
      width: selectionWidth,
      pin: checkboxStyle,
      title: (
        <Checkbox
          aria-label={t("select_page")}
          style={{ width: "100%", justifyContent: "center" }}
          checked={count > 0 && count === selectable.length}
          disabled={!selectable.length}
          indeterminate={count > 0 && count < selectable.length}
          onChange={(event) => toggle(selectable, event.target.checked)}
        />
      ),
      render: (row) => (
        <Checkbox
          aria-label={t("select_entry", {
            label: rowLabel(row)
          })}
          style={{ width: "100%", justifyContent: "center" }}
          checked={selection.keys.includes(row.id)}
          disabled={selection.disabled(row)}
          onChange={(event) => toggle([row], event.target.checked)}
        />
      )
    });
  }

  const lastPage = Math.max(1, Math.ceil(total / pageSize));
  const current = Math.min(page, lastPage);
  const start = Math.max(1, Math.min(current - 2, lastPage - 4));
  const pages = [
    ...new Set([
      1,
      ...Array.from(
        { length: Math.min(5, lastPage) },
        (_, index) => start + index
      ),
      lastPage
    ])
  ];

  const tools = showBatchBar ? (
    selection?.toolbar
  ) : (
    <AdminTableToolbar
      extra={toolbarExtra}
      columnSettings={
        <ColumnSettings
          icon={library ? <Settings2Icon /> : undefined}
          columns={preferences.columns}
          onChange={preferences.update}
          onReset={preferences.reset}
          fixedOverflow={overflow}
        />
      }
    >
      {library && <h2>{t("entry_list")}</h2>}
      {toolbar}
      <div className="word-list-result-summary">
        <span role={library ? "status" : undefined}>
          {loading ? (
            t("loading")
          ) : library ? (
            filtered ? (
              t("next_filtered_total_stat", {
                total: total.toLocaleString(i18n.language)
              })
            ) : (
              t("total_items", { count: total })
            )
          ) : (
            <>
              {t("total_prefix")}{" "}
              <strong>{total.toLocaleString(i18n.language)}</strong>{" "}
              {t("entry_count_unit", { count: total })}
            </>
          )}
        </span>
        {selection && selection.keys.length > 0 && (
          <span className="word-list-selected-count" role="status">
            {t("selected_count", { count: selection.keys.length })}
            <button type="button" onClick={() => selection.onChange([], [])}>
              {t("clear_selection")}
            </button>
          </span>
        )}
      </div>
    </AdminTableToolbar>
  );
  return (
    <>
      {library ? (
        <div ref={toolbarRef} className="lexicon-list-tools">
          {tools}
        </div>
      ) : (
        tools
      )}
      <LexiconTable
        legacy={!library}
        scrollRef={container}
        loading={loading}
        fit={library && width >= baseWidth && width > 0}
        width={Math.max(width, baseWidth)}
        ariaLabel={
          ariaLabel ??
          (tableId === "dictionary" ? t("entries") : t("status_archived"))
        }
        columns={tableColumns}
        rows={rows}
        rowProps={(row) => ({
          "data-selected": selection?.keys.includes(row.id) || undefined
        })}
        emptyText={
          loading && library ? (
            <Skeleton active paragraph={{ rows: 4 }} title={false} />
          ) : loading ? (
            <span role="status">{t("loading_short")}</span>
          ) : (
            emptyText
          )
        }
      />
      <nav className="word-list-pagination" aria-label={t("pagination")}>
        <span>
          {(!library || !loading) && (
            <>
              {t("total_items", { count: total })}
              <span className="word-pagination-range">
                {t("page_range", {
                  start: total === 0 ? 0 : (current - 1) * pageSize + 1,
                  end: Math.min(current * pageSize, total)
                })}
              </span>
            </>
          )}
        </span>
        <button
          type="button"
          aria-label={t("previous")}
          disabled={page <= 1}
          onClick={() => onPageChange(Math.min(page - 1, lastPage), pageSize)}
        >
          <ChevronLeftIcon />
        </button>
        {pages.map((number, index) => {
          const pageProps = {
            "aria-label": t("page", { page: number }),
            "aria-current": number === page ? ("page" as const) : undefined,
            onClick: () => onPageChange(number, pageSize)
          };
          return (
            <Fragment key={number}>
              {index > 0 && number - pages[index - 1]! > 1 && (
                <button
                  type="button"
                  aria-label={index === 1 ? t("jump_back") : t("jump_forward")}
                  onClick={() =>
                    onPageChange(
                      index === 1
                        ? Math.max(1, current - 5)
                        : Math.min(lastPage, current + 5),
                      pageSize
                    )
                  }
                >
                  …
                </button>
              )}
              <Button type="text" {...pageProps}>
                {number}
              </Button>
            </Fragment>
          );
        })}
        <button
          type="button"
          aria-label={t("next")}
          disabled={page >= lastPage}
          onClick={() => onPageChange(page + 1, pageSize)}
        >
          <ChevronRightIcon />
        </button>
        <Select
          aria-label={t("per_page")}
          value={pageSize}
          onChange={(size) => onPageChange(1, size)}
          showSearch={false}
          popupMatchSelectWidth={false}
          options={[10, 20, 50, 100].map((size) => ({
            value: size,
            label: t("page_size", { size })
          }))}
        />
      </nav>
    </>
  );
}
