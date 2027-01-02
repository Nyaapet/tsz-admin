import { OnlineVoiceDraftContext } from "@tsz/voice-editor/online-draft";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { FormsStep } from "@/features/lexicon-next/FormsStep";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import { primaryRegionalVariant } from "@tsz/shared";
import { changeVoiceText } from "./V3VoiceTextField.test-helper";
import { env } from "../../../../lib/env";
import { FormTypeLabelsProvider } from "../../part-of-speech/FormTypeLabels";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { App as FeedbackApp } from "@nyaapet/ui/admin/overlays";
import type {
  DraftFormsStepContentV3,
  SharedFormsStepContentV3,
  Dialect,
  WordPronunciationV3,
  V3DraftValidationIssue,
  WordFormGroupV3
} from "@tsz/types";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  commonFormFixture,
  formsFixture,
  type FormGroupFixture,
  pronunciationFixture,
  ukUsFormFixture,
  uuidFromInt,
  uuidSequence
} from "../fixtures";
import { buildV3ProductProgress } from "../readiness";
import { partOfSpeechCatalogFixture } from "../../word-creation/partOfSpeech.test.helper";
import { pronunciationSynthesisContent } from "@tsz/shared";
import {
  PronunciationPreviewProvider,
  PronunciationPreviewControls
} from "../../word-creation/PronunciationPreview";
import { V3ConcreteFormRow } from "./V3ConcreteFormRow";
import { V3FormGroupCard } from "./V3FormGroupCard";
import { V3FormContentOverview } from "./V3FormContentOverview";
import { V3FormCopyProvider } from "./V3FormCopyProvider";
import {
  updateConcreteFormType,
  createStableVariantIdFactory
} from "../operations";
import {
  applyFormsStructure,
  assignSharedFormContent,
  expandFormContents
} from "../sharedFormsModel";
import { V3FormsAndPronunciationStep } from "./V3FormsAndPronunciationStep";
import { V3PosTab } from "./V3PosTab";
import { V3PronunciationList } from "./V3PronunciationList";
import { buildReferenceIndex } from "../referenceGuard";
import {
  inboundReferences,
  sharedSentenceReference
} from "../referenceGuard.test.helper";
import {
  V3ReferenceGuardProvider,
  type V3ReferenceGuard
} from "../referenceGuardContext";

// 本文件验证词形矩阵/步骤定位；音素编辑与试听由 V3PronunciationList 和 VoiceEditor 测试覆盖。
// 避免每个父级场景重复挂载整套语音控件，保持原有 5 秒超时与全部业务断言。
// 正文编辑器继续使用真实组件；此处没有配音服务 fixture，关闭外部音频请求。
vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return { ...actual, env: { ...actual.env, VOICE_PREVIEW: false } };
});
vi.mock("./V3SynthesisInputs", () => ({
  V3SynthesisInputs: ({
    pronunciation,
    spelling,
    dialect,
    index
  }: {
    pronunciation: WordPronunciationV3;
    spelling: string;
    dialect: Dialect;
    index: number;
  }) => {
    const content = pronunciationSynthesisContent(
      spelling,
      pronunciation.synthesis
    );
    return (
      <PronunciationPreviewControls
        playbackOnly
        pronunciationId={pronunciation.id}
        dialect={dialect}
        ariaLabelPrefix={`第 ${index + 1} 条发音 最终读音`}
        content={content ?? { version: 2, text: "", annotations: [] }}
        disabled={!content}
        voiceProfile={pronunciation.voice_profile}
      />
    );
  }
}));

const formsCss = readFileSync(
  resolve(
    process.cwd(),
    process.cwd().endsWith("/apps/admin")
      ? "src/features/dictionary/word-creation-v3/v3-forms.css"
      : "apps/admin/src/features/dictionary/word-creation-v3/v3-forms.css"
  ),
  "utf8"
);

/** 新建模板的期望类型序列：原形加该词性名下的类型。 */
const templateFormTypes = (posCode: string) => [
  "base",
  ...(partOfSpeechCatalogFixture.items.find((item) => item.code === posCode)
    ?.allowed_form_types ?? [])
];

const catalogState = vi.hoisted(() => ({
  data: undefined as typeof partOfSpeechCatalogFixture | undefined,
  isError: false,
  pending: undefined as Promise<typeof partOfSpeechCatalogFixture> | undefined
}));
const componentLookupState = vi.hoisted(() => ({ resolve: vi.fn() }));

vi.mock("../../dataSource", () => ({
  partOfSpeechDataSource: {
    catalog: () =>
      catalogState.pending ??
      (catalogState.isError
        ? Promise.reject(new Error("catalog unavailable"))
        : Promise.resolve(
            catalogState.data ?? { catalog_version: 1, items: [] }
          ))
  }
}));

vi.mock("../api", () => ({
  createV3WordRequests: () => ({
    searchComponentTargets: componentLookupState.resolve
  })
}));

/** 范围与英美规则留给 formsFixture 按词形推断；直接拼内容时用 generalGroup。 */
function group(
  id: string,
  members: Array<{ id: string; form_id: string }>
): FormGroupFixture {
  return { id, is_regular: true, members };
}

function generalGroup(
  id: string,
  members: Array<{ id: string; form_id: string }>
): WordFormGroupV3 {
  return {
    ...group(id, members),
    scope: "general",
    dialect_rules: { spelling_mode: "unified", phonetic_mode: "unified" }
  };
}

function multiPosFixture(): DraftFormsStepContentV3 {
  const shared = commonFormFixture({
    id: uuidFromInt(101),
    variant_id: uuidFromInt(201),
    spelling: "shared-base"
  });
  const secondBase = commonFormFixture({
    id: uuidFromInt(102),
    variant_id: uuidFromInt(202),
    spelling: "second-base"
  });
  const verb = commonFormFixture({
    id: uuidFromInt(103),
    variant_id: uuidFromInt(203),
    spelling: "verb-base"
  });
  // 一个词形只属于一个变化组，第 2 组有自己的原形。
  const groupTwoBase = commonFormFixture({
    id: uuidFromInt(104),
    variant_id: uuidFromInt(204),
    spelling: "group-two-base"
  });
  return {
    pos: [
      {
        pos_id: uuidFromInt(1),
        pos: "noun",
        forms: [shared, secondBase, groupTwoBase],
        form_groups: [
          generalGroup(uuidFromInt(11), [
            { id: uuidFromInt(21), form_id: shared.id },
            { id: uuidFromInt(22), form_id: secondBase.id }
          ]),
          generalGroup(uuidFromInt(12), [
            { id: uuidFromInt(23), form_id: groupTwoBase.id }
          ])
        ]
      },
      {
        pos_id: uuidFromInt(2),
        pos: "verb",
        forms: [verb],
        form_groups: [
          generalGroup(uuidFromInt(13), [
            { id: uuidFromInt(24), form_id: verb.id }
          ])
        ]
      }
    ]
  };
}

function ProgressCount({ value }: { value: DraftFormsStepContentV3 }) {
  const rows = buildV3ProductProgress({
    wordId: "test",
    language: "en",
    completedSteps: [],
    forms: value,
    meanings: { meaning_groups: [], pos: [] },
    partOfSpeechCatalog: catalogState.data?.items
  });
  return (
    <output data-testid="progress-count" data-completed={rows[2]!.completed}>
      {rows[2]!.count}
    </output>
  );
}

function Harness({
  initial,
  entryHeading,
  issues = [],
  idFactory
}: {
  initial: DraftFormsStepContentV3;
  entryHeading?: string;
  issues?: V3DraftValidationIssue[];
  idFactory?: () => string;
}) {
  const [value, setValue] = useState(initial);
  return (
    <FeedbackApp>
      <V3FormsAndPronunciationStep
        value={value}
        entryHeading={entryHeading}
        onChange={setValue}
        issues={issues}
        idFactory={idFactory}
      />
      <output data-testid="canonical-value">{JSON.stringify(value)}</output>
      <ProgressCount value={value} />
    </FeedbackApp>
  );
}

function DeepIssueHarness({
  content,
  issue
}: {
  content: DraftFormsStepContentV3;
  issue: V3DraftValidationIssue;
}) {
  const [activePosId, setActivePosId] = useState(content.pos[0]!.pos_id);
  return (
    <FeedbackApp>
      <button onClick={() => setActivePosId(issue.node_location.pos_id!)}>
        定位深层 issue
      </button>
      <V3FormsAndPronunciationStep
        activePosId={activePosId}
        issues={[issue]}
        onActivePosChange={setActivePosId}
        onChange={() => undefined}
        value={content}
      />
      <output data-testid="active-pos-id">{activePosId}</output>
    </FeedbackApp>
  );
}

function canonicalValue(): DraftFormsStepContentV3 {
  return JSON.parse(screen.getByTestId("canonical-value").textContent ?? "");
}

function formById(content: DraftFormsStepContentV3, formId: string) {
  return content.pos
    .flatMap((pos) => pos.forms)
    .find((form) => form.id === formId)!;
}

function chooseOption(label: string, option: string) {
  fireEvent.mouseDown(
    label === "添加基本词性"
      ? screen.getAllByLabelText(label)[0]!
      : screen.getByLabelText(label)
  );
  const choice = [
    ...document.querySelectorAll<HTMLElement>(
      ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
    )
  ].find((item) => item.textContent === option);
  if (!choice) throw new Error(`option not found: ${option}`);
  fireEvent.click(choice);
}

function openDeleteConfirm() {
  return screen.queryByRole("alertdialog", { name: "确认操作" });
}

async function chooseGroupAction(groupIndex: number, action: string) {
  fireEvent.click(screen.getByLabelText(`管理第 ${groupIndex} 组词形变化`));
  const choices = await screen.findAllByText(action);
  fireEvent.click(choices.at(-1)!);
}

async function addFormType(groupIndex: number, label: string) {
  const button = await screen.findByRole("button", {
    name: `为第 ${groupIndex} 组增加词形`
  });
  await waitFor(() => expect(button).toBeEnabled());
  fireEvent.click(button);
  fireEvent.click(await screen.findByRole("menuitem", { name: label }));
}

function guardFor(
  index: V3ReferenceGuard["index"],
  openReference = vi.fn()
): V3ReferenceGuard {
  return {
    index,
    openReference,
    refresh: vi.fn(),
    registerNavigator: vi.fn()
  };
}

/** 禁用原因挂在外层 Tooltip 上：悬停外层后弹出的提示里要有这句原因。 */
async function expectDisabledReason(control: HTMLElement, reason: string) {
  const wrapper = control.closest<HTMLElement>(".v3-disabled-reason");
  expect(wrapper).not.toBeNull();
  fireEvent.mouseEnter(wrapper!);
  await waitFor(() =>
    expect(
      screen
        .getAllByRole("tooltip")
        .some((tooltip) => tooltip.textContent === reason)
    ).toBe(true)
  );
  fireEvent.mouseLeave(wrapper!);
}

describe("V3FormsAndPronunciationStep 被引用节点保护", () => {
  beforeEach(() => {
    catalogState.data = partOfSpeechCatalogFixture;
    catalogState.isError = false;
    catalogState.pending = undefined;
  });

  it.each([
    ["loading", "正在加载关联信息，暂不能删除词形"],
    ["unavailable", "关联信息暂不可用，请刷新后再删除词形"]
  ] as const)(
    "关联索引 %s 时禁止删除，加载完成后恢复",
    async (status, reason) => {
      const initial = multiPosFixture();
      function Guarded({ index }: { index: V3ReferenceGuard["index"] }) {
        return (
          <V3ReferenceGuardProvider value={guardFor(index)}>
            <Harness initial={initial} />
          </V3ReferenceGuardProvider>
        );
      }
      const loaded = buildReferenceIndex(inboundReferences([]));
      const blocked = buildReferenceIndex(undefined, status);
      const rendered = render(<Guarded index={blocked} />);
      const deleteForm = await screen.findByLabelText("删除变化组 1 的词形 2");
      expect(deleteForm).toBeDisabled();
      await expectDisabledReason(deleteForm, reason);
      fireEvent.click(deleteForm);
      expect(openDeleteConfirm()).toBeNull();

      rendered.rerender(<Guarded index={loaded} />);
      const enabledDelete = screen.getByLabelText("删除变化组 1 的词形 2");
      expect(enabledDelete).toBeEnabled();
      fireEvent.click(enabledDelete);
      expect(openDeleteConfirm()).not.toBeNull();

      rendered.rerender(<Guarded index={blocked} />);
      await waitFor(() => expect(openDeleteConfirm()).toBeNull());
      expect(screen.getByLabelText("删除变化组 1 的词形 2")).toBeDisabled();
      expect(screen.getByDisplayValue("second-base")).toBeInTheDocument();
    },
    20_000
  );

  it("被引用词形禁止删除但仍可编辑，徽标仍可打开来源", async () => {
    const initial = multiPosFixture();
    const pos = initial.pos[0]!;
    const base = pos.forms[0]!;
    const variantId =
      base.regional_variants.mode === "common"
        ? base.regional_variants.common.id
        : primaryRegionalVariant(base.regional_variants, "uk").id;
    const reference = sharedSentenceReference(
      {
        pos_id: pos.pos_id,
        form_id: base.id,
        variant_id: variantId,
        meaning_id: "meaning-1"
      },
      { surface: "shared-base", text: "A shared-base example." }
    );
    const openReference = vi.fn();
    render(
      <V3ReferenceGuardProvider
        value={guardFor(
          buildReferenceIndex(inboundReferences([reference])),
          openReference
        )}
      >
        <Harness initial={initial} />
      </V3ReferenceGuardProvider>
    );
    await screen.findByLabelText("原形英美通用拼写");

    const firstGroup = within(
      document.querySelector<HTMLElement>(
        `[data-group-id="${uuidFromInt(11)}"]`
      )!
    );
    const secondGroup = within(
      document.querySelector<HTMLElement>(
        `[data-group-id="${uuidFromInt(12)}"]`
      )!
    );
    // TASK#58：英美结构切换解锁——引用按「词形 + 方言侧」语义坐标重解析，不必先解除引用。
    expect(firstGroup.getByLabelText("英美拼写有区别")).not.toBeDisabled();
    expect(firstGroup.getByLabelText("英美音标有区别")).not.toBeDisabled();
    expect(firstGroup.getByLabelText("英美拼写无区别")).not.toBeDisabled();
    // 同词性里没被引用的第 2 组照常可切。
    expect(secondGroup.getByLabelText("英美拼写有区别")).not.toBeDisabled();
    const deleteForm = screen.getByLabelText("删除变化组 1 的词形 1");
    expect(deleteForm).toBeDisabled();
    await expectDisabledReason(
      deleteForm,
      "存在 1 处关联，解除所有关联才能删除词形"
    );
    fireEvent.click(deleteForm);
    expect(openDeleteConfirm()).toBeNull();
    // TASK#58：改类型保护式放开——可点，但给漂移提示。
    expect(screen.getByLabelText("变化组 1 词形 1 类型")).not.toBeDisabled();
    // 漂移提示收成警示图标 + 悬停说明，可及名保留完整文案。
    await screen.findByLabelText(
      "存在 1 处关联，修改词形类型后，请检查关联内容是否正确"
    );
    const deletePos = screen.getByLabelText("删除名词");
    expect(deletePos).toBeEnabled();
    // 同组没被引用的第 2 个词形不受影响（它非本组唯一原形，不受锁删规则影响）。
    const deleteOther = screen.getByLabelText("删除变化组 1 的词形 2");
    expect(deleteOther).not.toBeDisabled();
    expect(deleteOther.closest(".v3-disabled-reason")).toBeNull();
    expect(screen.getByLabelText("变化组 1 词形 2 类型")).not.toBeDisabled();

    const badges = screen.getAllByRole("button", { name: "查看 1 处关联" });
    expect(badges.length).toBeGreaterThanOrEqual(2);
    fireEvent.click(badges[0]!);
    fireEvent.click(await screen.findByRole("button", { name: "查看例句" }));
    expect(openReference).toHaveBeenCalledWith(reference);
    // 两个词性、三个词形加目录加载，全量并行跑时接近默认 5s，显式放宽而不是靠重跑。
  }, 20_000);

  it("删除确认期间引用数据到达时关闭确认，解除关联后才可删除", async () => {
    const initial = multiPosFixture();
    const pos = initial.pos[0]!;
    const secondBase = pos.forms[1]!;
    const variantId =
      secondBase.regional_variants.mode === "common"
        ? secondBase.regional_variants.common.id
        : primaryRegionalVariant(secondBase.regional_variants, "uk").id;
    const reference = sharedSentenceReference(
      {
        pos_id: pos.pos_id,
        form_id: secondBase.id,
        variant_id: variantId,
        meaning_id: "meaning-1"
      },
      { surface: "second-base", text: "A second-base example." }
    );
    // 同一个组件类型重渲染，Harness 里的草稿与确认框状态保留，只换引用索引。
    function Guarded({
      references
    }: {
      references: ReturnType<typeof sharedSentenceReference>[];
    }) {
      return (
        <V3ReferenceGuardProvider
          value={guardFor(buildReferenceIndex(inboundReferences(references)))}
        >
          <Harness initial={initial} />
        </V3ReferenceGuardProvider>
      );
    }
    const rendered = render(<Guarded references={[]} />);
    const deleteSecond = await screen.findByLabelText("删除变化组 1 的词形 2");
    expect(deleteSecond).not.toBeDisabled();
    fireEvent.click(deleteSecond);
    expect(openDeleteConfirm()).not.toBeNull();

    rendered.rerender(<Guarded references={[reference]} />);
    await waitFor(() => expect(openDeleteConfirm()).toBeNull());
    expect(screen.getByLabelText("删除变化组 1 的词形 2")).toBeDisabled();
    expect(screen.getByDisplayValue("second-base")).toBeInTheDocument();
    await expectDisabledReason(
      screen.getByLabelText("删除变化组 1 的词形 2"),
      "存在 1 处关联，解除所有关联才能删除词形"
    );

    rendered.rerender(<Guarded references={[]} />);
    expect(screen.getByLabelText("删除变化组 1 的词形 2")).toBeEnabled();
    fireEvent.click(screen.getByLabelText("删除变化组 1 的词形 2"));
    expect(openDeleteConfirm()).not.toBeNull();
    fireEvent.click(screen.getByLabelText("删除词形及相关发音"));
    await waitFor(() =>
      expect(screen.queryByDisplayValue("second-base")).toBeNull()
    );
  }, 20_000);

  it("拼写与被引用片段对不上时即时标红，改回一致（大小写除外）即恢复", async () => {
    const initial = formsFixture({
      forms: [commonFormFixture({ spelling: "orbit" })]
    });
    const pos = initial.pos[0]!;
    const base = pos.forms[0]!;
    const variantId =
      base.regional_variants.mode === "common"
        ? base.regional_variants.common.id
        : primaryRegionalVariant(base.regional_variants, "uk").id;
    render(
      <V3ReferenceGuardProvider
        value={guardFor(
          buildReferenceIndex(
            inboundReferences([
              sharedSentenceReference({
                pos_id: pos.pos_id,
                form_id: base.id,
                variant_id: variantId,
                meaning_id: "meaning-1"
              })
            ])
          )
        )}
      >
        <Harness initial={initial} />
      </V3ReferenceGuardProvider>
    );
    const spelling = await screen.findByLabelText("原形英美通用拼写");
    expect(spelling).not.toHaveAttribute("aria-invalid", "true");
    await changeVoiceText(spelling, { target: { value: "orbits" } });
    expect(spelling).toHaveAttribute("aria-invalid", "true");
    expect(
      screen.getByText(/与关联内容中的文字“orbit”不一致/)
    ).toBeInTheDocument();
    await changeVoiceText(spelling, { target: { value: " ORBIT " } });
    expect(spelling).not.toHaveAttribute("aria-invalid", "true");
    expect(screen.queryByText(/与关联内容中的文字/)).toBeNull();
  });
});

