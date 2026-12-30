import { useLayoutEffect, useRef, useState } from "react";
export function useManagementTableLayout(narrowBelow = 0) {
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [offsetHeader, setOffset] = useState(0);
  const narrow = width > 0 && width < narrowBelow;
  useLayoutEffect(() => {
    const root = host.current!;
    const topbar = root
      .closest(".console-shell")
      ?.querySelector<HTMLElement>(".console-topbar");
    const tools = root.querySelector<HTMLElement>(".admin-table-toolbar")!;
    const measure = () => {
      const offset = topbar?.offsetHeight ?? 0;
      root.style.setProperty("--management-top", offset + "px");
      setOffset(offset + tools.offsetHeight);
      setWidth(root.clientWidth);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    observer.observe(tools);
    if (topbar) observer.observe(topbar);
    return () => observer.disconnect();
  }, [narrow]);
  return { host, width, offsetHeader, narrow };
}
