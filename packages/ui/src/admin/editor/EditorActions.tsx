import {
  useLayoutEffect,
  useRef,
  useState,
  type Ref,
  type ReactNode
} from "react";
import { createPortal } from "react-dom";
import "./EditorActions.css";
import "./steps.css";

/** 吸底栏按最近的工作区测量，不覆盖侧栏。 */
export function EditorShell({
  children,
  className
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div data-editor-shell="" className={className}>
      {children}
    </div>
  );
}

export function EditorLayout({
  ref,
  variant = "workspace",
  heading,
  tools,
  steps,
  sidebar,
  classNames,
  "data-lookup": lookup,
  children
}: {
  ref?: Ref<HTMLDivElement>;
  variant?: "workspace" | "classic";
  heading: ReactNode;
  tools?: ReactNode;
  steps: ReactNode;
  sidebar?: ReactNode;
  classNames?: Partial<
    Record<"root" | "heading" | "tools" | "shell" | "content", string>
  >;
  "data-lookup"?: boolean;
  children: ReactNode;
}) {
  return (
    <div
      className={classNames?.root}
      ref={ref}
      data-lookup={lookup}
      data-editor-layout={variant === "workspace" ? true : undefined}
    >
      {tools || variant === "workspace" ? (
        <div data-editor-heading="" className={classNames?.heading}>
          {heading}
          <div data-editor-tools="" className={classNames?.tools}>
            {tools}
          </div>
        </div>
      ) : (
        heading
      )}
      {steps}
      <EditorShell className={classNames?.shell}>
        {sidebar}
        <main data-editor-content="" className={classNames?.content}>
          {children}
        </main>
      </EditorShell>
    </div>
  );
}
export function EditorActions({
  children,
  status,
  className,
  reserveSpace = true,
  inline = false
}: {
  children: ReactNode;
  status?: ReactNode;
  className?: string;
  /** 已在页面内预留底栏高度时可关闭自动占位。 */
  reserveSpace?: boolean;
  inline?: boolean;
}) {
  const anchor = useRef<HTMLDivElement>(null);
  const actionsRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();
  const [bounds, setBounds] = useState<{
    left: number;
    width: number;
    bottom: number;
  }>();

  useLayoutEffect(() => {
    if (inline) return;
    const shell = anchor.current?.closest<HTMLElement>(
      "[data-editor-shell],.word-creation-shell"
    );
    const summary = shell?.querySelector<HTMLElement>(".word-creation-summary");
    if (!shell) return;
    const content = anchor.current?.closest<HTMLElement>(
      "[data-editor-content]"
    );
    const follow = () => {
      const rect = shell.getBoundingClientRect();
      if (rect.width === 0) return;
      const style = getComputedStyle(shell);
      const sidebar = shell.querySelector<HTMLElement>(
        ".word-creation-summary"
      );
      const main = content?.getBoundingClientRect();
      const left =
        main?.width && !sidebar
          ? main.left
          : style.display === "grid" && sidebar
            ? sidebar.getBoundingClientRect().right
            : rect.left + (parseFloat(style.borderLeftWidth) || 0);
      const width =
        main?.width && !sidebar
          ? main.width
          : rect.right - (parseFloat(style.borderRightWidth) || 0) - left;
      const bottom = Math.max(
        0,
        window.innerHeight -
          rect.bottom +
          (parseFloat(style.borderBottomWidth) || 0)
      );
      setBounds((current) =>
        current?.left === left &&
        current.width === width &&
        current.bottom === bottom
          ? current
          : { left, width, bottom }
      );
    };
    follow();
    const observer = new ResizeObserver(follow);
    observer.observe(shell);
    if (summary) observer.observe(summary);
    if (content) observer.observe(content);
    window.addEventListener("resize", follow);
    window.addEventListener("scroll", follow, { passive: true });
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", follow);
      window.removeEventListener("scroll", follow);
    };
  }, [inline]);

  // 浮动助手需要避开底栏；窄屏按钮换行后，不能继续假设固定的底栏高度。
  useLayoutEffect(() => {
    if (inline) return;
    const actions = actionsRef.current;
    if (!actions || !bounds) return;
    const root = document.documentElement;
    const variable = "--word-step-actions-clearance";
    const previous = root.style.getPropertyValue(variable);
    const update = () => {
      const rect = actions.getBoundingClientRect();
      if (reserveSpace) setHeight(rect.height);
      root.style.setProperty(
        variable,
        `${Math.max(0, window.innerHeight - rect.top)}px`
      );
    };
    const observer = new ResizeObserver(update);
    observer.observe(actions);
    update();
    return () => {
      observer.disconnect();
      if (previous) root.style.setProperty(variable, previous);
      else root.style.removeProperty(variable);
    };
  }, [bounds, inline, reserveSpace]);

  const actions = (
    <div ref={actionsRef} className="word-step-actions">
      {status && (
        <span className="v3-draft-status" role="status">
          {status}
        </span>
      )}
      {children}
    </div>
  );
  if (inline)
    return (
      <div
        ref={anchor}
        className={`v3-step-actions v3-step-actions-inline${className ? ` ${className}` : ""}`}
      >
        {actions}
      </div>
    );
  return (
    <div ref={anchor} style={reserveSpace && bounds ? { height } : undefined}>
      {bounds
        ? createPortal(
            <div
              className={`v3-step-actions${className ? ` ${className}` : ""}`}
              data-at-end={bounds.bottom > 0}
              style={bounds}
            >
              {actions}
            </div>,
            document.body
          )
        : actions}
    </div>
  );
}

/** 独立使用目录、表格或分组时提供容器查询边界。 */
export function EditorContainer({
  children,
  className
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={["ui-editor-container", className].filter(Boolean).join(" ")}
    >
      {children}
    </div>
  );
}
