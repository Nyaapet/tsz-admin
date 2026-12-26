import { useAdminDisabled } from "../context";
import { Tabs } from "../display";
import { useId, type ComponentProps, type ReactNode } from "react";
import {
  useSortableRows,
  sortableRowClass,
  sortableTabOffset,
  type SortableRowsController
} from "./sortableRows";
import { SortableDragHandle } from "./SortableDragHandle";
import "./tabs.css";

export interface SortableTab {
  key: string;
  label: string;
  id?: string;
  disabled?: boolean;
  badges?: ReactNode;
  fallbackControl?: ReactNode;
  actions?: ReactNode;
  children?: ReactNode;
}

type TabProps<T extends SortableTab> = {
  items: readonly T[];
  variant?: ComponentProps<typeof Tabs>["variant"];
  activeKey?: string;
  onChange?: (key: string) => void;
  addControl?: ReactNode;
  entryHeading?: ReactNode;
  dragLabel?: (label: string) => string;
  dragHelp?: string;
  singleItemTitle?: string;
  className?: string;
};
type SortOptions<T> =
  | { sorting: SortableRowsController; onReorder?: never }
  | { sorting?: never; onReorder: (next: T[]) => void };

export function SortableTabs<T extends SortableTab>(
  props: TabProps<T> & SortOptions<T>
) {
  if (props.sorting) return <TabList {...props} sorting={props.sorting} />;
  return <ReorderableTabs {...props} onReorder={props.onReorder} />;
}

function ReorderableTabs<T extends SortableTab>({
  onReorder,
  ...props
}: TabProps<T> & { onReorder: (next: T[]) => void }) {
  const scopeId = useId();
  const sorting = useSortableRows({
    items: props.items,
    getKey: (item) => item.key,
    scopeId,
    dragType: "application/x-tsz-tab",
    onChange: onReorder
  });
  return <TabList {...props} sorting={sorting} />;
}

function TabList({
  items,
  variant,
  activeKey,
  onChange,
  sorting,
  addControl,
  entryHeading,
  dragLabel = (label) => "拖动" + label,
  dragHelp,
  singleItemTitle,
  className
}: TabProps<SortableTab> & { sorting: SortableRowsController }) {
  const canDrop = !useAdminDisabled() && sorting.canReorder;
  if (!items.length)
    return (
      <>
        {entryHeading}
        {addControl}
      </>
    );
  return (
    <Tabs
      variant={variant}
      activeKey={activeKey}
      onChange={onChange}
      className={className ? `word-pos-tabs ${className}` : "word-pos-tabs"}
      tabBarExtraContent={
        entryHeading
          ? { left: entryHeading, right: addControl }
          : items.length === 1 && items[0]?.disabled
            ? addControl
            : undefined
      }
      items={items.map(
        (
          {
            key,
            label,
            id,
            disabled,
            badges,
            fallbackControl,
            actions,
            children
          },
          index
        ) => ({
          key,
          disabled,
          children,
          label: disabled ? (
            label
          ) : (
            <span
              className={sortableRowClass(
                "word-pos-tab-handle",
                sorting,
                index
              )}
              data-pos-id={id}
              onDragLeave={sorting.handleDragLeave}
              onDragOver={
                canDrop
                  ? (event) => sorting.handleDragOver(event, index)
                  : undefined
              }
              onDrop={
                canDrop
                  ? (event) => sorting.handleDrop(event, index)
                  : undefined
              }
            >
              <span
                className="word-pos-tab-content"
                data-tab-surface={variant === "pill" ? "" : undefined}
                style={{
                  transform: `translateX(${sortableTabOffset(sorting, index)}px)`
                }}
              >
                <SortableDragHandle
                  dragImageSelector=".word-pos-tab-handle"
                  index={index}
                  label={dragLabel(label)}
                  singleItemTitle={singleItemTitle}
                  help={dragHelp}
                  sorting={sorting}
                />
                <span className="word-pos-tab-label">
                  <strong>{label}</strong>
                  {badges}
                </span>
                {((!entryHeading && addControl) ||
                  fallbackControl ||
                  actions) && (
                  <span
                    className={
                      fallbackControl ? undefined : "word-pos-tab-actions"
                    }
                    onClick={(event) => event.stopPropagation()}
                    onMouseDown={(event) => event.stopPropagation()}
                    onKeyDown={(event) => event.stopPropagation()}
                  >
                    {fallbackControl ?? (!entryHeading && addControl)}
                    {actions}
                  </span>
                )}
              </span>
            </span>
          )
        })
      )}
    />
  );
}