describe("V3FormsAndPronunciationStep", () => {
  it("基本词性徽标按本地词形草稿实时递减且不依赖发布问题", async () => {
    const initial = formsFixture({
      forms: [
        commonFormFixture({
          pronunciations: [pronunciationFixture({ actual_pron: "" })]
        })
      ]
    });
    render(<Harness initial={initial} issues={[]} />);

    expect(screen.getByTitle("该词性未填项")).toHaveTextContent("1");
    await changeVoiceText(screen.getByLabelText("第 1 条发音的实际发音"), {
      target: { value: "centre" }
    });
    expect(screen.queryByTitle("该词性未填项")).not.toBeInTheDocument();
    expect(screen.getByLabelText("第 1 条发音的实际发音")).not.toHaveAttribute(
      "aria-invalid",
      "true"
    );
  });

  beforeEach(() => {
    catalogState.data = partOfSpeechCatalogFixture;
    catalogState.isError = false;
    catalogState.pending = undefined;
    componentLookupState.resolve.mockReset();
    componentLookupState.resolve.mockResolvedValue({
      schema_version: 3,
      matches: [],
      total: 0,
      truncated: false
    });
  });

  it("已有词条只展示实际草稿，目录加载和编辑不补缺失类型", async () => {
    const initial = formsFixture({
      forms: [commonFormFixture({ spelling: "cat" })]
    });
    render(<Harness initial={initial} />);
    await waitFor(() =>
      expect(screen.getAllByLabelText("添加基本词性")[0]!).not.toBeDisabled()
    );
    expect(screen.queryByLabelText("复数英美通用拼写")).toBeNull();
    expect(canonicalValue()).toEqual(initial);
    expect(screen.getByTestId("progress-count")).toHaveTextContent("1");
    await changeVoiceText(screen.getByLabelText("原形英美通用拼写"), {
      target: { value: "dog" }
    });
    expect(canonicalValue().pos[0]!.forms).toHaveLength(1);
    expect(screen.queryByLabelText("复数英美通用拼写")).toBeNull();
    expect(screen.getByTestId("progress-count")).toHaveTextContent("1");
    expect(screen.queryByTitle("该词性未填项")).toBeNull();
    expect(screen.getByTestId("progress-count")).toHaveAttribute(
      "data-completed",
      "true"
    );
    await changeVoiceText(screen.getByLabelText("原形英美通用拼写"), {
      target: { value: "bird" }
    });
    expect(screen.queryByLabelText("复数英美通用拼写")).toBeNull();
    expect(canonicalValue().pos[0]!.forms).toHaveLength(1);
  });

  it("模板空行通过组顶部新增同类型词形，行内只保留删除", async () => {
    const initial = formsFixture({
      forms: [
        commonFormFixture({ spelling: "cat" }),
        commonFormFixture({
          id: uuidFromInt(901),
          form_type: "plural",
          spelling: ""
        })
      ]
    });
    render(<Harness initial={initial} />);
    await screen.findByLabelText("复数英美通用拼写");
    expect(screen.queryByLabelText(/[上下]移变化组 \d+ 的词形/)).toBeNull();
    expect(screen.queryByLabelText(/下方添加同类型词形/)).toBeNull();
    await addFormType(1, "复数");
    expect(screen.getByLabelText("复数 1英美通用拼写")).toHaveValue("");
    expect(screen.getByLabelText("复数 2英美通用拼写")).toHaveValue("");
    expect(screen.getByTestId("progress-count")).toHaveTextContent("3");
    expect(
      canonicalValue().pos[0]!.forms.map((form) => form.form_type)
    ).toEqual(["base", "plural", "plural"]);
  });

  it.each(["", "cats"])(
    "删除实际词形 %j 后序列化草稿并重建全部 Provider 不回补",
    async (spelling) => {
      const initial = formsFixture({
        forms: [
          commonFormFixture({ spelling: "cat" }),
          commonFormFixture({
            id: uuidFromInt(901),
            form_type: "plural",
            spelling
          })
        ]
      });
      const view = render(<Harness initial={initial} />);
      await screen.findByLabelText("复数英美通用拼写");
      fireEvent.click(screen.getByLabelText("删除变化组 1 的词形 2"));
      if (spelling === "") {
        expect(openDeleteConfirm()).toBeNull();
      } else {
        expect(openDeleteConfirm()).not.toBeNull();
        fireEvent.click(screen.getByLabelText("删除词形及相关发音"));
      }
      const persisted = canonicalValue();
      expect(persisted.pos[0]!.forms).toEqual([initial.pos[0]!.forms[0]]);
      expect(persisted.pos[0]!.form_groups[0]!.members).toEqual([
        initial.pos[0]!.form_groups[0]!.members[0]
      ]);
      view.unmount();
      render(<Harness initial={JSON.parse(JSON.stringify(persisted))} />);
      await waitFor(() =>
        expect(screen.getAllByLabelText("添加基本词性")[0]!).not.toBeDisabled()
      );
      expect(screen.queryByLabelText("复数英美通用拼写")).toBeNull();
      expect(canonicalValue()).toEqual(persisted);
      expect(screen.getByTestId("progress-count")).toHaveTextContent("1");
      expect(screen.queryByTitle("该词性未填项")).toBeNull();
      expect(screen.getByTestId("progress-count")).toHaveAttribute(
        "data-completed",
        "true"
      );
    }
  );

  it("DD 多条 form 使用独立类型列与两张完整方言面板", async () => {
    const firstBase = ukUsFormFixture({
      id: uuidFromInt(2101),
      uk: { id: uuidFromInt(2111), spelling: "centre" },
      us: { id: uuidFromInt(2112), spelling: "center" }
    });
    const secondBase = ukUsFormFixture({
      id: uuidFromInt(2102),
      uk: { id: uuidFromInt(2113), spelling: "harbour" },
      us: { id: uuidFromInt(2114), spelling: "harbor" }
    });
    const plural = ukUsFormFixture({
      id: uuidFromInt(2103),
      form_type: "plural",
      uk: { id: uuidFromInt(2115), spelling: "centres" },
      us: { id: uuidFromInt(2116), spelling: "centers" }
    });
    const content = formsFixture({
      dialect_rules: {
        spelling_mode: "distinguish",
        phonetic_mode: "distinguish"
      },
      forms: [firstBase, secondBase, plural],
      groups: [
        group(uuidFromInt(2121), [
          { id: uuidFromInt(2131), form_id: firstBase.id },
          { id: uuidFromInt(2132), form_id: secondBase.id },
          { id: uuidFromInt(2133), form_id: plural.id }
        ]),
        group(uuidFromInt(2122), [
          { id: uuidFromInt(2134), form_id: firstBase.id }
        ])
      ]
    });
    const { container } = render(<Harness initial={content} />);

    const matrices = await waitFor(() => {
      const items = container.querySelectorAll<HTMLElement>(
        ".v3-dialect-separated-matrix"
      );
      expect(items).toHaveLength(2);
      return items;
    });
    const firstMatrix = matrices[0]!;
    const typeColumn = firstMatrix.querySelector(
      ":scope > .v3-form-type-column"
    );
    const ukPanel = firstMatrix.querySelector(":scope > .v3-dialect-panel-uk");
    const usPanel = firstMatrix.querySelector(":scope > .v3-dialect-panel-us");

    expect(typeColumn).not.toBeNull();
    expect(ukPanel).not.toBeNull();
    expect(usPanel).not.toBeNull();
    expect(typeColumn!.querySelectorAll(".v3-membership-row")).toHaveLength(3);
    expect(ukPanel!.querySelectorAll(".v3-dialect-form-cell")).toHaveLength(3);
    expect(usPanel!.querySelectorAll(".v3-dialect-form-cell")).toHaveLength(3);
    expect(
      firstMatrix.querySelector(".word-form-matrix-distinguish")
    ).toBeNull();
    expect(
      firstMatrix.querySelectorAll(".word-form-type-cell .ui-select")
    ).toHaveLength(3);
    expect(
      screen.getByLabelText("变化组 1 词形 1 类型").closest(".ui-select")
    ).toHaveTextContent("原形");
    expect(
      screen.getByLabelText("变化组 1 词形 2 类型").closest(".ui-select")
    ).toHaveTextContent("原形");
    expect(matrices[1]!.querySelectorAll(".v3-membership-row")).toHaveLength(1);
    expect(canonicalValue()).toEqual(content);
  });

  it("兼容发布隐藏规则开关但保留已有标记和拼写编辑", async () => {
    const enabled = env.FORM_SPELLING_REGULARITY;
    env.FORM_SPELLING_REGULARITY = false;
    try {
      const form = commonFormFixture();
      form.regional_variants.common.is_regular = false;
      const { container } = render(
        <Harness initial={formsFixture({ forms: [form] })} />
      );
      const input = await screen.findByLabelText("原形英美通用拼写");
      expect(container.querySelector(".v3-spelling-regularity")).toBeNull();
      await changeVoiceText(input, { target: { value: "edited" } });
      expect(formById(canonicalValue(), form.id)).toMatchObject({
        regional_variants: { common: { spelling: "edited", is_regular: false } }
      });
    } finally {
      env.FORM_SPELLING_REGULARITY = enabled;
    }
  });

  it("英美拼写各自设置规则变化，合并不同值时提示先统一", async () => {
    const form = ukUsFormFixture();
    render(<Harness initial={formsFixture({ forms: [form] })} />);
    const uk = await screen.findByLabelText("原形英式拼写是否规则变化");
    const us = screen.getByLabelText("原形美式拼写是否规则变化");
    fireEvent.click(within(uk).getByLabelText("否"));
    expect(within(us).getByLabelText("是")).toBeChecked();
    expect(formById(canonicalValue(), form.id)).toMatchObject({
      regional_variants: { uk: { is_regular: false } }
    });
    const before = canonicalValue();
    fireEvent.click(screen.getByLabelText("英美拼写无区别"));
    expect(
      screen.getByText(
        "英式与美式的规则变化设置不同，请先统一设置，再合并拼写。"
      )
    ).toBeVisible();
    expect(canonicalValue()).toEqual(before);
  });

  it("UD 只显示共用拼写并保持双方言发音独立", async () => {
    const ukPronunciation = pronunciationFixture({ id: uuidFromInt(2141) });
    const usPronunciation = pronunciationFixture({
      id: uuidFromInt(2142),
      actual_pron: "us-edited"
    });
    const form = ukUsFormFixture({
      id: uuidFromInt(2140),
      uk: {
        id: uuidFromInt(2143),
        spelling: "harbor",
        pronunciations: [ukPronunciation]
      },
      us: {
        id: uuidFromInt(2144),
        spelling: "harbor",
        pronunciations: [usPronunciation]
      }
    });
    const { container } = render(
      <Harness
        initial={formsFixture({
          dialect_rules: {
            spelling_mode: "unified",
            phonetic_mode: "distinguish"
          },
          forms: [form]
        })}
      />
    );

    expect(await screen.findByLabelText("原形英美通用拼写")).toHaveValue(
      "harbor"
    );
    expect(container.querySelector(".v3-dialect-separated-matrix")).toBeNull();
    expect(screen.queryByLabelText("原形英式拼写")).toBeNull();
    expect(screen.queryByLabelText("原形美式拼写")).toBeNull();
    expect(screen.getByText("英式英语")).toBeVisible();
    expect(screen.getByText("美式英语")).toBeVisible();
    expect(
      container.querySelectorAll(".word-pronunciation-editor")
    ).toHaveLength(2);

    await changeVoiceText(screen.getByLabelText("原形英美通用拼写"), {
      target: { value: "harbour" }
    });

    expect(screen.getByLabelText("原形英美通用拼写")).toHaveValue("harbour");
    const updated = formById(canonicalValue(), form.id);
    expect(updated).toMatchObject({
      id: form.id,
      regional_variants: {
        mode: "uk_us",
        uk: {
          id: primaryRegionalVariant(form.regional_variants, "uk").id,
          spelling: "harbour",
          pronunciations: [ukPronunciation]
        },
        us: {
          id: primaryRegionalVariant(form.regional_variants, "us").id,
          spelling: "harbour",
          pronunciations: [usPronunciation]
        }
      }
    });
    const regularity = screen.getByLabelText("原形英美通用拼写是否规则变化");
    expect(screen.queryByLabelText("原形英式拼写是否规则变化")).toBeNull();
    fireEvent.click(within(regularity).getByLabelText("否"));
    expect(formById(canonicalValue(), form.id)).toMatchObject({
      regional_variants: {
        uk: { is_regular: false },
        us: { is_regular: false }
      }
    });
    const beforeMerge = canonicalValue();
    fireEvent.click(screen.getByLabelText("英美音标无区别"));
    expect(canonicalValue()).toEqual(beforeMerge);
    expect(
      screen.getByText(
        "英式与美式发音内容不同，请先统一需要保留的发音，再合并为英美通用。"
      )
    ).toBeVisible();
  });

  it("UU 保持英美通用结构且不渲染独立 BrE/AmE 面板", async () => {
    const common = commonFormFixture({
      id: uuidFromInt(2151),
      variant_id: uuidFromInt(2152),
      spelling: "harbor"
    });
    const { container } = render(
      <Harness initial={formsFixture({ forms: [common] })} />
    );

    expect((await screen.findAllByText("英美通用")).length).toBeGreaterThan(0);
    expect(container.querySelector(".word-form-matrix-unified")).not.toBeNull();
    expect(container.querySelector(".v3-dialect-separated-matrix")).toBeNull();
    expect(container.querySelector(".v3-dialect-panel-uk")).toBeNull();
    expect(container.querySelector(".v3-dialect-panel-us")).toBeNull();
    expect(screen.getByLabelText("原形英美通用拼写")).toHaveValue("harbor");
    fireEvent.click(
      within(
        screen.getByLabelText("原形英美通用拼写是否规则变化")
      ).getByLabelText("否")
    );
    expect(formById(canonicalValue(), common.id)).toMatchObject({
      regional_variants: { common: { is_regular: false } }
    });
    // 「拼写统一的 uk_us」也叫英美通用拼写，但锚在 form 上；共用变体锚在 variant 上。
    expect(screen.getByLabelText("原形英美通用拼写")).toHaveAttribute(
      "data-v3-node-id",
      uuidFromInt(2152)
    );
  });

  it("总览同组多个原形按行序自动编号，删到一条后去掉编号", () => {
    const forms = formsFixture({
      forms: [
        commonFormFixture({ spelling: "job", pronunciations: [] }),
        commonFormFixture({
          id: uuidFromInt(2180),
          spelling: "jab",
          pronunciations: []
        })
      ]
    });
    const pos = forms.pos[0]!;
    const rows = pos.forms.map((form, index) => ({
      membershipId: pos.form_groups[0]!.members[index]!.id,
      form,
      formLabel: "原形",
      formTypeAriaLabel: "词形类型",
      formTypeDisabled: false,
      formTypeOptions: ["base"],
      membershipCount: 1
    }));
    const view = (visible: typeof rows) => (
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3FormContentOverview
            rows={visible}
            group={pos.form_groups[0]!}
            sharedCounts={new Map()}
            onEdit={() => undefined}
            onFormTypeChange={() => undefined}
            issues={[]}
          />
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );
    const { container, rerender } = render(view(rows));
    expect(
      [...container.querySelectorAll(".v3-overview-form-type")].map(
        (node) => node.textContent
      )
    ).toEqual(["原形1", "原形2"]);
    expect(
      [...container.querySelectorAll(".v3-overview-form-type sup")].map(
        (node) => node.textContent
      )
    ).toEqual(["1", "2"]);
    rerender(view([rows[1]!]));
    expect(container.querySelector(".v3-overview-form-type")?.textContent).toBe(
      "原形"
    );
    expect(container.querySelector(".v3-overview-form-type sup")).toBeNull();
  });

  it("总览只合并同文拼写展示，保留不等长发音、空侧和独立编辑目标", () => {
    const form = ukUsFormFixture({
      uk: {
        spelling: "travel",
        pronunciations: [
          pronunciationFixture({
            id: uuidFromInt(2191),
            actual_pron: "uk-one",
            style: "citation"
          }),
          pronunciationFixture({
            id: uuidFromInt(2192),
            actual_pron: "uk-two",
            style: "weak"
          })
        ]
      },
      us: {
        spelling: "travel",
        spelling_rich: {
          version: 2,
          text: "travel",
          annotations: [{ type: "italic", start: 0, end: 6 }]
        },
        pronunciations: [
          pronunciationFixture({
            id: uuidFromInt(2193),
            actual_pron: "us-one",
            style: "strong"
          })
        ]
      }
    });
    const original = structuredClone(form);
    const forms = formsFixture({ forms: [form] });
    const pos = forms.pos[0]!;
    const onEdit = vi.fn();
    const view = () => (
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3FormContentOverview
            rows={[
              {
                membershipId: pos.form_groups[0]!.members[0]!.id,
                form,
                formLabel: "原形",
                formTypeAriaLabel: "词形类型",
                formTypeDisabled: false,
                formTypeOptions: ["base"],
                membershipCount: 1
              }
            ]}
            group={pos.form_groups[0]!}
            sharedCounts={new Map()}
            onEdit={onEdit}
            onFormTypeChange={() => undefined}
            issues={[]}
          />
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );
    const { container, rerender } = render(view());
    expect(screen.getAllByText("travel", { exact: true })).toHaveLength(1);
    expect(
      within(container.querySelector<HTMLElement>("thead")!).getByRole(
        "columnheader",
        { name: "读法" }
      )
    ).toBeInTheDocument();
    const readingRows = container.querySelectorAll("tr[data-overview-dialect]");
    expect([...readingRows].map((row) => row.textContent)).toEqual([
      expect.stringMatching(/逐字正音.*uk-one/),
      expect.stringMatching(/弱读.*uk-two/),
      expect.stringMatching(/强读.*us-one/)
    ]);
    for (const [index, row] of [...readingRows].entries()) {
      expect(
        within(row as HTMLElement)
          .getByText(["逐字正音", "弱读", "强读"][index]!, { exact: true })
          .closest("td")
      ).not.toHaveAttribute("rowspan");
    }
    expect(
      within(
        readingRows[0]!.querySelector<HTMLElement>(".v3-overview-spellings")!
      )
        .getByRole("img", { name: "英美通用拼写" })
        .closest("td")
    ).toHaveAttribute("rowspan", "3");
    fireEvent.click(
      within(
        readingRows[0]!.querySelector<HTMLElement>(".v3-overview-action-cell")!
      ).getByRole("button", { name: "编辑原形内容" })
    );
    const spellingCell = readingRows[0]!.querySelector<HTMLElement>(
      ".v3-overview-spellings"
    )!;
    fireEvent.click(within(spellingCell).getByText("travel", { exact: true }));
    fireEvent.keyDown(spellingCell, { key: "Enter" });
    fireEvent.keyDown(spellingCell, { key: " " });
    expect(onEdit).toHaveBeenCalledWith(form.id);
    expect(form).toEqual(original);

    primaryRegionalVariant(form.regional_variants, "us").spelling = "traveled";
    delete primaryRegionalVariant(form.regional_variants, "us").spelling_rich;
    primaryRegionalVariant(form.regional_variants, "us").pronunciations = [];
    primaryRegionalVariant(
      form.regional_variants,
      "uk"
    ).pronunciations[0]!.style = "normal";
    delete primaryRegionalVariant(form.regional_variants, "uk")
      .pronunciations[1]!.style;
    rerender(view());
    const updatedRows = container.querySelectorAll("tr[data-overview-dialect]");
    expect(
      within(
        updatedRows[0]!.querySelector<HTMLElement>(".v3-overview-spellings")!
      )
        .getByRole("img", { name: "英式拼写" })
        .closest("td")
    ).toHaveAttribute("rowspan", "2");
    expect(
      within(
        updatedRows[2]!.querySelector<HTMLElement>(".v3-overview-spellings")!
      ).getByRole("img", { name: "美式拼写" })
    ).toBeInTheDocument();
    expect(screen.getByText("美式未填写")).toBeInTheDocument();
    expect(updatedRows).toHaveLength(3);
    expect(updatedRows[0]).toHaveTextContent(/语流连读.*uk-one/);
    expect(updatedRows[1]).toHaveTextContent(/未填写.*uk-two/);
    expect(updatedRows[2]).toHaveTextContent(/—.*美式未填写/);
  });

  it("总览音标复制位于读法列，隐藏时回到实际发音列，悬停仍高亮两列", async () => {
    const form = commonFormFixture({
      spelling: "travel",
      pronunciations: [
        pronunciationFixture({
          actual_pron: "ˈtrævəl",
          style: "citation"
        })
      ]
    });
    const draftForms = formsFixture({ forms: [form] });
    const forms = applyFormsStructure(
      { forms_format: "shared_v1", contents: [], pos: [] },
      draftForms
    ) as SharedFormsStepContentV3;
    const pos = draftForms.pos[0]!;
    const { container } = render(
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3FormCopyProvider forms={forms} onChange={vi.fn()}>
            <V3FormContentOverview
              rows={[
                {
                  membershipId: pos.form_groups[0]!.members[0]!.id,
                  form,
                  formLabel: "原形",
                  formTypeAriaLabel: "词形类型",
                  formTypeDisabled: false,
                  formTypeOptions: ["base"],
                  membershipCount: 1
                }
              ]}
              group={pos.form_groups[0]!}
              sharedCounts={new Map()}
              onEdit={() => undefined}
              onFormTypeChange={() => undefined}
              issues={[]}
            />
          </V3FormCopyProvider>
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );
    const row = container.querySelector<HTMLElement>(
      "tr[data-overview-dialect]"
    )!;
    const styleCell = within(row)
      .getByText("逐字正音")
      .closest<HTMLElement>("td")!;
    const phoneticCell = row
      .querySelector<HTMLElement>(".v3-overview-phonetic")!
      .closest("td")!;

    fireEvent.pointerEnter(phoneticCell);

    expect(styleCell).toHaveClass("is-copy-hovered");
    expect(phoneticCell).toHaveClass("is-copy-hovered");
    expect(
      within(styleCell).getByRole("button", { name: "复制英美音标" })
    ).toBeInTheDocument();
    expect(
      within(phoneticCell).queryByRole("button", { name: "复制英美音标" })
    ).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "列设置" }));
    const panel = screen.getByRole("region", { name: "表格列设置" });
    try {
      fireEvent.click(within(panel).getByRole("checkbox", { name: "读法" }));
      await waitFor(() =>
        expect(
          within(phoneticCell).getByRole("button", { name: "复制英美音标" })
        ).toBeInTheDocument()
      );
    } finally {
      fireEvent.click(within(panel).getByRole("checkbox", { name: "读法" }));
      localStorage.removeItem(
        "tsz:admin:table-columns:v1:form-content-overview"
      );
    }
  });

  it("总览词形名称保持文字，校验出错时可以调整类型并保留内容", async () => {
    const base = commonFormFixture({ pronunciations: [] });
    const historical = commonFormFixture({
      id: uuidFromInt(2181),
      form_type: "disabled_type",
      pronunciations: []
    });
    const initial = formsFixture({ forms: [base, historical] });
    function GroupHarness() {
      const [value, setValue] = useState(initial);
      const pos = value.pos[0]!;
      return (
        <FeedbackApp>
          <PronunciationPreviewProvider>
            <V3FormContentOverview
              rows={pos.forms.map((form, index) => ({
                membershipId: pos.form_groups[0]!.members[index]!.id,
                form,
                formLabel: form.form_type,
                formTypeAriaLabel: "词形类型",
                formTypeDisabled: false,
                formTypeOptions: ["base", "plural"],
                membershipCount: 1
              }))}
              group={pos.form_groups[0]!}
              issues={[
                {
                  schema_version: 3,
                  step: "forms",
                  node_id: historical.id,
                  field: "form_type",
                  code: "invalid_form_type_for_part_of_speech",
                  message: "请选择可用词形类型",
                  node_location: {
                    node_role: "form",
                    ancestor_node_ids: [],
                    form_id: historical.id
                  }
                }
              ]}
              onEdit={() => undefined}
              onFormTypeChange={(id, type) =>
                setValue(updateConcreteFormType(value, id, type))
              }
              sharedCounts={new Map(pos.forms.map((form) => [form.id, 1]))}
            />
            <output data-testid="canonical-value">
              {JSON.stringify(value)}
            </output>
          </PronunciationPreviewProvider>
        </FeedbackApp>
      );
    }
    const { container } = render(<GroupHarness />);
    expect(container.querySelector(".v3-form-overview .ui-select")).toBeNull();
    expect(
      screen.getByText("有待填写项：当前词性不支持该词形类型")
    ).toBeVisible();
    const targetRow = container.querySelector<HTMLElement>(
      `tr[data-overview-form-id="${historical.id}"]`
    )!;
    fireEvent.click(
      within(targetRow).getByRole("button", {
        name: "调整disabled_type词形类型"
      })
    );
    const menu = await waitFor(() => {
      const element = document.querySelector<HTMLElement>(
        '.ui-dropdown:not(.ui-dropdown-hidden) [role="menu"]'
      );
      expect(element).not.toBeNull();
      return element!;
    });
    fireEvent.click(
      within(menu).getByRole("menuitem", { name: "复数", hidden: true })
    );
    expect(formById(canonicalValue(), historical.id)).toEqual({
      ...historical,
      form_type: "plural"
    });
    expect(formById(canonicalValue(), base.id)).toEqual(base);
  });

  it("列设置收进组头部菜单，修改后同步到表格并保存偏好", async () => {
    const key = "tsz:admin:table-columns:v1:form-content-overview";
    const previous = localStorage.getItem(key);
    localStorage.removeItem(key);
    try {
      const content = formsFixture({ forms: [commonFormFixture()] });
      const pos = content.pos[0]!;
      render(
        <FeedbackApp>
          <PronunciationPreviewProvider>
            <V3FormGroupCard
              content={content}
              group={pos.form_groups[0]!}
              groupIndex={0}
              pos={pos}
              issues={[]}
              idFactory={uuidSequence()}
              membershipCounts={new Map(pos.forms.map((form) => [form.id, 1]))}
              sharedCounts={new Map(pos.forms.map((form) => [form.id, 1]))}
              onChange={vi.fn()}
              onEditContent={vi.fn()}
            />
          </PronunciationPreviewProvider>
        </FeedbackApp>
      );
      expect(screen.queryByRole("button", { name: /列设置/ })).toBeNull();
      expect(
        screen.getByRole("columnheader", { name: "音量" })
      ).toBeInTheDocument();
      fireEvent.click(screen.getByLabelText("管理第 1 组词形变化"));
      fireEvent.click(await screen.findByRole("menuitem", { name: /列设置/ }));
      const panel = await screen.findByRole("region", { name: "表格列设置" });
      fireEvent.click(within(panel).getByRole("checkbox", { name: "音量" }));
      await waitFor(() =>
        expect(screen.queryByRole("columnheader", { name: "音量" })).toBeNull()
      );
      expect(
        JSON.parse(localStorage.getItem(key)!).find(
          (column: { key: string }) => column.key === "volume"
        ).visible
      ).toBe(false);
    } finally {
      if (previous === null) localStorage.removeItem(key);
      else localStorage.setItem(key, previous);
    }
  });

  it("组顶部增加词形可在收起时使用，新增后展开并按类型归位", async () => {
    const base = commonFormFixture({
      id: uuidFromInt(2161),
      variant_id: uuidFromInt(2162),
      spelling: "harbor",
      pronunciations: []
    });
    const plural = commonFormFixture({
      id: uuidFromInt(2163),
      form_type: "plural",
      spelling: "harbors",
      pronunciations: []
    });
    const generated = [2171, 2172, 2173, 2174].map(uuidFromInt);
    const idFactory = uuidSequence(...generated);
    const content = formsFixture({ forms: [base, plural] });
    function GroupHarness() {
      const [value, setValue] = useState(content);
      const pos = value.pos[0]!;
      return (
        <FeedbackApp>
          <PronunciationPreviewProvider>
            <V3FormGroupCard
              content={value}
              group={pos.form_groups[0]!}
              groupIndex={0}
              idFactory={idFactory}
              issues={[]}
              membershipCounts={new Map(pos.forms.map((form) => [form.id, 1]))}
              onChange={setValue}
              onEditContent={() => undefined}
              pos={pos}
              posCatalog={partOfSpeechCatalogFixture.items.find(
                (item) => item.code === pos.pos
              )}
              formTypes={partOfSpeechCatalogFixture.form_types}
              sharedCounts={new Map(pos.forms.map((form) => [form.id, 1]))}
            />
          </PronunciationPreviewProvider>
          <output data-testid="canonical-value">{JSON.stringify(value)}</output>
        </FeedbackApp>
      );
    }
    const { container } = render(<GroupHarness />);

    const addButton = await screen.findByRole("button", {
      name: "为第 1 组增加词形"
    });
    expect(addButton).toHaveTextContent("增加词形");
    expect(addButton.closest(".ui-card-head")).not.toBeNull();
    expect(screen.queryByLabelText("变化组 1 新增词形类型")).toBeNull();
    expect(screen.getByLabelText("删除变化组 1 的词形 1")).toBeDisabled();
    fireEvent.click(screen.getByLabelText("收起第 1 组词形变化"));

    await addFormType(1, "原形");

    expect(screen.getByLabelText("收起第 1 组词形变化")).toHaveAttribute(
      "aria-expanded",
      "true"
    );
    const next = canonicalValue();
    expect(next.pos[0]!.forms.map((form) => form.id)).toEqual([
      base.id,
      plural.id,
      generated[0]
    ]);
    expect(next.pos[0]!.forms.map((form) => form.form_type)).toEqual([
      "base",
      "plural",
      "base"
    ]);
    expect(next.pos[0]!.form_groups[0]!.members.slice(0, 2)).toEqual(
      content.pos[0]!.form_groups[0]!.members
    );
    expect(
      [
        ...container.querySelectorAll(
          ".ui-table-tbody > tr.v3-overview-form-start"
        )
      ].map((row) =>
        row
          .querySelector('[data-v3-field="form_type"]')
          ?.getAttribute("data-v3-node-id")
      )
    ).toEqual([base.id, generated[0], plural.id]);
    expect(next.pos[0]!.forms.slice(0, 2)).toEqual(content.pos[0]!.forms);
    expect(screen.getByLabelText("删除变化组 1 的词形 1")).toBeEnabled();
    expect(screen.getByLabelText("删除变化组 1 的词形 2")).toBeEnabled();
    expect(screen.queryByLabelText(/下方添加同类型词形/)).toBeNull();
  });

  function mixedMatrixFixture() {
    const base = commonFormFixture({
      id: uuidFromInt(701),
      variant_id: uuidFromInt(711),
      spelling: "centre"
    });
    const secondBase = commonFormFixture({
      id: uuidFromInt(702),
      variant_id: uuidFromInt(712),
      spelling: "center"
    });
    const plural = ukUsFormFixture({
      id: uuidFromInt(703),
      form_type: "plural",
      uk: { id: uuidFromInt(713), spelling: "centres" },
      us: { id: uuidFromInt(714), spelling: "centers" }
    });
    const content = formsFixture({
      forms: [base, secondBase, plural],
      groups: [
        group(uuidFromInt(721), [
          { id: uuidFromInt(731), form_id: base.id },
          { id: uuidFromInt(732), form_id: secondBase.id },
          { id: uuidFromInt(733), form_id: plural.id }
        ])
      ],
      pos: "noun"
    });
    return { content, base, secondBase, plural };
  }

  it("混合词形矩阵收起后重新展开仍保留三行与全部草稿", async () => {
    const { content } = mixedMatrixFixture();
    const { container } = render(<Harness initial={content} />);
    await screen.findByText("名词");
    fireEvent.click(screen.getByLabelText("收起第 1 组词形变化"));
    expect(screen.getByLabelText("展开第 1 组词形变化")).toHaveAttribute(
      "aria-expanded",
      "false"
    );
    expect(screen.queryByText("词形是否规则变化？")).toBeNull();
    fireEvent.click(screen.getByLabelText("展开第 1 组词形变化"));
    expect(container.querySelectorAll(".v3-concrete-form-row")).toHaveLength(3);
    expect(canonicalValue()).toEqual(content);
  });

  it("混合矩阵切换原形规则变化只更新当前词形并保持组与另一原形", async () => {
    const { content, base, secondBase } = mixedMatrixFixture();
    const { container } = render(<Harness initial={content} />);
    await screen.findByText("名词");
    const regularity = within(
      container.querySelector(".v3-spelling-regularity")!
    );
    fireEvent.click(regularity.getByRole("radio", { name: "否" }));
    expect(formById(canonicalValue(), base.id)).toMatchObject({
      regional_variants: { common: { is_regular: false } }
    });
    expect(canonicalValue().pos[0]!.form_groups[0]!.is_regular).toBe(true);
    expect(formById(canonicalValue(), secondBase.id)).toEqual(secondBase);
    fireEvent.click(regularity.getByRole("radio", { name: "是" }));
    expect(formById(canonicalValue(), base.id)).toMatchObject({
      regional_variants: { common: { is_regular: true } }
    });
  });

  it("按实际产品图把原形与其他词形放在同一变化组矩阵", async () => {
    const base = commonFormFixture({
      id: uuidFromInt(741),
      variant_id: uuidFromInt(751),
      spelling: "far",
      pronunciations: [pronunciationFixture({ id: uuidFromInt(754) })]
    });
    const comparative = commonFormFixture({
      id: uuidFromInt(742),
      form_type: "comparative",
      variant_id: uuidFromInt(752),
      spelling: "farther"
    });
    const superlative = commonFormFixture({
      id: uuidFromInt(743),
      form_type: "superlative",
      variant_id: uuidFromInt(753),
      spelling: "farthest"
    });
    const content = formsFixture({
      forms: [base, comparative, superlative],
      groups: [
        group(uuidFromInt(761), [
          { id: uuidFromInt(771), form_id: base.id },
          { id: uuidFromInt(772), form_id: comparative.id },
          { id: uuidFromInt(773), form_id: superlative.id }
        ])
      ],
      pos: "adjective"
    });
    const { container } = render(<Harness initial={content} />);

    const groupCard = await waitFor(() => {
      const element = container.querySelector(
        `[data-group-id="${content.pos[0]!.form_groups[0]!.id}"]`
      );
      expect(element).not.toBeNull();
      return element as HTMLElement;
    });
    expect(container.querySelector(".word-form-base-card")).toBeNull();
    expect(screen.queryByText("基准原形与发音")).toBeNull();
    expect(
      within(groupCard)
        .getByLabelText("英美拼写无区别")
        .closest(".ui-radio-wrapper")
    ).toHaveClass("ui-radio-wrapper-checked");
    expect(
      groupCard.querySelector(".word-form-matrix-shared-header")
    ).toHaveTextContent("英美通用");
    expect(groupCard.querySelectorAll(".v3-concrete-form-row")).toHaveLength(3);
    expect(
      groupCard.querySelectorAll(".word-form-type-cell .v3-membership-actions")
    ).toHaveLength(3);
    expect(groupCard).toHaveTextContent("读法");
    expect(groupCard).toHaveTextContent("字典音标");
    expect(groupCard).toHaveTextContent("实际发音");
    expect(within(groupCard).queryAllByLabelText(/拼写 播放语音/)).toHaveLength(
      0
    );
    expect(
      within(groupCard).getAllByLabelText(/最终读音 播放语音/)
    ).toHaveLength(6);
    expect(within(groupCard).queryAllByLabelText(/获取语音/)).toHaveLength(0);
    expect(
      within(groupCard).getAllByLabelText("第 1 条发音的字典音标", {
        exact: true
      })
    ).toHaveLength(3);
    for (const form of [base, comparative, superlative]) {
      expect(
        groupCard.querySelector(
          `[data-form-id="${form.id}"] .v3-concrete-form-row`
        )
      ).not.toBeNull();
    }

    expect(screen.queryByLabelText("变化组 1 新增词形类型")).toBeNull();
  });

  it("每组显示英美两行规则，规则变化设置在拼写旁", async () => {
    const form = commonFormFixture({ spelling: "center" });
    const other = commonFormFixture({
      id: uuidFromInt(778),
      spelling: "Center"
    });
    const content = formsFixture({
      forms: [form, other],
      groups: [
        group(uuidFromInt(774), [{ id: uuidFromInt(775), form_id: form.id }]),
        group(uuidFromInt(776), [{ id: uuidFromInt(777), form_id: other.id }])
      ]
    });
    const { container } = render(<Harness initial={content} />);

    const cards = await waitFor(() => {
      const items = container.querySelectorAll<HTMLElement>(
        ".v3-form-group-card"
      );
      expect(items).toHaveLength(2);
      return items;
    });
    const first = within(cards[0]!);
    const second = within(cards[1]!);
    for (const card of [first, second]) {
      expect(card.queryByText("词形是否规则变化？")).toBeNull();
      expect(card.getAllByText("是否规则变化？").length).toBeGreaterThan(0);
      expect(card.getByText("英美拼写是否有区别？")).toBeVisible();
      expect(card.getByText("英美音标是否有区别？")).toBeVisible();
      expect(
        card.getByLabelText("英美拼写无区别").closest(".ui-radio-wrapper")
      ).toHaveClass("ui-radio-wrapper-checked");
    }
    // 英美规则按组生效：第 2 组切换不影响第 1 组。
    fireEvent.click(second.getByLabelText("英美拼写有区别"));
    expect(
      second.getByLabelText("英美拼写有区别").closest(".ui-radio-wrapper")
    ).toHaveClass("ui-radio-wrapper-checked");
    expect(
      first.getByLabelText("英美拼写无区别").closest(".ui-radio-wrapper")
    ).toHaveClass("ui-radio-wrapper-checked");
  });

  it("UD 规则独立回显拼写不区分、音标区分", async () => {
    const form = ukUsFormFixture({
      uk: { spelling: "center" },
      us: { spelling: "center" }
    });
    const { container } = render(
      <Harness
        initial={formsFixture({
          dialect_rules: {
            spelling_mode: "unified",
            phonetic_mode: "distinguish"
          },
          forms: [form]
        })}
      />
    );

    expect(
      (await screen.findByLabelText("英美拼写无区别")).closest(
        ".ui-radio-wrapper"
      )
    ).toHaveClass("ui-radio-wrapper-checked");
    expect(
      screen.getByLabelText("英美音标有区别").closest(".ui-radio-wrapper")
    ).toHaveClass("ui-radio-wrapper-checked");
    expect(screen.getByLabelText("英美音标无区别")).not.toBeDisabled();
    expect(screen.getByLabelText("原形英美通用拼写")).toHaveValue("center");
    expect(container.querySelector(".v3-dialect-separated-matrix")).toBeNull();
    expect(container.querySelector(".word-form-matrix-distinguish")).toBeNull();
    await changeVoiceText(screen.getByLabelText("原形英美通用拼写"), {
      target: { value: "centred" }
    });
    expect(screen.getByLabelText("原形英美通用拼写")).toHaveValue("centred");
    const updated = formById(canonicalValue(), form.id);
    if (updated.regional_variants.mode !== "uk_us") throw new Error("fixture");
    expect(
      primaryRegionalVariant(updated.regional_variants, "uk").spelling
    ).toBe("centred");
    expect(
      primaryRegionalVariant(updated.regional_variants, "us").spelling
    ).toBe("centred");
  });

  it("组级 UU 切换 DD 并逐条显式映射唯一词形", async () => {
    const base = commonFormFixture({
      id: uuidFromInt(781),
      variant_id: uuidFromInt(791),
      spelling: "far"
    });
    const comparative = commonFormFixture({
      id: uuidFromInt(782),
      form_type: "comparative",
      variant_id: uuidFromInt(792),
      spelling: "farther"
    });
    const generatedIds = Array.from({ length: 8 }, (_, index) =>
      uuidFromInt(801 + index)
    );
    render(
      <Harness
        initial={formsFixture({ forms: [base, comparative], pos: "adjective" })}
        idFactory={uuidSequence(...generatedIds)}
      />
    );

    expect(
      (await screen.findByLabelText("英美拼写无区别")).closest(
        ".ui-radio-wrapper"
      )
    ).toHaveClass("ui-radio-wrapper-checked");
    expect(
      screen.getByLabelText("英美音标无区别").closest(".ui-radio-wrapper")
    ).toHaveClass("ui-radio-wrapper-checked");
    expect(screen.queryByLabelText("原形切换为英式和美式")).toBeNull();
    expect(screen.queryByLabelText("比较级切换为英式和美式")).toBeNull();

    fireEvent.click(screen.getByLabelText("英美拼写有区别"));
    expect(screen.queryByRole("dialog")).toBeNull();

    await waitFor(() =>
      expect(
        screen.getByLabelText("英美拼写有区别").closest(".ui-radio-wrapper")
      ).toHaveClass("ui-radio-wrapper-checked")
    );
    expect(
      screen.getByLabelText("英美音标有区别").closest(".ui-radio-wrapper")
    ).toHaveClass("ui-radio-wrapper-checked");
    expect(screen.getByLabelText("英美音标无区别")).toBeDisabled();
    expect(screen.getAllByText("英式英语", { exact: true })[0]).toBeVisible();
    expect(screen.getAllByText("美式英语", { exact: true })[0]).toBeVisible();
    const converted = canonicalValue().pos[0]!.forms;
    expect(converted.map((form) => form.id)).toEqual([base.id, comparative.id]);
    expect(
      converted.every((form) => form.regional_variants.mode === "uk_us")
    ).toBe(true);
    expect(canonicalValue().pos[0]!.form_groups[0]!.dialect_rules).toEqual({
      spelling_mode: "distinguish",
      phonetic_mode: "distinguish"
    });
  });

  it("混合历史草稿显示待统一并可一键按规则归一化", async () => {
    const common = commonFormFixture({ id: uuidFromInt(811) });
    const regional = ukUsFormFixture({
      id: uuidFromInt(812),
      form_type: "comparative"
    });
    render(
      <Harness
        initial={formsFixture({
          forms: [common, regional],
          pos: "adjective"
        })}
      />
    );

    expect(await screen.findByText("本组的英美结构待统一")).toBeVisible();
    expect(
      screen.getByLabelText("英美拼写有区别").closest(".ui-radio-wrapper")
    ).toHaveClass("ui-radio-wrapper-checked");
    fireEvent.click(screen.getByLabelText("英美拼写无区别"));
    await waitFor(() =>
      expect(screen.queryByText("本组的英美结构待统一")).toBeNull()
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(
      canonicalValue().pos[0]!.forms.every(
        (item) => item.regional_variants.mode === "uk_us"
      )
    ).toBe(true);
    expect(canonicalValue().pos[0]!.form_groups[0]!.dialect_rules).toEqual({
      spelling_mode: "unified",
      phonetic_mode: "distinguish"
    });
  });

  it("英美拼写相同但规则元数据不一致时显示待统一", async () => {
    const regional = ukUsFormFixture({
      uk: { spelling: "purses'", is_regular: true },
      us: { spelling: "purses'", is_regular: false }
    });
    render(
      <Harness
        initial={formsFixture({
          forms: [regional],
          dialect_rules: {
            spelling_mode: "unified",
            phonetic_mode: "distinguish"
          }
        })}
      />
    );

    expect(await screen.findByText("本组的英美结构待统一")).toBeVisible();
  });

  it("英美拼写试听字段的缺省与显式默认值不一致时显示待统一", async () => {
    const speech = {
      content: { version: 2 as const, text: "purses'", annotations: [] },
      voice_profile: {
        voices: [{ voice_id: "sonia", enabled: true, rate_percent: 0 }]
      }
    };
    const regional = ukUsFormFixture({
      uk: { spelling: "purses'", spelling_speech: speech },
      us: {
        spelling: "purses'",
        spelling_speech: {
          ...speech,
          voice_profile: {
            voices: [
              {
                voice_id: "sonia",
                enabled: true,
                rate_percent: 0,
                pitch_semitones: 0
              }
            ]
          }
        }
      }
    });
    render(
      <Harness
        initial={formsFixture({
          forms: [regional],
          dialect_rules: {
            spelling_mode: "unified",
            phonetic_mode: "distinguish"
          }
        })}
      />
    );

    expect(await screen.findByText("本组的英美结构待统一")).toBeVisible();
  });

  it("I02 完整显示多 POS/多组/同类型多行，每个词形只在所属组出现", async () => {
    const content = multiPosFixture();
    const firstId = content.pos[0]!.forms[0]!.id;
    const secondId = content.pos[0]!.forms[1]!.id;
    const groupTwoId = content.pos[0]!.forms[2]!.id;
    const { container } = render(<Harness initial={content} />);

    await waitFor(() =>
      expect(container.querySelectorAll(".word-form-group-card")).toHaveLength(
        2
      )
    );
    for (const formId of [firstId, secondId, groupTwoId]) {
      expect(
        container.querySelectorAll(
          `.word-form-group-card [data-form-id="${formId}"] .v3-concrete-form-row`
        )
      ).toHaveLength(1);
    }
    expect(
      container.querySelectorAll(".word-form-group-card .v3-concrete-form-row")
    ).toHaveLength(3);
    expect(await screen.findByText("名词")).toBeInTheDocument();
    expect(screen.getByText("动词")).toBeInTheDocument();

    await changeVoiceText(screen.getByLabelText("原形 1英美通用拼写"), {
      target: { value: "first-edited" }
    });
    expect(screen.getByLabelText("原形 1英美通用拼写")).toHaveValue(
      "first-edited"
    );
    expect(screen.getByLabelText("原形英美通用拼写")).toHaveValue(
      "group-two-base"
    );
    expect(screen.getByLabelText("原形 2英美通用拼写")).toHaveValue(
      "second-base"
    );

    // 组 1 还剩另一个原形，删除走确认；只删这一个词形，组 2 不受影响。
    fireEvent.click(screen.getByLabelText("删除变化组 1 的词形 1"));
    fireEvent.click(screen.getByLabelText("删除词形及相关发音"));
    expect(canonicalValue().pos[0]!.forms.map((form) => form.id)).toEqual([
      secondId,
      groupTwoId
    ]);
    expect(canonicalValue().pos[0]!.form_groups[0]!.members).toEqual([
      { id: uuidFromInt(22), form_id: secondId }
    ]);
    expect(canonicalValue().pos[0]!.form_groups[1]).toEqual(
      content.pos[0]!.form_groups[1]
    );
    // 第 2 组起不再要求保留原形：组 2 的唯一原形现在也可以删。
    expect(screen.getByLabelText("删除变化组 2 的词形 1")).not.toBeDisabled();
  });

  it("I02 修改类型后按配置归位，保留 form UUID、输入节点与焦点", async () => {
    const content = multiPosFixture();
    const formId = content.pos[0]!.forms[0]!.id;
    const groupId = content.pos[0]!.form_groups[0]!.id;
    const { container } = render(<Harness initial={content} />);
    const target = screen.getByLabelText("原形 1英美通用拼写");
    const row = target.closest(`[data-form-id="${formId}"]`);

    const typeSelect = screen.getByLabelText("变化组 1 词形 1 类型");
    await waitFor(() => expect(typeSelect).toBeEnabled());
    typeSelect.focus();
    chooseOption("变化组 1 词形 1 类型", "复数");

    expect(document.activeElement).toBe(typeSelect);
    expect(screen.getByLabelText("变化组 1 词形 2 类型")).toBe(typeSelect);
    expect(screen.getByLabelText("复数英美通用拼写")).toBe(target);
    expect(target.closest(`[data-form-id="${formId}"]`)).toBe(row);
    const rows = container.querySelectorAll(
      `[data-group-id="${groupId}"] .v3-membership-row[data-form-id]`
    );
    expect([...rows].map((item) => item.getAttribute("data-form-id"))).toEqual([
      content.pos[0]!.forms[1]!.id,
      formId
    ]);
    expect(canonicalValue().pos[0]!.form_groups).toEqual(
      content.pos[0]!.form_groups
    );
  });

  it.each(["拼写", "音标"])(
    "短语成分未改动时，英美%s区分可切回通用并保留内容",
    (control) => {
      const form = commonFormFixture({ spelling: "hit the sack" });
      form.regional_variants.common.component_usages = [
        { state: "unresolved", id: uuidFromInt(710), literal: "hit" }
      ];
      render(<Harness initial={formsFixture({ forms: [form] })} />);

      fireEvent.click(screen.getByLabelText(`英美${control}有区别`));
      expect(formById(canonicalValue(), form.id).regional_variants.mode).toBe(
        "uk_us"
      );
      if (control === "拼写") {
        fireEvent.click(screen.getByLabelText("英美拼写无区别"));
        expect(
          screen.getByLabelText("英美拼写无区别").closest(".ui-radio-wrapper")
        ).toHaveClass("ui-radio-wrapper-checked");
        expect(canonicalValue().pos[0]!.form_groups[0]!.dialect_rules).toEqual({
          spelling_mode: "unified",
          phonetic_mode: "distinguish"
        });
      }
      fireEvent.click(screen.getByLabelText("英美音标无区别"));
      expect(
        formById(canonicalValue(), form.id).regional_variants
      ).toMatchObject({
        mode: "common",
        common: {
          spelling: "hit the sack",
          pronunciations: form.regional_variants.common.pronunciations.map(
            ({ id: _id, ...value }) => value
          ),
          component_usages: [{ state: "unresolved", literal: "hit" }]
        }
      });
      expect(screen.queryByText("暂不能合并英美配置")).toBeNull();
    }
  );

  it("#126 最后词性与最后词形不可删除，新增第二个词形后恢复删除", async () => {
    const form = commonFormFixture();
    const content = formsFixture({ forms: [form] });
    const rendered = render(<Harness initial={content} />);

    const lastFormDelete =
      await screen.findByLabelText("删除变化组 1 的词形 1");
    expect(lastFormDelete).toBeDisabled();
    await expectDisabledReason(lastFormDelete, "每个词性至少保留一个词形");
    expect(screen.queryByLabelText("删除名词")).toBeNull();
    fireEvent.click(screen.getByLabelText("管理第 1 组词形变化"));
    const lastGroupDelete = await screen.findByText("至少保留一个词形");
    expect(lastGroupDelete.closest("li")).toHaveClass(
      "ui-dropdown-menu-item-disabled"
    );
    expect(formById(canonicalValue(), form.id)).toBeDefined();

    const second = commonFormFixture({ id: uuidFromInt(450) });
    rendered.rerender(
      <Harness
        key="multiple-forms"
        initial={formsFixture({ forms: [form, second] })}
      />
    );
    fireEvent.click(await screen.findByLabelText("删除变化组 1 的词形 2"));
    expect(screen.getByText("确认删除此词形？")).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("删除词形及相关发音"));
    expect(canonicalValue().pos[0]!.forms).toEqual([form]);
  });

  it("#213/#215 最后使用组只显示产品文案，危险删除仍移除完整词形", async () => {
    const keeper = commonFormFixture();
    const removed = commonFormFixture({ id: uuidFromInt(451) });
    render(<Harness initial={formsFixture({ forms: [keeper, removed] })} />);

    fireEvent.click(await screen.findByLabelText("删除变化组 1 的词形 2"));

    const confirm = openDeleteConfirm();
    expect(confirm).toHaveTextContent("确认删除此词形？");
    expect(confirm).toHaveTextContent("这是最后一个标签，词形内容会一并删除。");
    expect(confirm).not.toHaveTextContent(/孤立词形|membership|使用位置/);
    const deleteButton = screen.getByLabelText("删除词形及相关发音");
    expect(deleteButton).toHaveTextContent("删除词形");
    expect(deleteButton.tagName).toBe("BUTTON");
    expect(deleteButton).not.toBeDisabled();

    fireEvent.click(deleteButton);

    const next = canonicalValue();
    expect(next.pos[0]!.forms).toEqual([keeper]);
    expect(JSON.stringify(next)).not.toContain(removed.id);
    expect(JSON.stringify(next)).not.toContain(
      removed.regional_variants.common.id
    );
    expect(JSON.stringify(next)).not.toContain(
      removed.regional_variants.common.pronunciations[0]!.id
    );
  });

  it("#216 关闭提示表示取消并完整保留 draft", async () => {
    const keeper = commonFormFixture();
    const retained = commonFormFixture({ id: uuidFromInt(459) });
    render(<Harness initial={formsFixture({ forms: [keeper, retained] })} />);
    const before = canonicalValue();

    fireEvent.click(await screen.findByLabelText("删除变化组 1 的词形 2"));
    const closeButton = screen.getByLabelText("取消删除词形并保留");
    expect(closeButton.tagName).toBe("BUTTON");
    expect(closeButton.tabIndex).toBe(0);

    fireEvent.click(closeButton);

    expect(openDeleteConfirm()).toBeNull();
    expect(canonicalValue()).toEqual(before);
  });

  it("I04 多发音使用 field.key，编辑、新增与删除保持 pronunciation UUID 和顺序", async () => {
    const pronunciations = [
      pronunciationFixture({
        id: uuidFromInt(501),
        style: "normal",
        actual_pron: "one"
      }),
      pronunciationFixture({
        id: uuidFromInt(502),
        style: "strong",
        actual_pron: "two"
      }),
      pronunciationFixture({
        id: uuidFromInt(503),
        style: "weak",
        actual_pron: "three"
      })
    ];
    const form = commonFormFixture({ pronunciations });
    const addedId = uuidFromInt(504);
    const { container } = render(
      <Harness
        initial={formsFixture({ forms: [form] })}
        idFactory={() => addedId}
      />
    );
    const rows = [
      ...container.querySelectorAll<HTMLElement>("[data-pronunciation-id]")
    ];
    expect(rows.map((row) => row.dataset.pronunciationId)).toEqual([
      pronunciations[0]!.id,
      pronunciations[1]!.id,
      pronunciations[2]!.id
    ]);
    expect(screen.getAllByLabelText(/拖动第 \d+ 条发音/)).toHaveLength(3);

    await changeVoiceText(screen.getByLabelText("第 2 条发音的实际发音"), {
      target: { value: "two-edited" }
    });
    fireEvent.click(screen.getByLabelText("在第 3 条后新增发音"));
    expect(screen.getByLabelText("第 4 条发音的实际发音")).toHaveValue("");
    fireEvent.click(screen.getByLabelText("删除第 3 条发音"));

    const variant = formById(canonicalValue(), form.id).regional_variants;
    if (variant.mode !== "common") throw new Error("expected common");
    expect(variant.common.pronunciations.map((item) => item.id)).toEqual([
      pronunciations[0]!.id,
      pronunciations[1]!.id,
      addedId
    ]);
    expect(variant.common.pronunciations[1]!.actual_pron).toBe("two-edited");
  });

  it("I08 draft 空态可编辑，字段错误就地展示且不重复显示警告横幅", () => {
    const { rerender } = render(
      <FeedbackApp>
        <V3FormsAndPronunciationStep
          value={{ pos: [] }}
          onChange={() => undefined}
        />
      </FeedbackApp>
    );
    expect(screen.getByText("草稿可暂时不添加词性")).toBeInTheDocument();
    expect(screen.queryByText(/已完成/)).toBeNull();

    const emptyIssues: V3DraftValidationIssue[] = [
      {
        schema_version: 3,
        step: "forms",
        node_id: "00000000-0000-0000-0000-000000000000",
        field: "pos",
        code: "pos_required",
        message: "完整词条至少需要一个词性",
        node_location: { node_role: "forms", ancestor_node_ids: [] }
      }
    ];
    rerender(
      <FeedbackApp>
        <V3FormsAndPronunciationStep
          value={{ pos: [] }}
          onChange={() => undefined}
          issues={emptyIssues}
        />
      </FeedbackApp>
    );
    expect(
      screen.queryByText(
        "已按最近一次校验结果标出对应字段；修改后重新完成本步或重新检查发布条件以更新状态。"
      )
    ).toBeNull();
    expect(screen.getByText("请至少添加一个词性")).toBeVisible();

    const incomplete = formsFixture({
      forms: [commonFormFixture({ spelling: "", pronunciations: [] })]
    });
    const pos = incomplete.pos[0]!;
    const form = pos.forms[0]!;
    if (form.regional_variants.mode !== "common") throw new Error("fixture");
    const variant = form.regional_variants.common;
    const nodeLocation = {
      node_role: "forms.form_variant",
      ancestor_node_ids: [pos.pos_id, form.id],
      pos_id: pos.pos_id,
      form_id: form.id,
      form_type: form.form_type,
      variant_id: variant.id,
      dialect: variant.dialect
    };
    const issues: V3DraftValidationIssue[] = [
      {
        schema_version: 3,
        step: "forms",
        node_id: variant.id,
        field: "spelling",
        code: "variant_spelling_required",
        message: "完整词形需要拼写",
        node_location: nodeLocation
      },
      {
        schema_version: 3,
        step: "forms",
        node_id: variant.id,
        field: "pronunciations",
        code: "pronunciation_required",
        message: "完整词形至少需要一条发音",
        node_location: nodeLocation
      }
    ];
    rerender(
      <FeedbackApp>
        <V3FormsAndPronunciationStep
          value={incomplete}
          onChange={() => undefined}
          issues={issues}
        />
      </FeedbackApp>
    );

    expect(screen.queryByText("词形与发音尚未完成")).toBeNull();
    expect(screen.getByLabelText("原形英美通用拼写")).toHaveAttribute(
      "aria-invalid",
      "true"
    );
  });

  it("I08 跨非当前 POS 的深层 issue 可逐层定位并 focus 精确 pronunciation 字段", () => {
    const content = multiPosFixture();
    const pos = content.pos[1]!;
    const group = pos.form_groups[0]!;
    const membership = group.members[0]!;
    const form = pos.forms[0]!;
    if (form.regional_variants.mode !== "common") throw new Error("fixture");
    const variant = form.regional_variants.common;
    const pronunciation = variant.pronunciations[0]!;
    const issue: V3DraftValidationIssue = {
      schema_version: 3,
      step: "forms",
      node_id: pronunciation.id,
      field: "actual_pron",
      code: "pronunciation_required",
      message: "实际发音待补充",
      node_location: {
        node_role: "forms.pronunciation",
        ancestor_node_ids: [
          pos.pos_id,
          group.id,
          membership.id,
          form.id,
          variant.id
        ],
        pos_id: pos.pos_id,
        form_group_id: group.id,
        membership_id: membership.id,
        form_id: form.id,
        variant_id: variant.id,
        dialect: "common",
        pronunciation_id: pronunciation.id
      }
    };
    const { container } = render(
      <DeepIssueHarness content={content} issue={issue} />
    );

    expect(screen.getByTestId("active-pos-id")).toHaveTextContent(
      content.pos[0]!.pos_id
    );
    fireEvent.click(screen.getByText("动词"));
    expect(screen.getByTestId("active-pos-id")).toHaveTextContent(pos.pos_id);
    fireEvent.click(screen.getByText("名词"));
    expect(screen.getByTestId("active-pos-id")).toHaveTextContent(
      content.pos[0]!.pos_id
    );
    fireEvent.click(screen.getByText("定位深层 issue"));
    expect(screen.getByTestId("active-pos-id")).toHaveTextContent(pos.pos_id);
    for (const nodeId of [
      pos.pos_id,
      group.id,
      membership.id,
      form.id,
      variant.id,
      pronunciation.id
    ]) {
      expect(
        container.querySelector(`[data-v3-node-id="${nodeId}"]`)
      ).not.toBeNull();
    }
    const field = container.querySelector<HTMLElement>(
      `[data-v3-node-id="${pronunciation.id}"][data-v3-field="actual_pron"]`
    );
    expect(field).not.toBeNull();
    field!.focus();
    expect(document.activeElement).toBe(field);
  });

  it("空变化组只显示组头，添加首个词形后在原位展开表格", async () => {
    const content = formsFixture({ forms: [] });
    const idFactory = uuidSequence(
      uuidFromInt(971),
      uuidFromInt(972),
      uuidFromInt(973),
      uuidFromInt(974)
    );

    function GroupHarness() {
      const [value, setValue] = useState(content);
      const pos = value.pos[0]!;
      return (
        <FeedbackApp>
          <PronunciationPreviewProvider>
            <V3FormGroupCard
              content={value}
              group={pos.form_groups[0]!}
              groupIndex={0}
              pos={pos}
              posCatalog={partOfSpeechCatalogFixture.items.find(
                (item) => item.code === pos.pos
              )}
              issues={[]}
              membershipCounts={new Map()}
              sharedCounts={new Map()}
              idFactory={idFactory}
              onChange={setValue}
              onEditContent={() => undefined}
            />
          </PronunciationPreviewProvider>
        </FeedbackApp>
      );
    }

    render(<GroupHarness />);

    expect(screen.getByText(/0 个词形/u)).toBeVisible();
    expect(screen.queryByRole("columnheader", { name: "词形名称" })).toBeNull();
    expect(screen.queryByRole("button", { name: /收起|展开/u })).toBeNull();
    const addButton = screen.getByRole("button", { name: "为第 1 组增加词形" });
    expect(addButton.closest(".ui-card-head")).not.toBeNull();
    fireEvent.click(screen.getByLabelText("管理第 1 组词形变化"));
    const columnSettings = await screen.findByRole("menuitem", {
      name: /列设置/u
    });
    expect(columnSettings).toBeVisible();
    fireEvent.keyDown(columnSettings, { key: "Escape" });

    await addFormType(1, "原形");

    expect(
      screen.getByRole("columnheader", { name: "词形名称" })
    ).toBeVisible();
    expect(screen.getByText("原形")).toBeVisible();
    expect(screen.queryByText(/0 个词形/u)).toBeNull();
    expect(
      screen.getByRole("button", { name: "收起第 1 组词形变化" })
    ).toBeVisible();
    expect(screen.getByRole("button", { name: "为第 1 组增加词形" })).toBe(
      addButton
    );
    expect(addButton).toHaveFocus();
  });

  it.each(["unified", "distinguish"] as const)(
    "合法空组通过顶部增加原形，保留组 ID、范围和 %s 规则且不补模板",
    async (mode) => {
      const content = formsFixture();
      const emptyGroup: WordFormGroupV3 = {
        ...generalGroup(uuidFromInt(970), []),
        is_regular: false,
        scope: "dedicated",
        dialect_rules: { spelling_mode: mode, phonetic_mode: mode }
      };
      content.pos[0]!.form_groups.push(emptyGroup);
      const onChange = vi.fn();
      render(
        <V3FormGroupCard
          content={content}
          group={emptyGroup}
          groupIndex={1}
          pos={content.pos[0]!}
          posCatalog={partOfSpeechCatalogFixture.items.find(
            (item) => item.code === "noun"
          )}
          issues={[]}
          membershipCounts={new Map()}
          idFactory={uuidSequence(
            ...Array.from({ length: 6 }, (_, index) => uuidFromInt(980 + index))
          )}
          onChange={onChange}
        />
      );
      expect(onChange).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: "添加原形" })).toBeNull();
      await addFormType(2, "原形");
      expect(onChange).toHaveBeenCalledTimes(1);
      const next: DraftFormsStepContentV3 = onChange.mock.calls[0]![0];
      const pos = next.pos[0]!;
      expect(pos.forms).toHaveLength(2);
      expect(pos.forms[0]).toEqual(content.pos[0]!.forms[0]);
      expect(pos.form_groups[0]).toEqual(content.pos[0]!.form_groups[0]);
      const added = pos.forms[1]!;
      expect(added.form_type).toBe("base");
      expect(added.regional_variants.mode).toBe(
        mode === "unified" ? "common" : "uk_us"
      );
      expect(pos.form_groups[1]).toEqual({
        ...emptyGroup,
        members: [{ id: expect.any(String), form_id: added.id }]
      });
      expect(emptyGroup.members).toEqual([]);
    }
  );

  it("覆盖默认受控参数、无变化组与空组/缺失 form 的草稿分支", () => {
    const onChange = vi.fn();
    const emptyGroups = formsFixture({ groups: [] });
    const { rerender } = render(
      <FeedbackApp>
        <V3FormsAndPronunciationStep onChange={onChange} value={emptyGroups} />
      </FeedbackApp>
    );

    expect(screen.getByText("草稿可暂时不添加变化组")).toBeInTheDocument();
    fireEvent.click(screen.getByText("名词"));
    expect(onChange).not.toHaveBeenCalled();

    const missingFormId = uuidFromInt(980);
    const pos = {
      ...emptyGroups.pos[0]!,
      forms: [],
      form_groups: [
        {
          id: uuidFromInt(981),
          is_regular: false,
          scope: "general" as const,
          dialect_rules: {
            spelling_mode: "unified" as const,
            phonetic_mode: "unified" as const
          },
          members: []
        },
        {
          id: uuidFromInt(982),
          is_regular: false,
          scope: "general" as const,
          dialect_rules: {
            spelling_mode: "unified" as const,
            phonetic_mode: "unified" as const
          },
          members: [{ id: uuidFromInt(983), form_id: missingFormId }]
        }
      ]
    };
    const content = { pos: [pos] };
    rerender(
      <FeedbackApp>
        <V3PosTab
          content={content}
          idFactory={() => uuidFromInt(984)}
          issues={[]}
          onChange={onChange}
          pos={pos}
        />
      </FeedbackApp>
    );

    expect(screen.getByText("草稿可暂时保留空变化组")).toBeInTheDocument();
    expect(
      screen.getByText("该变化组关联的词形已不存在，请刷新页面后重试。")
    ).toBeInTheDocument();
    expect(screen.getByLabelText("新增名词变化组")).toHaveTextContent(
      "增加一组词性变化"
    );
    expect(screen.queryByLabelText(/noun/)).toBeNull();
    expect(screen.queryByText("规则组")).toBeNull();

    const catalogWithoutDerived = {
      ...partOfSpeechCatalogFixture.items[0]!,
      allowed_form_types: []
    };
    rerender(
      <FeedbackApp>
        <V3PosTab
          content={emptyGroups}
          idFactory={() => uuidFromInt(985)}
          issues={[]}
          onChange={onChange}
          pos={emptyGroups.pos[0]!}
          posCatalog={catalogWithoutDerived}
        />
      </FeedbackApp>
    );
    expect(screen.queryByText("草稿可暂时不添加变化组")).toBeNull();
    expect(screen.queryByLabelText(/新增.*变化组/u)).toBeNull();
  });

  it("目录没有派生词形时，只有原形的组照样显示且能录发音", () => {
    const content = formsFixture({ pos: "adverb" });
    const adverbCatalog = partOfSpeechCatalogFixture.items.find(
      (item) => item.code === "adverb"
    )!;
    expect(adverbCatalog.allowed_form_types).toEqual([]);

    render(
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3PosTab
            content={content}
            idFactory={() => uuidFromInt(978)}
            issues={[]}
            onChange={() => undefined}
            pos={content.pos[0]!}
            posCatalog={adverbCatalog}
          />
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );

    // 副词、代词这类词性只有一个原形组，藏起来就没地方录拼写与发音。
    expect(screen.getByText("第 1 组 词形变化")).toBeVisible();
    expect(screen.getByLabelText("原形英美通用拼写")).toBeVisible();
    screen.getAllByLabelText(/第 1 条发音的实际发音/u);
    // 没有派生词形可铺：组内只有一行，类型下拉锁死，也不给新增变化组。
    expect(screen.getAllByLabelText(/^变化组 1 词形 \d+ 类型$/u)).toHaveLength(
      1
    );
    expect(screen.getByLabelText("变化组 1 词形 1 类型")).toBeDisabled();
    expect(screen.queryByLabelText(/新增.*变化组/u)).toBeNull();
  });

  it("目录没有额外词形时仍保留并显示历史词形变化组", () => {
    const derived = commonFormFixture({
      id: uuidFromInt(975),
      form_type: "plural",
      spelling: "centres"
    });
    const content = formsFixture({ forms: [derived] });
    const nounCatalog = partOfSpeechCatalogFixture.items.find(
      (item) => item.code === "noun"
    )!;

    render(
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3PosTab
            content={content}
            idFactory={() => uuidFromInt(976)}
            issues={[]}
            onChange={() => undefined}
            pos={content.pos[0]!}
            posCatalog={{
              ...nounCatalog,
              allowed_form_types: [],
              default_form_types: []
            }}
          />
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );

    expect(screen.getByText("第 1 组 词形变化")).toBeVisible();
    expect(screen.queryByText("当前词性无需其他词形变化")).toBeNull();
    expect(screen.getByLabelText("复数英美通用拼写")).toHaveValue("centres");
    expect(document.body.textContent).not.toMatch(/基本词性|派生词形|派生词性/);
  });

  it("按目录 sort_order 展示，保持同类型及未知类型顺序且首次加载不写回", async () => {
    const catalog = structuredClone(partOfSpeechCatalogFixture);
    const verb = catalog.items.find((item) => item.code === "verb")!;
    verb.allowed_form_types = [
      "present_participle",
      "third_person_singular",
      "past_participle",
      "past_tense"
    ];
    const order = [
      "past_tense",
      "base",
      "present_participle",
      "third_person_singular",
      "past_participle"
    ];
    for (const item of catalog.form_types ?? []) {
      item.sort_order = order.indexOf(item.code) * 10;
    }
    catalog.form_types?.reverse();
    catalogState.data = catalog;
    const forms = [
      "present_participle",
      "historical_one",
      "past_tense",
      "base",
      "present_participle",
      "historical_two"
    ].map((form_type, index) =>
      commonFormFixture({
        id: uuidFromInt(601 + index),
        variant_id: uuidFromInt(611 + index),
        form_type,
        spelling: `form-${index}`,
        pronunciations: []
      })
    );
    const content = formsFixture({ forms, pos: "verb" });
    const original = structuredClone(content);
    const onChange = vi.fn();
    const { container } = render(
      <FeedbackApp>
        <V3FormsAndPronunciationStep value={content} onChange={onChange} />
      </FeedbackApp>
    );
    await waitFor(() =>
      expect(screen.getByLabelText("为第 1 组增加词形")).toBeEnabled()
    );
    expect(
      [...container.querySelectorAll(".v3-membership-row[data-form-id]")].map(
        (row) => row.getAttribute("data-form-id")
      )
    ).toEqual([2, 3, 0, 4, 1, 5].map((index) => forms[index]!.id));
    fireEvent.click(screen.getByLabelText("为第 1 组增加词形"));
    expect(
      screen.getAllByRole("menuitem").map((item) => item.textContent)
    ).toEqual(["过去式", "原形", "现在分词", "第三人称单数", "过去分词"]);
    expect(onChange).not.toHaveBeenCalled();
    expect(content).toEqual(original);
  });

  it("缺词形目录时按 allowed_form_types 排序，词性目录也缺失时保留原顺序并禁新增", () => {
    const forms = [
      commonFormFixture({
        id: uuidFromInt(601),
        form_type: "plural",
        pronunciations: []
      }),
      commonFormFixture({ id: uuidFromInt(602), pronunciations: [] })
    ];
    const content = formsFixture({ forms });
    const onChange = vi.fn();
    const card = (withCatalog: boolean) => (
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3FormGroupCard
            content={content}
            group={content.pos[0]!.form_groups[0]!}
            groupIndex={0}
            idFactory={() => uuidFromInt(699)}
            issues={[]}
            membershipCounts={new Map()}
            onChange={onChange}
            pos={content.pos[0]!}
            posCatalog={
              withCatalog
                ? partOfSpeechCatalogFixture.items.find(
                    (item) => item.code === "noun"
                  )
                : undefined
            }
          />
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );
    const { container, rerender } = render(card(true));
    const rowIds = () =>
      [...container.querySelectorAll(".v3-membership-row[data-form-id]")].map(
        (row) => row.getAttribute("data-form-id")
      );
    expect(rowIds()).toEqual([forms[1]!.id, forms[0]!.id]);
    expect(screen.getByLabelText("为第 1 组增加词形")).toBeEnabled();
    rerender(card(false));
    expect(rowIds()).toEqual(forms.map((form) => form.id));
    expect(screen.getByLabelText("为第 1 组增加词形")).toBeDisabled();
    expect(screen.queryByText(/共享于/)).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("覆盖 membership stale、词形缺失与取消删除", () => {
    const form = commonFormFixture({ id: uuidFromInt(701) });
    const keeper = commonFormFixture({ id: uuidFromInt(703) });
    const displayed = formsFixture({
      forms: [form, keeper],
      groups: [
        {
          id: uuidFromInt(704),
          is_regular: true,
          members: [
            { id: uuidFromInt(705), form_id: form.id },
            // 组里留个备用原形，这条用例走的是普通的「仅在当前组使用」提示。
            { id: uuidFromInt(706), form_id: keeper.id }
          ]
        }
      ]
    });
    const displayedGroup = displayed.pos[0]!.form_groups[0]!;
    const stale = formsFixture({ forms: [form, keeper], groups: [] });
    const onChange = vi.fn();
    const { rerender } = render(
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3FormGroupCard
            content={stale}
            group={displayedGroup}
            groupIndex={0}
            idFactory={() => uuidFromInt(702)}
            issues={[]}
            membershipCounts={new Map([[form.id, 1]])}
            onChange={onChange}
            pos={stale.pos[0]!}
          />
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );

    // 一形一组后点删除只弹确认，陈旧内容也不会提前改动草稿。
    fireEvent.click(screen.getByLabelText("删除变化组 1 的词形 1"));
    expect(onChange).not.toHaveBeenCalled();
    expect(openDeleteConfirm()).toHaveTextContent("确认删除此词形？");

    rerender(
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3FormGroupCard
            content={displayed}
            group={displayedGroup}
            groupIndex={0}
            idFactory={() => uuidFromInt(702)}
            issues={[]}
            membershipCounts={new Map([[form.id, 1]])}
            onChange={onChange}
            pos={displayed.pos[0]!}
          />
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );
    // 内容刷新后确认框仍开着，取消不改动草稿。
    expect(openDeleteConfirm()).not.toBeNull();
    fireEvent.click(screen.getByLabelText("取消删除词形并保留"));
    expect(openDeleteConfirm()).toBeNull();
    expect(onChange).not.toHaveBeenCalled();

    const missingForm = formsFixture({ forms: [], groups: [] });
    rerender(
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3FormGroupCard
            content={missingForm}
            group={displayedGroup}
            groupIndex={0}
            idFactory={() => uuidFromInt(702)}
            issues={[]}
            membershipCounts={new Map()}
            onChange={onChange}
            pos={missingForm.pos[0]!}
          />
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );
    // 引用的词形已不在草稿里：整行换成错误提示，删除入口随之消失。
    expect(
      screen.getAllByText("该变化组关联的词形已不存在，请刷新页面后重试。")
    ).toHaveLength(2);
    expect(screen.queryByLabelText("删除变化组 1 的词形 1")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("覆盖 UK/US 双区域与字段 issue", async () => {
    const form = ukUsFormFixture({ id: uuidFromInt(801) });
    const content = formsFixture({ forms: [form] });
    const ukIssue: V3DraftValidationIssue = {
      schema_version: 3,
      step: "forms",
      node_id: primaryRegionalVariant(form.regional_variants, "uk").id,
      field: "spelling",
      code: "variant_spelling_required",
      message: "UK 拼写待补充",
      node_location: {
        node_role: "forms.variant",
        ancestor_node_ids: [content.pos[0]!.pos_id, form.id],
        pos_id: content.pos[0]!.pos_id,
        form_id: form.id,
        variant_id: primaryRegionalVariant(form.regional_variants, "uk").id,
        dialect: "uk"
      }
    };
    const onChange = vi.fn();
    render(
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3ConcreteFormRow
            content={content}
            dialectRules={{
              spelling_mode: "distinguish",
              phonetic_mode: "distinguish"
            }}
            form={form}
            idFactory={() => uuidFromInt(899)}
            issues={[ukIssue]}
            membershipCount={0}
            onChange={onChange}
          />
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );

    expect(screen.getByLabelText("词形英式拼写")).toHaveAttribute(
      "aria-invalid",
      "true"
    );
    expect(screen.getByLabelText("词形美式拼写")).toHaveAttribute(
      "aria-invalid",
      "false"
    );
    await changeVoiceText(screen.getByLabelText("词形美式拼写"), {
      target: { value: "centered" }
    });
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("覆盖 UK 发音缺省 style、字段编辑、增删与 issue", async () => {
    const first = pronunciationFixture({
      id: uuidFromInt(901),
      dict_phonetic: "first-dict",
      actual_pron: "first-actual",
      style: undefined
    });
    const second = pronunciationFixture({
      id: uuidFromInt(902),
      style: "strong"
    });
    const form = ukUsFormFixture({
      id: uuidFromInt(903),
      uk: { pronunciations: [first, second] }
    });
    const content = formsFixture({ forms: [form] });
    const issue: V3DraftValidationIssue = {
      schema_version: 3,
      step: "forms",
      node_id: first.id,
      field: "actual_pron",
      code: "pronunciation_required",
      message: "实际发音待补充",
      node_location: {
        node_role: "forms.pronunciation",
        ancestor_node_ids: [
          content.pos[0]!.pos_id,
          form.id,
          primaryRegionalVariant(form.regional_variants, "uk").id
        ],
        pos_id: content.pos[0]!.pos_id,
        form_id: form.id,
        variant_id: primaryRegionalVariant(form.regional_variants, "uk").id,
        dialect: "uk",
        pronunciation_id: first.id
      }
    };
    const onChange = vi.fn();
    const addedId = uuidFromInt(904);
    render(
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3PronunciationList
            content={content}
            idFactory={() => addedId}
            issues={[issue]}
            onChange={onChange}
            variant={primaryRegionalVariant(form.regional_variants, "uk")}
          />
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );

    expect(screen.getAllByLabelText(/拖动第 \d+ 条发音/)).toHaveLength(2);
    expect(onChange).not.toHaveBeenCalled();
    expect(screen.getByLabelText("第 1 条发音的实际发音")).toHaveAttribute(
      "aria-invalid",
      "true"
    );
    expect(screen.getByLabelText("第 1 条发音的字典音标")).toHaveAttribute(
      "aria-invalid",
      "false"
    );
    expect(screen.getByLabelText("第 1 条发音的读法")).toHaveValue("");
    expect(screen.queryByLabelText("新增发音")).toBeNull();
    expect(screen.getAllByLabelText(/在第 \d+ 条后新增发音/)).toHaveLength(2);

    await changeVoiceText(screen.getByLabelText("第 2 条发音的字典音标"), {
      target: { value: "edited-dict" }
    });
    await changeVoiceText(screen.getByLabelText("第 2 条发音的实际发音"), {
      target: { value: "edited-actual" }
    });
    fireEvent.mouseDown(screen.getByLabelText("第 2 条发音的读法"));
    fireEvent.click(screen.getAllByText("弱读").at(-1)!);
    fireEvent.click(screen.getByLabelText("在第 2 条后新增发音"));
    fireEvent.click(screen.getByLabelText("删除第 2 条发音"));

    expect(onChange).toHaveBeenCalledTimes(5);
    const added = onChange.mock.calls[3]![0] as DraftFormsStepContentV3;
    const addedForm = added.pos[0]!.forms[0]!;
    if (addedForm.regional_variants.mode !== "uk_us")
      throw new Error("fixture");
    expect(
      primaryRegionalVariant(
        addedForm.regional_variants,
        "uk"
      ).pronunciations.at(-1)
    ).toEqual({
      id: addedId,
      dict_phonetic: "",
      actual_pron: "",
      style: "citation"
    });
    const removed = onChange.mock.calls[4]![0] as DraftFormsStepContentV3;
    const removedForm = removed.pos[0]!.forms[0]!;
    if (removedForm.regional_variants.mode !== "uk_us")
      throw new Error("fixture");
    expect(
      primaryRegionalVariant(
        removedForm.regional_variants,
        "uk"
      ).pronunciations.some((item) => item.id === second.id)
    ).toBe(false);
  });

  it("把发布检查的读法与字典音标问题映射为各自短帮助文案", () => {
    const pronunciation = pronunciationFixture({
      id: uuidFromInt(905),
      dict_phonetic: "",
      style: undefined
    });
    const form = commonFormFixture({ pronunciations: [pronunciation] });
    const content = formsFixture({ forms: [form] });
    if (form.regional_variants.mode !== "common") throw new Error("fixture");
    const issues: V3DraftValidationIssue[] = [
      {
        schema_version: 3,
        step: "forms",
        node_id: pronunciation.id,
        field: "style",
        code: "pronunciation_required",
        message: "pronunciation is incomplete",
        node_location: {
          node_role: "pronunciation",
          ancestor_node_ids: [content.pos[0]!.pos_id, form.id],
          pos_id: content.pos[0]!.pos_id,
          form_id: form.id,
          variant_id: form.regional_variants.common.id,
          pronunciation_id: pronunciation.id
        }
      },
      {
        schema_version: 3,
        step: "forms",
        node_id: pronunciation.id,
        field: "dict_phonetic",
        code: "pronunciation_required",
        message: "pronunciation is incomplete",
        node_location: {
          node_role: "pronunciation",
          ancestor_node_ids: [content.pos[0]!.pos_id, form.id],
          pos_id: content.pos[0]!.pos_id,
          form_id: form.id,
          variant_id: form.regional_variants.common.id,
          pronunciation_id: pronunciation.id
        }
      }
    ];

    render(
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3PronunciationList
            content={content}
            idFactory={() => uuidFromInt(906)}
            issues={issues}
            onChange={() => undefined}
            variant={form.regional_variants.common}
          />
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );

    expect(
      screen.getByLabelText("第 1 条发音的读法").closest(".ui-select")
    ).toHaveClass("ui-select-status-error");
    expect(screen.getByText("请选择读法")).toBeVisible();
    expect(screen.getByLabelText("第 1 条发音的字典音标")).toHaveClass(
      "ui-input-status-error"
    );
    expect(screen.getByText("请填写字典音标")).toBeVisible();
  });

  it("#109 多发音显示拖动手柄并按拖放结果更新 wire 顺序", () => {
    const first = pronunciationFixture({
      id: uuidFromInt(921),
      dict_phonetic: "first-dict",
      actual_pron: "first-actual"
    });
    const second = pronunciationFixture({
      id: uuidFromInt(922),
      dict_phonetic: "second-dict",
      actual_pron: "second-actual"
    });
    const form = ukUsFormFixture({
      id: uuidFromInt(923),
      uk: { pronunciations: [first, second] }
    });
    const content = formsFixture({ forms: [form] });
    const onChange = vi.fn();
    const { container } = render(
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3PronunciationList
            content={content}
            idFactory={() => uuidFromInt(924)}
            issues={[]}
            onChange={onChange}
            variant={primaryRegionalVariant(form.regional_variants, "uk")}
          />
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );
    const handles = screen.getAllByLabelText(/拖动第 \d+ 条发音/);
    expect(handles).toHaveLength(2);
    expect(handles[0]!.querySelector(".lucide-grip-vertical")).not.toBeNull();
    expect(handles.every((handle) => !handle.hasAttribute("disabled"))).toBe(
      true
    );
    expect(
      [
        ...container.querySelectorAll<HTMLElement>("[data-pronunciation-id]")
      ].map((row) => row.dataset.pronunciationId)
    ).toEqual([first.id, second.id]);

    const store = new Map<string, string>();
    const dataTransfer = {
      effectAllowed: "none",
      dropEffect: "none",
      types: ["application/x-tsz-pronunciation"],
      setData: (type: string, data: string) => store.set(type, data),
      getData: (type: string) => store.get(type) ?? "",
      setDragImage: vi.fn()
    };
    const target = handles[1]!.closest(".word-pronunciation-editor")!;
    fireEvent.dragStart(handles[0]!, { dataTransfer });
    expect(dataTransfer.setDragImage).toHaveBeenCalled();
    fireEvent.dragOver(target, { dataTransfer });
    expect(target).toHaveClass("is-drag-over-after");
    fireEvent.dragLeave(target, { dataTransfer });
    expect(target).not.toHaveClass("is-drag-over-after");
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    fireEvent.dragEnd(handles[0]!, { dataTransfer });

    const reordered = onChange.mock.calls.at(-1)![0] as DraftFormsStepContentV3;
    const reorderedForm = reordered.pos[0]!.forms[0]!;
    if (reorderedForm.regional_variants.mode !== "uk_us") {
      throw new Error("fixture");
    }
    expect(
      primaryRegionalVariant(
        reorderedForm.regional_variants,
        "uk"
      ).pronunciations.map((item) => item.id)
    ).toEqual([second.id, first.id]);

    const callsAfterDrag = onChange.mock.calls.length;
    const keyboardHandles = screen.getAllByLabelText(/拖动第 \d+ 条发音/);
    fireEvent.keyDown(keyboardHandles[0]!, {
      key: "ArrowDown",
      code: "ArrowDown"
    });
    fireEvent.keyDown(keyboardHandles[1]!, {
      key: "ArrowUp",
      code: "ArrowUp"
    });
    expect(onChange.mock.calls.length).toBeGreaterThan(callsAfterDrag);
    fireEvent.keyDown(keyboardHandles[0]!, { key: "ArrowUp", code: "ArrowUp" });
    fireEvent.keyDown(keyboardHandles[1]!, {
      key: "ArrowDown",
      code: "ArrowDown"
    });
    expect(onChange.mock.calls.length).toBeGreaterThan(callsAfterDrag);
    const callsAfterKeyboard = onChange.mock.calls.length;

    const firstRow = keyboardHandles[0]!.closest(".word-pronunciation-editor")!;
    const secondRow = keyboardHandles[1]!.closest(
      ".word-pronunciation-editor"
    )!;
    fireEvent.dragStart(keyboardHandles[1]!, { dataTransfer });
    fireEvent.dragOver(firstRow, { dataTransfer });
    expect(firstRow).toHaveClass("is-drag-over-before");
    fireEvent.dragLeave(firstRow, { dataTransfer });
    fireEvent.dragEnd(keyboardHandles[1]!, { dataTransfer });
    expect(secondRow).not.toHaveClass("is-dragging");
    fireEvent.dragOver(firstRow, {
      dataTransfer: { ...dataTransfer, types: ["text/plain"] }
    });
    expect(firstRow).not.toHaveClass("is-drag-over");
    fireEvent.drop(firstRow, {
      dataTransfer: { ...dataTransfer, getData: () => "not-json" }
    });
    fireEvent.drop(firstRow, {
      dataTransfer: { ...dataTransfer, getData: () => "" }
    });
    fireEvent.drop(firstRow, {
      dataTransfer: {
        ...dataTransfer,
        getData: () => JSON.stringify({ scope: "other", index: 1 })
      }
    });
    fireEvent.drop(firstRow, {
      dataTransfer: {
        ...dataTransfer,
        getData: () =>
          JSON.stringify({
            scope: primaryRegionalVariant(form.regional_variants, "uk").id,
            index: -1
          })
      }
    });
    expect(onChange.mock.calls.length).toBe(callsAfterKeyboard);
  });

  it("覆盖 canonical rerender 时发音列表瞬态缺失与空态", () => {
    const pronunciation = pronunciationFixture({ id: uuidFromInt(951) });
    const form = commonFormFixture({ pronunciations: [pronunciation] });
    const content = formsFixture({ forms: [form] });
    const onChange = vi.fn();
    const { rerender } = render(
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3PronunciationList
            content={content}
            idFactory={() => uuidFromInt(952)}
            issues={[]}
            onChange={onChange}
            variant={form.regional_variants.common}
          />
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );
    expect(screen.getByLabelText("第 1 条发音的实际发音")).toBeInTheDocument();

    const emptyForm = commonFormFixture({
      id: form.id,
      variant_id: form.regional_variants.common.id,
      pronunciations: []
    });
    const emptyContent = formsFixture({ forms: [emptyForm] });
    rerender(
      <FeedbackApp>
        <PronunciationPreviewProvider>
          <V3PronunciationList
            content={emptyContent}
            idFactory={() => uuidFromInt(952)}
            issues={[]}
            onChange={onChange}
            variant={emptyForm.regional_variants.common}
          />
        </PronunciationPreviewProvider>
      </FeedbackApp>
    );

    expect(screen.getByText("暂无发音")).toBeInTheDocument();
    expect(screen.queryByLabelText("第 1 条发音的实际发音")).toBeNull();
    expect(screen.getByLabelText("新增发音")).toBeVisible();
    fireEvent.click(screen.getByLabelText("新增发音"));
    const next = onChange.mock.calls.at(-1)![0] as DraftFormsStepContentV3;
    const nextForm = next.pos[0]!.forms[0]!;
    if (nextForm.regional_variants.mode !== "common") {
      throw new Error("fixture");
    }
    expect(nextForm.regional_variants.common.pronunciations).toEqual([
      {
        id: uuidFromInt(952),
        dict_phonetic: "",
        actual_pron: "",
        style: "citation"
      }
    ]);
  });

  it("#128 受控向导中连续编辑英美音标不会被 Form.List 回写旧值", async () => {
    const form = ukUsFormFixture({
      uk: {
        pronunciations: [
          pronunciationFixture({
            id: uuidFromInt(960),
            dict_phonetic: ""
          })
        ]
      },
      us: {
        pronunciations: [
          pronunciationFixture({
            id: uuidFromInt(961),
            dict_phonetic: ""
          })
        ]
      }
    });
    render(<Harness initial={formsFixture({ forms: [form] })} />);
    const inputs = screen.getAllByLabelText("第 1 条发音的字典音标");

    await changeVoiceText(inputs[0]!, { target: { value: "sent-uk" } });
    expect(inputs[0]).toHaveValue("sent-uk");
    await changeVoiceText(inputs[1]!, { target: { value: "sent-us" } });
    expect(inputs[0]).toHaveValue("sent-uk");
    expect(inputs[1]).toHaveValue("sent-us");

    const updated = canonicalValue().pos[0]!.forms[0]!;
    if (updated.regional_variants.mode !== "uk_us") throw new Error("fixture");
    expect(
      primaryRegionalVariant(updated.regional_variants, "uk").pronunciations[0]!
        .dict_phonetic
    ).toBe("sent-uk");
    expect(
      primaryRegionalVariant(updated.regional_variants, "us").pronunciations[0]!
        .dict_phonetic
    ).toBe("sent-us");
    expect(
      primaryRegionalVariant(updated.regional_variants, "uk").pronunciations[0]!
        .dict_phonetic_rich
    ).toBeUndefined();
    expect(
      primaryRegionalVariant(updated.regional_variants, "us").pronunciations[0]!
        .dict_phonetic_rich
    ).toBeUndefined();
  });

  it("P1-1 从空 skeleton 经 catalog UI 构建多 POS/组/重复 base", async () => {
    const ids = Array.from({ length: 120 }, (_, index) =>
      uuidFromInt(1_000 + index)
    );
    render(<Harness initial={{ pos: [] }} idFactory={uuidSequence(...ids)} />);

    await waitFor(() =>
      expect(screen.getAllByLabelText("添加基本词性")[0]!).not.toBeDisabled()
    );
    chooseOption("添加基本词性", "名词");
    const addedNoun = canonicalValue().pos[0]!;
    expect(addedNoun).toMatchObject({ pos_id: ids[0], pos: "noun" });
    // 加词性就按配置铺出新建模板：原形加该词性名下的词形类型。
    expect(addedNoun.forms.map((form) => form.form_type)).toEqual(
      templateFormTypes("noun")
    );
    expect(addedNoun.forms[0]).toMatchObject({ id: ids[2], form_type: "base" });
    expect(addedNoun.form_groups).toHaveLength(1);
    expect(addedNoun.form_groups[0]!.id).toBe(ids[1]);
    expect(addedNoun.form_groups[0]!.members[0]).toMatchObject({
      id: ids[4],
      form_id: ids[2]
    });
    // 模板行也进了同一组，和原形一起排着。
    expect(addedNoun.form_groups[0]!.members).toHaveLength(
      addedNoun.forms.length
    );

    const firstGroupId = ids[1]!;
    const firstFormId = ids[2]!;
    const firstMembershipId = ids[4]!;
    await addFormType(1, "原形");
    // 顶部新增的原形显示在已有原形后面，模板行的 ID 由同一个工厂顺次发，
    // 这里只认结构：两个原形同组、第二个是新节点。
    const copied = canonicalValue().pos[0]!;
    expect(
      copied.forms.filter((form) => form.form_type === "base")
    ).toHaveLength(2);
    const secondFormId = copied.forms.filter(
      (form) => form.form_type === "base"
    )[1]!.id;
    expect(secondFormId).not.toBe(firstFormId);

    fireEvent.click(screen.getByRole("button", { name: "新增名词变化组" }));
    expect(screen.queryByText("复用已有词形")).toBeNull();

    // 新增的第 2 组不再自带原形：只追加一个空组，已有词形留在原组。
    const noun = canonicalValue().pos[0]!;
    const secondGroupId = noun.form_groups[1]!.id;
    expect(noun.forms).toHaveLength(templateFormTypes("noun").length + 1);
    expect(noun.form_groups[0]!.members.map((item) => item.form_id)).toEqual([
      ...addedNoun.form_groups[0]!.members.map((member) => member.form_id),
      secondFormId
    ]);
    expect(noun.form_groups[1]!.members).toEqual([]);
    expect(noun.form_groups[0]!.members[0]!.id).toBe(firstMembershipId);

    const firstGroupCard = document.querySelector<HTMLElement>(
      `[data-group-id="${firstGroupId}"]`
    )!;
    const firstInput =
      within(firstGroupCard).getByLabelText("原形 1英美通用拼写");
    await changeVoiceText(firstInput, { target: { value: "orbit" } });
    expect(
      within(firstGroupCard).getByLabelText("原形 1英美通用拼写")
    ).toHaveValue("orbit");

    await chooseGroupAction(2, "上移本组");
    expect(canonicalValue().pos[0]!.form_groups.map((item) => item.id)).toEqual(
      [secondGroupId, firstGroupId]
    );

    chooseOption("添加基本词性", "动词");
    expect(canonicalValue().pos.map((item) => item.pos)).toEqual([
      "noun",
      "verb"
    ]);
    const verb = canonicalValue().pos[1]!;
    expect(verb.pos).toBe("verb");
    // 动词页签同样铺模板，只摆动词名下的三单、现在分词这些。
    expect(verb.forms.map((form) => form.form_type)).toEqual(
      templateFormTypes("verb")
    );
    expect(verb.forms[0]).toMatchObject({
      form_type: "base",
      regional_variants: {
        mode: "common",
        common: { spelling: "orbit" }
      }
    });
    expect(verb.form_groups).toHaveLength(1);
    expect(verb.form_groups[0]!.members[0]!.form_id).toBe(verb.forms[0]!.id);
  }, 15_000);

  it("#110-111 就地修改词形类型并保留 V3 节点身份与分组", async () => {
    const initial = multiPosFixture();
    const original = structuredClone(initial.pos[0]!.forms[0]!);
    const originalGroups = structuredClone(initial.pos[0]!.form_groups);
    render(<Harness initial={initial} />);

    await waitFor(() =>
      expect(
        screen.getAllByLabelText("变化组 1 词形 1 类型")[0]
      ).not.toBeDisabled()
    );
    expect(screen.getByLabelText("变化组 1 词形 2 类型")).not.toBeDisabled();
    chooseOption("变化组 1 词形 1 类型", "复数");
    await waitFor(() =>
      expect(formById(canonicalValue(), original.id).form_type).toBe("plural")
    );

    const updated = formById(canonicalValue(), original.id);
    expect(updated).toEqual({ ...original, form_type: "plural" });
    expect(
      canonicalValue().pos[0]!.forms.map((form) => form.form_type)
    ).toEqual(["plural", "base", "base"]);
    expect(canonicalValue().pos[0]!.form_groups).toEqual(originalGroups);
    expect(screen.getAllByLabelText("变化组 1 词形 1 类型")).toHaveLength(1);
    expect(screen.getByLabelText("变化组 2 词形 1 类型")).toHaveValue("");
  });

  it("组内只剩一个原形时锁死类型，复制出第二个原形后才放开", async () => {
    const base = commonFormFixture({
      id: uuidFromInt(1_200),
      variant_id: uuidFromInt(1_201),
      spelling: "center"
    });
    render(
      <Harness
        initial={formsFixture({ forms: [base] })}
        idFactory={uuidSequence(
          uuidFromInt(1_210),
          uuidFromInt(1_211),
          uuidFromInt(1_212),
          uuidFromInt(1_213)
        )}
      />
    );

    const locked = await screen.findByLabelText("变化组 1 词形 1 类型");
    expect(locked).toBeDisabled();
    await expectDisabledReason(locked, "第 1 组词形变化至少保留一个原形");

    await addFormType(1, "原形");

    await waitFor(() =>
      expect(screen.getByLabelText("变化组 1 词形 2 类型")).not.toBeDisabled()
    );
    expect(screen.getByLabelText("变化组 1 词形 1 类型")).not.toBeDisabled();

    chooseOption("变化组 1 词形 2 类型", "复数");

    await waitFor(() =>
      expect(
        canonicalValue().pos[0]!.forms.map((form) => form.form_type)
      ).toEqual(["base", "plural"])
    );
    const relocked = screen.getByLabelText("变化组 1 词形 1 类型");
    expect(relocked).toBeDisabled();
    await expectDisabledReason(relocked, "第 1 组词形变化至少保留一个原形");
  });

  it("陈旧的删除提示不会删掉此刻已成为本组唯一原形的词形", async () => {
    const first = commonFormFixture({
      id: uuidFromInt(1_240),
      variant_id: uuidFromInt(1_241),
      spelling: "run"
    });
    const second = commonFormFixture({
      id: uuidFromInt(1_242),
      variant_id: uuidFromInt(1_243),
      spelling: "runs"
    });
    const plural = commonFormFixture({
      id: uuidFromInt(1_244),
      variant_id: uuidFromInt(1_245),
      spelling: "running"
    });
    plural.form_type = "plural";
    render(
      <Harness initial={formsFixture({ forms: [first, second, plural] })} />
    );

    // 组里两个原形，谁都没锁
    await waitFor(() =>
      expect(screen.getByLabelText("变化组 1 词形 1 类型")).not.toBeDisabled()
    );
    fireEvent.click(screen.getByLabelText("删除变化组 1 的词形 2"));
    expect(openDeleteConfirm()).not.toBeNull();

    // 确认框还开着时用键盘把第 1 个原形改成复数，第 2 个就成了本组唯一原形。
    // 不能走 chooseOption：它的 mouseDown 落在确认框外，会先把确认框点关，
    // 就测不到「锁定后自动收起」这条守卫（真实浏览器里键盘操作走的正是这条路）。
    fireEvent.keyDown(screen.getByLabelText("变化组 1 词形 1 类型"), {
      key: "ArrowDown",
      keyCode: 40,
      which: 40
    });
    const pluralOption = [
      ...document.querySelectorAll<HTMLElement>(
        ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
      )
    ].find((item) => item.textContent === "复数");
    expect(pluralOption).toBeDefined();
    expect(openDeleteConfirm()).not.toBeNull();
    fireEvent.click(pluralOption!);
    await waitFor(() =>
      expect(screen.getByLabelText("变化组 1 词形 1 类型")).toBeDisabled()
    );

    // 剩下的原形按配置排到第 1 行，确认框随之收起且删除锁住。
    expect(openDeleteConfirm()).toBeNull();
    const deleteButton = screen.getByLabelText("删除变化组 1 的词形 1");
    expect(deleteButton).toBeDisabled();
    await expectDisabledReason(deleteButton, "第 1 组词形变化至少保留一个原形");
    expect(
      canonicalValue().pos[0]!.forms.map((item) => item.form_type)
    ).toEqual(["plural", "base", "plural"]);
  });

  it("每个变化组各有一份英美开关，切换只作用于本组", async () => {
    render(
      <Harness
        initial={formsFixture({
          forms: [commonFormFixture({ spelling: "job" })]
        })}
      />
    );
    await waitFor(() =>
      expect(screen.getByText("英美拼写是否有区别？")).toBeVisible()
    );
    fireEvent.click(screen.getByRole("button", { name: "新增名词变化组" }));
    await waitFor(() =>
      expect(screen.getAllByText("英美拼写是否有区别？")).toHaveLength(2)
    );
    expect(screen.queryByText(/英美设置按词性生效/)).toBeNull();

    const secondCard = document.querySelectorAll<HTMLElement>(
      ".v3-form-group-card"
    )[1]!;
    fireEvent.click(within(secondCard).getByLabelText("英美拼写有区别"));

    const [first, second] = canonicalValue().pos[0]!.form_groups;
    expect(first!.dialect_rules).toEqual({
      spelling_mode: "unified",
      phonetic_mode: "unified"
    });
    expect(second!.dialect_rules).toEqual({
      spelling_mode: "distinguish",
      phonetic_mode: "distinguish"
    });
    expect(
      formById(canonicalValue(), first!.members[0]!.form_id).regional_variants
        .mode
    ).toBe("common");
    // 第 2 组起新增不再自带原形：切换只改本组规则，不新增词形。
    expect(second!.members).toEqual([]);
    expect(canonicalValue().pos[0]!.forms).toHaveLength(1);
  });

  it("第 2 组独立合并英美发音，合并冲突只提示在发起切换的那一组", async () => {
    // 两组英美分栏再各铺一批目录占位行，CI 慢机上会超时；本用例不依赖目录。
    catalogState.data = undefined;
    const job = ukUsFormFixture({
      id: uuidFromInt(1_501),
      uk: {
        id: uuidFromInt(1_502),
        spelling: "job",
        pronunciations: [
          pronunciationFixture({
            id: uuidFromInt(1_503),
            dict_phonetic: "dʒɒb"
          })
        ]
      },
      us: {
        id: uuidFromInt(1_504),
        spelling: "job",
        pronunciations: [
          pronunciationFixture({
            id: uuidFromInt(1_505),
            dict_phonetic: "dʒɑːb"
          })
        ]
      }
    });
    const capital = ukUsFormFixture({
      id: uuidFromInt(1_511),
      uk: {
        id: uuidFromInt(1_512),
        spelling: "Job",
        pronunciations: [
          pronunciationFixture({
            id: uuidFromInt(1_513),
            dict_phonetic: "dʒəʊb"
          })
        ]
      },
      us: {
        id: uuidFromInt(1_514),
        spelling: "Job",
        pronunciations: [
          pronunciationFixture({
            id: uuidFromInt(1_515),
            dict_phonetic: "dʒəʊb"
          })
        ]
      }
    });
    const initial = formsFixture({
      forms: [job, capital],
      groups: [
        {
          id: uuidFromInt(1_521),
          is_regular: true,
          members: [{ id: uuidFromInt(1_522), form_id: job.id }]
        },
        {
          id: uuidFromInt(1_523),
          is_regular: true,
          members: [{ id: uuidFromInt(1_524), form_id: capital.id }]
        }
      ]
    });
    const { container } = render(<Harness initial={initial} />);
    await waitFor(() =>
      expect(container.querySelectorAll(".v3-form-group-card")).toHaveLength(2)
    );
    const [firstCard, secondCard] = container.querySelectorAll<HTMLElement>(
      ".v3-form-group-card"
    );

    fireEvent.click(within(secondCard!).getByLabelText("英美拼写无区别"));
    fireEvent.click(within(secondCard!).getByLabelText("英美音标无区别"));
    await waitFor(() =>
      expect(canonicalValue().pos[0]!.form_groups[1]!.dialect_rules).toEqual({
        spelling_mode: "unified",
        phonetic_mode: "unified"
      })
    );
    expect(formById(canonicalValue(), capital.id).regional_variants.mode).toBe(
      "common"
    );
    expect(canonicalValue().pos[0]!.form_groups[0]!.dialect_rules).toEqual({
      spelling_mode: "distinguish",
      phonetic_mode: "distinguish"
    });
    expect(formById(canonicalValue(), job.id)).toEqual(job);
    expect(screen.queryByText("暂不能合并英美配置")).toBeNull();

    fireEvent.click(within(firstCard!).getByLabelText("英美拼写无区别"));
    fireEvent.click(within(firstCard!).getByLabelText("英美音标无区别"));
    expect(
      within(firstCard!).getByText("暂不能合并英美配置")
    ).toBeInTheDocument();
    expect(within(secondCard!).queryByText("暂不能合并英美配置")).toBeNull();
    expect(canonicalValue().pos[0]!.form_groups[0]!.dialect_rules).toEqual({
      spelling_mode: "unified",
      phonetic_mode: "distinguish"
    });
  }, 15_000);

  it("组内唯一原形摘不掉，本组还有别的原形时照常放行", async () => {
    const base = commonFormFixture({
      id: uuidFromInt(1_260),
      variant_id: uuidFromInt(1_261),
      spelling: "run"
    });
    const plural = commonFormFixture({
      id: uuidFromInt(1_262),
      variant_id: uuidFromInt(1_263),
      spelling: "runs"
    });
    plural.form_type = "plural";
    render(<Harness initial={formsFixture({ forms: [base, plural] })} />);

    // 组里只有这一个原形：摘掉它组就空了原形，禁用并说明理由。
    const removeBase = await screen.findByLabelText("删除变化组 1 的词形 1");
    expect(removeBase).toBeDisabled();
    await expectDisabledReason(removeBase, "第 1 组词形变化至少保留一个原形");
    // 派生词形不受影响。
    expect(screen.getByLabelText("删除变化组 1 的词形 2")).not.toBeDisabled();
  });

  it("组里有两个原形时谁都能摘", async () => {
    const base = commonFormFixture({
      id: uuidFromInt(1_270),
      variant_id: uuidFromInt(1_271),
      spelling: "run"
    });
    const secondBase = commonFormFixture({
      id: uuidFromInt(1_272),
      variant_id: uuidFromInt(1_273),
      spelling: "runs"
    });
    render(<Harness initial={formsFixture({ forms: [base, secondBase] })} />);

    await waitFor(() =>
      expect(screen.getByLabelText("删除变化组 1 的词形 1")).not.toBeDisabled()
    );
    expect(screen.getByLabelText("删除变化组 1 的词形 2")).not.toBeDisabled();
  });

  it("#111 历史词形类型不在当前目录时仍产品化回显且不扩散候选", async () => {
    const dynamicCatalog = structuredClone(partOfSpeechCatalogFixture);
    const noun = dynamicCatalog.items.find((item) => item.code === "noun")!;
    noun.allowed_form_types = ["comparative"];
    noun.default_form_types = [];
    catalogState.data = dynamicCatalog;
    const historical = commonFormFixture();
    historical.form_type = "plural";
    render(<Harness initial={formsFixture({ forms: [historical] })} />);

    const select = await screen.findByLabelText("变化组 1 词形 1 类型");
    expect(select).not.toBeDisabled();
    expect(select).toHaveValue("");
    fireEvent.mouseDown(select);
    const choices = [
      ...document.querySelectorAll<HTMLElement>(
        ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
      )
    ].map((item) => item.textContent);
    expect(choices).toEqual(["复数", "原形", "比较级"]);
  });

  it("P1-1 新增 form_type 候选严格消费当前后端 catalog", async () => {
    const dynamicCatalog = structuredClone(partOfSpeechCatalogFixture);
    const noun = dynamicCatalog.items.find((item) => item.code === "noun")!;
    noun.allowed_form_types = ["comparative"];
    noun.default_form_types = [];
    catalogState.data = dynamicCatalog;
    const base = commonFormFixture({
      id: uuidFromInt(1_090),
      variant_id: uuidFromInt(1_091)
    });
    const content = formsFixture({ forms: [base] });
    render(
      <Harness
        initial={content}
        idFactory={uuidSequence(
          uuidFromInt(1_101),
          uuidFromInt(1_102),
          uuidFromInt(1_103),
          uuidFromInt(1_104)
        )}
      />
    );

    await addFormType(1, "比较级");
    expect(
      canonicalValue().pos[0]!.forms.map((form) => form.form_type)
    ).toEqual(["base", "comparative"]);
    expect(screen.queryByText("复数", { exact: true })).toBeNull();
  });

  it.each([
    {
      name: "UD",
      rules: {
        spelling_mode: "unified" as const,
        phonetic_mode: "distinguish" as const
      },
      expectedLabel: "复数英美通用拼写"
    },
    {
      name: "DD",
      rules: {
        spelling_mode: "distinguish" as const,
        phonetic_mode: "distinguish" as const
      },
      expectedLabel: "复数英式拼写"
    }
  ])(
    "#114 $name 下新增词形立即继承词性方言矩阵",
    async ({ rules, expectedLabel }) => {
      const base = ukUsFormFixture({
        uk: { spelling: "centre" },
        us: {
          spelling: rules.spelling_mode === "unified" ? "centre" : "center"
        }
      });
      const content = formsFixture({ forms: [base], dialect_rules: rules });
      render(
        <Harness
          initial={content}
          idFactory={uuidSequence(
            uuidFromInt(1_201),
            uuidFromInt(1_202),
            uuidFromInt(1_203),
            uuidFromInt(1_204),
            uuidFromInt(1_205),
            uuidFromInt(1_206)
          )}
        />
      );

      await addFormType(1, "复数");

      await waitFor(() =>
        expect(screen.getByLabelText(expectedLabel)).toBeVisible()
      );
      expect(canonicalValue().pos[0]!.forms[1]!.regional_variants.mode).toBe(
        "uk_us"
      );
      const addedForm = canonicalValue().pos[0]!.forms[1]!;
      if (addedForm.regional_variants.mode !== "uk_us") {
        throw new Error("added form must inherit uk_us");
      }
      for (const variant of [
        primaryRegionalVariant(addedForm.regional_variants, "uk"),
        primaryRegionalVariant(addedForm.regional_variants, "us")
      ]) {
        const addedCell = document.querySelector<HTMLElement>(
          `[data-v3-node-id="${variant.id}"]`
        );
        if (!addedCell) throw new Error("added form dialect cell not found");
        expect(
          within(addedCell).getAllByLabelText("第 1 条发音的字典音标")
        ).toHaveLength(1);
        expect(
          within(addedCell).getAllByLabelText(/在第 1 条后新增发音/)
        ).toHaveLength(1);
        expect(within(addedCell).queryByText("暂无发音")).toBeNull();
      }
      // UD 只有自己那一个英美通用拼写框（没有变成共用变体，见上面的 mode 断言）；DD 没有。
      expect(screen.queryAllByLabelText("复数英美通用拼写")).toHaveLength(
        rules.spelling_mode === "unified" ? 1 : 0
      );
      expect(screen.queryByText("本组的英美结构待统一")).toBeNull();
      if (rules.spelling_mode === "distinguish") {
        expect(screen.getByLabelText("复数美式拼写")).toBeVisible();
      }
    }
  );

  it("在线变化组删除在弹窗列出受影响拼写，取消不动原组，确认只移除孤立词形", async () => {
    const form = commonFormFixture({
      spelling: "customers",
      form_type: "plural"
    });
    const keep = commonFormFixture({
      id: uuidFromInt(1180),
      spelling: "customer"
    });
    const content = formsFixture({
      forms: [form, keep],
      groups: [
        group(uuidFromInt(1182), [{ id: uuidFromInt(1183), form_id: form.id }]),
        group(uuidFromInt(1184), [{ id: uuidFromInt(1185), form_id: keep.id }])
      ]
    });
    render(
      <OnlineVoiceDraftContext.Provider value>
        <Harness initial={content} />
      </OnlineVoiceDraftContext.Provider>
    );
    await chooseGroupAction(1, "删除本组");
    const modal = await screen.findByRole("dialog");
    expect(modal).toHaveTextContent("customers");
    fireEvent.click(within(modal).getByRole("button", { name: "取消" }));
    expect(canonicalValue().pos[0]!.form_groups).toHaveLength(2);
    await chooseGroupAction(1, "删除本组");
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "删除"
      })
    );
    expect(canonicalValue().pos[0]!.forms.map((f) => f.id)).toEqual([keep.id]);
  });

  it("P1-3 普通删除组遇 orphan form 时先列出影响并等待明确确认", async () => {
    const form = commonFormFixture();
    const keeper = commonFormFixture({ id: uuidFromInt(1_180) });
    const addedFormId = uuidFromInt(1_181);
    const firstGroup = group(uuidFromInt(1_182), [
      { id: uuidFromInt(1_183), form_id: form.id }
    ]);
    const keeperGroup = group(uuidFromInt(1_184), [
      { id: uuidFromInt(1_185), form_id: keeper.id }
    ]);
    const content = formsFixture({
      forms: [form, keeper],
      groups: [firstGroup, keeperGroup]
    });
    const firstRender = render(
      <Harness
        idFactory={uuidSequence(
          addedFormId,
          uuidFromInt(1_186),
          uuidFromInt(1_187),
          uuidFromInt(1_188)
        )}
        initial={content}
      />
    );

    await chooseGroupAction(1, "删除本组");
    const confirmation = screen
      .getByText("删除变化组需要额外确认")
      .closest<HTMLElement>('[role="alert"]')!;
    expect(confirmation).toBeInTheDocument();
    expect(screen.getByText("受影响词形 1")).toBeInTheDocument();
    expect(canonicalValue().pos[0]).toMatchObject({
      forms: content.pos[0]!.forms,
      form_groups: content.pos[0]!.form_groups
    });

    fireEvent.click(
      within(confirmation).getByRole("button", { name: /^取\s*消$/ })
    );
    expect(screen.queryByText("删除变化组需要额外确认")).toBeNull();
    expect(canonicalValue().pos[0]).toMatchObject({
      forms: content.pos[0]!.forms,
      form_groups: content.pos[0]!.form_groups
    });

    await chooseGroupAction(1, "删除本组");
    await addFormType(1, "原形");
    expect(canonicalValue().pos[0]!.forms).toHaveLength(3);
    const pending = screen
      .getByText("删除变化组需要额外确认")
      .closest<HTMLElement>('[role="alert"]')!;
    fireEvent.click(
      within(pending).getByRole("button", {
        name: "删除变化组并同时删除 1 个不再被其他变化组使用的词形"
      })
    );
    const changed = screen
      .getByText("删除影响已变化，请重新确认")
      .closest<HTMLElement>('[role="alert"]')!;
    expect(changed).toBeInTheDocument();
    expect(screen.getByText("受影响词形 2")).toBeInTheDocument();
    expect(canonicalValue().pos[0]!.forms).toHaveLength(3);
    expect(canonicalValue().pos[0]!.form_groups).toHaveLength(2);
    fireEvent.click(
      within(changed).getByRole("button", {
        name: "删除变化组并同时删除 2 个不再被其他变化组使用的词形"
      })
    );
    expect(canonicalValue().pos[0]).toMatchObject({
      forms: [keeper],
      form_groups: [keeperGroup]
    });
    firstRender.unmount();

    catalogState.data = undefined;
    catalogState.isError = true;
    const { unmount } = render(
      <FeedbackApp>
        <V3FormsAndPronunciationStep
          onChange={() => undefined}
          value={{ pos: [] }}
        />
      </FeedbackApp>
    );
    expect(
      await screen.findByText("词性目录不可用，已停止新增结构")
    ).toBeInTheDocument();
    expect(screen.getAllByLabelText("添加基本词性")[0]!).toBeDisabled();
    unmount();
  }, 15_000);

  it("P1-3 删除空变化组无需破坏性确认且保留其他组", async () => {
    const kept = commonFormFixture({ id: uuidFromInt(1_150) });
    const content = formsFixture({
      forms: [kept],
      groups: [
        group(uuidFromInt(1_151), [
          { id: uuidFromInt(1_153), form_id: kept.id }
        ]),
        group(uuidFromInt(1_152), [])
      ]
    });
    render(<Harness initial={content} />);

    await chooseGroupAction(2, "删除本组");

    expect(screen.queryByText("删除变化组需要额外确认")).toBeNull();
    expect(canonicalValue().pos[0]!.forms).toEqual([kept]);
    expect(canonicalValue().pos[0]!.form_groups).toEqual([
      content.pos[0]!.form_groups[0]
    ]);
  });

  it("catalog 请求在卸载后失败时不回写已卸载组件", async () => {
    let rejectCatalog!: (reason?: unknown) => void;
    catalogState.pending = new Promise((_, reject) => {
      rejectCatalog = reject;
    });
    const { unmount } = render(
      <FeedbackApp>
        <V3FormsAndPronunciationStep
          onChange={() => undefined}
          value={{ pos: [] }}
        />
      </FeedbackApp>
    );

    unmount();
    await act(async () => {
      rejectCatalog(new Error("late catalog failure"));
      await Promise.resolve();
    });
  });

  it("每个词性 tab 内提供新增入口，打开未激活 tab 的入口不会切换词性", async () => {
    render(<Harness initial={multiPosFixture()} />);
    const additions = screen.getAllByLabelText("添加基本词性");
    expect(additions).toHaveLength(2);
    await waitFor(() => expect(additions[1]).not.toBeDisabled());
    const noun = screen.getByLabelText("拖动名词").closest('[role="tab"]')!;
    const verb = screen.getByLabelText("拖动动词").closest('[role="tab"]')!;
    expect(noun).toContainElement(additions[0]!);
    expect(verb).toContainElement(additions[1]!);
    fireEvent.mouseDown(additions[1]!);
    fireEvent.click(additions[1]!);
    expect(additions[1]).toHaveAttribute("aria-expanded", "true");
    // jsdom 无布局；浮层的实际可见性由 E01a 浏览器回归验证。
    expect(
      document.querySelector(
        ".ui-select-dropdown:not(.ui-select-dropdown-hidden)"
      )
    ).toBeInTheDocument();
    expect(noun).toHaveAttribute("aria-selected", "true");
    expect(verb).toHaveAttribute("aria-selected", "false");
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    expect(noun).toHaveAttribute("aria-selected", "true");
  });

  it("删除受控活动 POS 后选择相邻项，删除最后一项时不发出非法 active key", async () => {
    const initial = multiPosFixture();
    const activeChanges = vi.fn();

    function ControlledHarness() {
      const [value, setValue] = useState(initial);
      const [activePosId, setActivePosId] = useState(initial.pos[0]!.pos_id);
      const changeActivePos = (posId: string) => {
        activeChanges(posId);
        setActivePosId(posId);
      };
      return (
        <FeedbackApp>
          <V3FormsAndPronunciationStep
            activePosId={activePosId}
            onActivePosChange={changeActivePos}
            onChange={setValue}
            value={value}
          />
          <output data-testid="controlled-active-pos">{activePosId}</output>
          <output data-testid="controlled-pos-count">{value.pos.length}</output>
        </FeedbackApp>
      );
    }

    render(<ControlledHarness />);
    await waitFor(() =>
      expect(screen.getAllByLabelText("添加基本词性")[0]!).not.toBeDisabled()
    );

    fireEvent.click(screen.getByLabelText("删除名词"));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: /^删\s*除$/
      })
    );
    await waitFor(() =>
      expect(screen.getByTestId("controlled-active-pos")).toHaveTextContent(
        initial.pos[1]!.pos_id
      )
    );
    expect(activeChanges).toHaveBeenLastCalledWith(initial.pos[1]!.pos_id);
    expect(screen.queryByLabelText("删除动词")).toBeNull();
    expect(screen.getByTestId("controlled-pos-count")).toHaveTextContent("1");
    expect(activeChanges).toHaveBeenCalledTimes(1);
  });

  it("词性把手获取焦点后可用方向键排序，不切换当前词性", async () => {
    render(<Harness initial={multiPosFixture()} entryHeading="centre" />);
    const grip = screen.getByLabelText("拖动名词");
    await act(async () => grip.focus());
    expect(grip).toHaveFocus();
    fireEvent.keyDown(grip, { key: "ArrowDown" });
    const tabs = screen.getAllByRole("tab");
    expect(tabs[0]).toContainElement(screen.getByLabelText("拖动动词"));
    expect(tabs[1]).toHaveAttribute("aria-selected", "true");
  });

  it("拖动词性标签在界面语言切换后保留位移、节点与排序，单个词性不可拖", async () => {
    const twoPos: DraftFormsStepContentV3 = {
      pos: [
        ...formsFixture({ pos_id: uuidFromInt(901), pos: "noun" }).pos,
        // 第二个词性不带词形，避免两份 fixture 的内部 ID 撞车
        ...formsFixture({
          pos_id: uuidFromInt(902),
          pos: "verb",
          forms: [],
          groups: []
        }).pos
      ]
    };
    const content = (locale: "zh-Hans" | "en-US") => (
      <InterfaceI18nProvider locale={locale}>
        <Harness initial={twoPos} entryHeading="centre" />
      </InterfaceI18nProvider>
    );
    const view = render(content("zh-Hans"));

    const handles = [
      ...document.querySelectorAll<HTMLElement>(".word-pos-tab-handle")
    ];
    expect(handles.map((handle) => handle.dataset.posId)).toEqual([
      uuidFromInt(901),
      uuidFromInt(902)
    ]);
    // 拖动由把手发起，外观与词形发音里的行拖动同一套
    const grips = handles.map((handle) =>
      handle.querySelector<HTMLElement>(".word-sort-drag-handle")!
    );
    expect(grips.every((grip) => grip.draggable)).toBe(true);
    expect(grips[0]!.querySelector(".lucide-grip-vertical")).not.toBeNull();

    const store = new Map<string, string>();
    const dataTransfer = {
      effectAllowed: "none",
      dropEffect: "none",
      types: ["application/x-tsz-v3-pos"],
      setData: (type: string, data: string) => store.set(type, data),
      getData: (type: string) => store.get(type) ?? "",
      setDragImage: vi.fn()
    };
    vi.spyOn(
      grips[0]!.closest<HTMLElement>(".ui-tabs-tab")!,
      "offsetWidth",
      "get"
    ).mockReturnValue(160);
    // 相邻标签的位移需要包含列表间距，才能与原位置对齐。
    handles[0]!.closest<HTMLElement>(".ui-tabs-nav-list")!.style.columnGap =
      "4px";
    fireEvent.dragStart(grips[0]!, { dataTransfer });
    expect(handles[0]!).toHaveClass("is-dragging");
    const preview = document.querySelector<HTMLElement>(
      ".word-pos-tab-drag-preview"
    )!;
    expect(preview).toHaveAttribute("aria-hidden", "true");
    expect(preview).toHaveTextContent(
      handles[0]!.querySelector(".word-pos-tab-label")!.textContent!
    );
    expect(preview.querySelector("button, input")).toBeNull();
    expect(preview).not.toHaveClass("is-dragging");
    fireEvent.dragOver(handles[1]!, { dataTransfer });
    expect(handles[1]!).toHaveClass("is-drag-over");
    expect(handles[1]!.querySelector(".word-pos-tab-content")).toHaveStyle({
      transform: "translateX(-164px)"
    });
    view.rerender(content("en-US"));
    expect(document.querySelectorAll(".word-pos-tab-handle")[0]).toBe(
      handles[0]
    );
    expect(document.querySelectorAll(".word-pos-tab-handle")[1]).toBe(
      handles[1]
    );
    await waitFor(() => {
      expect(
        handles[0]!.querySelector(".word-sort-drag-handle")
      ).toHaveAttribute(
        "aria-label",
        `Drag ${catalogState.data!.items.find((item) => item.code === "noun")!.name_en}`
      );
    });
    expect(handles[1]!.querySelector(".word-pos-tab-content")).toHaveStyle({
      transform: "translateX(-164px)"
    });
    fireEvent.dragLeave(handles[1]!, { dataTransfer });
    expect(handles[1]!.querySelector(".word-pos-tab-content")).toHaveStyle({
      transform: "translateX(0px)"
    });
    fireEvent.dragOver(handles[1]!, { dataTransfer });
    fireEvent.drop(handles[1]!, { dataTransfer });
    expect(
      document.querySelector(".word-pos-tab-handle.is-dragging")
    ).toBeNull();
    expect(document.querySelector(".word-pos-tab-drag-preview")).toBeNull();
    expect(document.querySelector(".word-pos-tab-native-preview")).toBeNull();

    const value = JSON.parse(
      screen.getByTestId("canonical-value").textContent!
    ) as DraftFormsStepContentV3;
    expect(value.pos.map((pos) => pos.pos_id)).toEqual([
      uuidFromInt(902),
      uuidFromInt(901)
    ]);

    fireEvent.dragStart(grips[1]!, { dataTransfer });
    fireEvent.dragEnd(grips[1]!);
    expect(document.querySelector(".word-pos-tab-drag-preview")).toBeNull();
    expect(canonicalValue().pos.map((pos) => pos.pos_id)).toEqual([
      uuidFromInt(902),
      uuidFromInt(901)
    ]);
    fireEvent.dragStart(grips[1]!, { dataTransfer });
    view.unmount();
    expect(document.querySelector(".word-pos-tab-drag-preview")).toBeNull();
    expect(document.querySelector(".word-pos-tab-native-preview")).toBeNull();

    // 只剩一个词性时没有可排的顺序，把手不再可拖
    render(<Harness initial={formsFixture({ pos_id: uuidFromInt(903) })} />);
    const single = document.querySelectorAll<HTMLElement>(
      `.word-pos-tab-handle[data-pos-id="${uuidFromInt(903)}"]`
    );
    expect(single).toHaveLength(1);
    expect(
      single[0]!.querySelector<HTMLElement>(".word-sort-drag-handle")
    ).toBeDisabled();
  });
});

