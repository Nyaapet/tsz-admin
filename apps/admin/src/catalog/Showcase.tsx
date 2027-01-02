import { useState, useId } from "react";
import { Copy, RotateCcw, Code2, ArrowLeft } from "lucide-react";
import { App } from "@nyaapet/ui/admin/overlays";
import {
  Button,
  Card,
  PageHeader,
  Space,
  Empty
} from "@nyaapet/ui/admin/display";
import { AdminControls } from "@nyaapet/ui/admin/context";
import { SettingRow } from "@nyaapet/ui/admin/controls";
import { Segmented, Switch } from "@nyaapet/ui/admin/forms";
import { copyText } from "@nyaapet/ui/lib/clipboard";
import { controls, examples } from "./examples";
import exampleCss from "./examples/examples.css?raw";
export const overview = "#controls";
export type Control = (typeof controls)[number];
export type Example = (typeof examples)[number];
const all = [...controls, ...examples];
export function selected() {
  return all.find((page) => page.hash === location.hash);
}
export function matches(p: Control | Example, query: string) {
  return [p.id, p.name, p.components, p.group, p.hint]
    .join(" ")
    .toLowerCase()
    .includes(query.trim().toLowerCase());
}

function CopyAction({
  value,
  label = "复制代码"
}: {
  value: string;
  label?: string;
}) {
  const { message } = App.useApp();
  return (
    <Button
      icon={<Copy />}
      onClick={async () => {
        if (await copyText(value)) message.success("已" + label);
        else message.error("复制失败，请手动选择代码");
      }}
    >
      {label}
    </Button>
  );
}

export function ExamplePage({ page }: { page: Example }) {
  const [view, show] = useState("预览");
  const [revision, reset] = useState(0);
  const Demo = page.demo;
  const code = view === "样式" ? exampleCss : page.source;
  return (
    <>
      <PageHeader
        title={page.name}
        actions={
          <Space wrap>
            <Segmented
              aria-label="展示方式"
              value={view}
              options={["预览", "代码", "样式"]}
              onChange={show}
            />
            {view === "预览" ? (
              <Button icon={<RotateCcw />} onClick={() => reset((n) => n + 1)}>
                重置
              </Button>
            ) : (
              <CopyAction value={code} label={"复制" + view} />
            )}
          </Space>
        }
      >
        <span>{page.hint}</span>
        {page.id === "AdminTable" && (
          <>
            　<a href="#controls/Table">查看基础表格</a>
          </>
        )}
      </PageHeader>
      <div hidden={view !== "预览"}>
        <Demo key={revision} />
      </div>
      {view !== "预览" && (
        <Card
          className="catalog-code"
          title={
            <code>{view === "代码" ? page.id + ".tsx" : "examples.css"}</code>
          }
        >
          <pre>
            <code>{code}</code>
          </pre>
        </Card>
      )}
      {view !== "预览" && (
        <p className="catalog-hint">
          将示例 TSX 与 examples.css 放在同一目录，公共控件的样式随组件导入。
        </p>
      )}
    </>
  );
}

export function Overview({
  items,
  clear
}: {
  items: Control[];
  clear: () => void;
}) {
  const [revision, reset] = useState(0);
  const groups = [...new Set(items.map((item) => item.group))];
  return (
    <>
      <PageHeader
        title="组件总览"
        actions={
          <Button
            type="text"
            icon={<RotateCcw />}
            onClick={() => reset((n) => n + 1)}
          >
            重置示例
          </Button>
        }
      />
      <div className="catalog-groups" key={revision}>
        {groups.map((group) => {
          const rows = items.filter((item) => item.group === group);
          return (
            <Card
              key={group}
              className={
                "catalog-section" +
                (rows.some((row) => row.wide) ? " is-wide" : "")
              }
              title={<h2>{group}</h2>}
            >
              {rows.map(({ demo: Demo, ...item }) => (
                <SettingRow
                  key={item.id}
                  className="catalog-row"
                  title={
                    <a href={item.hash} data-detail={item.id}>
                      {item.name}
                    </a>
                  }
                  description={<code>{item.component ?? item.id}</code>}
                  action={
                    <a
                      className="catalog-source"
                      data-detail={"code-" + item.id}
                      href={item.hash}
                      aria-label={"查看" + item.name + "代码"}
                      title="查看调用示例"
                    >
                      <Code2 />
                    </a>
                  }
                >
                  <div
                    className="catalog-sample"
                    data-demo={item.id}
                    data-wide={item.wide || undefined}
                  >
                    <Demo />
                  </div>
                </SettingRow>
              ))}
            </Card>
          );
        })}
      </div>
      {!items.length && (
        <Card>
          <Empty description="没有匹配的组件" />
          <Button onClick={clear}>清除搜索</Button>
        </Card>
      )}
    </>
  );
}

