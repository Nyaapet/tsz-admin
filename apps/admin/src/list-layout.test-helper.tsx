import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { render } from "@testing-library/react";

// Vitest 默认跳过 CSS 导入。按加载顺序挂载真实样式，测试结束由 RTL 一并清理。
export function renderListStyles(...files: string[]) {
  const styles = ["admin-layout.css", ...files]
    .map((file) => readFileSync(resolve(import.meta.dirname, file), "utf8"))
    .join("\n");
  render(<style>{styles}</style>);
}