it.each([false, true])(
  "词形选择完整显示长标签，popup 独立宽度并可换行（英美分栏：%s）",
  async (separated) => {
    const labels = [
      "原形所有格",
      "复数所有格",
      "需要完整展示的自定义超长词形类型"
    ];
    const items = labels.map((label, index) => ({
      id: uuidFromInt(950 + index),
      code: `custom_${index}`,
      name_zh: label,
      short_name_zh: label,
      name_en: label,
      full_name_en: label,
      abbreviation: label,
      sort_order: index
    }));
    catalogState.data = structuredClone(partOfSpeechCatalogFixture);
    catalogState.data.items[0]!.allowed_form_types = items.map(
      (item) => item.code
    );
    // 标签场景不需要发音条目，避免英美分栏重复挂载无关的语音控件。
    const initial = formsFixture({
      forms: [
        separated
          ? ukUsFormFixture({
              uk: { pronunciations: [] },
              us: { pronunciations: [] }
            })
          : commonFormFixture({ pronunciations: [] }),
        ...items.map((item, index) =>
          separated
            ? ukUsFormFixture({
                id: uuidFromInt(960 + index),
                form_type: item.code,
                uk: { pronunciations: [] },
                us: { pronunciations: [] }
              })
            : commonFormFixture({
                id: uuidFromInt(960 + index),
                form_type: item.code,
                pronunciations: []
              })
        )
      ]
    });
    render(
      <FormTypeLabelsProvider items={items}>
        <Harness initial={initial} />
      </FormTypeLabelsProvider>
    );
    await waitFor(() =>
      expect(screen.getByLabelText("变化组 1 词形 2 类型")).not.toBeDisabled()
    );
    for (const [index, label] of labels.entries()) {
      const select = screen
        .getByLabelText(`变化组 1 词形 ${index + 2} 类型`)
        .closest(".ui-select")!;
      expect(select.querySelector(".ui-select-content")).toHaveTextContent(
        label
      );
      expect(select.querySelector(".ui-select-content")).toHaveStyle({
        whiteSpace: "normal",
        overflowWrap: "anywhere",
        textOverflow: "clip"
      });
    }
    fireEvent.mouseDown(screen.getByLabelText("变化组 1 词形 2 类型"));
    const popup = await waitFor(() => {
      const element = document.querySelector(".v3-form-type-popup");
      expect(element).not.toBeNull();
      return element!;
    });
    expect(popup).toHaveStyle({ width: "max-content" });
    expect((popup as HTMLElement).style.maxWidth).toBe("calc(100vw - 32px)");
    expect(popup).not.toHaveClass("ui-select-dropdown-hidden");
    for (const label of labels)
      expect(within(popup as HTMLElement).getByText(label)).toBeInTheDocument();
    expect(formsCss).toMatch(
      /\.v3-form-type-popup \.ui-select-item-option-content\s*\{[^}]*white-space: normal;[^}]*overflow-wrap: anywhere;/
    );
  }
);