type Size = "small" | "middle" | "large";
const sizeable = new Set([
  "Button",
  "Input",
  "Select",
  "UndoRedo",
  "DisclosureButton",
  "TextInput",
  "InputNumber",
  "SearchInput",
  "AutoComplete",
  "MultiSelect",
  "Compact"
]);
// 只在使用非默认控件配置时附上同一层上下文，复制结果可直接运行。
function sourceWithOptions(source: string, size: Size, disabled: boolean) {
  const attrs = [
    size !== "middle" && `componentSize="${size}"`,
    disabled && "componentDisabled"
  ]
    .filter(Boolean)
    .join(" ");
  if (!attrs) return source;
  return `import { AdminControls } from "@nyaapet/ui/admin/context";
${source.replace("export default function Example", "function Example")}
export default function ConfiguredExample() {
  return (
    <AdminControls ${attrs}>
      <Example />
    </AdminControls>
  );
}`;
}
export function ControlPage({ page }: { page: Control }) {
  const [revision, reset] = useState(0);
  const [disabled, setDisabled] = useState(false);
  const [size, resize] = useState<Size>("middle");
  const canResize = sizeable.has(page.id);
  const canDisable = !page.static;
  const switchId = useId();
  const Demo = page.demo;
  const source = sourceWithOptions(page.source, size, disabled);
  return (
    <>
      <a href={overview} className="catalog-back">
        <ArrowLeft />
        组件总览
      </a>
      <PageHeader
        title={page.name}
        actions={
          <Button
            type="text"
            icon={<RotateCcw />}
            onClick={() => {
              reset((n) => n + 1);
              resize("middle");
              setDisabled(false);
            }}
          >
            重置示例
          </Button>
        }
      >
        <code>
          {page.entryPoint} / {page.components}
        </code>
      </PageHeader>
      <Card
        className={"catalog-detail" + (page.wide ? " catalog-detail-wide" : "")}
      >
        <div
          className="catalog-sample"
          data-demo={page.id}
          data-wide={page.wide || undefined}
        >
          <AdminControls
            componentDisabled={disabled}
            componentSize={size === "middle" ? undefined : size}
          >
            <Demo key={revision} />
          </AdminControls>
        </div>
        <div className="catalog-inspector">
          <h2>{page.components}</h2>
          <p>{page.hint}</p>
          {page.id === "Table" && (
            <a href="#AdminTable">查看带筛选和列设置的管理表格</a>
          )}
          {canResize && (
            <SettingRow title="尺寸">
              <Segmented<Size>
                aria-label="尺寸"
                value={size}
                options={[
                  { label: "小", value: "small" },
                  { label: "中", value: "middle" },
                  { label: "大", value: "large" }
                ]}
                onChange={resize}
              />
            </SettingRow>
          )}
          {canDisable && (
            <SettingRow
              title={
                [
                  "SortableTabs",
                  "SortableDragHandle",
                  "SortableTableRow"
                ].includes(page.id)
                  ? "禁用排序"
                  : "禁用"
              }
              htmlFor={switchId}
            >
              <Switch id={switchId} checked={disabled} onChange={setDisabled} />
            </SettingRow>
          )}
        </div>
      </Card>
      <Card
        className="catalog-code"
        title={
          <h2 tabIndex={-1} data-code-title="">
            调用示例
          </h2>
        }
        extra={<CopyAction value={source} />}
      >
        <pre>
          <code>{source}</code>
        </pre>
      </Card>
    </>
  );
}
