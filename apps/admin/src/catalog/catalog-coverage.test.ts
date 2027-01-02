import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import ts from "typescript";
import { expect, it } from "vitest";
import { inventory } from "./inventory";

const src = resolve(import.meta.dirname, "..");
const controlDir = resolve(import.meta.dirname, "controls");
it("基础组件目录、源文件和独立入口一一对应", () => {
  const names = inventory.map((item) => item.id);
  expect(names.sort()).toEqual(
    readdirSync(controlDir)
      .filter((file) => file.endsWith(".tsx"))
      .map((file) => file.slice(0, -4))
      .sort()
  );
  for (const entry of inventory)
    expect(entry.demo, entry.id).toBeTypeOf("function");
});

// 从路由跟进静态导入、懒加载入口和本地转导出，避免漏掉子页或业务适配器。
function componentsIn(entry: string) {
  const used = new Set<string>(),
    seen = new Set<string>();
  function visit(path: string) {
    if (seen.has(path)) return;
    seen.add(path);
    const file = ts.createSourceFile(
      path,
      readFileSync(path, "utf8"),
      ts.ScriptTarget.Latest
    );
    const follow = (specifier: string) => {
      if (!specifier.startsWith("@/") && !specifier.startsWith(".")) return;
      const base = specifier.startsWith("@/")
        ? resolve(src, specifier.slice(2))
        : resolve(dirname(path), specifier);
      const local = [".tsx", ".ts", "/index.tsx", "/index.ts"]
        .map((s) => base + s)
        .find(existsSync);
      if (local) visit(local);
    };
    function visitLazyImports(node: ts.Node) {
      if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword
      ) {
        const arg = node.arguments[0];
        if (arg && ts.isStringLiteral(arg)) follow(arg.text);
      }
      ts.forEachChild(node, visitLazyImports);
    }
    visitLazyImports(file);
    for (const node of file.statements) {
      if (
        ts.isExportDeclaration(node) &&
        node.moduleSpecifier &&
        ts.isStringLiteral(node.moduleSpecifier)
      )
        follow(node.moduleSpecifier.text);

      if (
        !ts.isImportDeclaration(node) ||
        !ts.isStringLiteral(node.moduleSpecifier) ||
        node.importClause?.isTypeOnly
      )
        continue;
      const specifier = node.moduleSpecifier.text;
      if (
        specifier.startsWith("@nyaapet/ui/admin/") ||
        specifier === "@tsz/voice-editor/reader"
      ) {
        const named = node.importClause?.namedBindings;
        if (named && ts.isNamedImports(named))
          for (const item of named.elements) {
            const name = (item.propertyName ?? item.name).text;
            if (!item.isTypeOnly && /^[A-Z]/.test(name)) used.add(name);
          }
      } else follow(specifier);
    }
  }
  visit(entry);
  return used;
}
it("后台所有路由引用的公共 UI 都能在组件库定位", () => {
  const catalog = new Set(
    inventory.map((item) => item.components.split(".")[0])
  );
  // 语义相同的兼容导出、内部层级上下文和列布局的配套项。
  const paired: Record<string, string> = {
    EditorSteps: "StepNav",
    OverlayLayer: "Modal",
    Col: "Row / Col",
    Row: "Row / Col",
    EditorSectionBody: "EditorSectionTitle"
  };
  const missing = Array.from(componentsIn(resolve(src, "router.tsx"))).filter(
    (name) => !catalog.has(paired[name] ?? name)
  );
  expect(missing.sort()).toEqual([]);
});