it("目录自定义词形可展示，改名后保留词形编码", async () => {
  const custom = commonFormFixture({
    id: uuidFromInt(501),
    form_type: "custom_variant",
    spelling: "custom"
  });
  const initial = formsFixture({ forms: [commonFormFixture(), custom] });
  const item = {
    id: uuidFromInt(502),
    code: "custom_variant",
    name_zh: "自定义词形",
    short_name_zh: "自定义",
    name_en: "Custom",
    full_name_en: "custom",
    abbreviation: "custom",
    sort_order: 100
  };
  catalogState.data = structuredClone(partOfSpeechCatalogFixture);
  catalogState.data.items[0]!.allowed_form_types = ["custom_variant"];
  const { rerender } = render(
    <FormTypeLabelsProvider items={[item]}>
      <Harness initial={initial} />
    </FormTypeLabelsProvider>
  );
  // 业务页面展示的是「简洁显示」，正式中文名只出现在词性配置页。
  expect((await screen.findAllByText("自定义")).length).toBeGreaterThan(0);
  expect(screen.queryByText("自定义词形")).toBeNull();
  rerender(
    <FormTypeLabelsProvider items={[{ ...item, short_name_zh: "改名词形" }]}>
      <Harness initial={initial} />
    </FormTypeLabelsProvider>
  );
  expect((await screen.findAllByText("改名词形")).length).toBeGreaterThan(0);
  expect(screen.queryByText("自定义")).toBeNull();
  expect(formById(canonicalValue(), custom.id)).toEqual(custom);
});

