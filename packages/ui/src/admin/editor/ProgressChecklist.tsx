import { useId, useState, type ReactNode } from "react";
import { CheckIcon } from "lucide-react";
import { Flex } from "../display";
import { useAdminDisabled } from "../context";
import "./checklist.css";

export function ProgressChecklist({
  items,
  currentKey,
  showCompletionIcon = true,
  labels
}: {
  items: readonly {
    key: string;
    index?: number;
    label: string;
    completed?: boolean;
    value?: ReactNode;
    statusDescription?: string;
    details?: ReactNode | (() => ReactNode);
  }[];
  currentKey?: string;
  showCompletionIcon?: boolean;
  labels?: {
    summary?: (label: string) => string;
    toggle?: (label: string, expanded: boolean) => string;
    complete?: (label: string) => string;
  };
}) {
  const detailsId = useId();
  const off = useAdminDisabled();
  const [expanded, setExpanded] = useState(() => new Map<string, boolean>());
  return (
    <Flex
      className="word-creation-progress-list v3-product-progress-list ui-progress-checklist"
      gap={2}
      vertical
    >
      {items.map((row, index) => {
        const hasDetails =
          row.details != null && typeof row.details !== "boolean";
        const Row = hasDetails ? "button" : "div";
        const open = hasDetails && !!expanded.get(row.key);
        return (
          <section
            aria-label={labels?.summary?.(row.label) ?? row.label}
            className="v3-product-progress-group"
            data-progress-key={row.key}
            key={row.key}
          >
            <Row
              aria-current={row.key === currentKey ? "step" : undefined}
              aria-expanded={hasDetails ? open : undefined}
              aria-controls={hasDetails ? `${detailsId}-${row.key}` : undefined}
              aria-label={
                hasDetails
                  ? (labels?.toggle?.(row.label, open) ?? row.label)
                  : undefined
              }
              className="word-creation-progress-row"
              disabled={hasDetails ? off : undefined}
              data-readiness-state={row.completed ? "complete" : "incomplete"}
              onClick={
                !hasDetails
                  ? undefined
                  : () =>
                      setExpanded((current) =>
                        new Map(current).set(row.key, !current.get(row.key))
                      )
              }
              title={row.statusDescription}
              type={hasDetails ? "button" : undefined}
            >
              {row.completed && showCompletionIcon ? (
                <CheckIcon
                  aria-label={
                    labels?.complete?.(row.label) ?? row.label + "已完成"
                  }
                  className="word-progress-done"
                />
              ) : (
                <span aria-hidden="true" className="word-progress-index">
                  {row.index ?? index + 1}
                </span>
              )}
              <span className="word-progress-label">{row.label}</span>
              {/* 计数与折叠指示同占一个网格项：进度行是三列 grid，多一项会被挤到次行 */}
              <span className="v3-product-progress-trailing">
                {row.value}
                {hasDetails && (
                  <span
                    aria-hidden="true"
                    className="v3-product-progress-chevron"
                  />
                )}
              </span>
            </Row>
            {hasDetails && (
              <div
                id={`${detailsId}-${row.key}`}
                className="v3-product-progress-panel"
                data-expanded={open}
                aria-hidden={!open}
                inert={!open}
              >
                <div className="v3-product-progress-panel-inner">
                  {expanded.has(row.key) &&
                    (typeof row.details === "function"
                      ? row.details()
                      : row.details)}
                </div>
              </div>
            )}
          </section>
        );
      })}
    </Flex>
  );
}
