import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const assetsDirectory = join(process.cwd(), "dist", "assets");
const assetNames = await readdir(assetsDirectory);
const cssAssets = assetNames.filter((name) => name.endsWith(".css"));
const css = await Promise.all(
  cssAssets.map((name) => readFile(join(assetsDirectory, name), "utf8"))
).then((files) => files.join("\n"));

const requiredRules = [
  [
    "共享按钮基础规则",
    /\.ui-btn\{[^}]*min-height:var\(--ui-control-height\)[^}]*padding:var\(--ui-space-1\) var\(--ui-space-3\)/
  ],
  ["共享页头标题规则", /\.ui-page-header-title\{/],
  ["共享表单输入规则", /\.ui-input(?:,|\{)/],
  ["共享表格单元格规则", /\.ui-table-cell\{/],
  ["共享弹层容器规则", /\.ui-modal-container\{/]
];

const missing = requiredRules
  .filter(([, pattern]) => !pattern.test(css))
  .map(([name]) => name);

if (missing.length > 0) {
  throw new Error(`Admin 构建产物缺少共享 CSS 规则：${missing.join("、")}`);
}

console.log(
  `Admin CSS contract passed (${cssAssets.length} CSS assets, ${css.length} bytes)`
);