it("词形浮窗打开和收起时背景只供参考，关闭后恢复编辑", async () => {
  const initial = formsFixture({
    forms: [commonFormFixture({ spelling: "reference" })]
  });
  const forms = applyFormsStructure(
    { forms_format: "shared_v1", contents: [], pos: [] },
    initial
  ) as SharedFormsStepContentV3;
  const onChange = vi.fn();
  const onSharedFormsChange = vi.fn();
  render(
    <FeedbackApp>
      <V3FormsAndPronunciationStep
        value={expandFormContents(forms)}
        sharedForms={forms}
        onSharedFormsChange={onSharedFormsChange}
        onChange={onChange}
        stableVariantIds={createStableVariantIdFactory(initial, [])}
      />
    </FeedbackApp>
  );
  const edit = document.querySelector<HTMLButtonElement>(
    "[data-v3-open-content]"
  )!;
  const spelling = document.querySelector<HTMLElement>(
    ".v3-overview-spellings"
  )!;
  spelling.focus();
  fireEvent.click(within(spelling).getByText("reference", { exact: true }));
  expect(screen.getByRole("dialog")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "关闭词形内容设置" }));
  await waitFor(() => expect(spelling).toHaveFocus());
  edit.focus();
  fireEvent.click(edit);
  const dialog = screen.getByRole("dialog");
  expect(edit).toBeDisabled();
  expect(
    within(dialog).getByRole("button", { name: "新增标签" })
  ).toBeEnabled();
  const background = document.querySelector(".v3-forms-reference")!;
  expect(background).not.toHaveAttribute("inert");
  expect(
    within(background as HTMLElement).getByText("reference", { exact: true })
  ).toBeVisible();
  fireEvent.click(edit);
  expect(screen.getAllByRole("dialog")).toHaveLength(1);
  fireEvent.click(within(dialog).getByRole("button", { name: "收起" }));
  expect(edit).toBeDisabled();
  expect(onChange).not.toHaveBeenCalled();
  expect(onSharedFormsChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "关闭词形内容设置" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(edit).toBeEnabled();
  expect(edit).toHaveFocus();
});

it("共享编辑器新增词性只对本次新增标签应用 catalog 模板", async () => {
  const catalog = structuredClone(partOfSpeechCatalogFixture);
  const noun = catalog.items.find((row) => row.code === "noun")!;
  const verb = catalog.items.find((row) => row.code === "verb")!;
  catalog.form_sharing = {
    revision: 1,
    groups: [
      {
        id: "base-sharing",
        members: [noun, verb].map((row) => ({
          part_of_speech_id: row.id,
          form_type_id: "form-type-base"
        }))
      }
    ]
  };
  catalogState.data = catalog;
  const forms = applyFormsStructure(
    { forms_format: "shared_v1", contents: [], pos: [] },
    formsFixture({ forms: [commonFormFixture({ spelling: "saved" })] })
  ) as SharedFormsStepContentV3;
  const onSharedFormsChange = vi.fn();
  const onChange = vi.fn();
  render(
    <FeedbackApp>
      <V3FormsAndPronunciationStep
        value={expandFormContents(forms)}
        sharedForms={forms}
        onSharedFormsChange={onSharedFormsChange}
        onChange={onChange}
      />
    </FeedbackApp>
  );
  await waitFor(() =>
    expect(screen.getAllByLabelText("添加基本词性")[0]!).not.toBeDisabled()
  );
  chooseOption("添加基本词性", "动词");
  expect(onSharedFormsChange).toHaveBeenCalledOnce();
  expect(onChange).not.toHaveBeenCalled();
  const next = onSharedFormsChange.mock
    .calls[0]![0] as SharedFormsStepContentV3;
  expect(next.pos[0]).toEqual(forms.pos[0]);
  expect(next.contents.find((row) => row.id === forms.contents[0]!.id)).toEqual(
    forms.contents[0]
  );
  expect(
    next.pos[1]!.forms.find((row) => row.form_type === "base")!.content_id
  ).toBe(forms.pos[0]!.forms[0]!.content_id);
});

it("新版词库拖动同组原形只重排本组原形成员", async () => {
  const first = commonFormFixture({
    id: uuidFromInt(7601),
    variant_id: uuidFromInt(7611),
    spelling: "bicycle"
  });
  const second = commonFormFixture({
    id: uuidFromInt(7602),
    variant_id: uuidFromInt(7612),
    spelling: "bike"
  });
  const plural = commonFormFixture({
    id: uuidFromInt(7603),
    variant_id: uuidFromInt(7613),
    form_type: "plural",
    spelling: "bicycles"
  });
  const otherBases = [
    commonFormFixture({ id: uuidFromInt(7604), variant_id: uuidFromInt(7614) }),
    commonFormFixture({ id: uuidFromInt(7605), variant_id: uuidFromInt(7615) })
  ];
  const firstGroup = group(
    uuidFromInt(7621),
    [first, plural, second].map((form, index) => ({
      id: uuidFromInt(7631 + index),
      form_id: form.id
    }))
  );
  const secondGroup = group(
    uuidFromInt(7622),
    otherBases.map((form, index) => ({
      id: uuidFromInt(7641 + index),
      form_id: form.id
    }))
  );
  const forms = applyFormsStructure(
    { forms_format: "shared_v1", contents: [], pos: [] },
    formsFixture({
      forms: [first, plural, second, ...otherBases],
      groups: [firstGroup, secondGroup]
    })
  ) as SharedFormsStepContentV3;
  const client = new QueryClient();
  client.setQueryData(
    ["part-of-speech-config", "catalog"],
    partOfSpeechCatalogFixture
  );
  const onChange = vi.fn<(next: SharedFormsStepContentV3) => void>();
  const { container } = render(
    <QueryClientProvider client={client}>
      <FeedbackApp>
        <FormsStep
          headword="centre"
          status="draft"
          value={forms}
          saved={forms}
          kind="word"
          locale="en-GB"
          issues={[]}
          onChange={onChange}
          registerLeaveGuard={vi.fn()}
        />
      </FeedbackApp>
    </QueryClientProvider>
  );

  const card = (id: string) =>
    within(
      container.querySelector<HTMLElement>(
        `.v3-form-group-card[data-group-id="${id}"]`
      )!
    );
  const groupHandles = () =>
    card(firstGroup.id).getAllByRole("button", { name: /^拖动原形/ });
  const [start, end] = groupHandles();
  const [other] = card(secondGroup.id).getAllByRole("button", {
    name: /^拖动原形/
  });
  expect(groupHandles()).toHaveLength(2);
  expect(
    card(firstGroup.id).queryByRole("button", { name: /^拖动复数/ })
  ).toBeNull();
  const transferred = new Map<string, string>();
  const dataTransfer = {
    setData: (type: string, value: string) => transferred.set(type, value),
    getData: (type: string) => transferred.get(type) ?? "",
    get types() {
      return [...transferred.keys()];
    }
  };

  const endRow = end!.closest("tr")!;
  fireEvent.dragStart(start!, { dataTransfer });
  fireEvent.dragOver(endRow, { dataTransfer });
  expect(endRow).not.toHaveClass("is-drag-over-after");
  expect(endRow.nextElementSibling).toHaveClass("is-drag-over-after");
  fireEvent.dragEnd(start!, { dataTransfer });
  fireEvent.dragStart(end!, { dataTransfer });
  fireEvent.drop(other!.closest("tr")!, { dataTransfer });
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.dragEnd(end!, { dataTransfer });
  fireEvent.dragStart(end!, { dataTransfer });
  fireEvent.dragOver(start!.closest("tr")!, { dataTransfer });
  fireEvent.drop(start!.closest("tr")!, { dataTransfer });
  expect(onChange).toHaveBeenCalledTimes(1);
  const next = onChange.mock.calls[0]![0];
  expect(next.pos[0]!.form_groups[0]!.members).toEqual([
    firstGroup.members[2],
    firstGroup.members[1],
    firstGroup.members[0]
  ]);
  expect(next.pos[0]!.form_groups[1]).toEqual(forms.pos[0]!.form_groups[1]);
  expect(next.contents).toEqual(forms.contents);
  expect(next.pos[0]!.forms).toEqual(forms.pos[0]!.forms);

  fireEvent.keyDown(end!, { key: "ArrowUp" });
  expect(onChange).toHaveBeenCalledTimes(2);
  expect(onChange).toHaveBeenLastCalledWith(next);
  fireEvent.click(within(endRow).getByRole("button", { name: "复制英美音标" }));
  expect(start).toBeDisabled();
  expect(end).toBeDisabled();
  fireEvent.keyDown(end!, { key: "ArrowUp" });
  expect(onChange).toHaveBeenCalledTimes(2);
  client.clear();
});

it.each(["words", "lexicon-next"])(
  "%s 复用的共享词形弹窗不再提供独立编辑，仍可删除或新增标签",
  async (entry) => {
    const catalog = {
      ...partOfSpeechCatalogFixture,
      form_sharing: { revision: 1, groups: [] }
    };
    catalogState.data = catalog;
    const initial = formsFixture({
      forms: [
        commonFormFixture(),
        commonFormFixture({ id: uuidFromInt(901), form_type: "plural" })
      ]
    });
    const original = applyFormsStructure(
      { forms_format: "shared_v1", contents: [], pos: [] },
      initial
    ) as SharedFormsStepContentV3;
    const stableVariantIds = createStableVariantIdFactory(initial, []);
    const forms = assignSharedFormContent(
      original,
      original.contents[0]!.id,
      original.pos[0]!.forms[1]!.id,
      stableVariantIds
    );
    const client = new QueryClient();
    client.setQueryData(["part-of-speech-config", "catalog"], catalog);
    render(
      <QueryClientProvider client={client}>
        <FeedbackApp>
          {entry === "lexicon-next" ? (
            <FormsStep
              headword="centre"
              status="draft"
              value={forms}
              saved={forms}
              kind="word"
              locale="en-GB"
              issues={[]}
              onChange={vi.fn()}
              registerLeaveGuard={vi.fn()}
            />
          ) : (
            <V3FormsAndPronunciationStep
              value={expandFormContents(forms)}
              sharedForms={forms}
              onSharedFormsChange={vi.fn()}
              onChange={vi.fn()}
              stableVariantIds={stableVariantIds}
              contentReassignmentAvailable
            />
          )}
        </FeedbackApp>
      </QueryClientProvider>
    );
    fireEvent.click(
      document.querySelector<HTMLButtonElement>("[data-v3-open-content]")!
    );
    const dialog = screen.getByRole("dialog");
    expect(
      within(dialog).queryByRole("button", { name: /^独立编辑/ })
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getAllByRole("button", { name: /^移除.*标签$/ })
    ).toHaveLength(2);
    fireEvent.click(within(dialog).getByRole("button", { name: "新增标签" }));
    const title =
      entry === "lexicon-next" ? "centre · 关联词形标签" : /为.*指派词形标签/;
    expect(await screen.findByText(title)).toBeVisible();
    client.clear();
  }
);
