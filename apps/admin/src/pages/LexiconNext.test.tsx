import { webcrypto } from "node:crypto";
import {
  act,
  fireEvent,
  isInaccessible,
  render,
  screen,
  within,
  waitFor
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryRouter, RouterProvider } from "react-router-dom";
import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi
} from "vitest";
import { HttpError } from "@tsz/api-client";
import { isSharedForms } from "@tsz/shared";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import { adminShellResources } from "@/i18n";
import type {
  NextAgentInput,
  NextAgentResult,
  NextCapabilities,
  NextEntry,
  NextDraft,
  NextDetection,
  NextDetectionInput,
  NextEntryMatchInput,
  NextEntryMatches,
  NextWorkspaceEntry,
  NextSentence,
  NextSentenceDraftChange,
  V3DraftValidationIssue
} from "@tsz/types";
import { bindAdminAuthorizationCache } from "@/lib/adminAuthorization";
import {
  api as profileApi,
  lexiconStudio,
  tokens,
  useAuthStore
} from "@/lib/auth";
import { LexiconNextPage, type LexiconNextRequests } from "./LexiconNext";
import * as voiceEditorSource from "@/features/dictionary/voice-editor/dataSource";

import { partOfSpeechCatalogFixture } from "@/features/dictionary/word-creation/partOfSpeech.test.helper";
import { deferred } from "@/features/dictionary/word-creation/wordCreation.test.helper";
import {
  commonFormFixture,
  ukUsFormFixture,
  formsFixture,
  pronunciationFixture,
  UUIDS
} from "@/features/dictionary/word-creation-v3/fixtures";
import { applyFormsStructure } from "@/features/dictionary/word-creation-v3/sharedFormsModel";
import { emptyFormEditor } from "@/features/lexicon-next/FormsStep";
import { readFileSync } from "node:fs";
import { partOfSpeechDataSource } from "@/features/dictionary/dataSource";
import { partOfSpeechKeys } from "@/features/dictionary/part-of-speech/api";
import * as localDraftStore from "@/features/lexicon-next/localDraftStore";

vi.mock("@/lib/env", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/env")>();
  return { ...actual, env: { ...actual.env, VOICE_PREVIEW: false } };
});
vi.mock("@/features/dictionary/dataSource", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/features/dictionary/dataSource")>();
  return {
    ...actual,
    partOfSpeechDataSource: {
      ...actual.partOfSpeechDataSource,
      catalog: async () => partOfSpeechCatalogFixture
    }
  };
});

const id = "00000000-0000-4000-8000-000000000001";
const caps: NextCapabilities = {
  medium_ownership: true,
  schema_version: 1,
  language_rules_version: "lexicon-next-en-zh-1",
  manual_drafts: true,
  generation: false,
  publishing: false,
  languages: [
    {
      target_language: "en",
      target_locales: ["en-GB", "en-US"],
      medium_locales: ["zh-Hans", "zh-Hant"],
      common_target_locale: "en",
      part_of_speech_codes: ["noun", "verb"]
    }
  ]
};
const entry: NextEntry = {
  medium_locale: "zh-Hans",
  id,
  owner_id: "editor",
  target_language: "en",
  kind: "word",
  revision: 1,
  updated_at: "2026-11-11T00:00:00Z",
  draft: { schema_version: 1, headword: "centre", forms: [], meanings: [] }
};
function requests() {
  return {
    assessment: vi.fn(),
    reviewAssessment: vi.fn(),
    publication: vi.fn(),
    publicationPreview: vi.fn(),
    publish: vi.fn(),
    sentences: vi.fn(),
    sentence: vi.fn(),
    createSentence: vi.fn(),
    saveSentence: vi.fn(),
    equivalentCatalog: vi
      .fn()
      .mockResolvedValue({ registers: [], domains: [] }),
    list: vi.fn(),
    inboundReferences: vi.fn(),
    workspaceEntry: vi.fn().mockResolvedValue(listRow()),
    stats: vi.fn().mockResolvedValue({ total: 0, today: 0, month: 0 }),
    creators: vi.fn().mockResolvedValue([]),
    updaters: vi.fn().mockResolvedValue([]),
    command: vi.fn(),
    annotation: vi.fn(),
    workspaceList: vi.fn().mockResolvedValue({
      items: [],
      pagination: { total: 0, page: 1, page_size: 20, total_pages: 0 }
    }),
    generate: vi.fn(),
    generationCandidates: vi.fn(),
    refreshDictionaryReference: vi.fn(),
    capabilities: vi.fn().mockResolvedValue(caps),
    draftSchema: vi.fn().mockResolvedValue({
      draft_schema_version: 1,
      supported_draft_schema_versions: [1]
    }),
    get: vi.fn().mockResolvedValue(structuredClone(entry)),
    detect: vi
      .fn()
      .mockImplementation(
        async (input: NextDetectionInput): Promise<NextDetection> => ({
          surface: input.surface,
          kind: input.surface.includes(" ") ? "phrase" : "word",
          matches: []
        })
      ),
    matchEntries: vi
      .fn()
      .mockImplementation(
        async (input: NextEntryMatchInput): Promise<NextEntryMatches> => ({
          surface: input.surface,
          items: [],
          pagination: {
            page: input.page ?? 1,
            page_size: input.page_size ?? 20,
            total: 0,
            total_pages: 0
          }
        })
      ),
    create: vi.fn().mockResolvedValue(structuredClone(entry)),
    save: vi.fn().mockImplementation(async (_id, input) => ({
      ...entry,
      revision: input.expected_revision + 1,
      draft: structuredClone(input.draft)
    })),
    view: vi.fn()
  } satisfies LexiconNextRequests;
}
async function chooseLanguage(label: string) {
  const field = label.includes("英语") ? "目标语言" : "媒介语言";
  const languages = within(screen.getByRole("group", { name: "智能词库语言" }));
  const select = languages.getByRole("combobox", { name: field });
  await waitFor(() => expect(select).toBeEnabled());
  fireEvent.mouseDown(select);
  fireEvent.click(
    await screen.findByText(label, {
      selector: ".ui-select-item-option-content"
    })
  );
}
let preferenceGeneration = 0;
const detachCaches: (() => void)[] = [];
afterEach(() => {
  detachCaches.splice(0).forEach((detach) => detach());
  vi.restoreAllMocks();
});
function mount(
  api: LexiconNextRequests,
  path = `/lexicon-next/${id}`,
  staleTime = 0,
  locale: "zh-Hans" | "en-US" | "zh-Hant" = "zh-Hans"
) {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, staleTime },
      mutations: { retry: false }
    }
  });
  detachCaches.push(bindAdminAuthorizationCache(useAuthStore, client));
  const router = createMemoryRouter(
    [
      {
        path: "/lexicon-next/:entryId?",
        element: <LexiconNextPage requests={api} />
      },
      { path: "/words", element: <p>旧库页面</p> }
    ],
    { initialEntries: [path] }
  );
  const rendered = render(
    <InterfaceI18nProvider locale={locale} resources={adminShellResources}>
      <QueryClientProvider client={client}>
        <header>
          <div id="console-header-tools" />
        </header>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
  return { client, router, unmount: rendered.unmount };
}
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const createEntryAction =
  /^(创建空白草稿|创建草稿|另建同形词…|重试创建|重新保存标注)$/;
const stepButton = (name: string | RegExp) =>
  within(screen.getByRole("navigation", { name: "词条编辑步骤" })).getByRole(
    "button",
    { name }
  );
// 大型词形表单按唯一动作文字定位，避免每一步遍历全页计算按钮可及名。
const textAction = (name: string) => {
  const targets = [
    ...new Set(
      screen
        .getAllByText(name, { exact: true })
        .map((element) => element.closest("button"))
        .filter(
          (element): element is HTMLButtonElement =>
            !!element && !isInaccessible(element)
        )
    )
  ];
  expect(targets).toHaveLength(1);
  const target = targets[0]!;
  expect(target).toBeVisible();
  return target!;
};

async function waitForEntryReady() {
  await screen.findByTestId("lexicon-next-editor");
  const languages = within(screen.getByRole("group", { name: "智能词库语言" }));
  await waitFor(() =>
    expect(languages.getByRole("combobox", { name: "媒介语言" })).toBeEnabled()
  );
}

// 在覆盖率模式下，多次切换步骤或重新挂载编辑器的流程可能超过 5 秒。
// 沿用长流程的 15 秒总时限，单次查询和 waitFor 仍使用默认时限。
it.each([
  {
    locale: "en-US",
    save: "Save draft",
    next: "Next: Meanings and examples",
    saved: "Draft saved",
    full: "Save full draft",
    previous: "Previous step",
    preview: "Next: Preview",
    headword: "Entry",
    conflict:
      "The server version has changed. Your local draft was kept. Compare versions before continuing.",
    compare: "Compare server version",
    dialog: "Compare drafts"
  },
  {
    locale: "zh-Hant",
    save: "儲存草稿",
    next: "下一步：詞義與例句",
    saved: "草稿已儲存",
    full: "儲存完整草稿",
    previous: "上一步",
    preview: "下一步：預覽",
    headword: "詞條",
    conflict: "伺服器版本已更新。本機草稿已保留，請先比較版本。",
    compare: "比較伺服器版本",
    dialog: "比較草稿"
  }
] as const)(
  "主编辑器的保存、步骤切换和冲突处理跟随界面语言 $locale",
  async (copy) => {
    const api = requests();
    api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
    mount(api, undefined, 0, copy.locale);

    const save = await screen.findByRole("button", {
      name: copy.save
    });
    expect(save).toBeDisabled();
    const add = await screen.findByRole("button", {
      name: copy.locale === "en-US" ? "Add part of speech" : "新增詞性"
    });
    fireEvent.click(add);
    fireEvent.click(
      await screen.findByRole("menuitem", {
        name: copy.locale === "en-US" ? /^noun$/i : "名词"
      })
    );
    await waitFor(() => expect(save).toBeEnabled());
    expect(
      window.dispatchEvent(new Event("beforeunload", { cancelable: true }))
    ).toBe(false);
    fireEvent.click(save);
    expect(await screen.findByText(copy.saved)).toBeVisible();
    expect(
      window.dispatchEvent(new Event("beforeunload", { cancelable: true }))
    ).toBe(true);
    expect(api.save).toHaveBeenCalledWith(
      id,
      expect.objectContaining({ expected_revision: 1 })
    );

    const action = (name: string) => {
      const target = textAction(name);
      expect(target).toHaveAccessibleName(name);
      return target;
    };
    fireEvent.click(action(copy.next));
    expect(action(copy.previous)).toBeVisible();
    expect(action(copy.full)).toBeDisabled();

    api.save.mockRejectedValueOnce(new HttpError(409, "rejected"));
    fireEvent.click(action(copy.preview));
    fireEvent.change(screen.getByRole("textbox", { name: copy.headword }), {
      target: { value: "local centre" }
    });
    fireEvent.click(action(copy.full));
    expect(await screen.findByText(copy.conflict)).toBeVisible();
    const compare = await waitFor(() => {
      const target = action(copy.compare);
      expect(target).toBeEnabled();
      return target;
    });
    fireEvent.click(compare);
    expect(await screen.findByText(copy.dialog)).toBeVisible();
  },
  15_000
);

it("英文新建词条时检测反馈与确认操作采用英文", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  mount(api, "/lexicon-next/new", 0, "en-US");

  const surface = await screen.findByRole("searchbox", {
    name: "Enter a word or phrase"
  });
  fireEvent.keyDown(surface, { key: "Enter" });
  fireEvent.keyUp(surface, { key: "Enter" });
  expect(surface).toHaveAccessibleDescription("Enter a word or phrase");
  expect(api.detect).not.toHaveBeenCalled();
  fireEvent.change(surface, { target: { value: "centre" } });
  fireEvent.keyDown(surface, { key: "Enter" });
  expect(
    await screen.findByText("No matches in the built-in dictionary")
  ).toBeVisible();
  expect(
    screen.getByText("No matching entries in the smart lexicon.")
  ).toBeVisible();
  const confirm = await screen.findByRole("button", {
    name: "Create blank draft"
  });
  expect(api.create).not.toHaveBeenCalled();
  fireEvent.click(confirm);
  await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
  expect(
    await screen.findByRole("button", { name: "Save draft" })
  ).toBeVisible();
});

it("编辑器不展示词条类型和草稿版本状态", async () => {
  mount(requests());
  await waitForEntryReady();
  expect(screen.queryByText("单词 · 英语")).toBeNull();
  expect(screen.queryByText("版本 1")).toBeNull();
  expect(screen.queryByText("草稿版本 1")).toBeNull();
});

it("进入基础步骤时重新读取内置词典", async () => {
  const api = requests();
  api.get.mockResolvedValue({
    ...entry,
    creation_detection: {
      surface: "Colour",
      kind: "word",
      matches: [
        {
          id: "dictionary:colour:noun",
          term: "colour",
          part_of_speech: "noun",
          glosses: ["stale snapshot"],
          forms: [{ text: "colours", tags: ["plural"] }],
          phonetics: [{ ipa: "/ˈkʌlə/", tags: ["UK"] }],
          source_name: "Test dictionary",
          source_version: "v1"
        }
      ]
    },
    draft: {
      ...entry.draft,
      headword: "Colour"
    }
  });
  api.detect.mockResolvedValue({
    surface: "Colour",
    kind: "word",
    matches: [
      {
        id: "dictionary:colour:noun-current",
        term: "colour",
        part_of_speech: "noun",
        glosses: ["visible hue"],
        forms: [{ text: "colours", tags: ["plural"] }],
        phonetics: [{ ipa: "/ˈkʌlə/", tags: ["UK"] }],
        source_name: "Current dictionary",
        source_version: "v2"
      }
    ]
  });
  mount(api);
  await waitForEntryReady();

  const basics = stepButton("词条信息");
  expect(basics).toBeEnabled();
  fireEvent.click(basics);

  expect(screen.getByRole("heading", { name: /Colour/ })).toBeVisible();
  expect(screen.queryByRole("textbox", { name: "词条文本" })).toBeNull();
  expect(await screen.findByText("visible hue")).toBeVisible();
  expect(screen.queryByText("stale snapshot")).toBeNull();
  expect(api.detect).toHaveBeenCalledWith({
    target_language: "en",
    surface: "Colour"
  });
  expect(screen.getByText("colours")).toBeVisible();
  expect(button("下一步：词形与发音")).toBeVisible();
});

it("词典目录按记录切换同词性释义、读音和来源，保留原文及草稿对照", async () => {
  const api = requests();
  const match = {
    term: "centre",
    part_of_speech: "noun",
    forms: [],
    phonetics: [],
    source_name: "First source",
    source_version: "v1"
  };
  api.detect.mockResolvedValue({
    surface: "centre",
    kind: "word",
    matches: [
      { ...match, id: "a", glosses: ["a point in the middle"] },
      {
        ...match,
        id: "b",
        source_name: "Second source",
        source_version: "v2",
        glosses: [
          "a place",
          "an organisation",
          "a place",
          "another meaning",
          "a place"
        ],
        forms: [{ text: "centres", tags: ["plural", "opaque-tag"] }],
        phonetics: [{ ipa: "/test/", tags: ["General-American"] }]
      }
    ]
  });
  mount(api, `/lexicon-next/${id}?step=basics`);
  const tabs = within(
    await screen.findByRole("tablist", { name: "词典匹配" })
  ).getAllByRole("tab");
  expect(tabs).toHaveLength(2);
  expect(tabs[0]).toHaveAttribute("aria-selected", "true");
  expect(screen.getByText(/First source/)).toBeVisible();
  fireEvent.keyDown(tabs[0]!, { key: "ArrowDown" });
  expect(tabs[1]).toHaveFocus();
  expect(screen.queryByText(/First source/)).toBeNull();
  expect(screen.getByText(/Second source/)).toHaveTextContent("v2");
  const panel = within(screen.getByRole("tabpanel"));
  expect(panel.getByText(/通用美音/)).toBeVisible();
  expect(panel.getByText(/复数.*opaque-tag/)).toBeVisible();
  expect(panel.getAllByText("a place")).toHaveLength(1);
  expect(panel.queryByText("another meaning")).toBeNull();
  expect(panel.getByText("原文出现 3 次")).toBeVisible();
  fireEvent.click(button("查看重复原文"));
  expect(panel.getAllByText("a place")).toHaveLength(2);
  fireEvent.click(button(/展开其余 2 条释义/));
  expect(panel.getAllByText("a place")).toHaveLength(3);
  fireEvent.click(button("合并相同文本"));
  expect(panel.getByText("原文出现 3 次")).toBeVisible();
  expect(panel.getByText("another meaning")).toBeVisible();
  fireEvent.click(button("对照草稿"));
  expect(screen.getByRole("region", { name: "草稿预览" })).toHaveTextContent(
    "centre"
  );
  expect(panel.getByText("another meaning")).toBeVisible();
  fireEvent.click(button("返回匹配列表"));
  expect(screen.getByRole("tab", { selected: true })).toHaveTextContent(
    "a place"
  );
  fireEvent.click(button("下一条匹配"));
  expect(screen.getByRole("tab", { selected: true })).toHaveTextContent(
    "a point"
  );
  expect(screen.queryByText("another meaning")).toBeNull();
  expect(api.detect).toHaveBeenCalledTimes(1);
  expect(api.save).not.toHaveBeenCalled();
  expect(api.create).not.toHaveBeenCalled();
});

it("词典目录在没有词典权限时复用已有快照，不遗漏无释义或异形记录", async () => {
  const api = requests();
  useAuthStore.setState({
    profile: {
      ...useAuthStore.getState().profile!,
      permissions: ["words.access"]
    }
  });
  const match = {
    part_of_speech: "noun",
    glosses: [],
    forms: [],
    phonetics: [],
    source_name: "Snapshot",
    source_version: "2026"
  };
  api.get.mockResolvedValue({
    ...entry,
    creation_detection: {
      kind: "word",
      surface: "centre",
      matches: [
        { ...match, id: "1", term: "centre" },
        {
          ...match,
          id: "2",
          term: "center",
          forms: [{ text: "centers", tags: ["plural"] }]
        }
      ]
    }
  });
  mount(api, `/lexicon-next/${id}?step=basics`);
  const tablist = within(
    await screen.findByRole("tablist", { name: "词典匹配" })
  );
  expect(screen.getByText("创建时快照")).toBeVisible();
  expect(
    within(screen.getByRole("tabpanel")).getByText("暂无释义")
  ).toBeVisible();
  fireEvent.click(tablist.getByRole("tab", { name: /center/ }));
  expect(
    within(screen.getByRole("tabpanel")).getByText("centers")
  ).toBeVisible();
  expect(api.detect).not.toHaveBeenCalled();
});

it("回看空词典不会引导重复创建，仍能进入词形步骤", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  mount(api, "/lexicon-next/" + id + "?step=basics");
  await screen.findByText("内置词典未收录");
  expect(screen.queryByText(/创建空白草稿/)).toBeNull();
  fireEvent.click(button("下一步：词形与发音"));
  expect(await screen.findByRole("button", { name: "添加词性" })).toBeVisible();
  expect(api.create).not.toHaveBeenCalled();
});

const accountChoice = {
  target_language: "en",
  target_locale: "en-US",
  medium_locale: "zh-Hant"
};
function withAccountChoice(value: typeof accountChoice | null) {
  useAuthStore.getState().setProfile({
    ...useAuthStore.getState().profile!,
    preferences: {
      ...useAuthStore.getState().profile!.preferences,
      lexicon_languages: value
    }
  });
}

it("账号值优先于旧浏览器记忆；无缓存的新客户端从账号恢复且首个请求正确", async () => {
  withAccountChoice(accountChoice);
  const key = "tsz:admin:lexicon-languages:v1:editor:en";
  localStorage.setItem(
    key,
    JSON.stringify({ target_locale: "en-GB", medium_locale: "zh-Hans" })
  );
  const api = requests();
  const first = mount(api, "/lexicon-next");
  await screen.findByRole("combobox", { name: "目标语言" });
  expect(
    screen.getByRole("combobox", { name: "目标语言" }).closest(".ui-select")
  ).toHaveTextContent("美式英语");
  expect(api.workspaceList).toHaveBeenCalledExactlyOnceWith({
    target_language: "en",
    medium_locale: "zh-Hant",
    page: 1,
    page_size: 20
  });
  first.unmount();
  localStorage.removeItem(key);
  const another = requests();
  mount(another, "/lexicon-next");
  await screen.findByRole("combobox", { name: "媒介语言" });
  expect(
    screen.getByRole("combobox", { name: "媒介语言" }).closest(".ui-select")
  ).toHaveTextContent("繁体中文");
  expect(another.workspaceList).toHaveBeenCalledExactlyOnceWith({
    target_language: "en",
    medium_locale: "zh-Hant",
    page: 1,
    page_size: 20
  });
  expect(profileApi.profile).not.toHaveBeenCalled();
  expect(profileApi.updateProfilePreferences).not.toHaveBeenCalled();
});

it("旧链接只覆盖当前视图，不把旧组合反写账号", async () => {
  withAccountChoice(accountChoice);
  const linked = mount(
    requests(),
    "/lexicon-next?target_locale=en-GB&medium_locale=zh-Hans"
  );
  await screen.findByRole("combobox", { name: "目标语言" });
  expect(
    screen.getByRole("combobox", { name: "目标语言" }).closest(".ui-select")
  ).toHaveTextContent("英式英语");
  linked.unmount();
  mount(requests(), "/lexicon-next");
  await screen.findByRole("combobox", { name: "目标语言" });
  expect(
    screen.getByRole("combobox", { name: "目标语言" }).closest(".ui-select")
  ).toHaveTextContent("美式英语");
  expect(profileApi.updateProfilePreferences).not.toHaveBeenCalled();
  expect(
    useAuthStore.getState().profile!.preferences.lexicon_languages
  ).toEqual(accountChoice);
});

it("账号模式下取消切换不保存，确认离页后才保存生效的组合", async () => {
  withAccountChoice(accountChoice);
  const api = requests();
  api.get.mockResolvedValue({ ...entry, medium_locale: "zh-Hant" });
  mount(api, `/lexicon-next/${id}?target_locale=en-US&medium_locale=zh-Hant`);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^预览/));
  fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
    target: { value: "local kept" }
  });
  await chooseLanguage("简体中文");
  fireEvent.click(await screen.findByRole("button", { name: "继续编辑" }));
  expect(profileApi.updateProfilePreferences).not.toHaveBeenCalled();
  await chooseLanguage("简体中文");
  fireEvent.click(
    await screen.findByRole("button", { name: "放弃修改并离开" })
  );
  await waitFor(() =>
    expect(profileApi.updateProfilePreferences).toHaveBeenCalledExactlyOnceWith(
      { lexicon_languages: { ...accountChoice, medium_locale: "zh-Hans" } }
    )
  );
  expect(api.save).not.toHaveBeenCalled();
});

it("账号读取失败不加载错误范围，读取和保存均可重试", async () => {
  withAccountChoice(accountChoice);
  const confirmed = useAuthStore.getState().profile!;
  useAuthStore.getState().setProfile({
    ...confirmed,
    preferences: { ...confirmed.preferences, lexicon_languages: undefined }
  });
  vi.mocked(profileApi.profile)
    .mockRejectedValueOnce(new Error("offline read"))
    .mockResolvedValueOnce(confirmed);
  const api = requests();
  mount(api, "/lexicon-next");
  await screen.findByText("读取账号语言选择失败");
  expect(api.workspaceList).not.toHaveBeenCalled();
  fireEvent.click(button("重试读取"));
  await screen.findByRole("combobox", { name: "目标语言" });
  vi.mocked(profileApi.updateProfilePreferences).mockRejectedValueOnce(
    new Error("offline save")
  );
  await chooseLanguage("英式英语");
  await screen.findByText("语言选择尚未保存到账号");
  expect(
    screen.getByRole("combobox", { name: "目标语言" }).closest(".ui-select")
  ).toHaveTextContent("英式英语");
  fireEvent.click(button("重试保存语言"));
  await waitFor(() =>
    expect(screen.queryByText("语言选择尚未保存到账号")).toBeNull()
  );
  expect(
    useAuthStore.getState().profile!.preferences.lexicon_languages
  ).toEqual({ ...accountChoice, target_locale: "en-GB" });
});

it("顶栏媒介语言保留繁体中文选项但暂不允许选中", async () => {
  const api = requests();
  const { router } = mount(api, "/lexicon-next");
  const medium = await screen.findByRole("combobox", { name: "媒介语言" });
  await chooseLanguage("繁体中文");
  expect(medium.closest(".ui-select")).toHaveTextContent("简体中文");
  expect(
    new URLSearchParams(router.state.location.search).get("medium_locale")
  ).toBe("zh-Hans");
  expect(
    screen
      .getByText("繁体中文", { selector: ".ui-select-item-option-content" })
      .closest(".ui-select-item-option")
  ).toHaveClass("ui-select-item-option-disabled");
});

it("语言选择在离开重进和整页重新挂载后恢复，首个请求即使用记忆范围", async () => {
  const api = requests();
  const first = mount(api, "/lexicon-next?medium_locale=zh-Hant");
  await screen.findByRole("combobox", { name: "目标语言" });
  await chooseLanguage("美式英语");
  await act(() => first.router.navigate("/words"));
  api.workspaceList.mockClear();
  await act(() => first.router.navigate("/lexicon-next"));
  await screen.findByRole("combobox", { name: "目标语言" });
  expect(
    screen.getByRole("combobox", { name: "目标语言" }).closest(".ui-select")
  ).toHaveTextContent("美式英语");
  expect(api.workspaceList).toHaveBeenCalledExactlyOnceWith({
    target_language: "en",
    medium_locale: "zh-Hant",
    page: 1,
    page_size: 20
  });
  first.unmount();
  const reloaded = requests();
  mount(reloaded, "/lexicon-next");
  await screen.findByRole("combobox", { name: "媒介语言" });
  expect(
    screen.getByRole("combobox", { name: "媒介语言" }).closest(".ui-select")
  ).toHaveTextContent("繁体中文");
  expect(reloaded.workspaceList).toHaveBeenCalledExactlyOnceWith({
    target_language: "en",
    medium_locale: "zh-Hant",
    page: 1,
    page_size: 20
  });
});

it("显式链接优先并更新记忆，不同账号的默认选择隔离", async () => {
  const initial = mount(
    requests(),
    "/lexicon-next?target_locale=en-US&medium_locale=zh-Hant"
  );
  await screen.findByRole("combobox", { name: "媒介语言" });
  initial.unmount();
  const linked = mount(
    requests(),
    "/lexicon-next?target_locale=en-GB&medium_locale=zh-Hans"
  );
  await screen.findByRole("combobox", { name: "媒介语言" });
  linked.unmount();
  const remembered = mount(requests(), "/lexicon-next");
  await screen.findByRole("combobox", { name: "目标语言" });
  expect(
    screen.getByRole("combobox", { name: "目标语言" }).closest(".ui-select")
  ).toHaveTextContent("英式英语");
  await chooseLanguage("美式英语");
  await act(() =>
    remembered.router.navigate(
      "/lexicon-next?target_locale=en-US&medium_locale=zh-Hant"
    )
  );
  remembered.unmount();
  act(() =>
    useAuthStore.setState({
      profile: { ...useAuthStore.getState().profile!, id: "another-editor" }
    })
  );
  const another = mount(requests(), "/lexicon-next");
  await screen.findByRole("combobox", { name: "媒介语言" });
  expect(
    screen.getByRole("combobox", { name: "媒介语言" }).closest(".ui-select")
  ).toHaveTextContent("简体中文");
  another.unmount();
  act(() =>
    useAuthStore.setState({
      profile: { ...useAuthStore.getState().profile!, id: "editor" }
    })
  );
  mount(requests(), "/lexicon-next");
  await screen.findByRole("combobox", { name: "目标语言" });
  expect(
    screen.getByRole("combobox", { name: "目标语言" }).closest(".ui-select")
  ).toHaveTextContent("美式英语");
  expect(
    screen.getByRole("combobox", { name: "媒介语言" }).closest(".ui-select")
  ).toHaveTextContent("繁体中文");
});

it("取消跨媒介离页不会覆盖记忆，裸链接返回仍保护未保存稿", async () => {
  const api = requests();
  api.get.mockResolvedValue({ ...entry, medium_locale: "zh-Hant" });
  const active = mount(
    api,
    `/lexicon-next/${id}?target_locale=en-US&medium_locale=zh-Hant`
  );
  await waitForEntryReady();
  fireEvent.click(stepButton(/^预览/));
  fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
    target: { value: "local kept" }
  });
  await chooseLanguage("简体中文");
  fireEvent.click(await screen.findByRole("button", { name: "继续编辑" }));
  await act(() => active.router.navigate(`/lexicon-next/${id}`));
  fireEvent.click(await screen.findByRole("button", { name: "继续编辑" }));
  expect(screen.getByRole("textbox", { name: "词条" })).toHaveValue(
    "local kept"
  );
  active.unmount();
  mount(requests(), "/lexicon-next");
  await screen.findByRole("combobox", { name: "媒介语言" });
  expect(
    screen.getByRole("combobox", { name: "媒介语言" }).closest(".ui-select")
  ).toHaveTextContent("繁体中文");
});

it("损坏或已不支持的记忆退回默认，存储不可用时仍能选择", async () => {
  const key = "tsz:admin:lexicon-languages:v1:editor:en";
  localStorage.setItem(key, "{broken");
  const broken = mount(requests(), "/lexicon-next");
  await screen.findByRole("combobox", { name: "目标语言" });
  expect(
    screen.getByRole("combobox", { name: "目标语言" }).closest(".ui-select")
  ).toHaveTextContent("英式英语");
  broken.unmount();
  localStorage.setItem(
    key,
    JSON.stringify({ target_locale: "fr", medium_locale: "en" })
  );
  const stale = mount(requests(), "/lexicon-next");
  await screen.findByRole("combobox", { name: "媒介语言" });
  expect(
    screen.getByRole("combobox", { name: "媒介语言" }).closest(".ui-select")
  ).toHaveTextContent("简体中文");
  stale.unmount();
  const read = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new DOMException("denied", "SecurityError");
  });
  const write = vi
    .spyOn(Storage.prototype, "setItem")
    .mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
  try {
    mount(requests(), "/lexicon-next");
    await screen.findByRole("combobox", { name: "目标语言" });
    await chooseLanguage("美式英语");
    expect(
      screen.getByRole("combobox", { name: "目标语言" }).closest(".ui-select")
    ).toHaveTextContent("美式英语");
  } finally {
    read.mockRestore();
    write.mockRestore();
  }
});

it("顶栏语言组合贯穿列表、新建、编辑和返回，离开智能词库后移除", async () => {
  grantListPermissions();
  const api = requests();
  const boundEntry = { ...entry, medium_locale: "zh-Hant" };
  api.create.mockResolvedValue(boundEntry);
  api.get.mockResolvedValue(boundEntry);
  const { router } = mount(api, "/lexicon-next?medium_locale=zh-Hant");
  await screen.findByRole("button", { name: "创建词条" });
  await chooseLanguage("美式英语");
  await waitFor(() =>
    expect(api.stats).toHaveBeenLastCalledWith({
      target_language: "en",
      medium_locale: "zh-Hant"
    })
  );
  fireEvent.click(button("创建词条"));
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "centre" }
  });
  fireEvent.click(button("检测词条"));
  fireEvent.click(await screen.findByRole("button", { name: "创建空白草稿" }));
  await screen.findByTestId("lexicon-next-editor");
  const languages = within(screen.getByRole("banner"));
  expect(
    languages.getByRole("combobox", { name: "目标语言" }).closest(".ui-select")
  ).toHaveTextContent("美式英语");
  expect(
    languages.getByRole("combobox", { name: "媒介语言" }).closest(".ui-select")
  ).toHaveTextContent("繁体中文");
  fireEvent.click(stepButton(/^词义与例句/));
  expect(screen.getByRole("button", { name: "添加词义" })).toBeVisible();
  fireEvent.click(stepButton(/^预览/));
  expect(
    languages.getByRole("combobox", { name: "目标语言" }).closest(".ui-select")
  ).toHaveTextContent("美式英语");
  expect(
    languages.getByRole("combobox", { name: "媒介语言" }).closest(".ui-select")
  ).toHaveTextContent("繁体中文");
  fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
  await screen.findByRole("button", { name: "创建词条" });
  expect(
    new URLSearchParams(router.state.location.search).get("target_locale")
  ).toBe("en-US");
  expect(
    new URLSearchParams(router.state.location.search).get("medium_locale")
  ).toBe("zh-Hant");
  await act(() => router.navigate("/words"));
  expect(screen.queryByRole("group", { name: "智能词库语言" })).toBeNull();
});

it("创建 guilty 时识别词典的 adj 并生成形容词和名词模板", async () => {
  const api = requests();
  const guilty = { ...entry, draft: { ...entry.draft, headword: "guilty" } };
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  api.create.mockResolvedValue(guilty);
  api.get.mockResolvedValue(guilty);
  api.detect.mockResolvedValue({
    surface: "guilty",
    kind: "word",
    matches: ["adj", "noun"].map((pos) => ({
      id: `dictionary:guilty:${pos}`,
      term: "guilty",
      part_of_speech: pos,
      glosses: [],
      forms: [],
      phonetics: [],
      source_name: "fixture-dictionary",
      source_version: "1"
    })),
    part_of_speech_mappings: [
      {
        source_code: "adj",
        part_of_speech: "adjective",
        base_form_only: false
      },
      { source_code: "noun", part_of_speech: "noun", base_form_only: false }
    ]
  });
  mount(api, "/lexicon-next/new");
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "guilty" }
  });
  fireEvent.click(button("检测词条"));
  const confirm = await screen.findByRole("button", { name: "创建草稿" });
  expect(await screen.findByText("形容词", { exact: true })).toBeVisible();
  fireEvent.click(confirm);

  await screen.findByTestId("lexicon-next-editor");
  expect(await screen.findByText("比较级", { exact: true })).toBeVisible();
  expect(screen.getByText("最高级", { exact: true })).toBeVisible();
  fireEvent.click(screen.getByRole("tab", { name: /名词/ }));
  expect(await screen.findByText("复数", { exact: true })).toBeVisible();
  fireEvent.click(stepButton(/^词义与例句/));

  expect(await screen.findByRole("tab", { name: "形容词" })).toBeVisible();
  expect(screen.getByRole("tab", { name: "名词" })).toBeVisible();
});

it("创建完成后不等待列表统计刷新再进入编辑器", async () => {
  const api = requests();
  api.stats.mockReturnValue(new Promise(() => undefined));
  api.creators.mockReturnValue(new Promise(() => undefined));
  const { router } = mount(api, "/lexicon-next");
  await screen.findByRole("button", { name: "创建词条" });
  await act(() => router.navigate("/lexicon-next/new"));
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "centre" }
  });
  fireEvent.click(button("检测词条"));
  fireEvent.click(await screen.findByRole("button", { name: "创建空白草稿" }));
  await waitForEntryReady();
  expect(api.create).toHaveBeenCalledOnce();
  expect(router.state.location.pathname).toBe(`/lexicon-next/${id}`);
  expect(stepButton(/^词形与发音/)).toBeVisible();
});

it("创建后词形步骤的自动词性草稿保护面包屑离开", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  api.detect.mockResolvedValue({
    surface: "watershed",
    kind: "word",
    matches: [
      {
        id: "dictionary:watershed:noun",
        term: "watershed",
        part_of_speech: "noun",
        glosses: [],
        forms: [],
        phonetics: [],
        source_name: "test",
        source_version: "1"
      }
    ]
  });
  const { router } = mount(
    api,
    "/lexicon-next?target_language=en&target_locale=en-GB&medium_locale=zh-Hans"
  );
  await screen.findByRole("button", { name: "创建词条" });
  fireEvent.click(button("创建词条"));
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "watershed" }
  });
  fireEvent.click(button("检测词条"));
  expect(await screen.findByText(/词性.*词形模板.*移除/)).toBeVisible();
  fireEvent.click(await screen.findByRole("button", { name: "创建草稿" }));
  await screen.findByTestId("lexicon-next-editor");
  await waitFor(() =>
    expect(
      document.querySelector(".word-forms-tabs .word-pos-tab-label")
    ).toHaveTextContent("名词")
  );
  fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
  await screen.findByText(
    "当前有未保存修改。选择“继续编辑”保留草稿，或选择“放弃修改并离开”。"
  );
  expect(router.state.location.pathname).toBe(`/lexicon-next/${id}`);
  fireEvent.click(button("继续编辑"));
  expect(screen.getByTestId("lexicon-next-editor")).toBeVisible();
  fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "放弃修改并离开" })
  );
  await screen.findByRole("button", { name: "创建词条" });
  expect(router.state.location.pathname).toBe("/lexicon-next");
});

it("保存请求进行中，浏览器返回不能绕过语言锁", async () => {
  const api = requests();
  let finish!: (value: NextEntry) => void;
  api.save.mockReturnValue(
    new Promise((resolve) => {
      finish = resolve;
    })
  );
  const { router } = mount(api);
  await waitForEntryReady();
  await chooseLanguage("美式英语");
  fireEvent.click(stepButton(/^预览/));
  fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
    target: { value: "center" }
  });
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
  await act(() => router.navigate(-1));
  expect(
    new URLSearchParams(router.state.location.search).get("target_locale")
  ).toBe("en-US");
  fireEvent.click(await screen.findByRole("button", { name: "继续编辑" }));
  await act(async () =>
    finish({
      ...entry,
      revision: 2,
      draft: { ...entry.draft, headword: "center" }
    })
  );
  await waitForEntryReady();
  expect(
    screen.getByRole("combobox", { name: "目标语言" }).closest(".ui-select")
  ).toHaveTextContent("美式英语");
});

it("humor 旧稿缺少语法结构时可直接切换口音，编辑模板后才提示保留草稿", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({
    ...caps,
    form_editor: true,
    grammar_structures: true,
    definition_details: true
  });
  api.get.mockResolvedValue({
    ...entry,
    revision: 3,
    draft: {
      ...entry.draft,
      headword: "humor",
      form_editor: applyFormsStructure(emptyFormEditor(), formsFixture()),
      meanings: [
        {
          id: "meaning",
          part_of_speech: "noun",
          definitions: [
            {
              id: "def",
              locale: "en",
              style: "definition",
              text: "a sense of humor"
            }
          ],
          equivalents: []
        }
      ]
    }
  });
  const { router } = mount(
    api,
    `/lexicon-next/${id}?target_locale=en-US&step=preview`
  );
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  fireEvent.click(button("语法结构"));
  const field = await screen.findByRole("combobox", {
    name: "语法结构 1 细分词性"
  });
  await waitFor(() => expect(field).toBeEnabled());
  fireEvent.click(button("完成"));
  await chooseLanguage("英式英语");
  expect(screen.queryByRole("dialog", { name: "有未保存修改" })).toBeNull();
  await waitFor(() =>
    expect(router.state.location.search).toContain("target_locale=en-GB")
  );
  expect(button("保存完整草稿")).toBeDisabled();
  fireEvent.click(button("语法结构"));
  fireEvent.mouseDown(
    screen.getByRole("combobox", { name: "语法结构 1 细分词性" })
  );
  fireEvent.click(
    await screen.findByText("可数名词", {
      selector: ".ui-select-item-option-content"
    })
  );
  fireEvent.click(button("完成"));
  expect(button("保存完整草稿")).toBeEnabled();
  await chooseLanguage("美式英语");
  fireEvent.click(
    await screen.findByRole("button", { name: "保留草稿并切换" })
  );
  await waitFor(() =>
    expect(router.state.location.search).toContain("target_locale=en-US")
  );
  fireEvent.click(button("语法结构"));
  expect(
    screen
      .getByRole("combobox", { name: "语法结构 1 细分词性" })
      .closest(".ui-select")
  ).toHaveTextContent("可数名词");
  fireEvent.click(button("完成"));
  expect(api.save).not.toHaveBeenCalled();
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
  expect(api.save.mock.calls[0]![1].draft.grammar_structures).toMatchObject([
    { part_of_speech: "noun", sub_pos: "N-COUNT" }
  ]);
  await waitForEntryReady();
  await chooseLanguage("英式英语");
  await waitFor(() =>
    expect(router.state.location.search).toContain("target_locale=en-GB")
  );
  expect(button("保存完整草稿")).toBeDisabled();
});

it("有未保存修改时切换目标语言需要确认保留草稿", async () => {
  const api = requests();
  const { router } = mount(api, `/lexicon-next/${id}?target_locale=en-GB`);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^预览/));
  fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
    target: { value: "unsaved target locale" }
  });

  await chooseLanguage("美式英语");

  expect(screen.getByRole("dialog", { name: "有未保存修改" })).toBeVisible();
  expect(router.state.location.search).toContain("target_locale=en-GB");

  fireEvent.click(button("继续编辑"));
  expect(screen.getByRole("textbox", { name: "词条" })).toHaveValue(
    "unsaved target locale"
  );

  await chooseLanguage("美式英语");
  fireEvent.click(
    await screen.findByRole("button", { name: "保留草稿并切换" })
  );
  await waitFor(() =>
    expect(router.state.location.search).toContain("target_locale=en-US")
  );
});

it("新建中切换媒介语言清除旧范围匹配，保留输入并重新检测", async () => {
  const api = requests();
  mount(api, "/lexicon-next/new?medium_locale=zh-Hant");
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "centre" }
  });
  fireEvent.click(button("检测词条"));
  await screen.findByRole("button", { name: "创建空白草稿" });
  await chooseLanguage("简体中文");
  expect(screen.getByLabelText("输入单词或短语")).toHaveValue("centre");
  expect(
    screen.queryByRole("button", {
      name: createEntryAction
    })
  ).toBeNull();
  fireEvent.click(button("检测词条"));
  await screen.findByRole("button", { name: "创建空白草稿" });
  expect(api.matchEntries).toHaveBeenLastCalledWith(
    {
      target_language: "en",
      medium_locale: "zh-Hans",
      surface: "centre",
      page: 1,
      page_size: 20
    },
    "word"
  );
});

it("旧API未开放归属能力时不发起词条读写", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, medium_ownership: undefined });
  mount(api);
  await screen.findByText("智能词库手工编辑暂不可用");
  expect(api.get).not.toHaveBeenCalled();
  expect(api.create).not.toHaveBeenCalled();
});

it("深链接归属不匹配时不挂载编辑器，可显式进入词条所属语言", async () => {
  const api = requests();
  api.get.mockResolvedValue({ ...entry, medium_locale: "zh-Hant" });
  const { router } = mount(api);
  await screen.findByText("该词条不属于当前媒介语言");
  expect(screen.queryByRole("button", { name: "添加词义" })).toBeNull();
  fireEvent.click(button("进入词条所属语言"));
  await waitForEntryReady();
  expect(
    new URLSearchParams(router.state.location.search).get("medium_locale")
  ).toBe("zh-Hant");
  fireEvent.click(stepButton(/^预览/));
  fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
    target: { value: "unsaved deep link" }
  });
  await act(() => router.navigate(-1));
  fireEvent.click(await screen.findByRole("button", { name: "继续编辑" }));
  expect(screen.getByRole("textbox", { name: "词条" })).toHaveValue(
    "unsaved deep link"
  );
  expect(
    new URLSearchParams(router.state.location.search).get("medium_locale")
  ).toBe("zh-Hant");
});

it("编辑中切换媒介语言保留编辑页，并按词条原媒介语言编辑保存", async () => {
  const api = requests();
  api.get.mockResolvedValue({
    ...entry,
    medium_locale: "zh-Hant",
    draft: {
      ...entry.draft,
      meanings: [
        {
          id: "meaning",
          part_of_speech: null,
          definitions: [
            {
              id: "definition",
              locale: "zh-Hant",
              text: "繁体内容",
              style: "definition"
            }
          ],
          equivalents: []
        }
      ]
    }
  });
  const { router } = mount(
    api,
    `/lexicon-next/${id}?target_locale=en-GB&medium_locale=zh-Hant`
  );

  await waitForEntryReady();
  await chooseLanguage("简体中文");

  expect(router.state.location.pathname).toBe(`/lexicon-next/${id}`);
  expect(
    new URLSearchParams(router.state.location.search).get("medium_locale")
  ).toBe("zh-Hans");
  expect(
    screen.getByText("当前词条归属繁体中文，仍按该媒介语编辑和保存。")
  ).toBeVisible();

  fireEvent.click(stepButton(/^词义与例句/));
  const definition = await screen.findByRole("textbox", {
    name: "中文释义 1"
  });
  fireEvent.change(definition, { target: { value: "保存后的繁体内容" } });
  fireEvent.click(button("保存完整草稿"));

  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
  expect(api.save.mock.calls[0]![1].draft.meanings[0].definitions).toEqual([
    expect.objectContaining({
      locale: "zh-Hant",
      text: "保存后的繁体内容"
    })
  ]);
});

it("刷新编辑页后保留当前步骤", async () => {
  const api = requests();
  const mounted = mount(
    api,
    `/lexicon-next/${id}?target_locale=en-GB&medium_locale=zh-Hans`
  );
  await waitForEntryReady();
  fireEvent.click(stepButton(/^预览/));
  await waitFor(() =>
    expect(
      new URLSearchParams(mounted.router.state.location.search).get("step")
    ).toBe("preview")
  );
  const refreshedPath =
    mounted.router.state.location.pathname +
    mounted.router.state.location.search;
  mounted.unmount();

  mount(api, refreshedPath);
  await waitForEntryReady();
  expect(stepButton(/^预览/)).toHaveAttribute("aria-current", "step");
});

it("确认跨媒介切换时放弃修改会重载词条草稿", async () => {
  const api = requests();
  api.get.mockResolvedValue({ ...entry, medium_locale: "zh-Hant" });
  mount(api, `/lexicon-next/${id}?target_locale=en-GB&medium_locale=zh-Hant`);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^预览/));
  fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
    target: { value: "未保存内容" }
  });

  await chooseLanguage("简体中文");
  await screen.findByRole("dialog", { name: "有未保存修改" });
  fireEvent.click(button("放弃修改并离开"));

  await screen.findByText("当前词条归属繁体中文，仍按该媒介语编辑和保存。");
  expect(screen.getByRole("textbox", { name: "词条" })).toHaveValue("centre");
});

it("列表名称只显示词头，不展示其他词形和地区标记", async () => {
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [
      listRow({
        target_language: "fr",
        forms: [
          { id: "fr-ca", locale: "fr-CA", text: "central" },
          { id: "en-GB", locale: "en-GB", text: "centre" },
          { id: "en-US", locale: "en-US", text: "center" }
        ]
      })
    ],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  mount(api, "/lexicon-next");
  expect(await screen.findByText("centre")).toBeVisible();
  expect(screen.queryByText("central")).toBeNull();
  expect(screen.queryByText("center")).toBeNull();
  expect(
    screen.getByText("centre").closest(".word-list-name")
  ).toHaveTextContent("centre");
  expect(screen.getByText("centre").closest(".word-list-name")).toHaveAttribute(
    "class",
    "word-list-name"
  );
  expect(screen.queryByRole("img", { name: /美式/ })).toBeNull();
  expect(screen.queryByRole("img", { name: /英式/ })).toBeNull();
  expect(screen.queryByText(/加拿大|法语/)).toBeNull();
});

it("检测展示新版已有草稿、标注与释义，并在创建前要求新标注", async () => {
  const api = requests();
  const createdId = "00000000-0000-4000-8000-000000000003";
  api.create.mockResolvedValue({ ...entry, id: createdId });
  api.matchEntries.mockResolvedValue({
    surface: "center",
    annotation_required: true,
    items: [
      listRow({
        forms: [{ id: "form", locale: "en-US", text: "center" }],
        annotation_visible: true,
        annotation: "2",
        gloss: "已有词条的释义"
      })
    ],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
  });
  mount(api, "/lexicon-next/new");
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "center" }
  });
  fireEvent.click(button("检测词条"));
  const matches = within(
    await screen.findByRole("region", { name: "智能词库匹配结果" })
  );
  expect(matches.getByRole("columnheader", { name: "常见词义" })).toBeVisible();
  expect(matches.getByText("已有词条的释义")).toBeVisible();
  expect(matches.getByText("1 条匹配")).toBeVisible();
  expect(matches.getByText("草稿")).toBeVisible();
  expect(matches.getByText("2", { selector: "sup" })).toBeVisible();
  expect(matches.getByText("center", { selector: "strong" })).toContainElement(
    matches.getByText("2", { selector: "sup" })
  );
  expect(matches.getByRole("link", { name: "继续编辑" })).toHaveAttribute(
    "href",
    `/lexicon-next/${id}?target_language=en&target_locale=en-GB&medium_locale=zh-Hans`
  );
  expect(screen.getByText("内置词典未收录")).toBeVisible();
  expect(api.matchEntries).toHaveBeenCalledExactlyOnceWith(
    {
      medium_locale: "zh-Hans",
      target_language: "en",
      surface: "center",
      page: 1,
      page_size: 20
    },
    "word"
  );
  fireEvent.click(matches.getByRole("button", { name: "另建同形词…" }));
  const firstDialog = await screen.findByRole("dialog");
  fireEvent.click(within(firstDialog).getByRole("button", { name: "取消" }));
  const reopen = matches.getByRole("button", { name: "另建同形词…" });
  await waitFor(() => expect(reopen).toHaveFocus());
  expect(api.create).not.toHaveBeenCalled();
  fireEvent.click(reopen);
  const annotationDialog = await screen.findByRole("dialog");
  const history = within(annotationDialog).getByRole("table", {
    name: "已有词条"
  });
  const existing = within(history).getByRole("row", {
    name: /centre \/ center/
  });
  expect(within(existing).getByRole("cell", { name: "2" })).toBeVisible();
  expect(within(existing).getByText("创建人：编辑")).toBeVisible();
  await waitFor(() =>
    expect(
      within(annotationDialog).getByLabelText("新建词条标注")
    ).toHaveFocus()
  );
  fireEvent.change(within(annotationDialog).getByLabelText("新建词条标注"), {
    target: { value: "3" }
  });
  expect(
    within(annotationDialog).getByText("3", { selector: "sup" })
  ).toBeVisible();
  fireEvent.click(within(annotationDialog).getByText("保存标注并创建"));
  await waitFor(() =>
    expect(api.create).toHaveBeenCalledExactlyOnceWith({
      medium_locale: "zh-Hans",
      target_language: "en",
      kind: "word",
      headword: "center"
    })
  );
  expect(api.annotation).toHaveBeenCalledExactlyOnceWith(createdId, {
    annotation: "3",
    base_annotation_revision: 1
  });
  expect(api.save).not.toHaveBeenCalled();
});

it("查重区分已发布与垃圾桶词条，查看链接指向各自的词条", async () => {
  const api = requests();
  const archivedId = "00000000-0000-4000-8000-000000000004";
  api.matchEntries.mockResolvedValue({
    surface: "centre",
    items: [
      listRow({ status: "published" }),
      listRow({ id: archivedId, status: "archived" })
    ],
    pagination: { page: 1, page_size: 20, total: 2, total_pages: 1 }
  });
  mount(api, "/lexicon-next/new");
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "centre" }
  });
  fireEvent.click(button("检测词条"));
  const matches = within(
    await screen.findByRole("region", { name: "智能词库匹配结果" })
  );
  for (const [status, entryId] of [
    ["已发布", id],
    ["垃圾桶", archivedId]
  ] as const) {
    const row = matches.getByRole("row", { name: new RegExp(status) });
    expect(within(row).getByRole("link", { name: "查看词条" })).toHaveAttribute(
      "href",
      expect.stringContaining(`/lexicon-next/${entryId}?`)
    );
  }
  expect(api.create).not.toHaveBeenCalled();
});

it("仅词形重复不要求数字标注", async () => {
  const api = requests();
  const createdId = "00000000-0000-4000-8000-000000000004";
  api.create.mockResolvedValue({ ...entry, id: createdId });
  api.matchEntries.mockResolvedValue({
    surface: "flipper",
    annotation_required: false,
    items: [
      listRow({
        headword: "flip",
        forms: [{ id: "form", locale: "en-GB", text: "flipper" }]
      })
    ],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
  });
  mount(api, "/lexicon-next/new");
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "flipper" }
  });
  fireEvent.click(button("检测词条"));
  await screen.findByRole("button", { name: "创建空白草稿" });
  fireEvent.click(button("创建空白草稿"));
  await waitFor(() =>
    expect(api.create).toHaveBeenCalledExactlyOnceWith({
      medium_locale: "zh-Hans",
      target_language: "en",
      kind: "word",
      headword: "flipper"
    })
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.annotation).not.toHaveBeenCalled();
});

it("标注弹窗只展示后端返回的精确词头冲突", async () => {
  const api = requests();
  api.matchEntries.mockResolvedValue({
    surface: "flipper",
    annotation_required: true,
    annotation_items: [listRow({ headword: "flipper", annotation: "2" })],
    items: [
      listRow({ headword: "flipper", annotation: "2" }),
      listRow({
        id: "form-only",
        headword: "flip",
        forms: [{ id: "form", locale: "en-GB", text: "flipper" }]
      })
    ],
    pagination: { page: 1, page_size: 20, total: 2, total_pages: 1 }
  });
  mount(api, "/lexicon-next/new");
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "flipper" }
  });
  fireEvent.click(button("检测词条"));
  fireEvent.click(await screen.findByRole("button", { name: "另建同形词…" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getAllByRole("row")).toHaveLength(2);
  expect(within(dialog).queryByText("flip / flipper")).toBeNull();
});

it("标注响应丢失后读回同值即进入已创建词条", async () => {
  const api = requests();
  const createdId = "00000000-0000-4000-8000-000000000003";
  api.create.mockResolvedValue({ ...entry, id: createdId });
  api.matchEntries.mockResolvedValue({
    surface: "center",
    items: [listRow({ annotation: "2", annotation_visible: true })],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
  });
  api.annotation.mockRejectedValueOnce(new Error("响应丢失"));
  api.workspaceEntry.mockResolvedValue(
    listRow({ id: createdId, annotation: "3", annotation_revision: 2 })
  );
  const { router } = mount(api, "/lexicon-next/new");
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "center" }
  });
  fireEvent.click(button("检测词条"));
  fireEvent.click(await screen.findByRole("button", { name: "另建同形词…" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("新建词条标注"), {
    target: { value: "3" }
  });
  fireEvent.click(within(dialog).getByText("保存标注并创建"));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe(`/lexicon-next/${createdId}`)
  );
  expect(api.workspaceEntry).toHaveBeenCalledWith(createdId);
  expect(api.annotation).toHaveBeenCalledExactlyOnceWith(createdId, {
    annotation: "3",
    base_annotation_revision: 1
  });
  expect(api.create).toHaveBeenCalledOnce();
});

it("旧服务创建成功后重载表单再检测相同输入，排除自己并恢复原标注，只补交标注", async () => {
  const api = requests();
  const createdId = "00000000-0000-4000-8000-000000000003";
  api.create.mockResolvedValue({ ...entry, id: createdId });
  api.matchEntries.mockResolvedValue({
    surface: "center",
    items: [listRow({ annotation: "2", annotation_visible: true })],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
  });
  api.annotation.mockRejectedValueOnce(new Error("连接中断"));
  api.workspaceEntry.mockResolvedValue(
    listRow({ id: createdId, annotation: null, annotation_revision: 1 })
  );
  const firstForm = mount(api, "/lexicon-next/new");
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "center" }
  });
  fireEvent.click(button("检测词条"));
  const confirm = await screen.findByRole("button", { name: "另建同形词…" });
  fireEvent.click(confirm);
  let dialog = within(await screen.findByRole("dialog"));
  fireEvent.change(dialog.getByLabelText("新建词条标注"), {
    target: { value: "3" }
  });
  fireEvent.click(dialog.getByText("保存标注并创建"));
  await dialog.findByText(/词条已创建，但标注保存失败/);
  expect(dialog.getByRole("button", { name: "重新保存标注" })).toBeEnabled();
  firstForm.unmount();
  mount(api, "/lexicon-next/new");
  api.matchEntries.mockResolvedValueOnce({
    surface: "center",
    annotation_required: true,
    annotation_items: [
      listRow({ id: createdId, annotation: null }),
      listRow({ annotation: "2" })
    ],
    items: [],
    pagination: { page: 1, page_size: 20, total: 0, total_pages: 1 }
  });
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "center " }
  });
  fireEvent.click(button("检测词条"));
  fireEvent.click(await screen.findByRole("button", { name: "重新保存标注" }));
  dialog = within(await screen.findByRole("dialog"));
  expect(dialog.getAllByRole("row")).toHaveLength(2);
  expect(dialog.getByLabelText("新建词条标注")).toHaveValue("3");
  fireEvent.change(dialog.getByLabelText("新建词条标注"), {
    target: { value: "4" }
  });
  fireEvent.click(dialog.getByText("重新保存标注"));
  await waitFor(() => expect(api.annotation).toHaveBeenCalledTimes(2));
  expect(api.annotation).toHaveBeenLastCalledWith(createdId, {
    annotation: "4",
    base_annotation_revision: 1
  });
  expect(api.create).toHaveBeenCalledOnce();
});

it("标注并发变化后停止重试，避免覆盖最新标注", async () => {
  const api = requests();
  const createdId = "00000000-0000-4000-8000-000000000003";
  api.create.mockResolvedValue({ ...entry, id: createdId });
  api.matchEntries.mockResolvedValue({
    surface: "center",
    items: [listRow({ annotation: "2", annotation_visible: true })],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
  });
  api.annotation.mockRejectedValueOnce(new Error("revision conflict"));
  api.workspaceEntry.mockResolvedValue(
    listRow({ id: createdId, annotation: "4", annotation_revision: 2 })
  );
  mount(api, "/lexicon-next/new");
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "center" }
  });
  fireEvent.click(button("检测词条"));
  fireEvent.click(await screen.findByRole("button", { name: "另建同形词…" }));
  const dialog = await screen.findByRole("dialog");
  fireEvent.change(within(dialog).getByLabelText("新建词条标注"), {
    target: { value: "3" }
  });
  fireEvent.click(within(dialog).getByText("保存标注并创建"));
  await screen.findByText("词条标注已发生变化，请返回词库核实后再处理。");
  expect(api.create).toHaveBeenCalledOnce();
  expect(api.annotation).toHaveBeenCalledOnce();
});

it("仅有创建权限时不创建无法保存标注的重名词条", async () => {
  const api = requests();
  useAuthStore.setState({
    profile: {
      ...useAuthStore.getState().profile!,
      permissions: ["words.access", "words.create"]
    }
  });
  api.matchEntries.mockResolvedValue({
    surface: "center",
    items: [listRow({ annotation: "2", annotation_visible: true })],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
  });
  mount(api, "/lexicon-next/new");
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "center" }
  });
  fireEvent.click(button("检测词条"));
  expect(
    await screen.findByRole("button", { name: "另建同形词…" })
  ).toBeDisabled();
  await screen.findByText("当前账号没有修改该词条标注的权限。");
  expect(api.create).not.toHaveBeenCalled();
});

it("已有词条翻页只重查新版匹配，失败保留原结果并支持重试；改输入清空结果", async () => {
  const api = requests();
  api.matchEntries
    .mockResolvedValueOnce({
      surface: "center",
      items: Array.from({ length: 20 }, (_, index) =>
        listRow({
          id: `entry-${index}`,
          gloss: index === 0 ? "第一页已有释义" : null
        })
      ),
      pagination: { page: 1, page_size: 20, total: 21, total_pages: 2 }
    })
    .mockRejectedValueOnce(new Error("匹配分页暂不可用"))
    .mockResolvedValueOnce({
      surface: "center",
      items: [listRow({ gloss: "第二页已有释义" })],
      pagination: { page: 2, page_size: 20, total: 21, total_pages: 2 }
    });
  mount(api, "/lexicon-next/new");
  const input = await screen.findByLabelText("输入单词或短语");
  fireEvent.change(input, { target: { value: "center" } });
  fireEvent.click(button("检测词条"));
  const region = await screen.findByRole("region", {
    name: "智能词库匹配结果"
  });
  fireEvent.click(within(region).getByRole("button", { name: /2.*页/ }));
  await screen.findByText("匹配分页暂不可用");
  expect(screen.getByText("第一页已有释义")).toBeVisible();
  fireEvent.click(within(region).getByRole("button", { name: "重试加载" }));
  await screen.findByText("第二页已有释义");
  await waitFor(() => expect(region).toHaveFocus());
  expect(api.detect).toHaveBeenCalledTimes(1);
  expect(api.matchEntries).toHaveBeenLastCalledWith(
    {
      medium_locale: "zh-Hans",
      target_language: "en",
      surface: "center",
      page: 2,
      page_size: 20
    },
    "word"
  );
  fireEvent.change(input, { target: { value: "another" } });
  expect(screen.queryByRole("region", { name: "智能词库匹配结果" })).toBeNull();
  expect(
    screen.queryByRole("button", {
      name: createEntryAction
    })
  ).toBeNull();
});

it("已有匹配未完成、失败或回显不符时不能创建，也不伪装成无匹配", async () => {
  const api = requests();
  let finish!: (value: NextEntryMatches) => void;
  api.matchEntries.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    })
  );
  mount(api, "/lexicon-next/new");
  const input = await screen.findByLabelText("输入单词或短语");
  fireEvent.change(input, { target: { value: "center" } });
  fireEvent.click(button("检测词条"));
  await waitFor(() => expect(api.matchEntries).toHaveBeenCalledTimes(1));
  expect(
    screen.queryByRole("button", {
      name: createEntryAction
    })
  ).toBeNull();
  await act(async () =>
    finish({
      surface: "another",
      items: [],
      pagination: { page: 1, page_size: 20, total: 0, total_pages: 0 }
    })
  );
  await screen.findByText("检测结果与当前输入不一致，请重新检测。");
  expect(screen.queryByText("未找到智能词库中的匹配词条。")).toBeNull();
  api.matchEntries.mockRejectedValueOnce(
    new HttpError(404, "已有词条检测暂不可用")
  );
  fireEvent.click(button("检测词条"));
  await screen.findByText("已有词条检测暂不可用");
  expect(input).toHaveValue("center");
  expect(
    screen.queryByRole("button", {
      name: createEntryAction
    })
  ).toBeNull();
  expect(api.create).not.toHaveBeenCalled();
});

it("多条词典记录平等展示，按原输入创建且不带入参考内容", async () => {
  const api = requests();
  api.detect.mockResolvedValue({
    surface: "Colour",
    kind: "word",
    matches: ["visible hue", "a flag"].map((gloss, index) => ({
      id: `dictionary:${index}`,
      term: "color",
      part_of_speech: "noun",
      glosses: [gloss],
      forms: [{ text: "colors", tags: ["plural"] }],
      phonetics: [{ ipa: "/ˈkʌlə/", tags: ["UK"] }],
      source_name: "Test dictionary",
      source_version: "v1"
    }))
  });
  mount(api, "/lexicon-next/new");
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "  Colour  " }
  });
  fireEvent.click(button("检测词条"));
  await screen.findByText("visible hue");
  expect(screen.getByText("a flag")).toBeVisible();
  expect(screen.getByText("2 条匹配")).toBeVisible();
  expect(screen.queryByLabelText("英美通用主词")).toBeNull();
  expect(api.detect).toHaveBeenCalledWith({
    target_language: "en",
    surface: "Colour"
  });
  expect(api.create).not.toHaveBeenCalled();
  fireEvent.click(button("创建草稿"));
  await waitFor(() =>
    expect(api.create).toHaveBeenCalledExactlyOnceWith({
      medium_locale: "zh-Hans",
      target_language: "en",
      kind: "word",
      headword: "Colour"
    })
  );
  expect(api.save).not.toHaveBeenCalled();
});

it("保留全部词典匹配，每条释义独立展开收起，重新检测恢复前三条", async () => {
  const api = requests();
  api.detect.mockResolvedValue({
    surface: "colour",
    kind: "word",
    matches: [5, 4, 3, 2, 1, 0].map((length, index) => ({
      id: `dictionary:${index}`,
      term: `match ${index}`,
      part_of_speech: "noun",
      glosses: Array.from(
        { length },
        (_, gloss) => `meaning ${index}-${gloss}`
      ),
      forms: [],
      phonetics: [],
      source_name: "Test dictionary",
      source_version: "v1"
    }))
  });
  mount(api, "/lexicon-next/new");
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "colour" }
  });
  fireEvent.click(button("检测词条"));
  await screen.findByText("6 条匹配");
  const records = screen.getAllByRole("article");
  expect(records).toHaveLength(6);
  records.forEach((record, index) => {
    expect(within(record).queryAllByRole("listitem")).toHaveLength(
      Math.min(5 - index, 3)
    );
    expect(within(record).queryAllByRole("button")).toHaveLength(
      index < 2 ? 1 : 0
    );
  });
  const first = within(records[0]!);
  const second = within(records[1]!);
  const expandFirst = first.getByRole("button", { expanded: false });
  fireEvent.click(expandFirst);
  expect(first.getAllByRole("listitem")).toHaveLength(5);
  expect(first.getByText("meaning 0-4")).toBeVisible();
  expect(second.queryByText("meaning 1-3")).toBeNull();
  fireEvent.click(second.getByRole("button", { expanded: false }));
  fireEvent.click(first.getByRole("button", { expanded: true }));
  expect(expandFirst).toHaveAttribute("aria-expanded", "false");
  expect(first.queryByText("meaning 0-3")).toBeNull();
  expect(second.getByText("meaning 1-3")).toBeVisible();
  expect(screen.getAllByRole("article")).toHaveLength(6);
  fireEvent.click(button("重新检测"));
  await screen.findByText("6 条匹配");
  expect(screen.queryByText("meaning 1-3")).toBeNull();
  expect(
    within(screen.getAllByRole("article")[1]!).getByRole("button", {
      expanded: false
    })
  ).toBeVisible();
  expect(api.create).not.toHaveBeenCalled();
});

it("清空检测输入会撤下旧结果且不会重新查询或创建", async () => {
  const api = requests();
  mount(api, "/lexicon-next/new");
  const input = await screen.findByLabelText("输入单词或短语");
  const welcome = screen.getByText("Enter").closest("[aria-hidden]");
  expect(welcome).toHaveAttribute("aria-hidden", "false");
  fireEvent.change(input, { target: { value: "centre" } });
  expect(welcome).toHaveAttribute("aria-hidden", "true");
  expect(api.detect).not.toHaveBeenCalled();
  fireEvent.keyDown(input, { key: "Enter" });
  await screen.findByRole("button", { name: "创建空白草稿" });
  fireEvent.click(screen.getByLabelText(/清除|清空/));
  expect(welcome).toHaveAttribute("aria-hidden", "false");
  expect(input).toHaveValue("");
  expect(screen.queryByRole("region", { name: "智能词库匹配结果" })).toBeNull();
  expect(screen.queryByText("请输入词条")).toBeNull();
  expect(api.detect).toHaveBeenCalledTimes(1);
  expect(api.matchEntries).toHaveBeenCalledTimes(1);
  expect(api.create).not.toHaveBeenCalled();
});

it("输入变化清除旧结果，短语自动识别；检测失败保留输入并支持重试", async () => {
  const api = requests();
  mount(api, "/lexicon-next/new");
  const input = await screen.findByLabelText("输入单词或短语");
  fireEvent.change(input, { target: { value: "centre" } });
  fireEvent.click(button("检测词条"));
  await screen.findByRole("button", { name: "创建空白草稿" });
  fireEvent.change(input, { target: { value: " give   up " } });
  expect(
    screen.queryByRole("button", {
      name: createEntryAction
    })
  ).toBeNull();
  api.detect.mockRejectedValueOnce(new Error("内置词典暂时不可用"));
  fireEvent.click(button("检测词条"));
  await screen.findByText("内置词典暂时不可用");
  expect(input).toHaveValue("give up");
  expect(
    screen.queryByRole("button", {
      name: createEntryAction
    })
  ).toBeNull();
  fireEvent.click(button("重试检测"));
  await screen.findByText("短语");
  fireEvent.click(button("创建空白草稿"));
  await waitFor(() =>
    expect(api.create).toHaveBeenCalledExactlyOnceWith({
      medium_locale: "zh-Hans",
      target_language: "en",
      kind: "phrase",
      headword: "give up"
    })
  );
});

it("Enter 检测 pending 不重复请求，非法输入和不对应的检测结果不能创建", async () => {
  const api = requests();
  let finish!: (detection: NextDetection) => void;
  api.detect.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    })
  );
  mount(api, "/lexicon-next/new");
  const input = await screen.findByLabelText("输入单词或短语");
  fireEvent.change(input, { target: { value: "中文" } });
  fireEvent.click(button("检测词条"));
  expect(api.detect).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "centre" } });
  fireEvent.keyDown(input, { key: "Enter", code: "Enter", keyCode: 13 });
  fireEvent.keyDown(input, { key: "Enter", code: "Enter", keyCode: 13 });
  fireEvent.click(button("检测词条"));
  await waitFor(() =>
    expect(api.detect).toHaveBeenCalledExactlyOnceWith({
      target_language: "en",
      surface: "centre"
    })
  );
  expect(input).toBeDisabled();
  expect(button("检测词条")).toBeDisabled();
  expect(button("检测词条")).toHaveAttribute("aria-busy", "true");
  await act(async () =>
    finish({ surface: "another", kind: "word", matches: [] })
  );
  await screen.findByText("检测结果与当前输入不一致，请重新检测。");
  expect(
    screen.queryByRole("button", {
      name: createEntryAction
    })
  ).toBeNull();
  expect(api.create).not.toHaveBeenCalled();
});

it("创建响应丢失时重载表单重试保留操作键，完成后主动新建同形词使用新键", async () => {
  const api = requests();
  useAuthStore.setState({
    profile: {
      ...useAuthStore.getState().profile!,
      permissions: ["words.access", "words.create"]
    }
  });
  api.capabilities.mockResolvedValue({ ...caps, create_idempotency: true });
  api.create.mockRejectedValueOnce(new Error("连接中断"));
  const firstForm = mount(api, "/lexicon-next/new");

  const detectWord = async () => {
    fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
      target: { value: "centre" }
    });
    fireEvent.click(button("检测词条"));
    await screen.findByRole("button", { name: "创建空白草稿" });
  };
  await detectWord();
  fireEvent.click(button("创建空白草稿"));
  const failure = await screen.findByText("创建结果未确认，请重试本次创建。");
  expect(failure.closest('[role="alert"]')).toContainElement(
    button("重试创建")
  );
  const first = api.create.mock.calls[0]![0];
  expect(first.idempotency_key).toMatch(/^[0-9a-f-]{36}$/);
  firstForm.unmount();
  const { router } = mount(api, "/lexicon-next/new");
  api.matchEntries.mockResolvedValueOnce({
    surface: "centre",
    annotation_required: true,
    annotation_items: [listRow({ id })],
    items: [listRow({ id })],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
  });
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "centre " }
  });
  fireEvent.click(button("检测词条"));
  fireEvent.click(await screen.findByRole("button", { name: "重试创建" }));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe(`/lexicon-next/${id}`)
  );
  expect(api.create).toHaveBeenNthCalledWith(2, first);
  await waitForEntryReady();
  await act(() => router.navigate("/lexicon-next/new"));
  await detectWord();
  fireEvent.click(button("创建空白草稿"));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe(`/lexicon-next/${id}`)
  );
  const next = api.create.mock.calls[2]![0];
  expect(next).toEqual({ ...first, idempotency_key: expect.any(String) });
  expect(next.idempotency_key).not.toBe(first.idempotency_key);
});

it("浏览器存储已满时仍可创建，丢失响应后提示刷新前核实并在本表单复用原键", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, create_idempotency: true });
  api.create
    .mockRejectedValueOnce(new Error("连接中断"))
    .mockRejectedValueOnce(
      new HttpError(422, "旧服务拒绝新字段", [], "invalid_request_body")
    );
  const { router } = mount(api, "/lexicon-next/new");
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "centre" }
  });
  fireEvent.click(button("检测词条"));
  const confirm = await screen.findByRole("button", { name: "创建空白草稿" });
  const original = Storage.prototype.setItem;
  const full = vi
    .spyOn(Storage.prototype, "setItem")
    .mockImplementation(function (this: Storage, key, data) {
      if (this === sessionStorage && key.includes(":lexicon-create:"))
        throw new DOMException("full", "QuotaExceededError");
      return original.call(this, key, data);
    });
  onTestFinished(() => full.mockRestore());
  fireEvent.click(confirm);
  await screen.findByText(/刷新前请先到词库核实/);
  const first = api.create.mock.calls[0]![0];
  expect(first.idempotency_key).toEqual(expect.any(String));
  fireEvent.click(button("重试创建"));
  await screen.findByText(/旧服务拒绝新字段.*刷新前请先到词库核实/);
  fireEvent.click(button("重试创建"));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe(`/lexicon-next/${id}`)
  );
  expect(api.create).toHaveBeenNthCalledWith(2, first);
  expect(api.create).toHaveBeenNthCalledWith(3, first);
});

it("明确放弃原意图后重新检测，同一词面使用新的创建键", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, create_idempotency: true });
  api.create.mockRejectedValueOnce(new Error("连接中断"));
  const { router } = mount(api, "/lexicon-next/new");
  fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
    target: { value: "centre" }
  });
  fireEvent.click(button("检测词条"));
  fireEvent.click(await screen.findByRole("button", { name: "创建空白草稿" }));
  await screen.findByText("创建结果未确认，请重试本次创建。");
  const first = api.create.mock.calls[0]![0].idempotency_key;
  fireEvent.click(button("放弃本次重试并重新检测"));
  fireEvent.click(await screen.findByRole("button", { name: "创建空白草稿" }));
  await waitFor(() =>
    expect(router.state.location.pathname).toBe(`/lexicon-next/${id}`)
  );
  const second = api.create.mock.calls[1]![0].idempotency_key;
  expect(second).toEqual(expect.any(String));
  expect(second).not.toBe(first);
});

it("词典归一化仅用于匹配，创建保留输入；未知创建结果阻止重复写入", async () => {
  const api = requests();
  api.detect.mockResolvedValue({ surface: "café", kind: "word", matches: [] });
  api.create.mockRejectedValue(new Error("网络连接中断"));
  mount(api, "/lexicon-next/new?medium_locale=zh-Hant");
  const input = await screen.findByLabelText("输入单词或短语");
  fireEvent.change(input, { target: { value: "cafe\u0301" } });
  fireEvent.click(button("检测词条"));
  fireEvent.click(await screen.findByRole("button", { name: "创建空白草稿" }));
  await screen.findByText(/创建结果未确认/);
  await chooseLanguage("简体中文");
  expect(screen.getByText(/创建结果未确认/)).toBeVisible();
  expect(screen.getByLabelText("输入单词或短语")).toBeDisabled();
  expect(api.create).toHaveBeenCalledExactlyOnceWith({
    medium_locale: "zh-Hant",
    target_language: "en",
    kind: "word",
    headword: "cafe\u0301"
  });
  expect(input).toHaveValue("cafe\u0301");
  expect(input).toBeDisabled();
  expect(
    screen.queryByRole("button", {
      name: createEntryAction
    })
  ).toBeNull();
});
async function chooseBasicPos(field = "选择基本词性") {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: field }));
  fireEvent.click(
    await screen.findByText("名词", {
      selector: ".ui-select-item-option-content"
    })
  );
}
async function edit(label: string, value: string) {
  const isForm = label.includes("词形");
  fireEvent.click(stepButton(isForm ? /词形与发音/ : /词义与例句/));
  const name = `${label} 1`;
  let input = screen.queryByRole("textbox", { name });
  if (!input) {
    fireEvent.click(button(isForm ? "已有词形" : `添加${label}`));
    input = await screen.findByRole("textbox", { name });
  }
  fireEvent.change(input, { target: { value } });
}
beforeEach(() => {
  for (const key of Object.keys(sessionStorage)) {
    if (
      key.startsWith("tsz:recovery:") &&
      (key.includes(":lexicon-create:") ||
        key.includes(":lexicon-assistant-start:") ||
        key.includes(":lexicon-assistant-retry:"))
    )
      sessionStorage.removeItem(key);
  }
  for (const key of Object.keys(localStorage)) {
    if (
      key.startsWith("tsz:recovery:") &&
      key.includes(":lexicon-assistant-create:")
    )
      localStorage.removeItem(key);
  }
  const generation = ++preferenceGeneration;
  vi.spyOn(tokens, "getSessionGeneration").mockReturnValue(generation);
  vi.spyOn(profileApi, "profile").mockImplementation(async () =>
    structuredClone(useAuthStore.getState().profile!)
  );
  vi.spyOn(profileApi, "updateProfilePreferences").mockImplementation(
    async (input) => ({
      preferences: {
        ...useAuthStore.getState().profile!.preferences,
        ...(input.lexicon_languages
          ? { lexicon_languages: input.lexicon_languages }
          : {})
      }
    })
  );
  for (const key of Object.keys(localStorage)) {
    if (key.startsWith("tsz:admin:lexicon-languages:v1:"))
      localStorage.removeItem(key);
  }
  useAuthStore.setState({
    profile: {
      id: "editor",
      phone: "test-only",
      display_name: "编辑",
      role: "admin",
      permission_version: 1,
      catalog_version: "test",
      permissions: ["words.access", "words.create", "words.edit"],
      preferences: { dialect: "uk" }
    }
  });
});
describe("词条助手一键启动", () => {
  const startLabel = "启动词条助手";

  function assistantRequests() {
    const profile = useAuthStore.getState().profile!;
    useAuthStore.setState({
      profile: {
        ...profile,
        permissions: [
          ...profile.permissions!,
          "words.publish",
          "sentences.access",
          "sentences.create"
        ]
      }
    });
    const api = {
      ...requests(),
      startEntryTask: vi.fn().mockResolvedValue(undefined)
    };
    api.capabilities.mockResolvedValue({
      ...caps,
      create_idempotency: true,
      entry_assistant_tasks: true
    });
    return api;
  }

  async function enterHeadword(label: string) {
    await chooseLanguage(label);
    fireEvent.change(await screen.findByLabelText("输入单词或短语"), {
      target: { value: "centre" }
    });
  }

  it.each([
    ["英式英语", "en-GB"],
    ["美式英语", "en-US"]
  ])(
    "新词头选择%s后，一次点击检测、创建并按该版本启动",
    async (label, locale) => {
      const api = assistantRequests();
      api.create.mockResolvedValue({ ...entry, revision: 3 });
      mount(api, "/lexicon-next/new");
      await screen.findByLabelText("输入单词或短语");
      await enterHeadword(label);
      const action = button(startLabel);
      fireEvent.click(action);
      fireEvent.click(action);
      await waitForEntryReady();
      expect(api.detect).toHaveBeenCalledOnce();
      expect(api.create).toHaveBeenCalledOnce();
      expect(api.startEntryTask).toHaveBeenCalledExactlyOnceWith(id, {
        request_id: expect.any(String),
        base_revision: 3,
        target_locale: locale,
        medium_locale: "zh-Hans"
      });
    }
  );

  it("繁体界面助手在本地校验失败时显示繁体提示，不启动任务", async () => {
    const api = assistantRequests();
    mount(api, "/lexicon-next/new", 0, "zh-Hant");
    const field = await screen.findByRole("searchbox", {
      name: "輸入單字或片語"
    });
    fireEvent.change(field, { target: { value: "詞條" } });
    fireEvent.click(button("啟動詞條助手"));
    expect(field).toHaveAccessibleDescription(/僅支援英文詞條/);
    expect(api.detect).not.toHaveBeenCalled();
    expect(api.startEntryTask).not.toHaveBeenCalled();
  });

  it("助手补入跨页候选后不再用普通分页区间描述合并列表", async () => {
    const api = assistantRequests();
    const extra = listRow({ id: "extra", gloss: "跨页词条" });
    api.matchEntries.mockResolvedValue({
      surface: "centre",
      items: [listRow()],
      annotation_items: [listRow(), extra],
      pagination: { page: 1, page_size: 1, total: 2, total_pages: 2 }
    });
    mount(api, "/lexicon-next/new");
    await screen.findByLabelText("输入单词或短语");
    await enterHeadword("美式英语");
    fireEvent.click(button(startLabel));
    await screen.findByText("跨页词条");
    expect(screen.queryByText("1–1 / 2")).toBeNull();
    expect(button("下一页")).toBeEnabled();
    fireEvent.click(button("取消助手选择"));
    expect(screen.getByText("1–1 / 2")).toBeVisible();
    expect(screen.queryByText("跨页词条")).toBeNull();
  });

  it("多个匹配先选择，使用选中词条的修订且不创建重名词条", async () => {
    const api = assistantRequests();
    const alternateId = "00000000-0000-4000-8000-000000000039";
    api.matchEntries.mockResolvedValue({
      surface: "centre",
      items: [listRow()],
      annotation_items: [
        listRow({
          id: alternateId,
          status: "published",
          gloss: "位置",
          revision: 5
        })
      ],
      pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
    });
    api.get.mockResolvedValue({ ...entry, id: alternateId });
    mount(api, "/lexicon-next/new");
    await screen.findByLabelText("输入单词或短语");
    await enterHeadword("美式英语");
    fireEvent.click(button(startLabel));
    const choices = await screen.findAllByRole("button", {
      name: "对此词条启动助手"
    });
    expect(api.startEntryTask).not.toHaveBeenCalled();
    expect(choices).toHaveLength(2);
    expect(choices[1]!.closest('[role="row"]')).toHaveTextContent("已发布");
    fireEvent.click(button("取消助手选择"));
    expect(
      screen.queryByRole("button", { name: "对此词条启动助手" })
    ).toBeNull();
    expect(api.startEntryTask).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
    fireEvent.click(button(startLabel));
    const resumed = await screen.findAllByRole("button", {
      name: "对此词条启动助手"
    });
    fireEvent.click(resumed[1]!);
    await waitForEntryReady();
    expect(api.create).not.toHaveBeenCalled();
    expect(api.startEntryTask).toHaveBeenCalledExactlyOnceWith(
      alternateId,
      expect.objectContaining({ base_revision: 5, target_locale: "en-US" })
    );
  });

  it("创建响应丢失后复用创建键，启动响应丢失后复用任务请求", async () => {
    const api = assistantRequests();
    api.create.mockRejectedValueOnce(new TypeError("连接中断"));
    api.get.mockResolvedValue({ ...entry, revision: 4 });
    api.startEntryTask.mockRejectedValueOnce(new TypeError("启动响应丢失"));
    const first = mount(api, "/lexicon-next/new");
    await screen.findByLabelText("输入单词或短语");
    await enterHeadword("美式英语");
    fireEvent.click(button(startLabel));
    await screen.findByText(/创建结果未确认/);
    expect(api.startEntryTask).not.toHaveBeenCalled();
    first.unmount();
    const second = mount(api, "/lexicon-next/new");
    await screen.findByLabelText("输入单词或短语");
    await enterHeadword("英式英语");
    fireEvent.click(button(startLabel));
    await screen.findByText(/启动响应丢失/);
    expect(api.create).toHaveBeenCalledTimes(2);
    expect(api.create.mock.calls[1]).toEqual(api.create.mock.calls[0]);
    second.unmount();
    mount(api, "/lexicon-next/new");
    await screen.findByLabelText("输入单词或短语");
    await enterHeadword("英式英语");
    fireEvent.click(button(startLabel));
    await waitForEntryReady();
    expect(api.create).toHaveBeenCalledTimes(2);
    expect(api.startEntryTask).toHaveBeenCalledTimes(2);
    expect(api.startEntryTask.mock.calls[1]).toEqual(
      api.startEntryTask.mock.calls[0]
    );
    expect(api.startEntryTask.mock.calls[0]?.[1]).toMatchObject({
      target_locale: "en-US",
      base_revision: 4
    });
  });

  it("助手能力关闭后沿用未确认的创建键进入手工编辑", async () => {
    const api = assistantRequests();
    api.create.mockRejectedValueOnce(new TypeError("连接中断"));
    const first = mount(api, "/lexicon-next/new");
    await screen.findByLabelText("输入单词或短语");
    await enterHeadword("英式英语");
    fireEvent.click(button(startLabel));
    await screen.findByText(/创建结果未确认/);
    first.unmount();
    api.capabilities.mockResolvedValue({
      ...caps,
      create_idempotency: true,
      entry_assistant_tasks: false
    });
    mount(api, "/lexicon-next/new");
    await screen.findByLabelText("输入单词或短语");
    await enterHeadword("英式英语");
    fireEvent.click(button("检测词条"));
    const manual = await screen.findByRole("button", { name: "重试创建" });
    expect(manual).toBeEnabled();
    fireEvent.click(manual);
    await waitForEntryReady();
    expect(api.create).toHaveBeenCalledTimes(2);
    expect(api.create.mock.calls[1]).toEqual(api.create.mock.calls[0]);
    expect(api.startEntryTask).not.toHaveBeenCalled();
  });

  it("已有词条只显示统一工作台，不直接启动自动保存任务", async () => {
    const api = assistantRequests();
    mount(api);
    await waitForEntryReady();
    expect(screen.queryByRole("button", { name: startLabel })).toBeNull();
    expect(screen.queryByRole("button", { name: "分板块生成" })).toBeNull();
    fireEvent.click(button("AI 工作台"));
    expect(
      await screen.findByRole("dialog", { name: "AI 工作台" })
    ).toBeVisible();
    expect(api.startEntryTask).not.toHaveBeenCalled();
    expect(api.save).not.toHaveBeenCalled();
  });

  it("唯一匹配的草稿按已有修订启动", async () => {
    const api = assistantRequests();
    api.matchEntries.mockResolvedValue({
      surface: "centre",
      items: [listRow()],
      pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
    });
    mount(api, "/lexicon-next/new");
    await screen.findByLabelText("输入单词或短语");
    await enterHeadword("英式英语");
    fireEvent.click(button(startLabel));
    await waitForEntryReady();
    expect(api.startEntryTask).toHaveBeenCalledExactlyOnceWith(
      id,
      expect.objectContaining({ base_revision: 2 })
    );
    expect(api.create).not.toHaveBeenCalled();
  });

  it("未开放后台任务时仍可打开整词 AI 工作台", async () => {
    const api = assistantRequests();
    api.capabilities.mockResolvedValue(caps);
    mount(api);
    await waitForEntryReady();
    expect(button("AI 工作台")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: startLabel })
    ).not.toBeInTheDocument();
  });
});

describe("词条助手任务进度", () => {
  const task = {
    task_id: "00000000-0000-4000-8000-000000000096",
    entry_id: id,
    base_revision: 1,
    target_locale: "en-GB",
    medium_locale: "zh-Hans",
    status: "running",
    stage: "audio",
    audio_ready: 1,
    audio_total: 3,
    issues: []
  };

  function taskRequests() {
    const profile = useAuthStore.getState().profile!;
    useAuthStore.setState({
      profile: {
        ...profile,
        permissions: [
          ...profile.permissions!,
          "words.publish",
          "sentences.access"
        ]
      }
    });
    const api = {
      ...requests(),
      startEntryTask: vi.fn(),
      getEntryTask: vi.fn().mockResolvedValue({ task }),
      retryEntryTask: vi.fn()
    };
    api.capabilities.mockResolvedValue({
      ...caps,
      entry_assistant_tasks: true
    });
    return api;
  }

  it("关闭编辑器后只取消查询，重新打开只读取原任务及已完成的配音", async () => {
    const api = taskRequests();
    api.getEntryTask.mockImplementationOnce(() => new Promise(() => undefined));
    const first = mount(api);
    await waitFor(() => expect(api.getEntryTask).toHaveBeenCalledOnce());
    const signal = api.getEntryTask.mock.calls[0]![1] as AbortSignal;
    first.unmount();
    expect(signal.aborted).toBe(true);
    api.getEntryTask.mockResolvedValue({
      task: {
        ...task,
        status: "ready",
        stage: "publication_check",
        audio_ready: 3
      }
    });
    mount(api);
    expect(await screen.findByText("例句配音 3/3")).toBeVisible();
    expect(await screen.findByText("已通过发布检查")).toBeVisible();
    expect(api.getEntryTask.mock.calls.map(([entryId]) => entryId)).toEqual([
      id,
      id
    ]);
    expect(api.startEntryTask).not.toHaveBeenCalled();
    expect(api.retryEntryTask).not.toHaveBeenCalled();
  });

  it("运行时轮询，配音从一份推进到三份并进入已通过检查", async () => {
    const api = taskRequests();
    api.getEntryTask.mockResolvedValueOnce({ task }).mockResolvedValue({
      task: {
        ...task,
        status: "ready",
        stage: "publication_check",
        audio_ready: 3
      }
    });
    mount(api);
    expect(await screen.findByText("例句配音 1/3")).toBeVisible();
    expect(
      await screen.findByText("已通过发布检查", {}, { timeout: 3800 })
    ).toBeVisible();
    expect(screen.getByText("例句配音 3/3")).toBeVisible();
    expect(api.getEntryTask).toHaveBeenCalledTimes(2);
    expect(api.startEntryTask).not.toHaveBeenCalled();
  });

  it("五份配音只失败一份时展示失败版本，重试原任务并复用请求 ID", async () => {
    const api = taskRequests();
    api.get.mockResolvedValue({ ...entry, revision: 2 });
    api.getEntryTask.mockResolvedValue({
      task: {
        ...task,
        status: "failed",
        audio_ready: 4,
        audio_total: 5,
        issues: [
          {
            node_id: id,
            field: "assistant_audio_failed",
            message: "例句配音生成失败",
            variant_id: id,
            target_locale: "en-US"
          }
        ]
      }
    });
    api.retryEntryTask.mockRejectedValueOnce(new Error("重试响应丢失"));
    api.retryEntryTask.mockResolvedValue(task);
    mount(api);
    expect(await screen.findByText("例句配音 4/5")).toBeVisible();
    expect(screen.getByText(/美式英语.*例句配音生成失败/)).toBeVisible();
    const retry = button("重试词条助手");
    await waitFor(() => expect(retry).toBeEnabled());
    fireEvent.click(retry);
    fireEvent.click(retry);
    await screen.findByText("重试响应丢失");
    expect(api.retryEntryTask).toHaveBeenCalledOnce();
    await waitFor(() => expect(button("重试词条助手")).toBeEnabled());
    fireEvent.click(button("重试词条助手"));
    await waitFor(() => expect(api.retryEntryTask).toHaveBeenCalledTimes(2));
    expect(api.retryEntryTask.mock.calls[0]).toEqual([
      id,
      task.task_id,
      { request_id: expect.any(String), base_revision: 2 }
    ]);
    expect(api.retryEntryTask.mock.calls[1]).toEqual(
      api.retryEntryTask.mock.calls[0]
    );
    expect(api.startEntryTask).not.toHaveBeenCalled();
  });

  it("回访时重新验证服务端就绪状态，即使任务已缓存且词条修订未变化", async () => {
    const api = taskRequests();
    const ready = {
      ...task,
      status: "ready",
      stage: "publication_check",
      audio_ready: 3
    };
    api.getEntryTask.mockResolvedValue({ task: ready });
    const { router } = mount(api, `/lexicon-next/${id}`, 60_000);
    expect(await screen.findByText("已通过发布检查")).toBeVisible();
    await act(() => router.navigate("/lexicon-next/new"));
    await screen.findByLabelText("输入单词或短语");
    api.getEntryTask.mockResolvedValue({
      task: {
        ...ready,
        status: "needs_attention",
        issues: [
          {
            node_id: id,
            field: "assistant_readiness_stale",
            message: "关联例句已变化"
          }
        ]
      }
    });
    await act(() => router.navigate(`/lexicon-next/${id}`));
    expect(await screen.findByText("关联例句已变化")).toBeVisible();
    expect(screen.queryByText("已通过发布检查")).not.toBeInTheDocument();
    expect(api.getEntryTask).toHaveBeenCalledTimes(2);
  });

  it("另一标签页已完成任务时，点击旧的重试按钮只校验状态", async () => {
    const api = taskRequests();
    api.getEntryTask
      .mockResolvedValueOnce({ task: { ...task, status: "failed" } })
      .mockResolvedValue({
        task: {
          ...task,
          status: "ready",
          stage: "publication_check",
          audio_ready: 3
        }
      });
    mount(api);
    const retry = await screen.findByRole("button", { name: "重试词条助手" });
    await waitFor(() => expect(retry).toBeEnabled());
    fireEvent.click(retry);
    expect(await screen.findByText("已通过发布检查")).toBeVisible();
    expect(api.retryEntryTask).not.toHaveBeenCalled();
  });

  it("生成阶段的重试遇到 409 时回读新修订，下一次重试提交当前版本", async () => {
    const api = taskRequests();
    api.getEntryTask.mockResolvedValue({
      task: { ...task, status: "failed", stage: "generate" }
    });
    api.retryEntryTask.mockImplementationOnce(async () => {
      api.get.mockResolvedValue({ ...entry, revision: 2 });
      throw new HttpError(409, "任务基线已变化", [], "revision_conflict");
    });
    api.retryEntryTask.mockResolvedValue({
      ...task,
      status: "queued",
      base_revision: 2
    });
    mount(api);
    const retry = await screen.findByRole("button", { name: "重试词条助手" });
    await waitFor(() => expect(retry).toBeEnabled());
    fireEvent.click(retry);
    await screen.findByText("任务基线已变化");
    await waitFor(() => expect(button("重试词条助手")).toBeEnabled());
    fireEvent.click(button("重试词条助手"));
    await waitFor(() =>
      expect(api.retryEntryTask).toHaveBeenLastCalledWith(
        id,
        task.task_id,
        expect.objectContaining({ base_revision: 2 })
      )
    );
    expect(api.retryEntryTask).toHaveBeenCalledTimes(2);
  });

  it("非发起人被拒绝后保留任务详情并隐藏重试按钮", async () => {
    const api = taskRequests();
    api.getEntryTask.mockResolvedValue({
      task: { ...task, status: "failed", stage: "generate" }
    });
    api.retryEntryTask.mockRejectedValue(
      new HttpError(403, "只能重试自己发起的任务", [], "forbidden")
    );
    mount(api);
    const retry = await screen.findByRole("button", { name: "重试词条助手" });
    await waitFor(() => expect(retry).toBeEnabled());
    fireEvent.click(retry);
    expect(await screen.findByText("只能重试自己发起的任务")).toBeVisible();
    expect(screen.getByText("任务失败")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "重试词条助手" })
    ).not.toBeInTheDocument();
  });

  it("任务推进时回读新修订，用现有冲突流程保护本地人工修改", async () => {
    vi.spyOn(localDraftStore, "readNextLocalDraft").mockResolvedValue(
      undefined
    );
    const write = vi
      .spyOn(localDraftStore, "writeNextLocalDraft")
      .mockResolvedValue(undefined);
    const api = taskRequests();
    const original = {
      ...entry,
      draft: {
        ...entry.draft,
        forms: [{ id: UUIDS.form, locale: "en-GB", text: "centre" }]
      }
    };
    api.get.mockResolvedValueOnce(original).mockResolvedValue({
      ...original,
      revision: 2,
      draft: {
        ...original.draft,
        forms: [{ ...original.draft.forms[0]!, text: "server" }]
      }
    });
    let finish: (value: unknown) => void = () => undefined;
    api.getEntryTask.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    mount(api);
    await waitForEntryReady();
    await edit("英式英语词形", "local");
    await act(() =>
      finish({
        task: {
          ...task,
          status: "ready",
          stage: "publication_check",
          base_revision: 2,
          audio_ready: 3
        }
      })
    );
    const compare = await screen.findByRole("button", {
      name: "比较服务器版本"
    });
    expect(compare).toBeVisible();
    expect(screen.getByRole("textbox", { name: "英式英语词形 1" })).toHaveValue(
      "local"
    );
    await edit("英式英语词形", "local-after-conflict");
    await waitFor(() =>
      expect(write).toHaveBeenCalledWith(
        expect.objectContaining({ entry_id: id }),
        expect.objectContaining({
          base_revision: 1,
          draft: expect.objectContaining({
            forms: [expect.objectContaining({ text: "local-after-conflict" })]
          })
        })
      )
    );
    fireEvent.click(compare);
    expect(await screen.findByText("本地草稿 · 基于版本 1")).toBeVisible();
    expect(screen.getByText("服务器 · 版本 2")).toBeVisible();
    expect(screen.queryByText("已通过发布检查")).not.toBeInTheDocument();
    expect(api.save).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({ entry_id: id }),
      expect.objectContaining({
        base_revision: 1,
        draft: expect.objectContaining({
          forms: [expect.objectContaining({ text: "local" })]
        })
      })
    );
  });

  it("可用较新草稿重查旧任务的例句复核", async () => {
    const api = taskRequests();
    api.get.mockResolvedValue({ ...entry, revision: 2 });
    api.getEntryTask.mockResolvedValue({
      task: { ...task, status: "needs_review", stage: "publication_check" }
    });
    api.retryEntryTask.mockResolvedValue({
      ...task,
      status: "queued",
      stage: "audio",
      base_revision: 2
    });
    mount(api);
    const retry = await screen.findByRole("button", { name: "重试词条助手" });
    await waitFor(() => expect(retry).toBeEnabled());
    fireEvent.click(retry);
    await waitFor(() =>
      expect(api.retryEntryTask).toHaveBeenCalledWith(
        id,
        task.task_id,
        expect.objectContaining({ base_revision: 2 })
      )
    );
  });

  it("待人工确认时可进入预览，助手重试不能替代确认", async () => {
    const api = taskRequests();
    api.getEntryTask.mockResolvedValue({
      task: {
        ...task,
        status: "needs_review",
        stage: "publication_check",
        audio_ready: 3,
        issues: [
          {
            node_id: id,
            field: "sentence_translation_review",
            message: "请逐条确认例句译文",
            review_item_id: id,
            content_version: "review-version"
          }
        ]
      }
    });
    const { router } = mount(api);
    expect(await screen.findByText("请逐条确认例句译文")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "重试词条助手" })
    ).not.toBeInTheDocument();
    fireEvent.click(button("查看发布预览"));
    await waitFor(() =>
      expect(
        new URLSearchParams(router.state.location.search).get("step")
      ).toBe("preview")
    );
    expect(api.retryEntryTask).not.toHaveBeenCalled();
  });
});

describe("发布预检逐条确认", () => {
  const reviewItem = {
    node_id: "us-translation",
    field: "sentence_translation_review",
    message: "美式例句译文存疑，请核对并确认",
    meaning_id: "meaning-review-two",
    sentence_id: "review-sentence",
    variant_id: "review-us",
    target_locale: "en-US" as const,
    translation_id: "us-translation",
    review_item_id: "review-item-us",
    content_version: "before-edit"
  };
  const missingAudio = {
    node_id: reviewItem.variant_id,
    field: "audio_assets",
    message: "请补齐与当前原文匹配的美式例句配音"
  };

  function reviewRequests() {
    const profile = useAuthStore.getState().profile!;
    useAuthStore.setState({
      profile: {
        ...profile,
        permissions: [
          ...profile.permissions!,
          "words.publish",
          "sentences.access",
          "sentences.edit",
          "sentences.publish"
        ]
      }
    });
    const source: NextSentence = {
      id: reviewItem.sentence_id,
      target_language: "en",
      owner_id: "editor",
      revision: 3,
      reference_count: 1,
      updated_at: entry.updated_at,
      draft: {
        schema_version: 1,
        variants: ["en-GB", "en-US"].map((locale) => ({
          id: locale === "en-US" ? reviewItem.variant_id : "review-gb",
          locale,
          level: "A1",
          content: {
            version: 2,
            text:
              locale === "en-US"
                ? "Meet me at the center."
                : "Meet me at the centre.",
            annotations: []
          },
          metadata: { register_ids: [], domain_ids: [], sources: [] },
          translations: [
            {
              id:
                locale === "en-US"
                  ? reviewItem.translation_id
                  : "gb-translation",
              locale: "zh-Hans",
              style: "balanced_fluency",
              content: { version: 2, text: "在中心见面。", annotations: [] },
              metadata: { freedom: 50, sources: [] }
            }
          ]
        }))
      }
    };
    const saved: NextEntry = {
      ...entry,
      revision: 2,
      sentence_resources: [source],
      draft: {
        ...entry.draft,
        meanings: ["meaning-review-one", reviewItem.meaning_id].map(
          (meaningId) => ({
            id: meaningId,
            part_of_speech: "noun",
            definitions: [],
            equivalents: [],
            sentence_ids: [source.id]
          })
        )
      }
    };
    const api = {
      ...requests(),
      confirmReviewItem: vi.fn(),
      getEntryTask: vi.fn()
    };
    api.capabilities.mockResolvedValue({
      ...caps,
      publishing: true,
      sentence_drafts: true,
      sentences: true,
      sentence_review_items: true
    });
    api.get.mockResolvedValue(saved);
    api.sentence.mockResolvedValue(source);
    api.publication.mockResolvedValue({
      entry_id: id,
      status: "published",
      lifecycle_revision: 2,
      has_unpublished_changes: true,
      current: {
        id: "historical",
        entry_id: id,
        revision: 1,
        lifecycle_revision: 2,
        published_by_admin_id: "editor",
        published_at: entry.updated_at,
        snapshot: {
          draft: entry.draft,
          sentence_resources: [],
          relation_targets: []
        }
      }
    });
    const preview = (revision: number, issues: unknown[]) => ({
      entry_id: id,
      revision,
      lifecycle_revision: 2,
      preview_token: "preview",
      can_publish: issues.length === 0,
      issues,
      warnings: []
    });
    return { api, source, saved, preview };
  }

  it.each([true, false])(
    "词义内核对入口优先当前口音，跨口音时明确标注，英式待办 %s",
    async (hasBritish) => {
      const { api, preview } = reviewRequests();
      const british = {
        ...reviewItem,
        field: "sentence_usage_review",
        target_locale: "en-GB",
        node_id: "review-gb",
        variant_id: "review-gb",
        translation_id: undefined,
        review_item_id: "review-item-gb",
        message: "英式用法待确认"
      };
      api.publicationPreview.mockResolvedValueOnce(
        preview(2, hasBritish ? [reviewItem, british] : [reviewItem])
      );
      mount(api, `/lexicon-next/${id}?step=preview&target_locale=en-GB`);
      fireEvent.click(await screen.findByRole("button", { name: "词义 2" }));
      fireEvent.click(button("查看检查状态"));
      await screen.findByRole("button", { name: "查看检查结果" });
      fireEvent.click(button(hasBritish ? "核对用法" : "核对美式译文"));
      const dialog = within(await screen.findByRole("dialog"));
      expect(
        dialog.getByText(
          hasBritish ? "Meet me at the centre." : "Meet me at the center."
        )
      ).toBeVisible();
      expect(
        dialog.getByRole("button", {
          name: hasBritish
            ? /确认此项.*英式英语.*用法/
            : /确认此项.*美式英语.*译文/
        })
      ).toBeEnabled();
      expect(api.confirmReviewItem).not.toHaveBeenCalled();
    }
  );
  it(
    "缺美音时仍能保存历史词条，复核定位到第二个词义的美式译文并确认保存后的版本",
    { timeout: 15_000 },
    async () => {
      const scroll = HTMLElement.prototype.scrollIntoView;
      HTMLElement.prototype.scrollIntoView = vi.fn();
      onTestFinished(() => {
        HTMLElement.prototype.scrollIntoView = scroll;
      });
      const { api, source, saved, preview } = reviewRequests();
      const updatedItem = { ...reviewItem, content_version: "after-edit" };
      api.publicationPreview
        .mockResolvedValueOnce(preview(2, [missingAudio, reviewItem]))
        .mockResolvedValueOnce(preview(3, [missingAudio, updatedItem]))
        .mockResolvedValueOnce(preview(3, [missingAudio]));
      api.confirmReviewItem.mockResolvedValue({
        review_item_id: reviewItem.review_item_id,
        content_version: updatedItem.content_version,
        confirmed: true
      });
      api.save.mockImplementation(async (_id, input) => {
        const change = input.sentence_changes[0];
        const next = {
          ...saved,
          revision: 3,
          draft: input.draft,
          sentence_resources: [
            {
              ...source,
              revision: 4,
              draft: {
                ...source.draft,
                variants: source.draft.variants.map((row) =>
                  row.id === reviewItem.variant_id ? change.variant : row
                )
              }
            }
          ]
        };
        api.get.mockResolvedValue(next);
        return next;
      });
      mount(api, `/lexicon-next/${id}?step=preview&target_locale=en-GB`);
      fireEvent.click(
        await screen.findByRole("button", { name: "复核并准备配音" })
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "查看检查结果" })
      );
      expect(await screen.findByText(missingAudio.message)).toBeVisible();
      expect(
        screen.queryByRole("button", { name: "确认发布" })
      ).not.toBeInTheDocument();
      fireEvent.click(button("去补充 " + missingAudio.message));
      await waitFor(() =>
        expect(document.activeElement).toHaveAttribute(
          "aria-label",
          "编辑美式英语例句原文"
        )
      );
      fireEvent.click(stepButton(/^预览/));
      fireEvent.click(
        await screen.findByRole("button", { name: "1 项例句待确认" })
      );
      expect(
        within(await screen.findByRole("dialog")).getByText(/意译 · 自由度 50%/)
      ).toBeVisible();
      fireEvent.click(
        screen.getByRole("button", { name: /定位例句.*词义 2.*美式英语.*译文/ })
      );
      await waitFor(() =>
        expect(document.activeElement).toHaveAttribute(
          "data-v3-node-id",
          reviewItem.translation_id
        )
      );
      expect(
        document.activeElement?.closest('[data-v3-field="meaning"]')
      ).toHaveAttribute("data-v3-node-id", reviewItem.meaning_id);
      fireEvent.change(document.activeElement!, {
        target: { value: "我们在市中心见面。" }
      });
      fireEvent.click(stepButton(/^预览/));
      expect(
        screen.queryByRole("button", { name: /确认此项/ })
      ).not.toBeInTheDocument();
      fireEvent.click(button("保存完整草稿"));
      await waitFor(() => expect(button("复核并准备配音")).toBeEnabled());
      expect(api.save).toHaveBeenCalledOnce();
      expect(api.publish).not.toHaveBeenCalled();
      fireEvent.click(button("复核并准备配音"));
      fireEvent.click(
        await screen.findByRole("button", { name: "1 项例句待确认" })
      );
      expect(
        await screen.findByText("我们在市中心见面。", {
          selector: ".lexicon-review-example dd"
        })
      ).toBeVisible();
      const confirm = button(/确认此项.*词义 2.*美式英语/);
      await waitFor(() => expect(confirm).toBeEnabled());
      fireEvent.click(confirm);
      await waitFor(() =>
        expect(api.publicationPreview).toHaveBeenCalledTimes(3)
      );
      fireEvent.click(
        await screen.findByRole("button", { name: "查看检查结果" })
      );
      expect(await screen.findByText(missingAudio.message)).toBeVisible();
      expect(screen.queryByText(updatedItem.message)).not.toBeInTheDocument();
      expect(api.confirmReviewItem).toHaveBeenCalledExactlyOnceWith(
        id,
        reviewItem.review_item_id,
        {
          request_id: expect.any(String),
          base_revision: 3,
          content_version: "after-edit"
        }
      );
      expect(screen.getByText(missingAudio.message)).toBeVisible();
      expect(
        screen.queryByRole("button", { name: "确认发布" })
      ).not.toBeInTheDocument();
      expect(api.publish).not.toHaveBeenCalled();
    }
  );

  it("从助手进入预览只读同一份复核结果，手工检查仍由服务端决定能否发布", async () => {
    const { api, preview } = reviewRequests();
    api.capabilities.mockResolvedValue({
      ...caps,
      publishing: true,
      sentence_drafts: true,
      sentences: true,
      sentence_review_items: true,
      entry_assistant_tasks: true
    });
    api.getEntryTask.mockResolvedValue({
      task: {
        task_id: "assistant-job",
        entry_id: id,
        base_revision: 2,
        target_locale: "en-US",
        medium_locale: "zh-Hans",
        status: "needs_review",
        stage: "publication_check",
        audio_ready: 2,
        audio_total: 2,
        issues: [reviewItem]
      }
    });
    api.publicationPreview.mockResolvedValue(preview(2, [reviewItem]));
    mount(api);
    fireEvent.click(
      await screen.findByRole("button", { name: "查看发布预览" })
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "1 项例句待确认" })
    );
    const confirm = await screen.findByRole("button", { name: /确认此项/ });
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(api.publicationPreview).toHaveBeenNthCalledWith(1, id, {
      base_revision: 2,
      base_lifecycle_revision: 2,
      poll_only: true
    });
    fireEvent.click(button("关闭"));
    fireEvent.click(button("查看检查结果"));
    fireEvent.click(await screen.findByText("重新复核与配音"));
    fireEvent.click(button("复核并准备配音"));
    await waitFor(() =>
      expect(api.publicationPreview).toHaveBeenNthCalledWith(2, id, {
        base_revision: 2,
        base_lifecycle_revision: 2,
        poll_only: false
      })
    );
    expect(
      screen.queryByRole("button", { name: "确认发布" })
    ).not.toBeInTheDocument();
    expect(api.confirmReviewItem).not.toHaveBeenCalled();
  });

  it("检查响应返回前撤销关联例句的发布权限，此回包无法启用发布", async () => {
    const { api, preview } = reviewRequests();
    let finish: (value: unknown) => void = () => undefined;
    api.publicationPreview.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    mount(api, `/lexicon-next/${id}?step=preview`);
    fireEvent.click(
      await screen.findByRole("button", { name: "复核并准备配音" })
    );
    await waitFor(() => expect(api.publicationPreview).toHaveBeenCalledOnce());
    await act(() => {
      const profile = useAuthStore.getState().profile!;
      useAuthStore.setState({
        profile: {
          ...profile,
          permissions: profile.permissions?.filter(
            (permission) => permission !== "sentences.publish"
          )
        }
      });
      finish(preview(2, []));
    });
    expect(
      await screen.findByText("发布需要所有关联例句的发布权限。")
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "确认发布" })
    ).not.toBeInTheDocument();
    expect(api.publish).not.toHaveBeenCalled();
  });

  it("末项确认后，助手完成词形配音时自动回读新预检结果", async () => {
    const receiptKey = `tsz:admin:form-audio-pending:v1:editor:${id}`;
    sessionStorage.setItem(receiptKey, "2:2");
    onTestFinished(() => sessionStorage.removeItem(receiptKey));
    const { api, preview } = reviewRequests();
    api.capabilities.mockResolvedValue({
      ...caps,
      publishing: true,
      sentence_drafts: true,
      sentences: true,
      sentence_review_items: true,
      entry_assistant_tasks: true
    });
    const task = {
      task_id: "assistant-job",
      entry_id: id,
      base_revision: 2,
      target_locale: "en-US",
      medium_locale: "zh-Hans",
      status: "needs_review",
      stage: "publication_check",
      audio_ready: 2,
      audio_total: 2,
      issues: [reviewItem]
    };
    api.getEntryTask.mockResolvedValue({ task });
    api.publicationPreview
      .mockResolvedValueOnce(preview(2, [reviewItem]))
      .mockResolvedValueOnce(
        preview(2, [
          {
            node_id: id,
            field: "form_audio_unprepared",
            message: "词形音频尚未准备"
          }
        ])
      )
      .mockResolvedValueOnce(preview(2, []));
    api.confirmReviewItem.mockImplementation(async () => {
      api.getEntryTask.mockResolvedValue({
        task: { ...task, status: "queued", issues: [] }
      });
      return {
        review_item_id: reviewItem.review_item_id,
        content_version: reviewItem.content_version,
        confirmed: true
      };
    });
    mount(api);
    fireEvent.click(
      await screen.findByRole("button", { name: "查看发布预览" })
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "1 项例句待确认" })
    );
    const confirm = await screen.findByRole("button", { name: /确认此项/ });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    expect(await screen.findByText("词形音频尚未准备")).toBeVisible();
    expect(api.confirmReviewItem).toHaveBeenCalledOnce();
    api.getEntryTask.mockResolvedValue({
      task: { ...task, status: "ready", issues: [] }
    });
    const refresh = button("刷新任务");
    await waitFor(() => expect(refresh).toBeEnabled());
    fireEvent.click(refresh);
    expect(await screen.findByText("已通过发布检查")).toBeVisible();
    await waitFor(() =>
      expect(api.publicationPreview).toHaveBeenCalledTimes(3)
    );
    expect(
      await screen.findByRole("button", { name: "确认发布" })
    ).toBeVisible();
    expect(
      api.publicationPreview.mock.calls.every(([, input]) => input.poll_only)
    ).toBe(true);
    expect(api.publish).not.toHaveBeenCalled();
  });

  it("仅用例句版本回读拦截过期复核，避免重复下载完整草稿", async () => {
    const { api, source, preview } = reviewRequests();
    const entryStates = vi
      .fn()
      .mockImplementation(async (_ids: string[], sentences?: boolean) => [
        {
          entry_id: id,
          medium_locale: entry.medium_locale,
          revision: 2,
          lifecycle_revision: 2,
          status: "published",
          has_unpublished_changes: true,
          current: { id: "pub", revision: 1 },
          ...(sentences
            ? {
                sentence_revisions: [
                  { id: source.id, revision: source.revision + 1 }
                ]
              }
            : {})
        }
      ]);
    api.publicationPreview.mockResolvedValue(preview(2, [reviewItem]));
    mount({ ...api, entryStates }, `/lexicon-next/${id}?step=preview`);
    fireEvent.click(
      await screen.findByRole("button", { name: "复核并准备配音" })
    );
    expect(
      await screen.findByRole("button", { name: "比较服务器版本" })
    ).toBeVisible();
    expect(entryStates).toHaveBeenCalledWith([id], true);
    expect(api.get).toHaveBeenCalledOnce();
    expect(api.publication).not.toHaveBeenCalled();
    expect(api.confirmReviewItem).not.toHaveBeenCalled();
  });
  it("词条修订相同但关联例句已更新时隐藏旧正文和确认操作", async () => {
    const { api, source, saved, preview } = reviewRequests();
    api.get.mockResolvedValueOnce(saved).mockResolvedValue({
      ...saved,
      sentence_resources: [{ ...source, revision: source.revision + 1 }]
    });
    api.publicationPreview.mockResolvedValue(preview(2, [reviewItem]));
    mount(api, `/lexicon-next/${id}?step=preview`);
    fireEvent.click(
      await screen.findByRole("button", { name: "复核并准备配音" })
    );
    expect(
      await screen.findByRole("button", { name: "比较服务器版本" })
    ).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /确认此项/ })
    ).not.toBeInTheDocument();
    expect(api.confirmReviewItem).not.toHaveBeenCalled();
  });
});

describe("新版词库手工闭环", () => {
  it("恢复本地方言配对草稿时保留编辑后的配对目标", async () => {
    const api = requests();
    const meaningId = "00000000-0000-4000-8000-000000000007";
    const peer = {
      entry_id: "peer-edited",
      meaning_id: "peer-meaning-edited",
      revision: 4,
      headword: "colour",
      gloss: "颜色",
      part_of_speech: "noun"
    };
    const original = {
      ...entry,
      dialect_meanings: [
        {
          meaning_id: meaningId,
          usage: "en-GB" as const,
          paired: true,
          no_equivalent: false,
          note: "",
          target: {
            ...peer,
            entry_id: "peer-server",
            meaning_id: "peer-server-meaning",
            headword: "apartment"
          }
        }
      ],
      draft: {
        ...entry.draft,
        meanings: [
          {
            id: meaningId,
            part_of_speech: "noun",
            definitions: [],
            equivalents: []
          }
        ]
      }
    };
    const snapshot: localDraftStore.NextLocalDraftSnapshot = {
      snapshot_version: 1,
      account_id: "editor",
      entry_id: id,
      target_locale: "en-GB",
      medium_locale: "zh-Hans",
      base_revision: 1,
      draft_schema_version: 1,
      draft: structuredClone(original.draft),
      edited_pairs: {
        [meaningId]: {
          meaning_id: meaningId,
          usage: "en-GB",
          paired: true,
          no_equivalent: false,
          note: "",
          target: peer
        }
      },
      sentence_resources: [],
      updated_at: "2026-11-18T00:00:00.000Z"
    };
    api.get.mockResolvedValue(original);
    api.capabilities.mockResolvedValue({ ...caps, dialect_pairs: true });
    vi.spyOn(localDraftStore, "readNextLocalDraft").mockResolvedValue(snapshot);

    mount(
      api,
      `/lexicon-next/${id}?target_locale=en-GB&medium_locale=zh-Hans&step=meanings`
    );

    await screen.findByText("发现未提交的本地草稿");
    fireEvent.click(button("恢复本地草稿"));
    fireEvent.click(await screen.findByRole("button", { name: "更多属性" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "解除配对" })).toBeEnabled();
      expect(
        screen.getByRole("link", { name: "打开对应词义" })
      ).toHaveAttribute("href", expect.stringContaining("peer-edited"));
    });
    expect(screen.queryByText("apartment")).not.toBeInTheDocument();
  });

  it("恢复旧草稿后只保存仍受支持的词义关系", async () => {
    const api = requests();
    const synonym = {
      id: crypto.randomUUID(),
      relation: "synonym" as const,
      score: "100",
      target_word_id: crypto.randomUUID(),
      target_meaning_id: crypto.randomUUID()
    };
    const edited = {
      ...entry.draft,
      headword: "central",
      meanings: [
        {
          id: crypto.randomUUID(),
          part_of_speech: "noun",
          definitions: [],
          equivalents: [],
          relations: [
            synonym,
            {
              ...synonym,
              id: crypto.randomUUID(),
              relation: "contrast" as const,
              target_publication_id: crypto.randomUUID()
            }
          ]
        }
      ]
    };
    vi.spyOn(localDraftStore, "readNextLocalDraft").mockResolvedValue({
      snapshot_version: 1,
      account_id: "editor",
      entry_id: id,
      target_locale: "en-GB",
      medium_locale: "zh-Hans",
      base_revision: 1,
      draft_schema_version: 1,
      draft: edited,
      edited_pairs: {},
      sentence_resources: [],
      updated_at: "2026-11-18T00:00:00.000Z"
    });
    mount(
      api,
      `/lexicon-next/${id}?target_locale=en-GB&medium_locale=zh-Hans&step=meanings`
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "恢复本地草稿" })
    );
    fireEvent.click(button("保存完整草稿"));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    expect(api.save.mock.calls[0]![1].draft).toMatchObject({
      headword: "central",
      meanings: [{ id: edited.meanings[0]!.id, relations: [synonym] }]
    });
  });

  it("放弃方言配对本地草稿后清除快照并回到服务器配对目标", async () => {
    const api = requests();
    const meaningId = "00000000-0000-4000-8000-000000000007";
    const original = {
      ...entry,
      dialect_meanings: [
        {
          meaning_id: meaningId,
          usage: "en-GB" as const,
          paired: true,
          no_equivalent: false,
          note: "",
          target: {
            entry_id: "peer-server",
            meaning_id: "peer-server-meaning",
            revision: 1,
            headword: "apartment",
            gloss: "公寓",
            part_of_speech: "noun"
          }
        }
      ],
      draft: {
        ...entry.draft,
        meanings: [
          {
            id: meaningId,
            part_of_speech: "noun",
            definitions: [],
            equivalents: []
          }
        ]
      }
    };
    const snapshot: localDraftStore.NextLocalDraftSnapshot = {
      snapshot_version: 1,
      account_id: "editor",
      entry_id: id,
      target_locale: "en-GB",
      medium_locale: "zh-Hans",
      base_revision: 1,
      draft_schema_version: 1,
      draft: structuredClone(original.draft),
      edited_pairs: {
        [meaningId]: {
          meaning_id: meaningId,
          usage: "en-GB",
          paired: true,
          no_equivalent: false,
          note: "",
          target: {
            entry_id: "peer-edited",
            meaning_id: "peer-edited-meaning",
            revision: 4,
            headword: "colour",
            gloss: "颜色",
            part_of_speech: "noun"
          }
        }
      },
      sentence_resources: [],
      updated_at: "2026-11-18T00:00:00.000Z"
    };
    api.get.mockResolvedValue(original);
    api.capabilities.mockResolvedValue({ ...caps, dialect_pairs: true });
    vi.spyOn(localDraftStore, "readNextLocalDraft").mockResolvedValue(snapshot);
    const clear = vi
      .spyOn(localDraftStore, "clearNextLocalDraft")
      .mockResolvedValue();

    mount(
      api,
      `/lexicon-next/${id}?target_locale=en-GB&medium_locale=zh-Hans&step=meanings`
    );

    await screen.findByText("发现未提交的本地草稿");
    fireEvent.click(button("放弃本地草稿"));
    await waitFor(() =>
      expect(screen.queryByText("发现未提交的本地草稿")).not.toBeInTheDocument()
    );
    expect(clear).toHaveBeenCalledWith({
      account_id: "editor",
      entry_id: id,
      target_locale: "en-GB",
      medium_locale: "zh-Hans"
    });
    fireEvent.click(button("更多属性"));
    expect(screen.getByRole("link", { name: "打开对应词义" })).toHaveAttribute(
      "href",
      expect.stringContaining("peer-server")
    );
    expect(screen.queryByText("colour")).not.toBeInTheDocument();
  });

  it("不同账号不会读取其他账号的方言配对本地草稿", async () => {
    const api = requests();
    const read = vi
      .spyOn(localDraftStore, "readNextLocalDraft")
      .mockResolvedValue(undefined);
    useAuthStore.setState({
      profile: {
        ...useAuthStore.getState().profile!,
        id: "another-editor"
      }
    });
    mount(
      api,
      `/lexicon-next/${id}?target_locale=en-GB&medium_locale=zh-Hans&step=meanings`
    );

    await screen.findByRole("combobox", { name: "目标语言" });
    await waitFor(() =>
      expect(read).toHaveBeenCalledWith({
        account_id: "another-editor",
        entry_id: id,
        target_locale: "en-GB",
        medium_locale: "zh-Hans"
      })
    );
    expect(screen.queryByText("发现未提交的本地草稿")).not.toBeInTheDocument();
  });

  it("解除配对留在本地，保存失败时保留修改并用原目标版本重试", async () => {
    const scroll = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = vi.fn();
    onTestFinished(() => {
      HTMLElement.prototype.scrollIntoView = scroll;
    });
    const api = requests(),
      meaningId = "00000000-0000-4000-8000-000000000007";
    const original = {
      ...entry,
      dialect_meanings: [
        {
          meaning_id: meaningId,
          usage: "en-GB",
          paired: true,
          no_equivalent: false,
          note: "",
          target: {
            entry_id: "other",
            meaning_id: "home",
            revision: 8,
            headword: "apartment",
            gloss: "公寓",
            part_of_speech: "noun"
          }
        }
      ],
      draft: {
        ...entry.draft,
        headword: "flat",
        meanings: [
          {
            id: meaningId,
            part_of_speech: "noun",
            definitions: [],
            equivalents: []
          }
        ]
      }
    };
    api.get.mockResolvedValue(original);
    api.capabilities.mockResolvedValue({ ...caps, dialect_pairs: true });
    api.save
      .mockRejectedValueOnce(new Error("保存暂时不可用"))
      .mockResolvedValue({
        ...original,
        revision: 2,
        dialect_meanings: [
          { ...original.dialect_meanings[0], paired: false, target: null }
        ]
      });
    mount(
      api,
      `/lexicon-next/${id}?sense=${meaningId}&target_locale=en-GB&medium_locale=zh-Hans`
    );
    fireEvent.click(await screen.findByRole("button", { name: "解除配对" }));
    expect(api.save).not.toHaveBeenCalled();
    const save = screen.getByRole("button", { name: "保存完整草稿" });
    fireEvent.click(save);
    await screen.findByText("保存暂时不可用");
    expect(
      screen.queryByRole("button", { name: "解除配对" })
    ).not.toBeInTheDocument();
    fireEvent.click(save);
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
    const payload = api.save.mock.calls[0]![1];
    expect(payload.dialect_changes).toEqual([
      {
        meaning_id: meaningId,
        usage: "en-GB",
        no_equivalent: false,
        note: "",
        target: null,
        previous_target_revision: 8
      }
    ]);
    expect(api.save.mock.calls[1]![1]).toEqual(payload);
  });

  it("配对冲突后只重载方言字段，不丢当前词头的修改", async () => {
    const api = requests(),
      sid = "meaning-with-peer";
    const scroll = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = vi.fn();
    onTestFinished(() => {
      HTMLElement.prototype.scrollIntoView = scroll;
    });
    api.capabilities.mockResolvedValue({ ...caps, dialect_pairs: true });
    const original = {
      ...entry,
      draft: {
        ...entry.draft,
        meanings: [
          { id: sid, part_of_speech: "noun", definitions: [], equivalents: [] }
        ]
      },
      dialect_meanings: [
        {
          meaning_id: sid,
          usage: "en-GB",
          paired: true,
          no_equivalent: false,
          note: "",
          target: {
            entry_id: "peer",
            meaning_id: "home",
            revision: 8,
            headword: "apartment",
            gloss: "公寓",
            part_of_speech: "noun"
          }
        }
      ]
    };
    api.get.mockResolvedValue(original);
    api.save.mockRejectedValueOnce(
      new HttpError(409, "peer changed", [], "revision_conflict", {
        field: "dialect_changes",
        type: "about:blank",
        title: "Conflict",
        status: 409,
        detail: "peer changed",
        code: "revision_conflict"
      })
    );
    mount(
      api,
      `/lexicon-next/${id}?meaning=${sid}&target_locale=en-GB&medium_locale=zh-Hans`
    );
    fireEvent.click(await screen.findByRole("button", { name: "解除配对" }));
    fireEvent.click(stepButton(/^预览/));
    fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
      target: { value: "flat" }
    });
    fireEvent.click(screen.getByRole("button", { name: "保存完整草稿" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "只重载方言配对" })
    );
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "只重载方言配对" })
      ).not.toBeInTheDocument()
    );
    const save = screen.getByRole("button", { name: "保存完整草稿" });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
    expect(api.save.mock.calls[1]![1]).toMatchObject({
      draft: { headword: "flat" },
      expected_revision: 1
    });
    expect(api.save.mock.calls[1]![1]).not.toHaveProperty("dialect_changes");
  });

  it.each(["uk", "us"] as const)(
    "账号偏好为 %s 时沿用全局语言组合，跨步骤切换不改账号偏好",
    async (dialect) => {
      useAuthStore.setState({
        profile: {
          ...useAuthStore.getState().profile!,
          preferences: { dialect }
        }
      });
      const api = requests();
      api.get.mockResolvedValue({
        ...entry,
        draft: {
          ...entry.draft,
          forms: [{ id: "us-form", locale: "en-US", text: "center" }]
        }
      });
      mount(
        api,
        `/lexicon-next/${id}?target_locale=en-US&medium_locale=zh-Hans`
      );
      await screen.findByTestId("lexicon-next-editor");
      expect(
        screen.getByRole("combobox", { name: "目标语言" }).closest(".ui-select")
      ).toHaveTextContent("美式英语");
      fireEvent.click(stepButton(/^词义与例句/));
      await chooseLanguage("英式英语");
      expect(useAuthStore.getState().profile?.preferences.dialect).toBe(
        dialect
      );
      fireEvent.click(stepButton(/^词形与发音/));
      fireEvent.click(stepButton(/^词义与例句/));
      expect(
        screen.getByRole("combobox", { name: "目标语言" }).closest(".ui-select")
      ).toHaveTextContent("英式英语");
    }
  );

  it("切换目标变体保留未保存内容和词义身份，完整保存；预览不回写本地稿", async () => {
    const api = requests();
    api.get.mockResolvedValue({
      ...entry,
      draft: {
        ...entry.draft,
        forms: [
          { id: crypto.randomUUID(), locale: "en-GB", text: "centre" },
          { id: crypto.randomUUID(), locale: "en-US", text: "center" }
        ]
      }
    });
    mount(api);
    await screen.findByTestId("lexicon-next-editor");
    fireEvent.click(stepButton(/词义与例句/));
    await edit("英式英语词形", "centre");
    fireEvent.click(stepButton(/词义与例句/));
    await chooseBasicPos();
    fireEvent.click(button("添加词义"));
    await edit("英文释义", "the middle");
    await edit("中文释义", "中心位置");
    await edit("中文常见译词", "中心");
    await chooseLanguage("美式英语");
    fireEvent.click(
      await screen.findByRole("button", { name: "保留草稿并切换" })
    );
    await edit("美式英语词形", "center");
    await edit("英文释义", "the center");
    await chooseLanguage("英式英语");
    fireEvent.click(
      await screen.findByRole("button", { name: "保留草稿并切换" })
    );
    fireEvent.click(stepButton(/词形与发音/));
    expect(screen.getByRole("textbox", { name: "英式英语词形 1" })).toHaveValue(
      "centre"
    );
    fireEvent.click(stepButton(/词义与例句/));
    expect(screen.getByDisplayValue("中心位置")).toBeVisible();
    fireEvent.click(button("保存完整草稿"));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    const saved = api.save.mock.calls[0]![1];
    expect(saved.expected_revision).toBe(1);
    expect(saved.draft.forms.map((row: { text: string }) => row.text)).toEqual([
      "centre",
      "center"
    ]);
    expect(saved.draft.meanings).toHaveLength(1);
    expect(
      saved.draft.meanings[0].definitions.map(
        (row: { locale: string }) => row.locale
      )
    ).toEqual(["en-GB", "zh-Hans", "en-US"]);
    const meaningId = saved.draft.meanings[0].id;
    await waitForEntryReady();
    fireEvent.click(stepButton(/^预览/));
    fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
      target: { value: "local unsaved" }
    });
    expect(
      within(screen.getByRole("region", { name: "草稿预览" })).getByText(
        "the middle"
      )
    ).toBeVisible();
    expect(api.view).not.toHaveBeenCalled();
    expect(screen.getByDisplayValue("local unsaved")).toBeInTheDocument();
    fireEvent.click(button("保存完整草稿"));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
    expect(api.save.mock.calls[1]![1].draft.meanings[0].id).toBe(meaningId);
  }, 15_000);
  it.each([403, 409])(
    "%s 保留本地草稿，409 比较不会覆盖；显式确认才重载",
    async (status) => {
      const api = requests();
      api.save.mockRejectedValue(new HttpError(status, "rejected"));
      mount(api);
      await screen.findByTestId("lexicon-next-editor");
      fireEvent.click(stepButton(/词义与例句/));
      fireEvent.click(stepButton(/^预览/));
      fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
        target: { value: "local" }
      });
      fireEvent.click(button("保存完整草稿"));
      await screen.findByText(/本地草稿已保留/);
      expect(screen.getByDisplayValue("local")).toBeVisible();
      expect(api.save).toHaveBeenCalledTimes(1);
      if (status === 409) {
        api.get.mockResolvedValue({
          ...entry,
          revision: 5,
          draft: { ...entry.draft, headword: "remote" }
        });
        expect(button("保存完整草稿")).toBeDisabled();
        fireEvent.click(button("比较服务器版本"));
        await screen.findByText("服务器 · 版本 5");
        fireEvent.click(button("保留本地草稿并继续保存"));
        fireEvent.click(await screen.findByRole("button", { name: "取消" }));
        expect(button("比较服务器版本")).toBeEnabled();
        fireEvent.click(button("比较服务器版本"));
        await screen.findByText("服务器 · 版本 5");
        expect(screen.getByDisplayValue("local")).toBeVisible();
        fireEvent.click(button("放弃本地修改并重载"));
        await screen.findByRole("button", { name: "放弃并重载" });
        fireEvent.click(button("放弃并重载"));
        await screen.findByDisplayValue("remote");
        expect(screen.getByDisplayValue("remote")).toBeVisible();
      }
    }
  );
  it("422 校验失败时说明未保存但保留修改，并指出具体字段", async () => {
    const api = requests();
    const issue: V3DraftValidationIssue = {
      schema_version: 3,
      step: "forms",
      node_id: "pronunciation-1",
      field: "synthesis.ipa",
      code: "pronunciation_required",
      message: "selected phoneme is required",
      node_location: {
        node_role: "pronunciation",
        ancestor_node_ids: [],
        form_id: "form-1",
        variant_id: "variant-1",
        pronunciation_id: "pronunciation-1"
      }
    };
    api.save.mockRejectedValue(
      new HttpError(
        422,
        "v3 contract validation failed",
        [],
        "validation_failed",
        [issue]
      )
    );
    mount(api);
    await screen.findByTestId("lexicon-next-editor");
    fireEvent.click(stepButton(/^预览/));
    fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
      target: { value: "local" }
    });
    fireEvent.click(button("保存完整草稿"));

    await screen.findByText(
      "草稿未保存，修改已保留。请填写有效的 Azure IPA 合成音素"
    );
    expect(screen.getByDisplayValue("local")).toBeVisible();
  });
  it("加载 422 不伪装成草稿保存失败", async () => {
    const api = requests();
    api.capabilities.mockRejectedValue(
      new HttpError(422, "v3 contract validation failed")
    );
    mount(api);

    await screen.findByText("智能词库手工编辑暂不可用");
    expect(screen.queryByText(/草稿未保存/)).toBeNull();
  });
  it("能力不可用时不请求条目，不回退旧库；无创建/编辑他人权限时禁止写入", async () => {
    const api = requests();
    api.capabilities.mockRejectedValue(new HttpError(404, "not found"));
    const mounted = mount(api);
    await screen.findByText("智能词库手工编辑暂不可用");
    expect(api.get).not.toHaveBeenCalled();
    expect(api.create).not.toHaveBeenCalled();
    api.capabilities.mockResolvedValue(caps);
    api.get.mockResolvedValue({ ...entry, owner_id: "another-editor" });
    fireEvent.click(button("重新检查"));
    await screen.findByTestId("lexicon-next-editor");
    fireEvent.click(stepButton(/词义与例句/));
    expect(screen.queryByRole("textbox", { name: "词条" })).toBeNull();
    fireEvent.click(stepButton(/词义与例句/));
    expect(screen.queryByRole("button", { name: "添加词义" })).toBeNull();
    act(() =>
      useAuthStore.setState({
        profile: {
          ...useAuthStore.getState().profile!,
          permissions: ["words.access"]
        }
      })
    );
    await act(() => mounted.router.navigate("/lexicon-next/new"));
    await screen.findByText("当前账号没有创建词条权限");
    expect(button("检测词条")).toBeDisabled();
  });
  it("创建只发送一次；保存 pending 不接收编辑，离开需要确认；重新打开读取新版本", async () => {
    const api = requests();
    let finishCreate!: (entry: NextEntry) => void;
    api.create.mockReturnValue(
      new Promise((resolve) => {
        finishCreate = resolve;
      })
    );
    const { router } = mount(api, "/lexicon-next/new");
    await screen.findByLabelText("输入单词或短语");
    fireEvent.change(screen.getByLabelText("输入单词或短语"), {
      target: { value: "centre" }
    });
    fireEvent.click(button("检测词条"));
    await screen.findByText("内置词典未收录");
    fireEvent.click(button("创建空白草稿"));
    fireEvent.click(button("创建空白草稿"));
    await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("combobox", { name: "目标语言" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "媒介语言" })).toBeDisabled();
    await act(() =>
      router.navigate(
        "/lexicon-next/new?target_locale=en-US&medium_locale=zh-Hant"
      )
    );
    fireEvent.click(await screen.findByRole("button", { name: "继续编辑" }));
    expect(
      new URLSearchParams(router.state.location.search).get("medium_locale")
    ).toBe("zh-Hans");
    await act(async () => finishCreate(structuredClone(entry)));
    await waitForEntryReady();
    fireEvent.click(stepButton(/词义与例句/));
    fireEvent.click(stepButton(/^预览/));
    fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
      target: { value: "local" }
    });
    fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
    await screen.findByRole("dialog", { name: "有未保存修改" });
    fireEvent.click(button("继续编辑"));
    expect(screen.getByDisplayValue("local")).toBeVisible();
    let finishSave!: (entry: NextEntry) => void;
    api.save.mockReturnValue(
      new Promise((resolve) => {
        finishSave = resolve;
      })
    );
    fireEvent.click(button("保存完整草稿"));
    expect(screen.getByRole("textbox", { name: "词条" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "目标语言" })).toBeDisabled();
    expect(screen.getByRole("combobox", { name: "媒介语言" })).toBeDisabled();
    await act(async () =>
      finishSave({
        ...entry,
        revision: 2,
        draft: { ...entry.draft, headword: "local" }
      })
    );
    fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
    await screen.findByRole("button", { name: "创建词条" });
    api.get.mockResolvedValue({
      ...entry,
      revision: 3,
      draft: { ...entry.draft, headword: "latest" }
    });
    await act(() => router.navigate(`/lexicon-next/${id}`));
    await screen.findByTestId("lexicon-next-editor");
    fireEvent.click(stepButton(/^预览/));
    expect(screen.getByDisplayValue("latest")).toBeInTheDocument();
  });

  it("保存完成后自动放行已发起的面包屑导航", async () => {
    const api = requests();
    let finishSave!: (entry: NextEntry) => void;
    api.save.mockReturnValue(
      new Promise((resolve) => {
        finishSave = resolve;
      })
    );
    const { router } = mount(api);
    await waitForEntryReady();
    fireEvent.click(stepButton(/^预览/));
    fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
      target: { value: "saved before leaving" }
    });
    expect(screen.getByText(/词条拼写已修改/)).toBeVisible();
    fireEvent.click(button("保存完整草稿"));
    await waitFor(() => expect(api.save).toHaveBeenCalledOnce());

    act(() => {
      void router.navigate("/lexicon-next");
    });
    await screen.findByRole("dialog", { name: "请求尚未完成" });
    await act(async () =>
      finishSave({
        ...entry,
        revision: 2,
        draft: { ...entry.draft, headword: "saved before leaving" }
      })
    );

    await screen.findByRole("button", { name: "创建词条" });
    expect(router.state.location.pathname).toBe("/lexicon-next");
  });
  it("预览与仅改拼写保存均排除为第 3 步自动补出的空模板", async () => {
    const api = requests();
    api.capabilities.mockResolvedValue({
      ...caps,
      form_editor: true,
      grammar_structures: true,
      definition_details: true,
      meaning_groups: true
    });
    const original = {
      ...entry.draft,
      form_editor: applyFormsStructure(emptyFormEditor(), formsFixture()),
      grammar_structures: [],
      meaning_groups: []
    };
    api.get.mockResolvedValue({ ...entry, draft: original });
    api.save.mockImplementation(async (_id, input) => ({
      ...entry,
      draft: input.draft,
      revision: 2
    }));
    mount(api, `/lexicon-next/${id}?step=preview`);
    const pane = within(
      await screen.findByRole("region", { name: "草稿预览" })
    );
    expect(pane.queryByText("语法结构尚未完整配置")).toBeNull();
    expect(pane.getByText("暂无词义与例句")).toBeVisible();
    fireEvent.click(button("展开词条概览"));
    const overview = within(screen.getByRole("dialog", { name: "词条概览" }));
    for (const name of ["多维词义", "语法结构", "语义区间"]) {
      fireEvent.click(overview.getByRole("button", { name: "展开" + name }));
      expect(
        overview.getByRole("region", { name: name + "摘要" })
      ).toHaveTextContent("0 项");
    }
    fireEvent.click(overview.getByRole("button", { name: "收起词条概览" }));
    fireEvent.change(pane.getByRole("textbox", { name: "词条" }), {
      target: { value: "centres" }
    });
    fireEvent.click(button("保存完整草稿"));
    await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
    expect(api.save.mock.calls[0]![1].draft).toMatchObject({
      headword: "centres",
      grammar_structures: [],
      meaning_groups: [],
      meanings: []
    });
  });
  it.each(["network", "changed"])(
    "同版词形快照读取异常时不再显示已核实，重试后重新核实 %s",
    async (kind) => {
      const api = requests();
      api.capabilities.mockResolvedValue({
        ...caps,
        form_editor: true,
        publishing: true
      });
      const draft = {
        ...entry.draft,
        form_editor: applyFormsStructure(emptyFormEditor(), formsFixture())
      };
      api.get.mockResolvedValue({ ...entry, draft });
      const initial = {
        ...publishedState(),
        revision: 1,
        has_unpublished_changes: false,
        current: { id: "pub", revision: 1 }
      };
      const next =
        kind === "changed"
          ? {
              ...initial,
              lifecycle_revision: 2,
              current: { id: "republished", revision: 1 }
            }
          : initial;
      const full = {
        ...next,
        current: {
          ...next.current,
          snapshot: { draft, relation_targets: [], sentence_resources: [] }
        }
      };
      const entryStates = vi
        .fn()
        .mockResolvedValueOnce([initial])
        .mockResolvedValue([next]);
      if (kind === "network")
        api.publication.mockRejectedValueOnce(new HttpError(503, "稍后再试"));
      api.publication.mockResolvedValue(full);
      mount({ ...api, entryStates }, `/lexicon-next/${id}?step=preview`);
      await screen.findByText("无法读取发布状态");
      expect(screen.queryByText(/已核实线上版本/)).toBeNull();
      expect(screen.queryByRole("button", { name: "确认发布" })).toBeNull();
      fireEvent.click(button("重试"));
      expect(await screen.findByText(/已核实线上版本 v1/)).toBeVisible();
      expect(screen.queryByText("无法读取发布状态")).toBeNull();
      expect(api.publicationPreview).not.toHaveBeenCalled();
      expect(api.publish).not.toHaveBeenCalled();
    }
  );
  it("同一已发布修订的草稿可听正式词形，改稿立即隔离旧版录音", async () => {
    const api = requests();
    api.capabilities.mockResolvedValue({
      ...caps,
      form_editor: true,
      publishing: true
    });
    const editor = applyFormsStructure(
      emptyFormEditor(),
      formsFixture({ forms: [ukUsFormFixture()] })
    );
    const draft = { ...entry.draft, form_editor: editor };
    const frozen = structuredClone(draft);
    if (!("contents" in frozen.form_editor))
      throw new Error("shared form editor expected");
    const v = frozen.form_editor.contents[0]!.regional_variants;
    if (v.mode !== "uk_us") throw new Error("expected dialect variants");
    v.uk.pronunciations[0]!.voice_profile = {
      voices: [
        {
          voice_id: "sonia",
          locale: "en-GB",
          enabled: true,
          rate_percent: 0,
          audio_asset_id: UUIDS.form
        }
      ]
    };
    api.get.mockResolvedValue({ ...entry, draft });
    const summary = {
      ...publishedState(),
      revision: 1,
      has_unpublished_changes: false,
      current: { id: "pub", revision: 1 }
    };
    api.publication.mockResolvedValue({
      ...summary,
      current: {
        ...summary.current,
        snapshot: {
          draft: frozen,
          sentence_resources: [],
          relation_targets: []
        }
      }
    });
    mount(
      { ...api, entryStates: vi.fn().mockResolvedValue([summary]) },
      `/lexicon-next/${id}?step=preview&target_locale=en-GB`
    );
    await screen.findByRole("button", { name: "查看已发布版本" });
    const play = () =>
      screen.getByRole("button", { name: "原形 centre 英式 播放语音" });
    await waitFor(() => expect(play()).toBeEnabled());
    fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
      target: { value: "centres" }
    });
    expect(play()).toBeDisabled();
    expect(api.publicationPreview).not.toHaveBeenCalled();
    expect(api.save).not.toHaveBeenCalled();
  });
  function regionalAudioPage() {
    const api = requests();
    useAuthStore.setState({
      profile: {
        ...useAuthStore.getState().profile!,
        permissions: ["words.access", "words.edit", "words.publish"]
      }
    });
    api.capabilities.mockResolvedValue({
      ...caps,
      form_editor: true,
      definition_details: true,
      publishing: true,
      grammar_structures: true,
      grammar_audio: true
    });
    const draft = {
      ...entry.draft,
      grammar_structures: [
        {
          id: "pattern",
          part_of_speech: "noun",
          sub_pos_codes: ["N-COUNT"],
          variants: ["en-GB", "en-US"].map((locale, i) => ({
            id: "g" + i,
            locale,
            content: {
              version: 2,
              text: i ? "at the center" : "at the centre",
              annotations: []
            }
          }))
        }
      ],
      form_editor: applyFormsStructure(
        emptyFormEditor(),
        formsFixture({ forms: [ukUsFormFixture()] })
      ),
      meanings: [
        {
          id: "place",
          part_of_speech: "noun",
          equivalents: [],
          definitions: (["en-GB", "en-US"] as const).map((locale, i) => ({
            id: "d" + i,
            locale,
            style: "definition",
            text: i ? "The center in America" : "The centre in Britain",
            voice_profile: {
              voices: [
                {
                  enabled: true,
                  locale,
                  voice_id: "speaker" + i,
                  rate_percent: 0,
                  audio_asset_id: "clip" + i
                }
              ]
            }
          }))
        }
      ]
    };
    api.get.mockResolvedValue({ ...entry, draft });
    api.publication.mockResolvedValue({
      entry_id: id,
      status: "published",
      lifecycle_revision: 2,
      has_unpublished_changes: true,
      current: {
        id: "live",
        revision: 1,
        entry_id: id,
        lifecycle_revision: 2,
        snapshot: { draft, sentence_resources: [], relation_targets: [] }
      }
    });
    mount(api, `/lexicon-next/${id}?step=preview&target_locale=en-GB`);
    return api;
  }
  it.each([false, true])(
    "英美两条解释同存时摘要选当前口音，全部释义保留两套原文和各自音频，快照 %s",
    async (published) => {
      const api = regionalAudioPage();
      const toggle = await screen.findByRole("radio", { name: "已发布版本" });
      if (published) fireEvent.click(toggle);
      const pane = within(
        await screen.findByRole("region", {
          name: published ? "已发布版本" : "草稿预览"
        })
      );
      fireEvent.click(pane.getByRole("radio", { name: "美式" }));
      expect(pane.getAllByText("The center in America")[0]).toBeVisible();
      expect(
        pane.getByRole("button", { name: "英文释义 播放语音" })
      ).toBeEnabled();
      fireEvent.click(pane.getByRole("button", { name: "全部释义" }));
      const dialog = within(await screen.findByRole("dialog"));
      expect(dialog.getByText("The centre in Britain")).toBeVisible();
      expect(dialog.getByText("The center in America")).toBeVisible();
      const plays = dialog.getAllByRole("button", {
        name: "英文释义 播放语音"
      });
      expect(plays).toHaveLength(2);
      expect(plays.every((b) => !b.hasAttribute("disabled"))).toBe(true);
      expect(plays.map((b) => b.getAttribute("data-playback-dialect"))).toEqual(
        ["uk", "us"]
      );
      expect(api.save).not.toHaveBeenCalled();
    }
  );
  it("全部语法保留另一口音的语法正文及其语音归属", async () => {
    regionalAudioPage();
    fireEvent.click(await screen.findByRole("button", { name: "全部语法 1" }));
    const dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText("at the centre")).toBeVisible();
    expect(dialog.getByText("at the center")).toBeVisible();
    expect(
      dialog
        .getAllByRole("button", { name: "播放语音" })
        .map((b) => b.getAttribute("data-playback-dialect"))
    ).toEqual(["uk", "us"]);
  });
  it.each(["none", "ipa", "ups", "spelling", "legacy"] as const)(
    "读法选择 %s 后，预览仅播放当前来源并正确标注历史录音",
    async (source) => {
      const api = requests();
      api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
      const resolve = vi
        .spyOn(voiceEditorSource.adminVoicePreviewAdapter, "resolveAudio")
        .mockImplementation(() => new Promise(() => {}));
      onTestFinished(() => {
        resolve.mockRestore();
      });
      const reading = pronunciationFixture({
        audio_assets: (["en-GB", "en-US"] as const).map((locale) => ({
          id: "recording-" + locale,
          locale,
          gender: "male",
          content_type: "audio/mpeg",
          size_bytes: 1024,
          original_name: "centre.mp3",
          created_at: entry.updated_at,
          is_default: true
        })),
        ...(source === "legacy"
          ? {}
          : {
              synthesis: {
                alphabet: "ipa" as const,
                ipa: "",
                ups: "",
                uk: { source, ipa: "sentə", ups: "S EH N" },
                us: { source: "upload" as const, ipa: "", ups: "" }
              }
            })
      });
      const editor = applyFormsStructure(
        emptyFormEditor(),
        formsFixture({
          forms: [commonFormFixture({ pronunciations: [reading] })]
        })
      );
      api.get.mockResolvedValue({
        ...entry,
        draft: { ...entry.draft, form_editor: editor }
      });
      mount(api, `/lexicon-next/${id}?step=preview&target_locale=en-GB`);
      const uk = await screen.findByRole("button", {
        name: "原形 centre 英式 播放语音"
      });
      if (source === "legacy") expect(uk).toBeEnabled();
      else expect(uk).toBeDisabled();
      const us = button("原形 centre 美式 播放语音");
      expect(us).toBeEnabled();
      fireEvent.click(us);
      expect(resolve).toHaveBeenCalledExactlyOnceWith(
        "recording-en-US",
        expect.anything()
      );
      fireEvent.click(button("全部读法"));
      const drawer = within(await screen.findByRole("dialog"));
      if (source === "legacy")
        expect(drawer.getByText("真人录音")).toBeVisible();
      else
        expect(
          drawer.getByRole("button", { name: /英式 播放语音/ })
        ).toBeDisabled();
      expect(api.save).not.toHaveBeenCalled();
    }
  );
  it("准备的词形配音在本轮复核可播放，切换口音、快照或改稿不会串用", async () => {
    const api = regionalAudioPage();
    const resolve = vi
      .spyOn(voiceEditorSource.adminVoicePreviewAdapter, "resolveAudio")
      .mockImplementation(() => new Promise(() => {}));
    onTestFinished(() => {
      resolve.mockRestore();
    });
    api.publicationPreview.mockResolvedValue({
      entry_id: id,
      revision: 1,
      lifecycle_revision: 2,
      preview_token: "a".repeat(64),
      issues: [],
      warnings: [],
      can_publish: true,
      prepared_form_audio: [
        {
          target_id: UUIDS.pronunciation_2,
          asset_id: UUIDS.form,
          locale: "en-GB"
        }
      ]
    });
    const form = () =>
      screen.getByRole("button", { name: "原形 centre 英式 播放语音" });
    await screen.findByRole("radio", { name: "已发布版本" });
    expect(form()).toBeDisabled();
    fireEvent.click(button("查看检查状态"));
    await screen.findByRole("button", { name: "确认发布" });
    expect(form()).toBeEnabled();
    fireEvent.click(form());
    expect(resolve).toHaveBeenCalledWith(UUIDS.form, expect.anything());
    fireEvent.click(screen.getByRole("radio", { name: "美式" }));
    expect(
      screen.getByRole("button", { name: "原形 center 美式 播放语音" })
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "已发布版本" }));
    expect(form()).toBeDisabled();
    fireEvent.click(screen.getByRole("radio", { name: "当前草稿" }));
    expect(form()).toBeEnabled();
    fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
      target: { value: "centres" }
    });
    expect(form()).toBeDisabled();
    expect(api.save).not.toHaveBeenCalled();
    expect(api.publish).not.toHaveBeenCalled();
  });
  it("英美异拼在预览内联动拼写和词义，不更改账号或保存草稿", async () => {
    const api = requests();
    api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
    api.get.mockResolvedValue({
      ...entry,
      draft: {
        ...entry.draft,
        form_editor: applyFormsStructure(
          emptyFormEditor(),
          formsFixture({ forms: [ukUsFormFixture()] })
        ),
        meanings: [
          {
            id: "place",
            part_of_speech: "noun",
            definitions: [
              {
                id: "d1",
                locale: "en-GB",
                text: "British description",
                style: "definition"
              },
              {
                id: "d2",
                locale: "en-US",
                text: "American description",
                style: "definition"
              }
            ],
            equivalents: []
          }
        ]
      }
    });
    mount(api, `/lexicon-next/${id}?step=preview`);
    const pane = within(
      await screen.findByRole("region", { name: "草稿预览" })
    );
    fireEvent.click(pane.getByRole("radio", { name: "英式" }));
    expect(pane.getAllByText("British description")[0]).toBeVisible();
    fireEvent.click(pane.getByRole("radio", { name: "美式" }));
    expect(pane.getByText("center")).toBeVisible();
    expect(pane.getAllByText("American description")[0]).toBeVisible();
    expect(pane.queryByText("British description")).toBeNull();
    expect(api.save).not.toHaveBeenCalled();
    expect(api.publicationPreview).not.toHaveBeenCalled();
  });
  it("按词义身份切换预览，搜索不改顺序、切换词性不写草稿", async () => {
    const api = requests();
    const verbs = formsFixture({
      pos: "verb",
      pos_id: "verb",
      forms: [commonFormFixture({ id: "verb-form", spelling: "placed" })]
    });
    const editor = applyFormsStructure(emptyFormEditor(), {
      pos: [...formsFixture().pos, ...verbs.pos]
    });
    api.capabilities.mockResolvedValue({
      ...caps,
      form_editor: true,
      form_question_eligibility: true
    });
    api.get.mockResolvedValue({
      ...entry,
      draft: {
        ...entry.draft,
        form_editor: editor,
        form_question_eligibility: [{ form_id: "verb-form", eligible: false }],
        meanings: Array.from({ length: 8 }, (_, i) => ({
          id: "m" + i,
          part_of_speech: i === 7 ? "verb" : "noun",
          definitions: [
            {
              id: "d" + i,
              text: "Example " + i,
              style: "definition",
              locale: "en"
            }
          ],
          equivalents: []
        }))
      }
    });
    mount(api, `/lexicon-next/${id}?step=preview`);
    const dir = await screen.findByRole("navigation", { name: "词义目录" });
    const pane = screen.getByRole("region", { name: "草稿预览" });
    expect(
      within(pane).getByRole("button", { name: "编辑词义 1" })
    ).toBeVisible();
    expect(
      within(pane).queryByRole("button", { name: "编辑词义 8" })
    ).toBeNull();
    fireEvent.change(screen.getByRole("searchbox", { name: "搜索词义" }), {
      target: { value: "Example 7" }
    });
    expect(within(dir).queryByRole("button", { name: "词义 1" })).toBeNull();
    fireEvent.click(within(dir).getByRole("button", { name: "词义 8" }));
    expect(
      within(pane).getByRole("button", { name: "编辑词义 8" })
    ).toBeVisible();
    expect(within(pane).getByText("placed")).toBeVisible();
    fireEvent.click(button("词形与出题"));
    const drawer = await screen.findByRole("dialog");
    expect(drawer).toHaveTextContent("词形与出题");
    expect(within(drawer).getByText("不参与出题")).toBeVisible();
    fireEvent.click(within(drawer).getByRole("button", { name: "关闭" }));
    fireEvent.click(within(pane).getByRole("radio", { name: /名词/ }));
    expect(
      within(pane).getByRole("button", { name: "编辑词义 1" })
    ).toBeVisible();
    expect(api.save).not.toHaveBeenCalled();
    expect(api.publicationPreview).not.toHaveBeenCalled();
  });
  it("从预览目录定位指定词义，再进入该词义编辑而不保存草稿", async () => {
    const scroll = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = vi.fn();
    onTestFinished(() => {
      HTMLElement.prototype.scrollIntoView = scroll;
    });
    const api = requests();
    api.get.mockResolvedValue({
      ...entry,
      draft: {
        ...entry.draft,
        meanings: ["first", "second"].map((id) => ({
          id,
          part_of_speech: "noun",
          definitions: [],
          equivalents: []
        }))
      }
    });
    mount(api, `/lexicon-next/${id}?step=preview`);
    const index = await screen.findByRole("navigation", { name: "词义目录" });
    const first = within(index).getByRole("button", { name: "词义 1" });
    const second = within(index).getByRole("button", { name: "词义 2" });
    expect(first).toHaveAttribute("aria-current", "location");
    fireEvent.click(second);
    expect(first).not.toHaveAttribute("aria-current");
    expect(second).toHaveAttribute("aria-current", "location");
    await waitFor(() =>
      expect(document.activeElement).toHaveAccessibleName(/词义 2/)
    );
    fireEvent.click(button("编辑词义 2"));
    expect(stepButton(/^词义与例句/)).toHaveAttribute("aria-current", "step");
    await waitFor(() =>
      expect(
        document.activeElement?.closest("[data-v3-node-id]")
      ).toHaveAttribute("data-v3-node-id", "second")
    );
    expect(api.save).not.toHaveBeenCalled();
  });
  it("编辑先读摘要，切到已发布才取完整快照，切回保留草稿", async () => {
    const api = requests();
    api.capabilities.mockResolvedValue({ ...caps, publishing: true });
    const summary = {
      entry_id: id,
      status: "published",
      medium_locale: "zh-Hans",
      revision: 1,
      lifecycle_revision: 2,
      has_unpublished_changes: false,
      current: { id: "p1", revision: 1 }
    };
    const entryStates = vi.fn().mockResolvedValue([summary]);
    api.publication.mockResolvedValue({
      ...summary,
      current: {
        ...summary.current,
        snapshot: {
          draft: { ...entry.draft, headword: "frozen" },
          sentence_resources: [],
          relation_targets: []
        }
      }
    });
    mount({ ...api, entryStates }, `/lexicon-next/${id}?step=preview`);
    const input = await screen.findByRole("textbox", { name: "词条" });
    fireEvent.change(input, { target: { value: "unsaved" } });
    expect(entryStates).toHaveBeenCalled();
    expect(api.publication).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("radio", { name: "已发布版本" }));
    await waitFor(() => expect(api.publication).toHaveBeenCalledOnce());
    expect(screen.queryByRole("textbox", { name: "词条" })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "当前草稿" }));
    expect(await screen.findByRole("textbox", { name: "词条" })).toHaveValue(
      "unsaved"
    );
  });
  it("生成探测未返回时可打开手工编辑器", async () => {
    const api = requests();
    const manualCapabilities = vi.fn().mockResolvedValue(caps);
    api.capabilities.mockReturnValue(new Promise(() => {}));
    mount({ ...api, manualCapabilities });
    await waitForEntryReady();
    expect(manualCapabilities).toHaveBeenCalledOnce();
    expect(api.capabilities).toHaveBeenCalledOnce();
  });
  it("已发布直链等候、读取失败和无快照期间不展示可编辑草稿", async () => {
    const api = requests();
    api.capabilities.mockResolvedValue({ ...caps, publishing: true });
    let reject!: (error: Error) => void;
    api.publication
      .mockReturnValueOnce(
        new Promise((_, fail) => {
          reject = fail;
        })
      )
      .mockResolvedValue({
        entry_id: id,
        status: "draft",
        lifecycle_revision: 1,
        has_unpublished_changes: true,
        current: null
      });
    mount(api, `/lexicon-next/${id}?published_sense=gone`);
    await screen.findByText("正在读取发布状态");
    const assertReadOnly = () => {
      expect(screen.queryByRole("textbox", { name: "词条" })).toBeNull();
      expect(screen.queryByRole("button", { name: "保存完整草稿" })).toBeNull();
      expect(
        screen.queryByRole("button", { name: "复核并准备配音" })
      ).toBeNull();
    };
    assertReadOnly();
    await act(async () => reject(new Error("状态请求失败")));
    await screen.findByText("无法读取发布状态");
    assertReadOnly();
    fireEvent.click(button("重试"));
    await screen.findByText("暂无已发布版本");
    assertReadOnly();
    fireEvent.click(screen.getByRole("radio", { name: "当前草稿" }));
    expect(screen.getByRole("textbox", { name: "词条" })).toHaveValue(
      entry.draft.headword
    );
    expect(api.save).not.toHaveBeenCalled();
  });
  it("预览返回未指定词性词义时聚焦该词义的词性选择器", async () => {
    const scroll = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = vi.fn();
    onTestFinished(() => {
      HTMLElement.prototype.scrollIntoView = scroll;
    });
    const api = requests();
    api.get.mockResolvedValue({
      ...entry,
      draft: {
        ...entry.draft,
        form_editor: applyFormsStructure(emptyFormEditor(), formsFixture()),
        meanings: [
          {
            id: "named",
            part_of_speech: "noun",
            definitions: [],
            equivalents: []
          },
          {
            id: "unassigned",
            part_of_speech: null,
            definitions: [],
            equivalents: []
          }
        ]
      }
    });
    mount(api, `/lexicon-next/${id}?step=preview`);
    fireEvent.click(await screen.findByRole("button", { name: "词义 2" }));
    fireEvent.click(await screen.findByRole("button", { name: "编辑词义 2" }));
    await waitFor(() =>
      expect(
        screen.getByRole("combobox", { name: "词义 1 词性" })
      ).toHaveFocus()
    );
    expect(
      document.activeElement?.closest("[data-v3-node-id]")
    ).toHaveAttribute("data-v3-node-id", "unassigned");
  });
  it("预览目录和词义标题使用已配置词性的本地化名称", async () => {
    const api = requests();
    api.get.mockResolvedValue({
      ...entry,
      kind: "phrase",
      draft: {
        ...entry.draft,
        meanings: ["first", "second"].map((id) => ({
          id,
          part_of_speech: "phrase_noun",
          definitions: [],
          equivalents: []
        }))
      }
    });
    const { client } = mount(api, `/lexicon-next/${id}?step=preview`);
    await screen.findByRole("navigation", { name: "词义目录" });
    await act(async () => {
      client.setQueryData(partOfSpeechKeys.catalog(), {
        ...partOfSpeechCatalogFixture,
        items: [
          {
            ...partOfSpeechCatalogFixture.items[0]!,
            code: "phrase_noun",
            kind: "phrase",
            name_zh: "短语名词",
            name_en: "Noun phrase"
          }
        ]
      });
    });
    const index = within(screen.getByRole("navigation", { name: "词义目录" }));
    expect(index.getByRole("button", { name: "词义 1" })).toHaveTextContent(
      "短语名词"
    );
    expect(
      screen.getByRole("heading", { name: /词义 1.*短语名词/ })
    ).toBeVisible();
  });
  it("无例句权限不会把未知数量报成零，发布目录使用公开文本计数且不请求原资源", async () => {
    const api = requests();
    useAuthStore.setState({
      profile: {
        ...useAuthStore.getState().profile!,
        role: "admin",
        permissions: ["words.access"]
      }
    });
    api.capabilities.mockResolvedValue({
      ...caps,
      publishing: true,
      sentences: true,
      sentence_drafts: true,
      sentence_details: true
    });
    const draft = {
      ...entry.draft,
      meanings: ["first", "other"].map((id) => ({
        id,
        part_of_speech: "noun",
        definitions: [],
        equivalents: []
      }))
    };
    api.get.mockResolvedValue({ ...entry, draft });
    api.publication.mockResolvedValue({
      ...publishedState(),
      current: {
        id: "frozen",
        revision: 1,
        sentence_texts: {
          by_meaning: [{ meaning_id: "first", example_indices: [0] }],
          examples: [
            [
              {
                locale: "en-US",
                text: "Visible text only.",
                translations: [
                  { locale: "zh-Hans", text: "仅展示已发布译文。" }
                ]
              }
            ]
          ]
        },
        snapshot: { draft, sentence_resources: [], relation_targets: [] }
      }
    });
    mount(api, `/lexicon-next/${id}?step=preview`);
    const pane = within(
      await screen.findByRole("region", { name: "草稿预览" })
    );
    expect(pane.getByText("没有例句查看权限")).toBeVisible();
    expect(
      pane.getByRole("navigation", { name: "词义目录" })
    ).not.toHaveTextContent("0 条例句");
    expect(screen.queryByRole("button", { name: "确认发布" })).toBeNull();
    fireEvent.click(pane.getByRole("radio", { name: "已发布版本" }));
    const live = within(
      await screen.findByRole("region", { name: "已发布版本" })
    );
    expect(live.getByRole("button", { name: "词义 1" })).toHaveTextContent(
      "1 条例句"
    );
    expect(live.getByText("Visible text only.")).toBeVisible();
    expect(live.getByText("仅展示已发布译文。")).toBeVisible();
    fireEvent.click(live.getByRole("button", { name: "例句与译文" }));
    const drawer = within(await screen.findByRole("dialog"));
    expect(
      drawer.getByRole("radio", { name: "美式", checked: true })
    ).toBeVisible();
    expect(drawer.getByText("Visible text only.")).toBeVisible();
    expect(drawer.getByText("仅展示已发布译文。")).toBeVisible();
    expect(live.getAllByRole("heading", { name: "多维例句" })).toHaveLength(1);
    expect(api.sentence).not.toHaveBeenCalled();
  });
  it("已发布词义链接打开只读快照，切换版本保留本地编辑且不会保存或发布", async () => {
    const style = document.createElement("style");
    style.textContent = readFileSync(
      process.cwd().endsWith("/apps/admin")
        ? "src/features/lexicon-next/sentences.css"
        : "apps/admin/src/features/lexicon-next/sentences.css",
      "utf8"
    );
    document.head.append(style);
    onTestFinished(() => style.remove());
    const scroll = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = vi.fn();
    onTestFinished(() => {
      HTMLElement.prototype.scrollIntoView = scroll;
    });
    const api = requests();
    api.capabilities.mockResolvedValue({
      ...caps,
      publishing: true,
      form_question_eligibility: true
    });
    const formEditor = applyFormsStructure(emptyFormEditor(), {
      pos: ["noun", "verb"].flatMap(
        (pos) =>
          formsFixture({
            pos,
            pos_id: pos,
            forms: [
              commonFormFixture({ id: `published-${pos}`, spelling: "fish" })
            ]
          }).pos
      )
    });
    api.get.mockResolvedValue({
      ...entry,
      draft: { ...entry.draft, form_editor: formEditor }
    });
    api.publication.mockResolvedValue({
      entry_id: id,
      status: "published",
      lifecycle_revision: 2,
      has_unpublished_changes: true,
      current: {
        id: "publication",
        entry_id: id,
        revision: 1,
        lifecycle_revision: 2,
        published_by_admin_id: "editor",
        published_at: entry.updated_at,
        sentence_texts: {
          by_meaning: [
            { meaning_id: "published-meaning", example_indices: [0] }
          ],
          examples: [
            [
              {
                locale: "en-GB",
                text: "Frozen example.",
                translations: [{ locale: "zh-Hans", text: "已发布译文。" }]
              },
              { locale: "en-US", text: "US-only example.", translations: [] }
            ]
          ]
        },
        snapshot: {
          draft: {
            ...entry.draft,
            headword: "published spelling",
            forms: [
              { id: "legacy-uk", locale: "en-GB", text: "older spelling" },
              { id: "legacy-us", locale: "en-US", text: "US-only spelling" }
            ],
            form_editor: formEditor,
            form_question_eligibility: [
              { form_id: "published-verb", eligible: false }
            ],
            meanings: [
              {
                id: "published-meaning",
                part_of_speech: "noun",
                definitions: [],
                equivalents: []
              }
            ]
          },
          relation_targets: [],
          sentence_resources: []
        }
      }
    });
    mount(api, `/lexicon-next/${id}?published_meaning=published-meaning`);
    const snapshot = await screen.findByRole("region", { name: "已发布版本" });
    expect(within(snapshot).getByText("published spelling")).toBeVisible();
    expect(within(snapshot).getByText("older spelling")).toBeVisible();
    expect(within(snapshot).queryByText("US-only spelling")).toBeNull();
    expect(
      within(snapshot)
        .getByRole("heading", { name: /词义 1/ })
        .closest("[tabindex]")
    ).toHaveFocus();
    fireEvent.click(
      within(snapshot).getByRole("button", { name: "词形与出题" })
    );
    const formsDrawer = await screen.findByRole("dialog");
    expect(formsDrawer).toHaveTextContent("词形与出题");
    for (const [label, status] of [
      ["名词", "参与出题"],
      ["动词", "不参与出题"]
    ] as const) {
      const pos = within(formsDrawer).getByRole("region", { name: label });
      const group = within(pos).getByRole("region", { name: /第 1 组/ });
      expect(within(group).getAllByText("fish")).toHaveLength(2);
      expect(within(group).getByText(status, { exact: true })).toBeVisible();
    }
    fireEvent.click(within(formsDrawer).getByRole("button", { name: "关闭" }));
    const frozenExample = within(snapshot).getByText("Frozen example.");
    expect(frozenExample).toBeVisible();
    expect(getComputedStyle(frozenExample).fontFamily).toBe(
      "var(--tsz-font-fallback)"
    );
    expect(within(snapshot).getByText("已发布译文。")).toBeVisible();
    expect(within(snapshot).queryByText("US-only example.")).toBeNull();
    expect(api.sentence).not.toHaveBeenCalled();
    expect(api.assessment).not.toHaveBeenCalled();
    expect(screen.queryByRole("textbox", { name: "词条" })).toBeNull();
    expect(screen.queryByRole("button", { name: "复核并准备配音" })).toBeNull();
    fireEvent.click(screen.getByRole("radio", { name: "当前草稿" }));
    fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
      target: { value: "local edit" }
    });
    fireEvent.click(screen.getByRole("radio", { name: "已发布版本" }));
    expect(screen.getByText("published spelling")).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: "当前草稿" }));
    expect(screen.getByRole("textbox", { name: "词条" })).toHaveValue(
      "local edit"
    );
    expect(api.save).not.toHaveBeenCalled();
    expect(api.publish).not.toHaveBeenCalled();
  });
  it.each([
    ["英式英语释义", "en-GB"],
    ["通用英语释义", "en-US"]
  ])("发布提醒定位 %s，按统一表格行号定位历史记录", async (label, locale) => {
    const scroll = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = vi.fn();
    onTestFinished(() => {
      HTMLElement.prototype.scrollIntoView = scroll;
    });
    useAuthStore.setState({
      profile: {
        ...useAuthStore.getState().profile!,
        permissions: ["words.access", "words.edit", "words.publish"]
      }
    });
    const api = requests();
    api.capabilities.mockResolvedValue({
      ...caps,
      publishing: true,
      grammar_structures: true,
      definition_details: true
    });
    api.get.mockResolvedValue({
      ...entry,
      draft: {
        ...entry.draft,
        grammar_structures: [
          {
            id: "grammar",
            part_of_speech: "noun",
            variants: [
              {
                id: "common-grammar",
                locale: "en",
                content: { version: 2, text: "common grammar", annotations: [] }
              }
            ]
          }
        ],
        forms: [{ id: "legacy-form", locale: "en", text: "centre" }],
        meanings: [
          {
            id: "meaning",
            part_of_speech: "noun",
            definitions: [
              {
                id: "common-definition",
                locale: "en",
                style: "definition",
                text: "common definition"
              },
              {
                id: "us-definition",
                locale: "en-US",
                style: "definition",
                text: "US definition"
              },
              {
                id: "uk-definition",
                locale: "en-GB",
                style: "definition",
                text: "UK definition"
              }
            ],
            equivalents: []
          },
          {
            id: "second-meaning",
            part_of_speech: "noun",
            definitions: ["first", "second"].map((id) => ({
              id,
              locale: "zh-Hans",
              style: "definition",
              text: id
            })),
            equivalents: []
          }
        ]
      }
    });
    api.publication.mockResolvedValue({
      entry_id: id,
      status: "draft",
      lifecycle_revision: 1,
      has_unpublished_changes: true,
      current: null
    });
    api.publicationPreview.mockResolvedValue({
      entry_id: id,
      revision: entry.revision,
      lifecycle_revision: 1,
      preview_token: "a".repeat(64),
      issues: [
        "us-definition",
        "uk-definition",
        "first",
        "second",
        "unknown"
      ].map((node_id) => ({
        node_id,
        field: "level",
        message: "请选择释义等级"
      })),
      warnings: [
        "us-definition",
        "uk-definition",
        "common-definition",
        "common-grammar",
        "legacy-form"
      ].map((node_id) => ({
        node_id,
        field: "audio_assets",
        message: "部分内容缺少音频，将按文本发布。"
      })),
      can_publish: false
    });
    const { router } = mount(
      api,
      `/lexicon-next/${id}?step=preview&target_language=en&target_locale=en-US&medium_locale=zh-Hans`
    );
    expect(await screen.findByText(/正式词形配音.*额度.*查询/)).toBeVisible();
    fireEvent.click(
      await screen.findByRole("button", { name: "复核并准备配音" })
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "查看检查结果" })
    );
    const warningList = within(await screen.findByRole("dialog"));
    const actions = warningList.getAllByRole("button", {
      name: "去补充 请选择释义等级"
    });
    const positions = [
      "词义 1 · 美式英语释义 2",
      "词义 1 · 英式英语释义 3",
      "词义 2 · 简体中文解释 1",
      "词义 2 · 简体中文解释 2"
    ];
    expect(actions).toHaveLength(positions.length);
    actions.forEach((action, index) => {
      expect(action).toHaveAccessibleDescription(positions[index]);
      expect(action.closest("li")).toHaveTextContent("请选择释义等级");
    });
    const unknown = warningList.getByRole("button", { name: "请选择释义等级" });
    expect(unknown).not.toHaveAccessibleDescription();
    expect(unknown).toBeVisible();
    for (const location of [/通用英语语法结构/, /通用英语词形/]) {
      expect(warningList.getByText(location)).toBeVisible();
      expect(warningList.queryByRole("button", { name: location })).toBeNull();
    }
    fireEvent.click(
      warningList.getByRole("button", { name: new RegExp(label) })
    );
    await waitFor(() =>
      expect(
        screen.getByRole("button", {
          name: locale === "en-GB" ? "编辑英文释义 3" : "编辑英文释义 1"
        })
      ).toHaveFocus()
    );
    expect(router.state.location.search).toContain(`target_locale=${locale}`);
    expect(api.save).not.toHaveBeenCalled();
    expect(api.publish).not.toHaveBeenCalled();
  });
  it("完整草稿保存后先刷新发布状态，再按最新修订执行检查", async () => {
    useAuthStore.setState({
      profile: {
        ...useAuthStore.getState().profile!,
        permissions: ["words.access", "words.edit", "words.publish"]
      }
    });
    const api = requests();
    api.capabilities.mockResolvedValue({ ...caps, publishing: true });
    api.publication.mockResolvedValue({
      entry_id: id,
      status: "draft",
      lifecycle_revision: 1,
      has_unpublished_changes: true,
      current: null
    });
    api.publicationPreview.mockResolvedValue({
      entry_id: id,
      revision: 2,
      lifecycle_revision: 1,
      preview_token: "a".repeat(64),
      issues: [],
      warnings: [],
      can_publish: true
    });
    mount(api);
    await waitForEntryReady();
    fireEvent.click(stepButton(/^预览/));
    fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
      target: { value: "saved revision" }
    });
    fireEvent.click(button("保存完整草稿"));
    await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
    await screen.findByText("草稿已保存");
    expect(api.publication).toHaveBeenCalledTimes(2);
    fireEvent.click(button("复核并准备配音"));
    await waitFor(() => expect(api.publicationPreview).toHaveBeenCalledOnce());
    expect(api.publicationPreview).toHaveBeenCalledWith(id, {
      poll_only: false,
      base_revision: 2,
      base_lifecycle_revision: 1
    });
  });
  it("撤销编辑权限后的导航与语言切换不会因缓存清理丢失本地草稿", async () => {
    const api = requests();
    mount(api);
    await screen.findByTestId("lexicon-next-editor");
    fireEvent.click(stepButton(/词义与例句/));
    fireEvent.click(stepButton(/^预览/));
    fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
      target: { value: "unsaved after revocation" }
    });
    act(() =>
      useAuthStore.setState({
        profile: {
          ...useAuthStore.getState().profile!,
          permission_version: 2,
          permissions: ["words.access"]
        }
      })
    );
    await chooseLanguage("美式英语");
    fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
    await screen.findByRole("dialog", { name: "有未保存修改" });
    fireEvent.click(button("继续编辑"));
    expect(screen.getByDisplayValue("unsaved after revocation")).toBeVisible();
    expect(api.get).toHaveBeenCalledTimes(1);
  });
  it("删除词义前确认全部语言范围；取消和校验失败均保留草稿", async () => {
    const api = requests();
    mount(api);
    await screen.findByTestId("lexicon-next-editor");
    fireEvent.click(stepButton(/词义与例句/));
    fireEvent.click(stepButton(/词义与例句/));
    await chooseBasicPos();
    fireEvent.click(button("添加词义"));
    fireEvent.click(button("添加英文释义"));
    fireEvent.click(button("保存完整草稿"));
    await screen.findByText(/不能为空/);
    expect(api.save).not.toHaveBeenCalled();
    fireEvent.click(button("删除词义 1"));
    fireEvent.click(await screen.findByRole("button", { name: /取\s*消/ }));
    expect(screen.getByRole("textbox", { name: "英文释义 1" })).toBeVisible();
  });
});

it.each([true, false])(
  "空状态按创建权限提供入口，筛选无结果可清空（创建权限：%s）",
  async (canCreate) => {
    if (!canCreate) {
      const profile = useAuthStore.getState().profile!;
      useAuthStore.setState({
        profile: { ...profile, permissions: ["words.access"] }
      });
    }
    const api = requests();
    const { router } = mount(
      api,
      "/lexicon-next?headword=missing&kind=phrase&page=2"
    );
    await screen.findByText("未找到符合条件的词条");
    expect(screen.getByRole("searchbox", { name: "词义" })).toHaveAttribute(
      "placeholder",
      "输入词义"
    );
    fireEvent.click(button("重置筛选"));
    await screen.findByText("暂无词条");
    expect(screen.getByRole("searchbox", { name: "词条" })).toHaveValue("");
    expect(api.workspaceList).toHaveBeenLastCalledWith({
      target_language: "en",
      medium_locale: "zh-Hans",
      page: 1,
      page_size: 20
    });
    const createButtons = screen.queryAllByRole("button", { name: "创建词条" });
    expect(createButtons).toHaveLength(canCreate ? 1 : 0);
    if (canCreate) {
      fireEvent.click(createButtons[0]!);
      await waitFor(() =>
        expect(router.state.location.pathname).toBe("/lexicon-next/new")
      );
    }
  }
);

it("越界空页自动回到最后有效页，不增加历史记录且保留筛选", async () => {
  const api = requests();
  api.workspaceList
    .mockResolvedValueOnce({
      items: [],
      pagination: { total: 21, page: 3, page_size: 20, total_pages: 2 }
    })
    .mockResolvedValue({
      items: [
        {
          status: "draft",
          forms: [],
          lifecycle_revision: 1,
          annotation: null,
          annotation_revision: 1,
          annotation_visible: false,
          created_at: entry.updated_at,
          created_by_name: "编辑",
          updated_by_name: "编辑",
          id,
          headword: "centre",
          target_language: "en",
          kind: "word",
          owner_id: "editor",
          revision: 2,
          updated_at: entry.updated_at,
          part_of_speech: ["noun"],
          gloss: "中心位置"
        }
      ],
      pagination: { total: 21, page: 2, page_size: 20, total_pages: 2 }
    });
  const { router } = mount(
    api,
    "/lexicon-next?headword=centre&kind=word&page=3&page_size=20"
  );
  await screen.findByText("centre");
  expect(router.state.historyAction).toBe("REPLACE");
  expect(new URLSearchParams(router.state.location.search).get("page")).toBe(
    "2"
  );
  expect(button("第 2 页")).toHaveAttribute("aria-current", "page");
  expect(api.workspaceList).toHaveBeenCalledTimes(2);
  expect(api.workspaceList).toHaveBeenLastCalledWith({
    target_language: "en",
    medium_locale: "zh-Hans",
    headword: "centre",
    kind: "word",
    page: 2,
    page_size: 20
  });
});

it.each(["单条", "批量"])(
  "%s移走末页最后一条后自动回页，保留已应用条件与待提交文字",
  async (mode) => {
    grantListPermissions();
    const api = requests();
    api.command.mockResolvedValue({ entry_ids: [id] });
    api.workspaceList
      .mockResolvedValueOnce({
        items: [listRow()],
        pagination: { total: 11, page: 2, page_size: 10, total_pages: 2 }
      })
      .mockResolvedValueOnce({
        items: [],
        pagination: { total: 10, page: 2, page_size: 10, total_pages: 1 }
      })
      .mockResolvedValue({
        items: [listRow({ id: "fresh", headword: "central" })],
        pagination: { total: 10, page: 1, page_size: 10, total_pages: 1 }
      });
    const { router } = mount(
      api,
      "/lexicon-next?status=draft&headword=cent&page=2&page_size=10&target_locale=en-US",
      60000
    );
    const checkbox = await screen.findByRole("checkbox", {
      name: "选择「centre」"
    });
    fireEvent.change(screen.getByRole("searchbox", { name: "词条" }), {
      target: { value: "pending" }
    });
    if (mode === "单条") {
      fireEvent.mouseEnter(button("更多操作：centre"));
      fireEvent.click(
        await screen.findByRole("menuitem", { name: "移入垃圾桶" })
      );
    } else {
      fireEvent.click(checkbox);
      fireEvent.click(button("移入垃圾桶(1)"));
    }
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "移入垃圾桶"
      })
    );
    await screen.findByRole("checkbox", { name: "选择「central」" });
    expect(api.command).toHaveBeenCalledOnce();
    expect(api.workspaceList).toHaveBeenLastCalledWith(
      expect.objectContaining({
        page: 1,
        page_size: 10,
        status: "draft",
        headword: "cent"
      })
    );
    const params = new URLSearchParams(router.state.location.search);
    expect(params.has("page")).toBe(false);
    expect(params.get("target_locale")).toBe("en-US");
    expect(screen.getByRole("searchbox", { name: "词条" })).toHaveValue(
      "pending"
    );
    expect(screen.queryByText("未找到符合条件的词条")).toBeNull();
  }
);

it("越界空页真正没有结果时回到第一页，不循环请求或清空筛选", async () => {
  const api = requests();
  api.workspaceList.mockImplementation(async ({ page }) => ({
    items: [],
    pagination: { total: 0, page, page_size: 20, total_pages: 0 }
  }));
  const { router } = mount(api, "/lexicon-next?headword=missing&page=8");
  await screen.findByText("未找到符合条件的词条");
  expect(api.workspaceList.mock.calls.map(([query]) => query.page)).toEqual([
    8, 1
  ]);
  expect(
    new URLSearchParams(router.state.location.search).get("headword")
  ).toBe("missing");
  expect(button("重置筛选")).toBeVisible();
});

it("列表查询筛选与分页走新版接口，列表入口和创建入口使用新版路由", async () => {
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [
      {
        status: "draft",
        forms: [],
        lifecycle_revision: 1,
        annotation: null,
        annotation_revision: 1,
        annotation_visible: false,
        created_at: entry.updated_at,
        created_by_name: "编辑",
        updated_by_name: "编辑",
        id,
        headword: "centre",
        target_language: "en",
        kind: "word",
        owner_id: "editor",
        revision: 2,
        updated_at: entry.updated_at,
        part_of_speech: ["noun"],
        gloss: "中心位置"
      }
    ],
    pagination: { total: 45, page: 1, page_size: 20, total_pages: 3 }
  });
  const { router } = mount(api, "/lexicon-next");
  await screen.findByText("centre");
  fireEvent.change(screen.getByRole("searchbox", { name: "词条" }), {
    target: { value: "centre" }
  });
  expect(api.workspaceList).toHaveBeenCalledTimes(1);
  fireEvent.click(button("搜索"));
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith({
      target_language: "en",
      medium_locale: "zh-Hans",
      headword: "centre",
      page: 1,
      page_size: 20
    })
  );
  fireEvent.click(await screen.findByRole("button", { name: "第 2 页" }));
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith({
      target_language: "en",
      medium_locale: "zh-Hans",
      headword: "centre",
      page: 2,
      page_size: 20
    })
  );
  await act(() => router.navigate("/lexicon-next?page_size=10"));
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith({
      target_language: "en",
      medium_locale: "zh-Hans",
      page: 1,
      page_size: 10
    })
  );
  fireEvent.click(button("继续创建"));
  await screen.findByTestId("lexicon-next-editor");
  fireEvent.click(stepButton(/词义与例句/));
  expect(router.state.location.pathname).toBe(`/lexicon-next/${id}`);
});

it("切换词条状态只应用状态，保留待搜索的词条和词义，搜索时沿用新状态", async () => {
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow({ status: "published" })],
    pagination: { total: 21, page: 2, page_size: 20, total_pages: 2 }
  });
  const { router } = mount(
    api,
    "/lexicon-next?headword=cent&gloss=中心&page=2"
  );
  const word = await screen.findByRole("searchbox", { name: "词条" });
  const gloss = screen.getByRole("searchbox", { name: "词义" });
  fireEvent.change(word, { target: { value: "bank" } });
  fireEvent.change(gloss, { target: { value: "银行" } });
  fireEvent.click(screen.getByRole("radio", { name: "已发布" }));
  const applied = {
    target_language: "en",
    medium_locale: "zh-Hans",
    headword: "cent",
    gloss: "中心",
    status: "published"
  };
  await waitFor(() =>
    expect(screen.getByRole("radio", { name: "已发布" })).toBeChecked()
  );
  expect(api.workspaceList).toHaveBeenLastCalledWith({
    ...applied,
    page: 1,
    page_size: 20
  });
  expect(api.stats).toHaveBeenLastCalledWith(applied);
  expect(
    new URLSearchParams(router.state.location.search).get("headword")
  ).toBe("cent");
  expect(word).toHaveValue("bank");
  expect(gloss).toHaveValue("银行");
  expect(await screen.findByText("cent", { selector: "mark" })).toBeVisible();
  fireEvent.click(button("搜索"));
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith({
      ...applied,
      headword: "bank",
      gloss: "银行",
      page: 1,
      page_size: 20
    })
  );
  const currentWord = screen.getByRole("searchbox", { name: "词条" });
  fireEvent.change(currentWord, { target: { value: "" } });
  fireEvent.click(screen.getByRole("radio", { name: "全部词条" }));
  await waitFor(() =>
    expect(screen.getByRole("radio", { name: "全部词条" })).toBeChecked()
  );
  expect(api.workspaceList.mock.calls.at(-1)?.[0]).toMatchObject({
    headword: "bank",
    gloss: "银行"
  });
  expect(api.workspaceList.mock.calls.at(-1)?.[0]).not.toHaveProperty("status");
  expect(currentWord).toHaveValue("");
  fireEvent.click(button("搜索"));
  await waitFor(() =>
    expect(api.workspaceList.mock.calls.at(-1)?.[0]).not.toHaveProperty(
      "headword"
    )
  );
  expect(api.workspaceList.mock.calls.at(-1)?.[0]).not.toHaveProperty("status");
});

it("新版列表快捷筛选可叠加、取消，保留待提交文字并使用北京时间", async () => {
  const me = "00000000-0000-4000-8000-000000000077";
  useAuthStore.setState({
    profile: { ...useAuthStore.getState().profile!, id: me }
  });
  vi.setSystemTime(new Date("2026-12-21T16:02:00Z"));
  onTestFinished(() => {
    vi.useRealTimers();
  });
  const api = requests();
  const { router } = mount(
    api,
    "/lexicon-next?headword=centre&status=draft&page=3&page_size=50"
  );
  const search = await screen.findByRole("searchbox", { name: "词条" });
  fireEvent.change(search, { target: { value: "strike" } });
  for (const name of ["我创建的", "我最后更新的", "今天创建"]) {
    fireEvent.click(button(name));
    await waitFor(() =>
      expect(button(name)).toHaveAttribute("aria-pressed", "true")
    );
  }
  const applied = {
    target_language: "en",
    medium_locale: "zh-Hans",
    status: "draft",
    headword: "centre",
    created_by: me,
    updated_by: me,
    created_from: "2026-12-21T16:00:00.000Z",
    created_to: "2026-12-22T16:00:00.000Z"
  };
  expect(api.workspaceList).toHaveBeenLastCalledWith({
    ...applied,
    page: 1,
    page_size: 50
  });
  expect(api.stats).toHaveBeenLastCalledWith(applied);
  expect(search).toHaveValue("strike");
  expect(
    new URLSearchParams(router.state.location.search).get("created_timezone")
  ).toBe("Asia/Shanghai");
  expect(screen.queryByText(/00000077/)).toBeNull();
  expect(screen.getAllByDisplayValue("2026/12/22")).toHaveLength(2);
  expect(
    new URLSearchParams(router.state.location.search).get("created_from")
  ).toBe("2026-12-22");
  fireEvent.click(button("我创建的"));
  await waitFor(() =>
    expect(button("我创建的")).toHaveAttribute("aria-pressed", "false")
  );
  expect(button("我最后更新的")).toHaveAttribute("aria-pressed", "true");
  expect(
    new URLSearchParams(router.state.location.search).has("created_by")
  ).toBe(false);
  fireEvent.click(button("今天创建"));
  await waitFor(() =>
    expect(button("今天创建")).toHaveAttribute("aria-pressed", "false")
  );
  expect(router.state.location.search).not.toMatch(
    /created_(from|to|timezone)/
  );
  expect(document.getElementById("rangeTimezone")).toHaveValue("");
  fireEvent.click(button("今天创建"));
  fireEvent.click(await screen.findByRole("button", { name: /^移除创建时间/ }));
  await waitFor(() =>
    expect(button("今天创建")).toHaveAttribute("aria-pressed", "false")
  );
  expect(screen.getByRole("searchbox", { name: "词条" })).toHaveValue("strike");
  fireEvent.click(button("搜索"));
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith({
      target_language: "en",
      medium_locale: "zh-Hans",
      updated_by: me,
      status: "draft",
      headword: "strike",
      page: 1,
      page_size: 50
    })
  );
  fireEvent.click(button("重置"));
  await waitFor(() =>
    expect(button("我最后更新的")).toHaveAttribute("aria-pressed", "false")
  );
});

it("新版列表词义难度即时筛选、收起可移除，移除不提交输入", async () => {
  const api = requests();
  const { router } = mount(api, "/lexicon-next?headword=centre&page=2");
  const search = await screen.findByRole("searchbox", { name: "词条" });
  fireEvent.change(search, { target: { value: "pending" } });
  fireEvent.click(button("更多筛选"));
  fireEvent.mouseDown(screen.getByLabelText("词义难度").closest(".ui-select")!);
  fireEvent.click(
    await screen.findByText("Pre-A1", {
      selector: ".ui-select-item-option-content"
    })
  );
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith(
      expect.objectContaining({ level: "Pre-A1", headword: "centre", page: 1 })
    )
  );
  expect(api.stats).toHaveBeenLastCalledWith(
    expect.objectContaining({ level: "Pre-A1" })
  );
  fireEvent.click(button("收起筛选"));
  fireEvent.click(button("移除难度：Pre-A1"));
  await waitFor(() =>
    expect(new URLSearchParams(router.state.location.search).has("level")).toBe(
      false
    )
  );
  expect(search).toHaveValue("pending");
  expect(api.workspaceList).toHaveBeenLastCalledWith(
    expect.objectContaining({ headword: "centre", page: 1 })
  );
  await act(() => router.navigate(-1));
  expect(await screen.findByText("难度：Pre-A1")).toBeVisible();
});

it("新版列表即时应用下拉筛选并保留未提交的搜索文字", async () => {
  const api = requests();
  const updaterId = "00000000-0000-4000-8000-000000000009";
  const creatorId = "00000000-0000-4000-8000-000000000010";
  api.updaters.mockResolvedValue([{ id: updaterId, display_name: "更新者" }]);
  api.creators.mockResolvedValue([{ id: creatorId, display_name: "创建者" }]);
  api.workspaceList.mockImplementation(async (query) => {
    const total = query.updated_by ? 1 : 45;
    return {
      items: [
        listRow({ headword: query.updated_by ? "filtered centre" : "centre" })
      ],
      pagination: {
        total,
        page: query.page,
        page_size: 20,
        total_pages: Math.ceil(total / 20)
      }
    };
  });
  api.stats.mockImplementation(async (query) => ({
    total: query.updated_by ? 1 : 45,
    today: 0,
    month: 0
  }));
  mount(api, "/lexicon-next?headword=centre&page=2");
  await screen.findByText("centre");
  const headword = screen.getByRole("searchbox", { name: "词条" });
  const gloss = screen.getByRole("searchbox", { name: "词义" });
  fireEvent.change(headword, { target: { value: "strike" } });
  fireEvent.change(gloss, { target: { value: "击打" } });
  fireEvent.click(button("更多筛选"));
  const toggle = button("收起筛选");
  const panel = document.getElementById(toggle.getAttribute("aria-controls")!);
  expect(
    [...panel!.querySelectorAll("label")].map((label) => label.textContent)
  ).toEqual([
    "基本词性",
    "词条类型",
    "词义难度",
    "创建人",
    "最后更新人",
    "创建时间"
  ]);
  const updater = screen.getByLabelText("最后更新人");
  fireEvent.mouseDown(updater.closest(".ui-select")!);
  fireEvent.click(await screen.findByText("更新者"));
  const filtered = await screen.findByRole("checkbox", {
    name: "选择「filtered centre」"
  });
  expect(filtered.closest("tr")).toHaveTextContent("filtered centre");
  expect(filtered.closest("tr")?.querySelector("mark")).toHaveTextContent(
    "centre"
  );
  expect(await screen.findByText("符合筛选 1 条")).toBeVisible();
  expect(api.workspaceList).toHaveBeenLastCalledWith({
    target_language: "en",
    medium_locale: "zh-Hans",
    headword: "centre",
    updated_by: updaterId,
    page: 1,
    page_size: 20
  });

  for (const [field, option, key, value] of [
    ["基本词性", "名词", "pos", "noun"],
    ["词条类型", "单词", "kind", "word"],
    ["创建人", "创建者", "created_by", creatorId]
  ] as const) {
    fireEvent.mouseDown(screen.getByLabelText(field).closest(".ui-select")!);
    fireEvent.click(await screen.findByText(option, { exact: true }));
    await waitFor(() =>
      expect(api.workspaceList).toHaveBeenLastCalledWith(
        expect.objectContaining({
          [key]: value,
          updated_by: updaterId,
          page: 1
        })
      )
    );
  }

  fireEvent.click(
    screen
      .getByLabelText("最后更新人")
      .closest(".ui-select")!
      .querySelector(".ui-select-clear")!
  );
  expect(await screen.findByText("centre")).toBeVisible();
  expect(screen.getByRole("searchbox", { name: "词条" })).toHaveValue("strike");
  expect(screen.getByRole("searchbox", { name: "词义" })).toHaveValue("击打");
  expect(screen.getByText("词条：centre")).toBeVisible();

  const expectedFilters = {
    target_language: "en",
    medium_locale: "zh-Hans",
    created_by: creatorId,
    kind: "word",
    pos: "noun",
    page: 1,
    page_size: 20
  };
  expect(api.workspaceList).toHaveBeenLastCalledWith({
    ...expectedFilters,
    headword: "centre"
  });
  fireEvent.click(button("搜索"));
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith({
      ...expectedFilters,
      headword: "strike",
      gloss: "击打"
    })
  );
});

it("清空或修改搜索文字时不显示待应用提示，保留已生效的筛选标签直到重置", async () => {
  const api = requests();
  mount(api, "/lexicon-next?keyword=centre&gloss=中心");
  const headword = await screen.findByRole("searchbox", { name: "词条" });
  const gloss = screen.getByRole("searchbox", { name: "词义" });
  await act(async () => {
    fireEvent.change(headword, { target: { value: "" } });
    fireEvent.change(gloss, { target: { value: "击打" } });
  });
  expect(screen.queryByText("搜索条件已修改，尚未应用")).toBeNull();
  expect(screen.getByText("词条：centre")).toBeVisible();
  expect(screen.getByText("词义：中心")).toBeVisible();
  expect(button("清空条件")).toBeVisible();
  expect(api.workspaceList).toHaveBeenCalledOnce();
  fireEvent.click(button("重置"));
  await waitFor(() => expect(screen.queryByLabelText("已应用筛选")).toBeNull());
  expect(screen.getByRole("searchbox", { name: "词条" })).toHaveValue("");
  expect(screen.getByRole("searchbox", { name: "词义" })).toHaveValue("");
});

it("列表搜索高亮只使用已提交的词条和词义，保留原文、标注与英美拼写", async () => {
  const media = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...media(query),
    matches: query === "(min-width: 576px)"
  }));
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [
      listRow({
        name_variants: [
          { text: "Centre", dialects: ["uk"] },
          { text: "center", dialects: ["us"] }
        ],
        annotation_visible: true,
        annotation: "2",
        forms: [{ id: "a", locale: "en", text: "centres" }],
        gloss: "🧭市中心；活动中心"
      })
    ],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  mount(api, "/lexicon-next?headword=CENT&gloss=中心");
  const box = await screen.findByRole("checkbox", {
    name: "选择「Centre / center 2」"
  });
  const row = box.closest("tr")!;
  const highlights = () =>
    [...row.querySelectorAll("mark")].map((item) => item.textContent);
  expect(highlights()).toEqual(["Cent", "cent", "中心", "中心"]);
  expect(row).toHaveTextContent("Centre2英center2美");
  expect(row).not.toHaveTextContent("匹配词形");
  expect(within(row).getByRole("img", { name: "英式拼写" })).toBeVisible();
  fireEvent.change(screen.getByRole("searchbox", { name: "词条" }), {
    target: { value: "other" }
  });
  expect(highlights()).toEqual(["Cent", "cent", "中心", "中心"]);
  expect(api.workspaceList).toHaveBeenCalledOnce();
  fireEvent.click(button("展开「Centre / center 2」的完整词义"));
  const details = await screen.findByRole("region", { name: "完整词义" });
  expect(details).toHaveTextContent("🧭市中心；活动中心");
  expect(details.querySelectorAll("mark")).toHaveLength(2);
  fireEvent.click(button("重置"));
  await waitFor(() =>
    expect(document.querySelectorAll(".word-table mark")).toHaveLength(0)
  );
});

it.each([
  ["WENT", "went"],
  ["wen", "went away"],
  ["ent", "underwent"],
  ["a+b.", "[A+B.]"]
])(
  "列表搜索高亮词形 %s，只提示最相关的一条真实词形",
  async (term, expected) => {
    const api = requests();
    api.workspaceList.mockResolvedValue({
      items: [
        listRow({
          headword: "go",
          forms: ["underwent", "went away", "went", "went", "[A+B.]"].map(
            (text, i) => ({ id: `form-${i}`, locale: "en", text })
          )
        })
      ],
      pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
    });
    mount(api, `/lexicon-next?keyword=${encodeURIComponent(term)}`);
    const row = (await screen.findByText("go")).closest("tr")!;
    expect(row).toHaveTextContent(`匹配词形：${expected}`);
    expect(row.querySelectorAll("mark")).toHaveLength(1);
    expect(row.querySelector("mark")?.textContent?.toLowerCase()).toBe(
      term.toLowerCase()
    );
    expect(
      within(row).getByRole("checkbox", { name: "选择「go」" })
    ).toBeVisible();
    expect(api.get).not.toHaveBeenCalled();
  }
);

it("列表搜索高亮按字面匹配，不给未命名占位、未命中的摘要或无关词形打标", async () => {
  const media = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...media(query),
    matches: true
  }));
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [
      listRow({ headword: "C++", gloss: "语言" }),
      listRow({
        id: "old",
        headword: "C++",
        name_variants: [],
        gloss: "程序",
        forms: [{ id: "a", locale: "en", text: "examples" }]
      })
    ],
    pagination: { total: 2, page: 1, page_size: 20, total_pages: 1 }
  });
  mount(api, "/lexicon-next?headword=%2B%2B&gloss=其他");
  const table = await screen.findByRole("table");
  await within(table).findByText("未命名词条");
  expect(
    [...table.querySelectorAll("mark")].map((el) => el.textContent)
  ).toEqual(["++"]);
  expect(table).not.toHaveTextContent("匹配词形");
  expect(table).not.toHaveTextContent("examples");
});

it("新版列表逐行显示原形和方言标记，并处理未命名和旧响应", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [
      listRow({
        headword: "old name",
        name_variants: [
          { text: "centre", dialects: ["uk"] },
          { text: "center", dialects: ["us"] }
        ]
      }),
      listRow({
        id: "case-variants",
        headword: "Braille",
        name_variants: [
          { text: "Braille", dialects: ["uk", "us"] },
          { text: "braille", dialects: ["uk", "us"] }
        ]
      }),
      listRow({ id: "older-entry", headword: "panel" }),
      listRow({
        id: "unnamed-entry",
        headword: "original input",
        name_variants: []
      })
    ],
    pagination: { total: 4, page: 1, page_size: 20, total_pages: 1 }
  });

  mount(api, "/lexicon-next");

  const americanName = await screen.findByText("center");
  const names = within(americanName.closest("td")!);
  expect(names.getByText("centre")).toBeVisible();
  expect(names.getByRole("img", { name: "英式拼写" })).toHaveTextContent("英");
  expect(names.getByRole("img", { name: "美式拼写" })).toHaveTextContent("美");
  const caseVariantCell = screen.getByText("Braille").closest("td")!;
  expect(
    [...caseVariantCell.querySelectorAll(".word-list-name")].map(
      (name) => name.textContent
    )
  ).toEqual(["Braille", "braille"]);
  expect(within(caseVariantCell).queryAllByRole("img")).toHaveLength(0);
  expect(screen.getByText("panel")).toBeVisible();
  expect(screen.getByText("未命名词条")).toBeVisible();
  expect(screen.queryByText("original input")).not.toBeInTheDocument();
  expect(
    screen.getByRole("checkbox", { name: "选择「centre / center」" })
  ).toBeVisible();
  fireEvent.mouseEnter(button("更多操作：centre / center"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "移入垃圾桶" }));
  expect(
    within(await screen.findByRole("dialog")).getByText("centre / center")
  ).toBeVisible();
});

it.each(["zh-Hans", "zh-Hant", "en-US"] as const)(
  "新版列表 1440px 桌面默认列完整容纳在卡片内：%s",
  async (locale) => {
    const media = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      ...media(query),
      matches: query === "(min-width: 576px)"
    }));
    // 1320px 内容区扣除两侧 24px 内边距与边框。
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1270);
    const api = requests();
    api.workspaceList.mockResolvedValue({
      items: [listRow()],
      pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
    });
    mount(api, "/lexicon-next", 0, locale);
    const table = (await screen.findByText("centre")).closest("table")!;
    expect(table).toHaveStyle({ width: "1270px" });
    expect(table.closest(".word-table-scroll")).toHaveAttribute(
      "data-fit",
      "true"
    );
    expect(table.querySelectorAll("th")).toHaveLength(9);
    expect(table.querySelector('th[data-column-key="label"]')).toHaveStyle({
      left: "154px"
    });
  }
);

it.each([false, true])(
  "新版列表窄窗仅折叠默认列，已有列设置：%s",
  async (customized) => {
    const media = window.matchMedia;
    vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
      ...media(query),
      matches: query === "(min-width: 576px)"
    }));
    vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(810);
    const key = "tsz:admin:table-columns:v1:lexicon-next";
    if (customized)
      localStorage.setItem(
        key,
        JSON.stringify(
          ["kind", "updated_at"].map((key) => ({
            key,
            visible: true,
            fixed: false
          }))
        )
      );
    onTestFinished(() => localStorage.removeItem(key));
    const api = requests();
    api.workspaceList.mockResolvedValue({
      items: [listRow()],
      pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
    });
    mount(api, "/lexicon-next");
    await screen.findByText("centre");
    const headers = screen
      .getAllByRole("columnheader")
      .map((header) => header.textContent);
    expect(headers.includes("词条类型")).toBe(customized);
    expect(headers.includes("更新时间")).toBe(customized);
    expect(headers).toEqual(
      expect.arrayContaining([
        "词条状态",
        "词条名称",
        "常见词义",
        "基本词性",
        "词义难度",
        "操作"
      ])
    );
    expect(localStorage.getItem(key) !== null).toBe(customized);
  }
);

it("新版列表将词条状态和词条名称按顺序固定在左侧", async () => {
  const matchMedia = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...matchMedia(query),
    matches: true
  }));
  const columnKey = "tsz:admin:table-columns:v1:lexicon-next";
  localStorage.setItem(
    columnKey,
    JSON.stringify(
      [
        ["status", "left"],
        ["label", "left"],
        ["kind", false],
        ["gloss", false],
        ["pos_list", false],
        ["levels", false],
        ["updated_at", false],
        ["updated_by_name", false],
        ["created_at", false],
        ["created_by_name", false],
        ["references", false],
        ["action", "right"]
      ].map(([key, fixed]) => ({ key, visible: true, fixed }))
    )
  );
  onTestFinished(() => localStorage.removeItem(columnKey));
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow({ status: "published" })],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  mount(api, "/lexicon-next");
  await screen.findByText("centre");
  const headers = screen.getAllByRole("columnheader");
  expect(headers.map((header) => header.textContent)).toEqual([
    "",
    "词条状态",
    "词条名称",
    "词条类型",
    "常见词义",
    "基本词性",
    "词义难度",
    "更新时间",
    "最后更新人",
    "创建时间",
    "创建人",
    "关联项",
    "操作"
  ]);
  expect(headers[1]).toHaveStyle({ position: "sticky", left: "44px" });
  expect(headers[2]).toHaveStyle({ position: "sticky", left: "128px" });
});

it("新版列表超宽且隐藏常见词义时均衡分配剩余宽度", async () => {
  const matchMedia = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...matchMedia(query),
    matches: query === "(min-width: 576px)"
  }));
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1800);
  const columnKey = "tsz:admin:table-columns:v1:lexicon-next";
  localStorage.setItem(
    columnKey,
    JSON.stringify(
      [
        ["status", "left", true],
        ["label", "left", true],
        ["kind", false, false],
        ["gloss", false, false],
        ["pos_list", false, true],
        ["levels", false, true],
        ["updated_at", false, true],
        ["updated_by_name", false, true],
        ["created_at", false, true],
        ["created_by_name", false, true],
        ["references", false, true],
        ["action", "right", true]
      ].map(([key, fixed, visible]) => ({ key, visible, fixed }))
    )
  );
  onTestFinished(() => localStorage.removeItem(columnKey));
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow()],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  mount(api, "/lexicon-next");
  const table = await screen.findByRole("table");
  const columns = table.querySelectorAll("col");

  // 选择列后，剩余空间均衡分配，基本词性列不再吞掉整段宽度。
  expect(columns[3]).toHaveStyle({ width: "167px" });
});

it("新版列表操作列按本页最长操作内容自适应", async () => {
  const matchMedia = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...matchMedia(query),
    matches: query === "(min-width: 576px)"
  }));
  vi.spyOn(Element.prototype, "clientWidth", "get").mockReturnValue(1800);
  const bounds = HTMLElement.prototype.getBoundingClientRect;
  const spy = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      if (this.classList.contains("word-list-primary-actions"))
        return { width: 52 } as DOMRect;
      if (this.classList.contains("word-list-more-action"))
        return { width: 60 } as DOMRect;
      return bounds.call(this);
    });
  onTestFinished(() => spy.mockRestore());
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow()],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  mount(api, "/lexicon-next");
  const table = await screen.findByRole("table");
  await waitFor(() =>
    expect(table.querySelector("colgroup col:last-child")).not.toHaveStyle({
      width: "170px"
    })
  );
});

function listRow(
  overrides: Partial<NextWorkspaceEntry> = {}
): NextWorkspaceEntry {
  return {
    id,
    headword: "centre",
    target_language: "en",
    kind: "word",
    owner_id: "editor",
    revision: 2,
    lifecycle_revision: 1,
    status: "draft",
    updated_at: entry.updated_at,
    created_at: entry.updated_at,
    created_by_name: "编辑",
    updated_by_name: "编辑",
    part_of_speech: ["noun"],
    gloss: "中心",
    forms: [],
    annotation: null,
    annotation_revision: 1,
    annotation_visible: false,
    ...overrides
  };
}
function grantListPermissions() {
  useAuthStore.setState({
    profile: {
      ...useAuthStore.getState().profile!,
      permissions: [
        "words.access",
        "words.create",
        "words.edit",
        "words.archive",
        "words.restore",
        "words.publish"
      ]
    }
  });
}
function publishedState(entryId = id) {
  return {
    entry_id: entryId,
    status: "published" as const,
    medium_locale: "zh-Hans",
    revision: 2,
    lifecycle_revision: 1,
    has_unpublished_changes: true,
    current: { id: "publication", revision: 2 }
  };
}

it("词库摘要只查本页发布项，同版例句改动也能直接预览且不触发复核", async () => {
  const media = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...media(query),
    matches: query === "(min-width: 576px)"
  }));
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, publishing: true });
  api.get.mockResolvedValue({ ...entry, revision: 2 });
  api.workspaceList.mockResolvedValue({
    items: [
      listRow({ status: "published" }),
      listRow({ id: "live", status: "published", headword: "live" }),
      listRow({ id: "draft", headword: "draft" })
    ],
    pagination: { total: 3, page: 1, page_size: 20, total_pages: 1 }
  });
  const entryStates = vi
    .fn()
    .mockResolvedValueOnce([
      { ...publishedState("live"), has_unpublished_changes: false },
      publishedState()
    ])
    .mockResolvedValue([publishedState()]);
  const { router } = mount({ ...api, entryStates }, "/lexicon-next");
  await screen.findByText("有未发布修改");
  expect(entryStates).toHaveBeenCalledExactlyOnceWith([id, "live"]);
  expect(api.get).not.toHaveBeenCalled();
  const row = within(screen.getByText("centre").closest("tr")!);
  expect(row.getByText("已发布")).toBeVisible();
  expect(row.getByText("有未发布修改")).toBeVisible();
  expect(screen.getAllByRole("button", { name: "预览" })).toHaveLength(1);
  fireEvent.click(row.getByRole("button", { name: "预览" }));
  await waitForEntryReady();
  expect(new URLSearchParams(router.state.location.search).get("step")).toBe(
    "preview"
  );
  expect(screen.getByRole("radio", { name: "当前草稿" })).toBeVisible();
  expect(api.publicationPreview).not.toHaveBeenCalled();
  expect(api.publish).not.toHaveBeenCalled();
});

it("词库摘要失败、缺项和过期提示待核实，重试后只认匹配修订", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, publishing: true });
  api.workspaceList.mockResolvedValue({
    items: [
      listRow({ status: "published" }),
      listRow({ id: "missing", headword: "missing", status: "published" })
    ],
    pagination: { total: 2, page: 1, page_size: 20, total_pages: 1 }
  });
  const entryStates = vi
    .fn()
    .mockRejectedValueOnce(new Error("网络失败"))
    .mockResolvedValueOnce([{ ...publishedState(), lifecycle_revision: 3 }])
    .mockResolvedValueOnce([
      { ...publishedState(), current: { id: "old", revision: 1 } },
      { ...publishedState("missing"), has_unpublished_changes: false }
    ]);
  mount({ ...api, entryStates }, "/lexicon-next");
  expect(await screen.findAllByText("修改状态待核实")).toHaveLength(2);
  expect(screen.getAllByRole("button", { name: "编辑" })[0]).toBeEnabled();
  fireEvent.click(button("重试"));
  await waitFor(() => expect(entryStates).toHaveBeenCalledTimes(2));
  expect(await screen.findAllByText("修改状态待核实")).toHaveLength(2);
  expect(screen.queryByText("有未发布修改")).toBeNull();
  fireEvent.click(button("重试"));
  expect(await screen.findByText("有未发布修改")).toBeVisible();
  expect(screen.queryByText("修改状态待核实")).toBeNull();
});

it("词库摘要每批不超过 50 条，100 条页不逐行加载", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, publishing: true });
  const items = Array.from({ length: 100 }, (_, i) =>
    listRow({ id: `entry-${i}`, status: "published", headword: `word-${i}` })
  );
  api.workspaceList.mockResolvedValue({
    items,
    pagination: { total: 100, page: 1, page_size: 100, total_pages: 1 }
  });
  const entryStates = vi.fn(async (ids: readonly string[]) =>
    ids.map(publishedState)
  );
  mount({ ...api, entryStates }, "/lexicon-next?page_size=100");
  await screen.findByText("word-99");
  await waitFor(() => expect(entryStates).toHaveBeenCalledTimes(2));
  expect(entryStates.mock.calls.map(([ids]) => ids.length)).toEqual([50, 50]);
  expect(entryStates.mock.calls.flat(2)).toEqual(items.map((row) => row.id));
  expect(api.get).not.toHaveBeenCalled();
});

it.each(["面包屑", "浏览器后退"])(
  "词库返回通过%s恢复原查询、页码和行焦点，不恢复勾选",
  async (via) => {
    grantListPermissions();
    const api = requests();
    const items = [listRow({ id: "first", headword: "central" }), listRow()];
    api.workspaceList.mockResolvedValue({
      items,
      pagination: { total: 22, page: 3, page_size: 10, total_pages: 3 }
    });
    const { router } = mount(
      api,
      "/lexicon-next?status=draft&headword=cent&page=3&page_size=10&target_locale=en-US"
    );
    const row = within(
      (await screen.findByRole("checkbox", { name: "选择「centre」" })).closest(
        "tr"
      )!
    );
    const original = router.state.location.search;
    fireEvent.click(row.getByRole("checkbox"));
    fireEvent.click(row.getByRole("button", { name: "继续创建" }));
    await waitForEntryReady();
    fireEvent.click(stepButton(/^词义与例句/));
    if (via === "面包屑") {
      await chooseLanguage("英式英语");
      fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
    } else await act(() => router.navigate(-1));
    const restored = within(
      (await screen.findByRole("checkbox", { name: "选择「centre」" })).closest(
        "tr"
      )!
    );
    expect(router.state.location.search).toBe(original);
    await waitFor(() =>
      expect(restored.getByRole("button", { name: "继续创建" })).toHaveFocus()
    );
    expect(restored.getByRole("checkbox")).not.toBeChecked();
  }
);

it("词库返回不等待发布摘要，慢响应不会抢走搜索焦点", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, publishing: true });
  api.workspaceList.mockResolvedValue({
    items: [listRow({ status: "published" })],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  const pending = deferred<ReturnType<typeof publishedState>[]>();
  const entryStates = vi.fn().mockResolvedValue([publishedState()]);
  mount({ ...api, entryStates }, "/lexicon-next?status=published");
  fireEvent.click(await screen.findByRole("button", { name: "预览" }));
  await waitForEntryReady();
  entryStates.mockReturnValueOnce(pending.promise);
  fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
  const edit = await screen.findByRole("button", { name: "编辑" });
  await waitFor(() => expect(edit).toHaveFocus());
  const search = screen.getByRole("searchbox", { name: "词条" });
  search.focus();
  fireEvent.change(search, { target: { value: "apple" } });
  pending.resolve([publishedState()]);
  await screen.findByText("有未发布修改");
  expect(search).toHaveFocus();
  expect(search).toHaveValue("apple");
});

it("词库返回末页收缩后重新读取曾浏览的上一页", async () => {
  const api = requests();
  const cached = listRow({ id: "old", headword: "old" });
  const fresh = listRow({ id: "fresh", headword: "fresh" });
  api.workspaceList
    .mockResolvedValueOnce({
      items: [cached],
      pagination: { total: 21, page: 1, page_size: 20, total_pages: 2 }
    })
    .mockResolvedValueOnce({
      items: [listRow()],
      pagination: { total: 21, page: 2, page_size: 20, total_pages: 2 }
    })
    .mockImplementation(async ({ page }) => ({
      items: page === 1 ? [fresh] : [],
      pagination: { total: 20, page, page_size: 20, total_pages: 1 }
    }));
  mount(api, "/lexicon-next?status=draft", 60000);
  await screen.findByText("old");
  fireEvent.click(button("下一页"));
  await screen.findByText("centre");
  fireEvent.click(button("继续创建"));
  await waitForEntryReady();
  fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
  await screen.findByText("fresh");
  expect(screen.queryByText("old")).toBeNull();
  expect(button("继续创建")).toHaveFocus();
});

it.each([true, false])(
  "词库返回原词退出筛选时定位相邻词，末页收缩：%s",
  async (shrunk) => {
    const api = requests();
    api.workspaceList
      .mockResolvedValueOnce({
        items: [listRow()],
        pagination: { total: 21, page: 2, page_size: 20, total_pages: 2 }
      })
      .mockImplementation(async ({ page }) => ({
        items:
          shrunk && page === 2
            ? []
            : [listRow({ id: "next", headword: "next" })],
        pagination: {
          total: shrunk ? 20 : 21,
          page,
          page_size: 20,
          total_pages: shrunk ? 1 : 2
        }
      }));
    const { router } = mount(api, "/lexicon-next?status=draft&page=2", 60000);
    fireEvent.click(await screen.findByRole("button", { name: "继续创建" }));
    await waitForEntryReady();
    fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
    await screen.findByText("next");
    const query = new URLSearchParams(router.state.location.search);
    expect(query.get("status")).toBe("draft");
    expect(query.get("page")).toBe(shrunk ? null : "2");
    await waitFor(() => expect(button("继续创建")).toHaveFocus());
  }
);

it("列表组合条件只在提交后生效，翻页保留，状态切换及移除条件回到第一页", async () => {
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow()],
    pagination: { total: 45, page: 1, page_size: 20, total_pages: 3 }
  });
  mount(
    api,
    "/lexicon-next?headword=centre&gloss=middle&kind=word&pos=noun&page=2"
  );
  await screen.findByText("centre");
  expect(api.workspaceList).toHaveBeenLastCalledWith({
    target_language: "en",
    medium_locale: "zh-Hans",
    headword: "centre",
    gloss: "middle",
    kind: "word",
    pos: "noun",
    page: 2,
    page_size: 20
  });
  fireEvent.change(screen.getByRole("searchbox", { name: "词义" }), {
    target: { value: "中心" }
  });
  expect(api.workspaceList).toHaveBeenCalledTimes(1);
  fireEvent.click(button("搜索"));
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith({
      target_language: "en",
      medium_locale: "zh-Hans",
      headword: "centre",
      gloss: "中心",
      kind: "word",
      pos: "noun",
      page: 1,
      page_size: 20
    })
  );
  const status = within(
    screen.getByRole("radiogroup", { name: "词条状态快捷筛选" })
  );
  fireEvent.click(status.getByRole("radio", { name: "已发布" }));
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith(
      expect.objectContaining({ status: "published", page: 1 })
    )
  );
  expect(status.getByRole("radio", { name: "已发布" })).toBeChecked();
  fireEvent.click(status.getByRole("radio", { name: "全部词条" }));
  await waitFor(() =>
    expect(status.getByRole("radio", { name: "全部词条" })).toBeChecked()
  );
  expect(api.workspaceList.mock.calls.at(-1)?.[0]).not.toHaveProperty("status");
  expect(api.list).not.toHaveBeenCalled();
});
it("新版列表创建入口固定在页头，结果工具栏仅显示一次筛选总数", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow()],
    pagination: { total: 17, page: 1, page_size: 20, total_pages: 1 }
  });
  api.stats.mockResolvedValue({ total: 17, today: 2, month: 5 });
  mount(api, "/lexicon-next?status=draft");

  const create = await screen.findByRole("button", { name: "创建词条" });
  expect(create.closest("header")).toContainElement(
    screen.getByRole("link", { name: "AI 词库工作台" })
  );
  expect(create).toHaveClass("ui-btn-primary");
  expect(button("搜索")).not.toHaveClass("ui-btn-primary");
  expect(
    screen.getByRole("heading", { name: "词条列表", level: 2 })
  ).toBeVisible();
  const total = await screen.findByText(/符合筛选 17 条/);
  expect(total.closest(".admin-table-toolbar")).toBeInTheDocument();
  expect(total).toHaveTextContent(/17/);
  expect(create.closest("header")).not.toHaveTextContent("17");
  expect(create.closest("header")).toHaveTextContent(
    /今日创编.*2.*本月创编.*5/
  );

  const trash = screen.getByRole("link", { name: "查看垃圾桶" });
  expect(trash.closest(".admin-table-toolbar-trailing")).not.toBeNull();
  expect(screen.getByRole("button", { name: "列设置" })).toBeVisible();
});

it("从词条列表按需检查引用，失败可重试，重开读到新结果", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow()],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  const reference = {
    kind: "grammar_form",
    source_id: "source",
    source_node_id: "source-variant",
    link_id: "link",
    source_archived: false,
    source_medium_locale: "zh-Hant",
    source_name: "city centre",
    source_text: "🏙 centre",
    source_segments: [{ start: 2, end: 8, surface: "centre" }],
    target_form_id: "form",
    target_form_label: "centre",
    in_draft: false,
    in_publication: true
  };
  api.inboundReferences
    .mockRejectedValueOnce(new HttpError(503, "暂不可用"))
    .mockResolvedValueOnce({
      entry_id: id,
      sentence_references_visible: false,
      total: 1,
      items: [reference]
    })
    .mockResolvedValueOnce({
      entry_id: id,
      sentence_references_visible: false,
      total: 0,
      items: []
    });
  mount(api, "/lexicon-next");

  const more = await screen.findByRole("button", { name: "更多操作：centre" });
  expect(api.inboundReferences).not.toHaveBeenCalled();
  async function openReferences() {
    fireEvent.mouseEnter(more);
    fireEvent.click(await screen.findByRole("menuitem", { name: "检查引用" }));
    const drawer = within(await screen.findByRole("dialog"));
    expect(drawer.getByText("引用 · centre")).toBeVisible();
    return drawer;
  }
  const drawer = await openReferences();
  await drawer.findByText("引用查询失败");
  expect(drawer.queryByText(/暂无.*引用/)).toBeNull();

  fireEvent.click(drawer.getByRole("button", { name: "重试" }));
  expect(await drawer.findByText("发布版引用")).toBeVisible();
  expect(drawer.queryByText("草稿引用")).toBeNull();
  expect(drawer.getByText("当前权限无法查看例句引用")).toBeVisible();
  expect(drawer.getByText("词形 centre")).toBeVisible();
  expect(drawer.getByText("centre", { selector: "mark" })).toBeVisible();
  const link = new URL(
    drawer.getByRole("link", { name: "city centre" }).getAttribute("href")!,
    "http://localhost"
  );
  expect(link.pathname).toBe("/lexicon-next/source");
  expect(link.searchParams.get("medium_locale")).toBe("zh-Hant");
  expect(api.inboundReferences).toHaveBeenLastCalledWith(
    id,
    { page: 1, page_size: 20 },
    expect.any(AbortSignal)
  );

  fireEvent.click(drawer.getByRole("button", { name: "关闭" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  const reopened = await openReferences();
  expect(await reopened.findByText("暂无可查看的引用")).toBeVisible();
  expect(reopened.queryByText("发布版引用")).toBeNull();
});

it("新版列表加载时显示占位，不提前报告零条结果", async () => {
  const api = requests();
  api.workspaceList.mockImplementation(() => new Promise<never>(() => {}));
  mount(api, "/lexicon-next");
  const results = await screen.findByRole("region", { name: "词条列表" });
  expect(within(results).getByRole("status", { name: /加载/ })).toBeVisible();
  expect(results).not.toHaveTextContent("共 0 条");
});

it("列表请求失败仍保留创建和垃圾桶入口", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockRejectedValue(new HttpError(500, "列表失败"));
  mount(api, "/lexicon-next");

  await screen.findByText("列表失败");
  const create = screen.getByRole("button", { name: "创建词条" });
  expect(create.closest(".ui-page-header-actions")).not.toBeNull();
  expect(screen.getByRole("link", { name: "查看垃圾桶" })).toBeVisible();
});

it("语言条件贯穿搜索、统计、分页、垃圾桶导航与重置", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow()],
    pagination: { total: 45, page: 2, page_size: 20, total_pages: 3 }
  });
  const { router } = mount(
    api,
    "/lexicon-next?target_language=en&medium_locale=zh-Hant&headword=centre&page=2"
  );
  await screen.findByText("centre");
  expect(api.stats).toHaveBeenLastCalledWith({
    target_language: "en",
    medium_locale: "zh-Hant",
    headword: "centre"
  });
  fireEvent.click(button("第 3 页"));
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith({
      target_language: "en",
      medium_locale: "zh-Hant",
      headword: "centre",
      page: 3,
      page_size: 20
    })
  );
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "选择「centre」" })
  );
  await chooseLanguage("简体中文");
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith({
      target_language: "en",
      medium_locale: "zh-Hans",
      headword: "centre",
      page: 1,
      page_size: 20
    })
  );
  expect(
    screen.getByRole("checkbox", { name: "选择「centre」" })
  ).not.toBeChecked();
  expect(api.stats).toHaveBeenLastCalledWith({
    target_language: "en",
    medium_locale: "zh-Hans",
    headword: "centre"
  });
  expect(
    new URLSearchParams(router.state.location.search).get("medium_locale")
  ).toBe("zh-Hans");
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "选择「centre」" })
  );
  await act(() => router.navigate(-1));
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith({
      target_language: "en",
      medium_locale: "zh-Hant",
      headword: "centre",
      page: 3,
      page_size: 20
    })
  );
  expect(
    await screen.findByRole("checkbox", { name: "选择「centre」" })
  ).not.toBeChecked();
  fireEvent.click(screen.getByRole("link", { name: "查看垃圾桶" }));
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith({
      target_language: "en",
      medium_locale: "zh-Hant",
      status: "archived",
      page: 1,
      page_size: 20
    })
  );
  fireEvent.click(screen.getByRole("link", { name: "智能词库" }));
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith({
      target_language: "en",
      medium_locale: "zh-Hant",
      page: 1,
      page_size: 20
    })
  );
  fireEvent.click(button("重置"));
  await waitFor(() =>
    expect(api.workspaceList).toHaveBeenLastCalledWith({
      target_language: "en",
      medium_locale: "zh-Hant",
      page: 1,
      page_size: 20
    })
  );
  expect(api.stats).toHaveBeenLastCalledWith({
    target_language: "en",
    medium_locale: "zh-Hant"
  });
  expect(
    new URLSearchParams(router.state.location.search).get("medium_locale")
  ).toBe("zh-Hant");
});

it("批量栏按 ID 管理跨页同名词，移除其他页词条后只确认剩余选择", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockImplementation(async ({ page }) => ({
    items: [
      listRow({
        id: page === 1 ? id : "river",
        headword: "bank",
        annotation_visible: true,
        annotation: String(page),
        gloss: page === 1 ? "银行" : "河岸"
      })
    ],
    pagination: { total: 21, page, page_size: 20, total_pages: 2 }
  }));
  mount(api, "/lexicon-next");
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "选择「bank 1」" })
  );
  expect(button("查看已选")).toBeVisible();
  fireEvent.click(button("下一页"));
  await screen.findByText("bank");
  const bar = screen.getByRole("group", { name: "批量操作" });
  expect(bar).toHaveTextContent(/已选 1 \/ 50.*本页 0.*其他页 1/);
  fireEvent.click(screen.getByRole("checkbox", { name: "选择本页" }));
  expect(bar).toHaveTextContent(/已选 2 \/ 50.*本页 1.*其他页 1/);
  fireEvent.click(button("查看已选"));
  const drawer = within(await screen.findByRole("dialog"));
  const other = drawer.getByText("银行").closest("tr")!;
  expect(other).toHaveTextContent("bank1");
  expect(drawer.getByRole("columnheader", { name: "基本词性" })).toBeVisible();
  expect(other).toHaveTextContent("名词");
  expect(other).toHaveTextContent("其他页");
  expect(drawer.getByText("河岸").closest("tr")).toHaveTextContent("本页");
  const remove = within(other).getByRole("button", { name: /移除.*bank/ });
  remove.focus();
  fireEvent.click(remove);
  expect(drawer.queryByText("银行")).toBeNull();
  expect(drawer.getByRole("button", { name: /移除.*bank 2/ })).toHaveFocus();
  fireEvent.click(drawer.getByRole("button", { name: "关闭" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(bar).toHaveTextContent(/已选 1 \/ 50.*本页 1.*其他页 0/);
  expect(
    screen.getByRole("checkbox", { name: "选择「bank 2」" })
  ).toBeChecked();
  expect(api.workspaceList).toHaveBeenCalledTimes(2);
  expect(api.command).not.toHaveBeenCalled();
  fireEvent.click(button("移入垃圾桶(1)"));
  const confirm = within(await screen.findByRole("dialog"));
  expect(confirm.queryByText("银行")).toBeNull();
  expect(confirm.getByText("河岸")).toBeVisible();
  fireEvent.click(confirm.getByRole("button", { name: "取消" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(button("取消选择"));
  expect(screen.queryByRole("button", { name: "查看已选" })).toBeNull();
  expect(screen.getByRole("checkbox", { name: "选择本页" })).not.toBeChecked();
  expect(button("列设置")).toBeVisible();
});

it("批量栏超限时不截取本页、不丢原选择，恰好 50 条可操作", async () => {
  grantListPermissions();
  const api = requests();
  const entries = Array.from({ length: 51 }, (_, i) =>
    listRow({ id: `row-${i}`, headword: `word-${i}` })
  );
  api.workspaceList.mockResolvedValue({
    items: entries,
    pagination: { total: 51, page: 1, page_size: 100, total_pages: 1 }
  });
  mount(api, "/lexicon-next?page_size=100");
  await screen.findByText("word-50");
  const all = screen.getByRole("checkbox", { name: "选择本页" });
  fireEvent.click(all);
  expect(await screen.findByText(/每次最多选择 50 条/)).toBeVisible();
  expect(all).not.toBeChecked();
  expect(screen.queryByRole("button", { name: "查看已选" })).toBeNull();
  const boxes = screen.getAllByRole("checkbox").slice(1);
  fireEvent.click(boxes[0]!);
  fireEvent.click(all);
  expect(screen.getByText(/还可选 49 条/)).toBeVisible();
  expect(boxes[0]).toBeChecked();
  expect(boxes[1]).not.toBeChecked();
  expect(all).toHaveAttribute("aria-checked", "mixed");
  expect(api.command).not.toHaveBeenCalled();
});

it("批量栏满 50 条后跨页不再追加，取消一条后可继续选择", async () => {
  grantListPermissions();
  const api = requests();
  const entries = Array.from({ length: 50 }, (_, i) =>
    listRow({ id: `row-${i}`, headword: `word-${i}` })
  );
  api.workspaceList.mockImplementation(async ({ page }) => ({
    items: page === 1 ? entries : [listRow()],
    pagination: { total: 51, page, page_size: 50, total_pages: 2 }
  }));
  mount(api, "/lexicon-next?page_size=50");
  await screen.findByText("word-49");
  fireEvent.click(screen.getByRole("checkbox", { name: "选择本页" }));
  expect(button("移入垃圾桶(50)")).toBeEnabled();
  fireEvent.click(button("下一页"));
  const last = await screen.findByRole("checkbox", { name: "选择「centre」" });
  fireEvent.click(last);
  expect(last).not.toBeChecked();
  expect(screen.getByText(/每次最多选择 50 条/)).toBeVisible();
  fireEvent.click(button("查看已选"));
  const details = within(await screen.findByRole("dialog"));
  fireEvent.click(details.getByRole("button", { name: /移除「word-0」/ }));
  fireEvent.click(details.getByRole("button", { name: "关闭" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(last);
  expect(last).toBeChecked();
  expect(button("移入垃圾桶(50)")).toBeEnabled();
  expect(api.command).not.toHaveBeenCalled();
});

it("批量栏标出无移入权限的词条，移除最后一条自动退出", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow({ owner_id: "other" })],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  mount(api, "/lexicon-next");
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "选择「centre」" })
  );
  expect(button("移入垃圾桶(1)")).toBeDisabled();
  expect(screen.getByText(/1 条无移入权限/)).toBeVisible();
  fireEvent.click(button("查看已选"));
  const details = within(await screen.findByRole("dialog"));
  expect(details.getByText("无移入权限")).toBeVisible();
  fireEvent.click(details.getByRole("button", { name: /移除「centre」/ }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() =>
    expect(screen.getByRole("checkbox", { name: "选择本页" })).toHaveFocus()
  );
  expect(screen.queryByRole("button", { name: "查看已选" })).toBeNull();
  expect(
    screen.getByRole("checkbox", { name: "选择「centre」" })
  ).not.toBeChecked();
  expect(api.command).not.toHaveBeenCalled();
});

it("批量栏浏览器后退切换筛选范围时清空跨页选择", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow()],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  const { router } = mount(api, "/lexicon-next");
  fireEvent.click(await screen.findByRole("radio", { name: "草稿" }));
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "选择「centre」" })
  );
  expect(button("移入垃圾桶(1)")).toBeEnabled();
  fireEvent.click(button("移入垃圾桶(1)"));
  expect(await screen.findByRole("dialog")).toHaveTextContent("centre");
  await act(() => router.navigate(-1));
  await waitFor(() =>
    expect(
      screen.getByRole("checkbox", { name: "选择「centre」" })
    ).not.toBeChecked()
  );
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(api.command).not.toHaveBeenCalled();
});

it("同名词单条确认只展示目标词的上标、常见词义、基本词性和状态，提交原 ID 与版本", async () => {
  grantListPermissions();
  const api = requests();
  const river = "00000000-0000-4000-8000-000000000002";
  const bank = { headword: "bank", annotation_visible: true };
  api.workspaceList.mockResolvedValue({
    items: [
      listRow({ ...bank, annotation: "1", gloss: "银行" }),
      listRow({
        ...bank,
        id: river,
        annotation: "2",
        gloss: "河岸",
        status: "published",
        revision: 7,
        lifecycle_revision: 4
      })
    ],
    pagination: { total: 2, page: 1, page_size: 20, total_pages: 1 }
  });
  api.command.mockResolvedValue({ entry_ids: [river] });
  mount(api, "/lexicon-next");
  const more = await screen.findAllByRole("button", {
    name: /^更多操作：bank/
  });
  fireEvent.mouseEnter(more[1]!);
  const menu = await screen.findByRole("menu");
  const actions = within(menu).getAllByRole("menuitem");
  expect(actions.map((action) => action.textContent)).toEqual([
    "标注",
    "检查引用",
    "移入垃圾桶"
  ]);
  expect(actions.every((action) => action.querySelector("svg") !== null)).toBe(
    true
  );
  const move = within(menu).getByRole("menuitem", { name: "移入垃圾桶" });
  expect(move.previousElementSibling).toBe(within(menu).getByRole("separator"));
  // 指针移入菜单项后立即点击，延迟的悬停事件不能把菜单重新盖到确认框上。
  vi.useFakeTimers();
  try {
    fireEvent.mouseEnter(move);
    fireEvent.click(move);
    await act(() => vi.advanceTimersByTimeAsync(150));
  } finally {
    vi.useRealTimers();
  }
  expect(more[1]).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("menu")).toBeNull();
  const dialog = within(await screen.findByRole("dialog"));
  const target = dialog.getByText("河岸").closest("tr")!;
  expect(target.querySelector("sup")).toHaveTextContent("2");
  expect(target).toHaveTextContent("bank2");
  expect(target).toHaveTextContent("名词");
  expect(target).toHaveTextContent("已发布");
  expect(dialog.queryByText("银行")).toBeNull();
  expect(api.command).not.toHaveBeenCalled();
  expect(api.workspaceEntry).not.toHaveBeenCalled();
  fireEvent.click(dialog.getByRole("button", { name: "移入垃圾桶" }));
  await waitFor(() => expect(api.command).toHaveBeenCalledOnce());
  expect(api.command).toHaveBeenCalledWith({
    request_id: expect.any(String),
    action: "archive",
    items: [{ entry_id: river, base_revision: 7, base_lifecycle_revision: 4 }]
  });
});

it("同名词的勾选和更多操作使用可见标注，未标注时用词义区分，隐藏标注不外露", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [
      listRow({
        headword: "bank",
        annotation_visible: true,
        annotation: "1",
        gloss: "银行"
      }),
      listRow({
        id: "river",
        headword: "bank",
        annotation_visible: true,
        annotation: null,
        gloss: "河岸",
        part_of_speech: ["noun", "verb"]
      }),
      listRow({
        id: "old",
        headword: "single",
        annotation_visible: false,
        annotation: "999",
        gloss: "单一的"
      })
    ],
    pagination: { total: 3, page: 1, page_size: 20, total_pages: 1 }
  });
  mount(api, "/lexicon-next");
  await screen.findByText("single");
  expect(
    screen.getByRole("checkbox", { name: "选择「bank 1」" })
  ).toBeVisible();
  expect(button("更多操作：bank 1")).toBeVisible();
  expect(
    screen.getByRole("checkbox", { name: "选择「bank · 河岸」" })
  ).toBeVisible();
  expect(
    screen.getByRole("checkbox", { name: "选择「single」" })
  ).toBeVisible();
  expect(button("更多操作：single")).toBeVisible();
  expect(screen.queryByText("999")).toBeNull();
  fireEvent.mouseEnter(button("更多操作：bank · 河岸"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "移入垃圾桶" }));
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("河岸");
  expect(dialog).toHaveTextContent("名词");
  expect(dialog).toHaveTextContent("动词");
  expect(dialog).toHaveTextContent("草稿");
  expect(dialog.querySelector("sup")).toBeNull();
  fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  await waitFor(() => expect(button("更多操作：bank · 河岸")).toHaveFocus());
  expect(button("更多操作：bank · 河岸")).toHaveAttribute(
    "aria-expanded",
    "false"
  );
  expect(api.command).not.toHaveBeenCalled();
});

it("普通单条移入前展示四列，只核对目标词且不显示已隐藏的标注", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [
      listRow({ annotation: "999", part_of_speech: ["noun", "verb"] }),
      listRow({ id: "other", headword: "bank", gloss: "银行" })
    ],
    pagination: { total: 2, page: 1, page_size: 20, total_pages: 1 }
  });
  mount(api, "/lexicon-next");
  const more = await screen.findByRole("button", { name: "更多操作：centre" });
  fireEvent.click(more);
  fireEvent.click(await screen.findByRole("menuitem", { name: "移入垃圾桶" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByText("将此词条移入垃圾桶？")).toBeVisible();
  expect(
    within(dialog)
      .getAllByRole("columnheader")
      .map((col) => col.textContent)
  ).toEqual(["词条名称", "常见词义", "基本词性", "词条状态"]);
  const row = within(dialog).getByText("centre").closest("tr")!;
  expect(row).toHaveTextContent("中心");
  expect(row).toHaveTextContent("名词 / 动词");
  expect(row).toHaveTextContent("草稿");
  expect(dialog).not.toHaveTextContent(/999|银行/);
  fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
  await waitFor(() => expect(more).toHaveFocus());
  expect(api.command).not.toHaveBeenCalled();
  expect(api.workspaceEntry).not.toHaveBeenCalled();
});

it("批量移入普通词条也保留基本词性列，缺少词性时显示占位", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [
      listRow({ status: "published" }),
      listRow({ id: "other", headword: "go", gloss: "去", part_of_speech: [] })
    ],
    pagination: { total: 2, page: 1, page_size: 20, total_pages: 1 }
  });
  mount(api, "/lexicon-next");
  await screen.findByText("centre");
  fireEvent.click(screen.getByRole("checkbox", { name: "选择本页" }));
  fireEvent.click(button("移入垃圾桶(2)"));
  const dialog = within(await screen.findByRole("dialog"));
  expect(
    dialog.getAllByRole("columnheader").map((col) => col.textContent)
  ).toEqual(["词条名称", "常见词义", "基本词性", "词条状态"]);
  expect(dialog.getByText("centre").closest("tr")).toHaveTextContent(
    /中心.*名词.*已发布/
  );
  expect(dialog.getByText("go").closest("tr")).toHaveTextContent(/去.*—.*草稿/);
  fireEvent.click(dialog.getByRole("button", { name: "取消" }));
  expect(button("移入垃圾桶(2)")).toBeEnabled();
  expect(api.command).not.toHaveBeenCalled();
});

it("批量移入垃圾桶前按行核对跨页同名词的标注、词义和状态，取消保留选择", async () => {
  grantListPermissions();
  const api = requests();
  const bank = { headword: "bank", annotation_visible: true };
  api.workspaceList.mockImplementation(async ({ page }) => ({
    items:
      page === 1
        ? [
            listRow({
              ...bank,
              annotation: "1",
              gloss: "银行",
              status: "published"
            })
          ]
        : [listRow({ ...bank, id: "river", annotation: "2", gloss: "河岸" })],
    pagination: { total: 21, page, page_size: 20, total_pages: 2 }
  }));
  mount(api, "/lexicon-next");
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "选择「bank 1」" })
  );
  fireEvent.click(button("下一页"));
  await screen.findByText("bank");
  fireEvent.click(screen.getByRole("checkbox", { name: "选择「bank 2」" }));
  fireEvent.click(button("移入垃圾桶(2)"));
  const dialog = within(await screen.findByRole("dialog"));
  const first = dialog.getByText("银行").closest("tr");
  const second = dialog.getByText("河岸").closest("tr");
  expect(first).toHaveTextContent("bank1");
  expect(first).toHaveTextContent("已发布");
  expect(second).toHaveTextContent("bank2");
  expect(second).toHaveTextContent("草稿");
  expect(dialog.queryByRole("button", { name: "列设置" })).toBeNull();
  fireEvent.click(dialog.getByRole("button", { name: "取消" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(api.command).not.toHaveBeenCalled();
  expect(button("移入垃圾桶(2)")).toBeEnabled();
});

it("批量操作冻结版本、锁住 pending，未知结果沿用同一请求重试；发布入口保持不可用", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow()],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  const { router } = mount(api, "/lexicon-next");
  fireEvent.click(await screen.findByRole("radio", { name: "草稿" }));
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "选择「centre」" })
  );
  expect(screen.queryByRole("button", { name: "批量审听与发布" })).toBeNull();
  fireEvent.click(button(/移入垃圾桶\(1\)/));
  let reject!: (error: Error) => void;
  api.command
    .mockImplementationOnce(
      () =>
        new Promise((_resolve, no) => {
          reject = no;
        })
    )
    .mockResolvedValue({ entry_ids: [id] });
  fireEvent.click(button("移入垃圾桶"));
  await waitFor(() => expect(api.command).toHaveBeenCalledTimes(1));
  expect(button("取消")).toBeDisabled();
  const sent = api.command.mock.calls[0]![0];
  expect(sent.items).toEqual([
    { entry_id: id, base_revision: 2, base_lifecycle_revision: 1 }
  ]);
  await act(() => router.navigate(-1));
  expect(button("取消")).toBeDisabled();
  await act(async () => reject(new Error("network")));
  await screen.findByText(/操作结果未确认/);
  await act(() => router.navigate(1));
  expect(screen.getByText(/操作结果未确认/)).toBeVisible();
  fireEvent.click(button("移入垃圾桶"));
  await waitFor(() => expect(api.command).toHaveBeenCalledTimes(2));
  expect(api.command.mock.calls[1]![0]).toEqual(sent);
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  );
});
it("权限与冲突不丢失选择，垃圾桶固定归档，归档词条打开后只读", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow({ status: "archived", lifecycle_revision: 2 })],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  api.command.mockRejectedValue(new HttpError(409, "词条已变化"));
  api.workspaceEntry.mockResolvedValue({ status: "archived" });
  const { router } = mount(api, "/lexicon-next/trash?status=published");
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "选择「centre」" })
  );
  expect(api.workspaceList).toHaveBeenLastCalledWith({
    target_language: "en",
    medium_locale: "zh-Hans",
    status: "archived",
    page: 1,
    page_size: 20
  });
  expect(button(/永久删除\(1\)/)).toBeDisabled();
  fireEvent.click(button(/恢\s*复\(1\)/));
  fireEvent.click(button("恢复"));
  await screen.findByText("词条已变化");
  expect(button("恢复")).toBeDisabled();
  fireEvent.click(button("取消"));
  expect(
    screen.getByRole("checkbox", { name: "选择「centre」" })
  ).toBeChecked();
  fireEvent.click(button("查看"));
  await screen.findByTestId("lexicon-next-editor");
  fireEvent.click(stepButton(/词义与例句/));
  expect(router.state.location.pathname).toBe(`/lexicon-next/${id}`);
  fireEvent.click(stepButton(/^预览/));
  expect(screen.getByRole("textbox", { name: "词条" })).toBeDisabled();
  expect(api.save).not.toHaveBeenCalled();
});
it("批量防误选覆盖本页与其他页，保留检查引用，退出后恢复单条移入", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockImplementation(async ({ page }) => ({
    items: [
      page === 1 ? listRow() : listRow({ id: "other", headword: "river" })
    ],
    pagination: { total: 21, page, page_size: 20, total_pages: 2 }
  }));
  api.inboundReferences.mockResolvedValue({
    entry_id: "other",
    sentence_references_visible: true,
    total: 0,
    items: []
  });
  mount(api, "/lexicon-next");
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "选择「centre」" })
  );
  async function checkBlocked(word: string) {
    const more = await screen.findByRole("button", {
      name: `更多操作：${word}`
    });
    fireEvent.mouseEnter(more);
    const archive = await screen.findByRole("menuitem", { name: /移入垃圾桶/ });
    expect(archive).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(archive);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button("移入垃圾桶(1)")).toBeEnabled();
    fireEvent.keyDown(more, { key: "ArrowDown" });
    const references = await screen.findByRole("menuitem", {
      name: "检查引用"
    });
    await waitFor(() => expect(references).toHaveFocus());
    return references;
  }
  const first = await checkBlocked("centre");
  fireEvent.keyDown(first, { key: "Escape" });
  fireEvent.click(button("下一页"));
  fireEvent.click(await checkBlocked("river"));
  const drawer = within(await screen.findByRole("dialog"));
  expect(drawer.getByText("引用 · river")).toBeVisible();
  fireEvent.click(drawer.getByRole("button", { name: "关闭" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("group", { name: "批量操作" })).toHaveTextContent(
    /本页 0.*其他页 1/
  );
  fireEvent.click(button("取消选择"));
  fireEvent.mouseEnter(button("更多操作：river"));
  expect(
    await screen.findByRole("menuitem", { name: "移入垃圾桶" })
  ).not.toHaveAttribute("aria-disabled", "true");
  expect(api.command).not.toHaveBeenCalled();
});

it("鼠标首次点击更多时，只打开一次菜单", async () => {
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow()],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  mount(api, "/lexicon-next");
  const more = await screen.findByRole("button", { name: "更多操作：centre" });
  // jsdom 不模拟指针按住期间的 :active 状态。
  const matches = more.matches.bind(more);
  const pressed = vi
    .spyOn(more, "matches")
    .mockImplementation((s) => s === ":active" || matches(s));
  fireEvent.mouseDown(more);
  fireEvent.focus(more);
  pressed.mockRestore();
  fireEvent.mouseUp(more);
  fireEvent.click(more);
  expect(more).toHaveAttribute("aria-expanded", "true");
  expect(
    await screen.findByRole("menuitem", { name: "检查引用" })
  ).toBeVisible();
});

it("更多操作与 V1 一致，支持悬停、聚焦和逐行切换，归档仍走新版命令", async () => {
  grantListPermissions();
  const api = requests();
  const secondId = "00000000-0000-4000-8000-000000000002";
  api.workspaceList.mockResolvedValue({
    items: [listRow(), listRow({ id: secondId, headword: "center" })],
    pagination: { total: 2, page: 1, page_size: 20, total_pages: 1 }
  });
  api.command.mockResolvedValue({});
  mount(api, "/lexicon-next");
  const first = await screen.findByRole("button", { name: "更多操作：centre" });
  const second = button("更多操作：center");
  expect(
    within(first.closest("tr")!).getByRole("button", { name: "继续创建" })
  ).toBeVisible();
  expect(first).toHaveAttribute("aria-expanded", "false");
  fireEvent.mouseEnter(first);
  await waitFor(() => expect(first).toHaveAttribute("aria-expanded", "true"));
  fireEvent.focus(second);
  await waitFor(() => {
    expect(first).toHaveAttribute("aria-expanded", "false");
    expect(second).toHaveAttribute("aria-expanded", "true");
  });
  fireEvent.keyDown(second, { key: "ArrowDown" });
  const references = await screen.findByRole("menuitem", { name: "检查引用" });
  await waitFor(() => expect(references).toHaveFocus());
  const archive = screen.getByRole("menuitem", { name: "移入垃圾桶" });
  expect(archive.previousElementSibling).toBe(screen.getByRole("separator"));
  // jsdom 无布局，菜单键盘导航只会遍历可见项。
  for (const item of [references, archive]) {
    vi.spyOn(item, "offsetParent", "get").mockReturnValue(item.parentElement);
  }
  fireEvent.keyDown(references, { key: "ArrowDown", which: 40, keyCode: 40 });
  await waitFor(() => expect(archive).toHaveFocus());
  fireEvent.keyDown(archive, { key: "Escape" });
  await waitFor(() => {
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute("aria-expanded", "false");
  });
  fireEvent.mouseEnter(second);
  fireEvent.click(await screen.findByRole("menuitem", { name: "移入垃圾桶" }));
  await waitFor(() => expect(second).toHaveAttribute("aria-expanded", "false"));
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "移入垃圾桶"
    })
  );
  await waitFor(() =>
    expect(api.command).toHaveBeenCalledWith({
      request_id: expect.any(String),
      action: "archive",
      items: [
        { entry_id: secondId, base_revision: 2, base_lifecycle_revision: 1 }
      ]
    })
  );
});

it("垃圾桶与 V1 一致保留直接恢复入口，并按权限禁用", async () => {
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow({ status: "archived", annotation_visible: true })],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  mount(api, "/lexicon-next/trash");
  const restore = await screen.findByRole("button", { name: "恢复「centre」" });
  expect(restore).toBeDisabled();
  act(() => grantListPermissions());
  await waitFor(() => expect(restore).toBeEnabled());
  fireEvent.mouseEnter(button("更多操作：centre"));
  await screen.findByRole("menuitem", { name: "永久删除" });
  expect(screen.queryByRole("menuitem", { name: "标注" })).toBeNull();
  fireEvent.click(restore);
  expect(await screen.findByRole("dialog")).toBeVisible();
  expect(api.command).not.toHaveBeenCalled();
});

it.each([
  ["published", "词条已恢复发布状态"],
  ["draft", "词条已恢复为草稿"],
  ["unavailable", "词条已恢复"]
] as const)(
  "垃圾桶单条恢复按状态回读显示反馈：%s",
  async (status, feedback) => {
    grantListPermissions();
    const api = requests();
    api.workspaceList.mockResolvedValue({
      items: [listRow({ status: "archived" })],
      pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
    });
    api.command.mockResolvedValue({ entry_ids: [id] });
    if (status === "unavailable") {
      api.workspaceEntry.mockRejectedValueOnce(
        new Error("readback unavailable")
      );
    } else {
      api.workspaceEntry.mockResolvedValueOnce(listRow({ status }));
    }
    mount(api, "/lexicon-next/trash");
    fireEvent.click(
      await screen.findByRole("button", { name: "恢复「centre」" })
    );
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", {
        name: "恢复"
      })
    );
    expect(await screen.findByText(feedback, { exact: true })).toBeVisible();
    expect(api.workspaceEntry).toHaveBeenCalledWith(id);
    expect(api.command).toHaveBeenCalledOnce();
  }
);

it("批量恢复按实际状态汇总草稿和已发布词条", async () => {
  grantListPermissions();
  const api = { ...requests(), entryStates: vi.fn() };
  const publishedId = crypto.randomUUID();
  api.workspaceList.mockResolvedValue({
    items: [
      listRow({ status: "archived" }),
      listRow({ id: publishedId, headword: "center", status: "archived" })
    ],
    pagination: { total: 2, page: 1, page_size: 20, total_pages: 1 }
  });
  api.command.mockResolvedValue({ entry_ids: [id, publishedId] });
  api.entryStates.mockResolvedValue([
    { entry_id: id, status: "draft" },
    { entry_id: publishedId, status: "published" }
  ]);
  mount(api, "/lexicon-next/trash");
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "选择「centre」" })
  );
  fireEvent.click(screen.getByRole("checkbox", { name: "选择「center」" }));
  fireEvent.click(button(/恢\s*复\(2\)/));
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "恢复"
    })
  );
  expect(
    await screen.findByText("已恢复 2 个词条（草稿 1 个，已发布 1 个）")
  ).toBeVisible();
  expect(api.entryStates).toHaveBeenCalledExactlyOnceWith([id, publishedId]);
  expect(api.workspaceEntry).not.toHaveBeenCalled();
});

it("修改已勾选词条的标注后，已选明细与移入确认使用新编号但不抬高操作版本", async () => {
  grantListPermissions();
  const api = requests();
  const bank = listRow({
    headword: "bank",
    gloss: "银行",
    annotation_visible: true,
    annotation: "1"
  });
  const saved = { entry_id: id, annotation: "3", annotation_revision: 2 };
  const pagination = { total: 1, page: 1, page_size: 20, total_pages: 1 };
  api.workspaceList
    .mockResolvedValueOnce({ items: [bank], pagination })
    .mockResolvedValue({
      items: [
        {
          ...bank,
          annotation: saved.annotation,
          annotation_revision: 2,
          revision: 5,
          lifecycle_revision: 3
        }
      ],
      pagination
    });
  api.workspaceEntry.mockResolvedValue(bank);
  api.annotation.mockResolvedValue(saved);
  api.command.mockResolvedValue({ entry_ids: [id] });
  mount(api, "/lexicon-next");
  fireEvent.click(
    await screen.findByRole("checkbox", { name: "选择「bank 1」" })
  );
  fireEvent.click(button("更多操作：bank 1"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "标注" }));
  fireEvent.change(await screen.findByDisplayValue("1"), {
    target: { value: "3" }
  });
  fireEvent.click(button("保存标注"));
  expect(
    await screen.findByRole("checkbox", { name: "选择「bank 3」" })
  ).toBeChecked();
  fireEvent.click(button("查看已选"));
  const drawer = await screen.findByRole("dialog");
  expect(drawer.querySelector("sup")).toHaveTextContent("3");
  expect(
    within(drawer).getByRole("button", { name: /移除.*bank 3/ })
  ).toBeVisible();
  fireEvent.click(within(drawer).getByRole("button", { name: "完成" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(button("移入垃圾桶(1)"));
  const dialog = await screen.findByRole("dialog");
  expect(dialog.querySelector("sup")).toHaveTextContent("3");
  fireEvent.click(within(dialog).getByRole("button", { name: "移入垃圾桶" }));
  await waitFor(() => expect(api.command).toHaveBeenCalledOnce());
  expect(api.command.mock.calls[0]![0].items).toEqual([
    { entry_id: id, base_revision: 2, base_lifecycle_revision: 1 }
  ]);
});

it("标注版本冲突保留输入且可取消，不能盲目重试覆盖", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow({ annotation_visible: true, annotation: "1" })],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  api.workspaceEntry.mockResolvedValue(
    listRow({ annotation_visible: true, annotation: "1" })
  );
  api.annotation.mockRejectedValue(
    new HttpError(409, "标注已变化，请重新打开后确认", [], "revision_conflict")
  );
  mount(api, "/lexicon-next");
  fireEvent.mouseEnter(
    await screen.findByRole("button", { name: "更多操作：centre 1" })
  );
  fireEvent.click(await screen.findByText("标注"));
  const field = await screen.findByDisplayValue("1");
  fireEvent.change(field, { target: { value: "2" } });
  fireEvent.click(button("保存标注"));
  await screen.findByText("标注已变化，请重新打开后确认");
  expect(screen.getByDisplayValue("2")).toBeVisible();
  expect(button("保存标注")).toBeDisabled();
  fireEvent.click(button("取消"));
  await waitFor(() =>
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument()
  );
  api.workspaceEntry.mockResolvedValue(
    listRow({
      annotation_visible: true,
      annotation: "9",
      annotation_revision: 4
    })
  );
  api.annotation.mockResolvedValue({
    entry_id: id,
    annotation: "10",
    annotation_revision: 5
  });
  fireEvent.mouseEnter(button("更多操作：centre 1"));
  fireEvent.click(await screen.findByText("标注"));
  const reopened = await screen.findByDisplayValue("9");
  fireEvent.change(reopened, { target: { value: "10" } });
  fireEvent.click(button("保存标注"));
  await waitFor(() =>
    expect(api.annotation).toHaveBeenLastCalledWith(id, {
      annotation: "10",
      base_annotation_revision: 4
    })
  );
});

it("标注同原型冲突展示服务器标注，并按最新修订再次确认", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow({ annotation_visible: true, annotation: "1" })],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  api.workspaceEntry.mockResolvedValue(
    listRow({ annotation_visible: true, annotation: "1" })
  );
  api.annotation
    .mockRejectedValueOnce(
      new HttpError(
        409,
        "标注或原型分组已变化",
        [],
        "annotation_conflict",
        [],
        {
          annotation_conflict: {
            reason: "revision_conflict",
            groups: [],
            entries: [
              {
                entry_id: id,
                annotation: "9",
                annotation_revision: 4,
                created_by: "editor",
                created_by_name: "编辑",
                presentation: {
                  label: "centre",
                  matched_surfaces: ["centre"],
                  strategy_version: "surface_summary_v1"
                },
                pos_labels: ["noun"],
                gloss_previews: ["中心"],
                updated_at: entry.updated_at,
                inbound_relations: {
                  total: 0,
                  by_type: { synonym: 0, antonym: 0, derivative: 0 },
                  previews: [],
                  truncated: false
                }
              }
            ]
          }
        }
      )
    )
    .mockResolvedValue({
      entry_id: id,
      annotation: "9",
      annotation_revision: 4
    });
  mount(api, "/lexicon-next");
  fireEvent.mouseEnter(
    await screen.findByRole("button", { name: "更多操作：centre 1" })
  );
  fireEvent.click(await screen.findByText("标注"));
  const field = await screen.findByDisplayValue("1");
  fireEvent.change(field, { target: { value: "2" } });
  fireEvent.click(button("保存标注"));
  await screen.findByText("标注或原型分组已变化，请根据当前标注重新确认。");
  expect(screen.getByDisplayValue("9")).toBeVisible();
  fireEvent.click(button("保存标注"));
  await waitFor(() =>
    expect(api.annotation).toHaveBeenLastCalledWith(id, {
      annotation: "9",
      base_annotation_revision: 4
    })
  );
});
it("保存移除最后一项媒介内容后，返回列表立即刷新统计与创建人，不等待生产缓存过期", async () => {
  const api = requests();
  api.get.mockResolvedValue({
    ...entry,
    draft: {
      ...entry.draft,
      meanings: [
        {
          id: "meaning",
          part_of_speech: null,
          definitions: [
            {
              id: "definition",
              locale: "zh-Hans",
              text: "简体内容",
              style: "definition"
            }
          ],
          equivalents: []
        }
      ]
    }
  });
  api.workspaceList.mockResolvedValue({
    items: [listRow()],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  api.stats.mockResolvedValue({ total: 1, today: 1, month: 1 });
  api.creators.mockResolvedValue([{ id: "editor", display_name: "编辑" }]);
  const path =
    "/lexicon-next?target_language=en&medium_locale=zh-Hans&kind=word";
  const { router, client } = mount(api, path, 60000);
  await screen.findByText("centre");
  await waitFor(() => expect(api.creators).toHaveBeenCalledTimes(1));
  fireEvent.click(button("继续创建"));
  await screen.findByTestId("lexicon-next-editor");
  fireEvent.click(stepButton(/词义与例句/));
  fireEvent.click(stepButton(/词义与例句/));
  await chooseBasicPos("词义 1 词性");
  fireEvent.click(button("删除中文释义 1"));
  const removeDefinition = await screen.findByRole("dialog");
  expect(removeDefinition).toHaveTextContent("简体内容");
  fireEvent.click(
    within(removeDefinition).getByRole("button", { name: "删除释义" })
  );
  api.workspaceList.mockResolvedValue({
    items: [],
    pagination: { total: 0, page: 1, page_size: 20, total_pages: 0 }
  });
  api.stats.mockResolvedValue({ total: 0, today: 0, month: 0 });
  api.creators.mockResolvedValue([]);
  fireEvent.click(button("保存完整草稿"));
  // The revision renders before the save finally releases the navigation lock.
  await waitForEntryReady();
  expect(api.save.mock.calls[0]![1].draft.meanings[0].definitions).toEqual([]);
  await act(() => router.navigate(-1));
  await screen.findByText("未找到符合条件的词条");
  await waitFor(() => {
    expect(api.stats).toHaveBeenCalledTimes(2);
    expect(api.creators).toHaveBeenCalledTimes(2);
  });
  expect(
    client.getQueryData([
      "admin-lexicon-next",
      "stats",
      { target_language: "en", medium_locale: "zh-Hans", kind: "word" }
    ])
  ).toEqual({ total: 0, today: 0, month: 0 });
});

it("从列表创建后同步刷新缓存中的统计，不等待缓存过期", async () => {
  const api = requests();
  const { client, router } = mount(api, "/lexicon-next");
  client.setQueryDefaults(["admin-lexicon-next", "stats"], {
    staleTime: Infinity
  });
  await screen.findByText("暂无词条");
  expect(api.stats).toHaveBeenCalledTimes(1);
  fireEvent.click(button("创建词条"));
  await screen.findByLabelText("输入单词或短语");
  api.stats.mockResolvedValue({ total: 1, today: 1, month: 1 });
  fireEvent.change(screen.getByLabelText("输入单词或短语"), {
    target: { value: "centre" }
  });
  fireEvent.click(button("检测词条"));
  fireEvent.click(await screen.findByRole("button", { name: "创建空白草稿" }));
  await waitFor(() => expect(api.create).toHaveBeenCalledTimes(1));
  await waitForEntryReady();
  await act(() => router.navigate("/lexicon-next"));
  await waitFor(() =>
    expect(
      client.getQueryData([
        "admin-lexicon-next",
        "stats",
        { target_language: "en", medium_locale: "zh-Hans" }
      ])
    ).toEqual({
      total: 1,
      today: 1,
      month: 1
    })
  );
});

it("编辑期间被归档后保留本地输入并转只读，不引导丢弃草稿比较版本", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, publishing: true });
  api.publication.mockResolvedValue({ status: "published", current: null });
  api.save.mockRejectedValue(
    new HttpError(409, "归档词条不能编辑", [], "entry_archived")
  );
  const { client } = mount(api);
  await screen.findByTestId("lexicon-next-editor");
  fireEvent.click(stepButton(/词义与例句/));
  expect(
    screen.getByText("已发布", { selector: ".forms-heading .ui-tag" })
  ).toBeVisible();
  fireEvent.click(stepButton(/^预览/));
  fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
    target: { value: "local unsaved" }
  });
  fireEvent.click(button("保存完整草稿"));
  await screen.findByText(/词条已被归档/);
  expect(screen.getByDisplayValue("local unsaved")).toBeVisible();
  expect(screen.getByRole("textbox", { name: "词条" })).toBeDisabled();
  expect(button("保存完整草稿")).toBeDisabled();
  expect(
    screen.queryByRole("button", { name: "比较服务器版本" })
  ).not.toBeInTheDocument();
  expect(
    client.getQueryData(["admin-lexicon-next", "workspace-entry", id])
  ).toMatchObject({ status: "archived" });
  fireEvent.click(stepButton(/词义与例句/));
  expect(
    screen.getByText("已归档", { selector: ".forms-heading .ui-tag" })
  ).toBeVisible();
});

it.each([false, true])(
  "打开 Step 2 后拖动默认词性保持选中（恢复本地草稿：%s）",
  async (restore) => {
    const api = requests();
    api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
    const formEditor = applyFormsStructure(emptyFormEditor(), {
      pos: [
        ...formsFixture().pos,
        ...formsFixture({
          pos_id: UUIDS.pos_2,
          pos: "verb",
          forms: [],
          groups: []
        }).pos
      ]
    });
    if (!isSharedForms(formEditor)) throw new Error("expected shared forms");
    const draft = { ...entry.draft, form_editor: formEditor };
    if (restore) {
      const original = {
        ...entry.draft,
        form_editor: applyFormsStructure(
          emptyFormEditor(),
          formsFixture({ pos: "adjective", forms: [], groups: [] })
        )
      };
      api.get.mockResolvedValue({ ...entry, draft: original });
      vi.spyOn(localDraftStore, "readNextLocalDraft").mockResolvedValue({
        snapshot_version: 1,
        account_id: "editor",
        entry_id: id,
        target_locale: "en-GB",
        medium_locale: "zh-Hans",
        base_revision: entry.revision,
        draft_schema_version: 1,
        draft,
        edited_pairs: {},
        sentence_resources: [],
        updated_at: "2026-11-22T00:00:00.000Z"
      });
    } else {
      api.get.mockResolvedValue({ ...entry, draft });
    }
    mount(api, `/lexicon-next/${id}?step=forms`);
    if (restore) {
      await screen.findByText("发现未提交的本地草稿");
      fireEvent.click(button("恢复本地草稿"));
    }
    await screen.findByRole("button", { name: "编辑原形内容" });

    const tabs = () => within(screen.getByRole("tablist"));
    const noun = () => tabs().getByRole("tab", { name: /名词/ });
    const verb = () => tabs().getByRole("tab", { name: /动词/ });
    const expectTabs = (first: HTMLElement, second: HTMLElement) => {
      expect(tabs().getAllByRole("tab")).toEqual([first, second]);
      expect(noun()).toHaveAttribute("aria-selected", "true");
      expect(verb()).toHaveAttribute("aria-selected", "false");
    };
    function dragNounOntoVerb() {
      const grip = within(noun()).getByRole("button", { name: "拖动名词" });
      const target = within(verb())
        .getByRole("button", { name: "拖动动词" })
        .closest(".word-pos-tab-handle")!;
      const store = new Map<string, string>();
      const dataTransfer = {
        get types() {
          return [...store.keys()];
        },
        setData: (type: string, value: string) => store.set(type, value),
        getData: (type: string) => store.get(type) ?? ""
      };
      fireEvent.dragStart(grip, { dataTransfer });
      fireEvent.dragOver(target, { dataTransfer });
      fireEvent.drop(target, { dataTransfer });
      fireEvent.dragEnd(grip, { dataTransfer });
    }

    expectTabs(noun(), verb());
    dragNounOntoVerb();
    expectTabs(verb(), noun());
    expect(button("编辑原形内容")).toBeVisible();

    fireEvent.click(stepButton(/^词义与例句/));
    expectTabs(verb(), noun());
    fireEvent.click(stepButton(/^词形与发音/));

    dragNounOntoVerb();
    expectTabs(noun(), verb());
    expect(button("编辑原形内容")).toBeVisible();
    fireEvent.click(stepButton(/^词义与例句/));
    expectTabs(noun(), verb());
  }
);

it("保存后重开词条保留专用词形的词义选择", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({
    ...caps,
    form_editor: true,
    dedicated_forms: true
  });
  const form_editor = applyFormsStructure(
    emptyFormEditor(),
    formsFixture({ forms: [commonFormFixture({ spelling: "centre" })] })
  );
  if (!isSharedForms(form_editor)) throw new Error("Expected shared forms");
  const group = form_editor.pos[0]!.form_groups[0]!;
  const initial = {
    ...entry,
    draft: {
      ...entry.draft,
      form_editor,
      meanings: [
        {
          id: "meaning-for-form",
          part_of_speech: form_editor.pos[0]!.pos,
          definitions: [
            {
              id: "definition",
              locale: "zh-Hans",
              style: "definition",
              text: "中心点"
            }
          ],
          equivalents: []
        }
      ]
    }
  };
  api.get.mockResolvedValue(initial);
  const mounted = mount(api);
  fireEvent.click(
    await screen.findByRole("button", { name: "第 1 组专用词义" })
  );
  fireEvent.click(screen.getByRole("checkbox", { name: /中心点/ }));
  fireEvent.click(screen.getByRole("button", { name: "确认选择" }));
  fireEvent.click(screen.getByRole("button", { name: "保存草稿" }));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
  const draft: NextDraft = api.save.mock.calls[0]![1].draft;
  expect(draft.form_editor?.pos[0]?.form_groups[0]?.scope).toBe("dedicated");
  expect(draft.meanings[0]).toMatchObject({ form_group_ids: [group.id] });

  await waitForEntryReady();
  api.get.mockResolvedValue({ ...initial, revision: 2, draft });
  await act(() => mounted.router.navigate("/lexicon-next"));
  await screen.findByRole("button", { name: "创建词条" });
  await act(() => mounted.router.navigate(`/lexicon-next/${id}`));
  fireEvent.click(
    await screen.findByRole("button", { name: "第 1 组专用词义" })
  );
  expect(screen.getByRole("checkbox", { name: /中心点/ })).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "恢复适用全部词义" }));
  fireEvent.click(screen.getByRole("button", { name: "保存草稿" }));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
  const restored: NextDraft = api.save.mock.calls[1]![1].draft;
  expect(restored.form_editor?.pos[0]?.form_groups[0]?.scope).toBe("general");
  expect(restored.meanings[0]).toMatchObject({ form_group_ids: [] });
});

it("两个编辑步骤共享首个词性入口，跳过后仍可添加并回到词形编辑", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  mount(api);
  await waitForEntryReady();
  const firstPos = () =>
    screen.getByRole("heading", { name: "添加第一个词性" });
  expect(firstPos()).toBeVisible();
  expect(
    screen.getByRole("heading", { level: 2, name: /centre/ })
  ).toBeVisible();
  expect(button("添加词性")).toHaveClass("ui-btn-primary");
  expect(button("下一步：词义与例句")).not.toHaveClass("ui-btn-primary");
  fireEvent.click(button("下一步：词义与例句"));
  expect(firstPos()).toBeVisible();
  expect(button("下一步：预览")).not.toHaveClass("ui-btn-primary");
  fireEvent.click(button("添加词性"));
  fireEvent.click(await screen.findByRole("menuitem", { name: "名词" }));
  const noun = await screen.findByRole("tab", { name: /名词/ });
  expect(noun).toHaveAttribute("aria-selected", "true");
  await waitFor(() => expect(noun).toHaveFocus());
  expect(button("下一步：预览")).toHaveClass("ui-btn-primary");
  fireEvent.click(button("上一步"));
  expect(button("编辑原形内容")).toBeEnabled();
  expect(button("下一步：词义与例句")).toHaveClass("ui-btn-primary");
  fireEvent.click(button("上一步"));
  expect(await screen.findByRole("heading", { name: /centre/ })).toBeVisible();
  fireEvent.click(button("下一步：词形与发音"));
  expect(button("编辑原形内容")).toBeEnabled();
  expect(api.save).not.toHaveBeenCalled();
});

it("Step 2 复用 V1 词性、词形与发音编辑，沿用 Step 1 的语言，保存并重新打开不丢内容", async () => {
  const loadCatalog = vi.spyOn(partOfSpeechDataSource, "catalog");
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  const mounted = mount(api);
  const addPos = await screen.findByRole("button", { name: "添加词性" });
  expect(screen.queryByRole("tab", { name: /^词性$/ })).toBeNull();
  fireEvent.click(
    screen.getByLabelText("展开词条概览", { selector: "button" })
  );
  fireEvent.click(
    screen.getByLabelText("展开词形变化", { selector: "button" })
  );
  const formProgress = within(
    screen.getByRole("region", { name: "词形变化摘要" })
  );
  expect(formProgress.getByText("0 项")).toBeVisible();
  expect(formProgress.getByText("暂未添加")).toBeVisible();
  expect(screen.queryByRole("radiogroup", { name: "方言" })).toBeNull();
  expect(
    screen.queryByRole("checkbox", { name: "编辑通用英语内容" })
  ).toBeNull();
  await waitFor(() => expect(addPos).toBeEnabled());
  expect(loadCatalog).toHaveBeenCalledOnce();
  fireEvent.click(addPos);
  fireEvent.click(await screen.findByRole("menuitem", { name: "名词" }));
  fireEvent.click(
    await screen.findByLabelText("编辑原形内容", { selector: "button" })
  );
  const spelling = await screen.findByRole("textbox", {
    name: "词形英美通用拼写"
  });
  expect(spelling).toHaveValue("centre");
  expect(screen.getByRole("combobox", { name: "目标语言" })).toBeDisabled();
  expect(screen.getByRole("combobox", { name: "媒介语言" })).toBeDisabled();
  expect(spelling).toHaveValue("centre");
  fireEvent.click(
    within(screen.getByRole("dialog", { name: /内容设置/ })).getByRole(
      "button",
      { name: "保存草稿" }
    )
  );
  expect(await formProgress.findByText("1 项")).toBeVisible();
  expect(formProgress.getByText("通用英语：centre")).toBeVisible();
  expect(formProgress.queryByText("暂未添加")).toBeNull();
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
  const draft: NextDraft = api.save.mock.calls[0]![1].draft;
  expect(draft.form_editor?.pos[0]?.pos).toBe("noun");
  expect(
    draft.form_editor?.contents.some(
      (content) =>
        content.regional_variants.mode === "common" &&
        content.regional_variants.common.spelling === "centre"
    )
  ).toBe(true);
  expect(draft.forms).toEqual([]);
  await waitForEntryReady();
  // Reopen from the server response rather than retaining editor component state.
  api.get.mockResolvedValue({ ...entry, revision: 2, draft });
  await act(() => mounted.router.navigate("/lexicon-next"));
  await screen.findByRole("button", { name: "创建词条" });
  await act(() => mounted.router.navigate(`/lexicon-next/${id}`));
  await screen.findByLabelText("编辑原形内容", { selector: "button" });
  expect(
    screen.getAllByText("centre").some((element) => element.closest("td"))
  ).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "展开词条概览" }));
  fireEvent.click(screen.getByRole("button", { name: "展开词形变化" }));
  expect(
    within(screen.getByRole("region", { name: "词形变化摘要" })).getByText(
      "通用英语：centre"
    )
  ).toBeVisible();
  expect(api.get).toHaveBeenCalledTimes(2);
});

it("只有原形的短语词性可以新增变化组，保存后可重新打开两组", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  vi.spyOn(partOfSpeechDataSource, "catalog").mockResolvedValue({
    ...partOfSpeechCatalogFixture,
    items: [
      {
        ...partOfSpeechCatalogFixture.items[0]!,
        code: "phrase_noun",
        kind: "phrase",
        name_zh: "名词性成分",
        name_en: "Nominal constituent",
        allowed_form_types: [],
        default_form_types: []
      }
    ]
  });
  const formEditor = applyFormsStructure(
    emptyFormEditor(),
    formsFixture({
      pos: "phrase_noun",
      forms: [commonFormFixture({ spelling: "city centre" })]
    })
  );
  if (!isSharedForms(formEditor)) throw new Error("Expected shared fixture");
  const phrase: NextEntry = {
    ...entry,
    kind: "phrase",
    draft: {
      ...entry.draft,
      headword: "city centre",
      form_editor: formEditor
    }
  };
  let stored = phrase;
  api.get.mockImplementation(async () => stored);
  api.save.mockImplementation(async (_id, input) => {
    stored = {
      ...phrase,
      revision: input.expected_revision + 1,
      draft: structuredClone(input.draft)
    };
    return stored;
  });
  const path = `/lexicon-next/${id}?step=forms`;
  const mounted = mount(api, path);
  const addGroup = await screen.findByLabelText("新增名词性成分变化组", {
    selector: "button"
  });
  expect(addGroup).toBeVisible();
  fireEvent.click(addGroup);
  const addForm = screen.getByLabelText("为第 2 组增加词形", {
    selector: "button"
  });
  expect(addForm).toBeVisible();
  fireEvent.click(addForm);
  fireEvent.click(await screen.findByRole("menuitem", { name: "原形" }));
  const editBase = screen.getAllByLabelText("编辑原形内容", {
    selector: "button"
  });
  expect(editBase).toHaveLength(2);
  expect(editBase[1]).toBeVisible();
  fireEvent.click(editBase[1]!);
  fireEvent.change(
    await screen.findByRole("textbox", { name: "词形英美通用拼写" }),
    { target: { value: "city center" } }
  );
  fireEvent.click(
    within(screen.getByRole("dialog", { name: /内容设置/ })).getByRole(
      "button",
      { name: "保存草稿" }
    )
  );
  await waitFor(() => expect(stored.revision).toBe(2));
  await waitFor(() => expect(textAction("保存草稿")).toBeDisabled());
  mounted.unmount();

  mount(api, path);
  expect(
    await screen.findByLabelText("为第 2 组增加词形", { selector: "button" })
  ).toBeVisible();
  expect(screen.getByRole("cell", { name: /city centre$/ })).toBeVisible();
  expect(screen.getByRole("cell", { name: /city center$/ })).toBeVisible();
  expect(api.get).toHaveBeenCalledTimes(2);
}, 15_000);

it("完整保存前清理其他词形中的历史失配富文本", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  const form_editor = applyFormsStructure(emptyFormEditor(), formsFixture());
  if (!("forms_format" in form_editor))
    throw new Error("Expected shared fixture");
  const content = form_editor.contents[0]!;
  if (content.regional_variants.mode !== "common")
    throw new Error("Expected common variant fixture");
  content.regional_variants.common.spelling_rich = {
    version: 2,
    text: "stale spelling",
    annotations: []
  };
  const pronunciation = content.regional_variants.common.pronunciations[0]!;
  pronunciation.dict_phonetic_rich = {
    version: 2,
    text: "stale phonetic",
    annotations: []
  };
  pronunciation.actual_pron_rich = {
    version: 2,
    text: pronunciation.actual_pron,
    annotations: [{ type: "liaison", start: 0, end: 999 }]
  };
  api.get.mockResolvedValue({
    ...entry,
    draft: { ...entry.draft, form_editor }
  });
  mount(api);
  await screen.findByLabelText("编辑原形内容", { selector: "button" });
  fireEvent.click(stepButton(/^词义与例句/));
  fireEvent.click(stepButton(/^预览/));
  fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
    target: { value: "centre later" }
  });
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));

  const saved = api.save.mock.calls[0]![1].draft;
  const savedContent = saved.form_editor!.contents[0]!;
  if (savedContent.regional_variants.mode !== "common")
    throw new Error("Expected common variant fixture");
  expect(savedContent.regional_variants.common.spelling_rich).toBeUndefined();
  const savedPronunciation =
    savedContent.regional_variants.common.pronunciations[0]!;
  expect(savedPronunciation.dict_phonetic_rich).toBeUndefined();
  expect(savedPronunciation.actual_pron_rich).toBeUndefined();
  expect(
    screen.getByText("已清理历史失配标注，正文和录音已保留。")
  ).toBeVisible();
});

it("词形底栏随步骤切换移除，切回词形仍保留编辑面板", async () => {
  const bounds = HTMLElement.prototype.getBoundingClientRect;
  const spy = vi
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("word-creation-shell")
        ? ({ left: 24, right: 824, bottom: 650, width: 800 } as DOMRect)
        : bounds.call(this);
    });
  try {
    const api = requests();
    api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
    api.get.mockResolvedValue({
      ...entry,
      draft: {
        ...entry.draft,
        form_editor: applyFormsStructure(emptyFormEditor(), formsFixture())
      }
    });
    mount(api);
    const editor = await screen.findByRole("button", { name: "编辑原形内容" });
    expect(
      button("下一步：词义与例句").closest(".v3-step-actions")
    ).not.toBeNull();
    for (const step of [/^词义与例句/, /^预览/]) {
      fireEvent.click(stepButton(step));
      expect(
        screen.queryByRole("button", { name: "下一步：词义与例句" })
      ).toBeNull();
      if (step.source.includes("词义")) {
        expect(
          button("下一步：预览").closest(".v3-step-actions")
        ).not.toBeNull();
        expect(document.querySelectorAll(".v3-step-actions")).toHaveLength(1);
      } else expect(document.querySelector(".v3-step-actions")).toBeNull();
    }
    fireEvent.click(stepButton(/^词形与发音/));
    expect(await screen.findByRole("button", { name: "编辑原形内容" })).toBe(
      editor
    );
    expect(button("下一步：词义与例句")).toBeVisible();
  } finally {
    spy.mockRestore();
  }
});

it("冲突后内容窗口未关闭时禁止重载远端，关闭后才能采纳服务器版本", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  const form_editor = applyFormsStructure(emptyFormEditor(), formsFixture());
  if (!("forms_format" in form_editor))
    throw new Error("Expected shared fixture");
  api.get.mockResolvedValue({
    ...entry,
    draft: { ...entry.draft, form_editor }
  });
  api.save.mockRejectedValue(new HttpError(409, "rejected"));
  mount(api);
  await screen.findByLabelText("编辑原形内容", { selector: "button" });
  const steps = within(
    screen.getByRole("navigation", { name: "词条编辑步骤" })
  );
  fireEvent.click(steps.getByRole("button", { name: /^词义与例句/ }));
  fireEvent.click(steps.getByRole("button", { name: /^预览/ }));
  fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
    target: { value: "local" }
  });
  fireEvent.click(textAction("保存完整草稿"));
  await screen.findByText(/服务器版本已更新/);
  fireEvent.click(steps.getByRole("button", { name: /词形与发音/ }));
  fireEvent.click(
    screen.getByLabelText("编辑原形内容", { selector: "button" })
  );
  fireEvent.click(await screen.findByRole("button", { name: "收起" }));
  expect(textAction("比较服务器版本")).toBeDisabled();
  fireEvent.click(
    screen.getByLabelText("关闭词形内容设置", { selector: "button" })
  );
  await waitFor(() => expect(textAction("比较服务器版本")).toBeEnabled());
  api.get.mockResolvedValue({
    ...entry,
    revision: 5,
    draft: {
      ...entry.draft,
      headword: "remote",
      form_editor: emptyFormEditor()
    }
  });
  fireEvent.click(textAction("比较服务器版本"));
  await screen.findByText("服务器 · 版本 5");
  fireEvent.click(textAction("放弃本地修改并重载"));
  fireEvent.click(await screen.findByRole("button", { name: "放弃并重载" }));
  await waitForEntryReady();
  expect(screen.getByRole("button", { name: "添加词性" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "编辑原形内容" })).toBeNull();
}, 15_000);

it("整词工作台采纳候选后保存重开，原有词形、出题设置与英文释义保持不变", async () => {
  vi.stubGlobal("crypto", webcrypto);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  const api = requests();
  api.capabilities.mockResolvedValue({
    ...caps,
    generation: true,
    form_editor: true,
    form_question_eligibility: true
  });
  const base = commonFormFixture({ spelling: "centre" });
  const plural = commonFormFixture({
    id: UUIDS.form_2,
    form_type: "plural",
    spelling: "centres"
  });
  const form_editor = applyFormsStructure(
    emptyFormEditor(),
    formsFixture({ forms: [base, plural] })
  );
  if (!isSharedForms(form_editor)) throw new Error("expected shared forms");
  const original: NextDraft = {
    ...entry.draft,
    form_editor,
    // The editor appends a setting when the corresponding switch is changed.
    form_question_eligibility: [
      { form_id: plural.id, eligible: false },
      { form_id: base.id, eligible: true }
    ],
    meanings: [
      {
        id: crypto.randomUUID(),
        part_of_speech: "noun",
        definitions: [
          {
            id: crypto.randomUUID(),
            locale: "en-GB",
            style: "definition",
            text: "the middle point"
          }
        ],
        equivalents: []
      }
    ]
  };
  api.get.mockResolvedValue({ ...entry, draft: structuredClone(original) });
  vi.spyOn(lexiconStudio, "chat").mockResolvedValue("用简体中文说明位置。");
  vi.spyOn(lexiconStudio.scale, "receipt").mockRejectedValue(
    new Error("no receipt")
  );
  api.generate.mockImplementation(
    async (_: string, input: NextAgentInput): Promise<NextAgentResult> => ({
      run_id: input.run_id,
      snapshot_id: input.snapshot_id,
      base_revision: input.base_revision,
      done: true,
      requires_human_review: true,
      steps: [{ section: "definitions", state: "completed", error: "" }],
      sources: [],
      proposals: {
        definitions: [
          {
            meaning: 0,
            english: "a replacement",
            explanation: "物体或区域的中心位置"
          }
        ],
        forms: [],
        meanings: [],
        groups: [],
        grammar: [],
        dialect: [],
        relations: [],
        equivalents: [],
        examples: [],
        translations: []
      }
    })
  );
  const mounted = mount(api);
  await waitForEntryReady();
  expect(screen.queryByRole("button", { name: /^AI 生成/ })).toBeNull();
  fireEvent.click(stepButton(/^词义与例句/));
  expect(screen.queryByRole("button", { name: /^AI 生成/ })).toBeNull();
  fireEvent.click(button("AI 工作台"));
  const input = await screen.findByRole("textbox", { name: "询问当前词条" });
  fireEvent.change(input, { target: { value: "怎样解释这个含义？" } });
  fireEvent.keyDown(input, { key: "Enter" });
  await screen.findByText("用简体中文说明位置。");
  expect(api.generate).not.toHaveBeenCalled();
  fireEvent.click(button("生成整个词条"));
  const accept = await screen.findByRole("button", { name: "采纳并写入草稿" });
  expect(api.generate.mock.calls[0]![1]).toMatchObject({
    sections: expect.arrayContaining([
      "definitions",
      "forms",
      "meanings",
      "equivalents"
    ]),
    studio_instructions: expect.stringContaining("用简体中文说明位置。")
  });
  expect(api.save).not.toHaveBeenCalled();
  expect(screen.queryByDisplayValue("物体或区域的中心位置")).toBeNull();
  fireEvent.click(accept);
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "关闭" })
  );
  await screen.findByDisplayValue("物体或区域的中心位置");
  fireEvent.click(textAction("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
  const saved: NextDraft = api.save.mock.calls[0]![1].draft;
  expect(saved.form_editor).toEqual(original.form_editor);
  expect(saved.form_question_eligibility).toEqual(
    original.form_question_eligibility
  );
  expect(saved.grammar_structures).toEqual(original.grammar_structures);
  expect(saved.meanings[0]!.definitions).toMatchObject([
    original.meanings[0]!.definitions[0]!,
    { locale: "zh-Hans", text: "物体或区域的中心位置" }
  ]);
  mounted.unmount();
  api.get.mockResolvedValue({
    ...entry,
    revision: 2,
    draft: structuredClone(saved)
  });
  mount(api);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  expect(await screen.findByDisplayValue("物体或区域的中心位置")).toBeVisible();
}, 15_000);

it("Step3 按 Step2 词性归类，切换词性与折叠不丢失多语言内容，完整保存保留其他词义", async () => {
  const api = requests();
  const nounId = crypto.randomUUID();
  const verbId = crypto.randomUUID();
  const definitionId = crypto.randomUUID();
  const formEditor = applyFormsStructure(emptyFormEditor(), formsFixture());
  if (!isSharedForms(formEditor)) throw new Error("expected shared forms");
  const original: NextDraft = {
    ...entry.draft,
    form_editor: formEditor,
    meanings: [
      {
        id: nounId,
        part_of_speech: "noun",
        definitions: [
          {
            id: definitionId,
            locale: "en-GB",
            text: "a centre",
            style: "definition"
          },
          {
            id: crypto.randomUUID(),
            locale: "en-US",
            text: "a center",
            style: "sentence"
          }
        ],
        equivalents: []
      },
      {
        id: verbId,
        part_of_speech: "verb",
        definitions: [],
        equivalents: [
          { id: crypto.randomUUID(), locale: "zh-Hant", text: "集中" }
        ]
      }
    ]
  };
  api.get.mockResolvedValue({ ...entry, draft: original });
  mount(api);
  await screen.findByTestId("lexicon-next-editor");
  fireEvent.click(stepButton(/^词义与例句/));
  expect(screen.getByRole("tab", { name: /名词/ })).toHaveAttribute(
    "aria-selected",
    "true"
  );
  fireEvent.change(screen.getByRole("textbox", { name: "英文释义 1" }), {
    target: { value: "the middle" }
  });
  fireEvent.click(button("收起英文释义"));
  expect(screen.queryByRole("textbox", { name: "英文释义 1" })).toBeNull();
  fireEvent.click(button("展开英文释义"));
  expect(screen.getByRole("textbox", { name: "英文释义 1" })).toHaveValue(
    "the middle"
  );
  fireEvent.click(screen.getByRole("tab", { name: /动词/ }));
  fireEvent.click(button("添加词义"));
  fireEvent.click(button("添加中文常见译词"));
  fireEvent.change(screen.getByRole("textbox", { name: "中文常见译词 1" }), {
    target: { value: "集中于" }
  });
  fireEvent.click(screen.getByRole("tab", { name: /名词/ }));
  expect(screen.getByRole("textbox", { name: "英文释义 1" })).toHaveValue(
    "the middle"
  );
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
  const result = api.save.mock.calls[0]![1].draft;
  expect(result.meanings[0]).toEqual({
    ...original.meanings[0],
    definitions: [
      { ...original.meanings[0]!.definitions[0], text: "the middle" },
      original.meanings[0]!.definitions[1]
    ]
  });
  expect(result.meanings[1]).toEqual(original.meanings[1]);
  expect(result.meanings[2]).toMatchObject({
    part_of_speech: "verb",
    equivalents: [{ locale: "zh-Hans", text: "集中于" }]
  });
  expect(result.form_editor).toEqual(original.form_editor);
});

it("Step3 释义跟随顶部语言选择，保留已有通用英语内容及完整多语言草稿", async () => {
  const api = requests();
  const definitions = [
    {
      id: crypto.randomUUID(),
      locale: "en",
      text: "the middle",
      style: "definition" as const
    },
    {
      id: crypto.randomUUID(),
      locale: "en-GB",
      text: "a centre",
      style: "definition" as const
    },
    {
      id: crypto.randomUUID(),
      locale: "en-US",
      text: "a center",
      style: "definition" as const
    }
  ];
  api.get.mockResolvedValue({
    ...entry,
    medium_locale: "zh-Hant",
    draft: {
      ...entry.draft,
      meanings: [
        {
          id: crypto.randomUUID(),
          part_of_speech: "noun",
          definitions,
          equivalents: []
        }
      ]
    }
  });
  mount(api, `/lexicon-next/${id}?medium_locale=zh-Hant`);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  expect(
    screen.queryByRole("checkbox", { name: "编辑通用英语内容" })
  ).toBeNull();
  expect(screen.queryByRole("textbox", { name: "词条" })).toBeNull();
  expect(screen.queryByRole("heading", { name: "语言变体" })).toBeNull();
  expect(screen.queryByRole("radiogroup", { name: "方言" })).toBeNull();
  expect(
    within(screen.getByRole("banner")).getByRole("combobox", {
      name: "目标语言"
    })
  ).toBeVisible();
  expect(
    within(screen.getByRole("banner")).getByRole("combobox", {
      name: "媒介语言"
    })
  ).toBeVisible();
  expect(screen.getByRole("textbox", { name: "英文释义 1" })).toHaveValue(
    "a centre"
  );
  await chooseLanguage("美式英语");
  fireEvent.change(screen.getByRole("textbox", { name: "英文释义 1" }), {
    target: { value: "the center" }
  });
  await chooseLanguage("英式英语");
  fireEvent.click(
    await screen.findByRole("button", { name: "保留草稿并切换" })
  );
  expect(screen.getByRole("textbox", { name: "英文释义 1" })).toHaveValue(
    "a centre"
  );
  await chooseLanguage("美式英语");
  fireEvent.click(
    await screen.findByRole("button", { name: "保留草稿并切换" })
  );
  await chooseLanguage("简体中文");
  fireEvent.click(await screen.findByRole("button", { name: "继续编辑" }));
  expect(
    screen.getByRole("combobox", { name: "媒介语言" }).closest(".ui-select")
  ).toHaveTextContent("繁体中文");
  expect(screen.getByRole("textbox", { name: "英文释义 1" })).toHaveValue(
    "the center"
  );
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
  expect(api.save.mock.calls[0]![1].draft.headword).toBe("centre");
  expect(api.save.mock.calls[0]![1].draft.meanings[0].definitions).toEqual([
    definitions[0],
    definitions[1],
    { ...definitions[2], text: "the center" }
  ]);
});

it("Step3 从标签添加基本词性、排序，Step2 和保存请求沿用同一份结构", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  const original: NextDraft = {
    ...entry.draft,
    form_editor: applyFormsStructure(
      emptyFormEditor(),
      formsFixture()
    ) as NonNullable<NextDraft["form_editor"]>,
    meanings: [
      {
        id: crypto.randomUUID(),
        part_of_speech: "noun",
        definitions: [],
        equivalents: [
          { id: crypto.randomUUID(), locale: "zh-Hant", text: "中心" }
        ]
      }
    ]
  };
  api.get.mockResolvedValue({ ...entry, draft: original });
  mount(api);
  await screen.findByLabelText("编辑原形内容", { selector: "button" });
  const steps = within(
    screen.getByRole("navigation", { name: "词条编辑步骤" })
  );
  fireEvent.click(steps.getByRole("button", { name: /^词义与例句/ }));
  const tabs = within(screen.getByRole("tablist"));
  expect(tabs.getByRole("button", { name: "拖动名词" })).toBeDisabled();
  expect(tabs.queryByRole("button", { name: "删除名词" })).toBeNull();
  const addPos = tabs.getByRole("combobox", { name: "添加基本词性" });
  await waitFor(() => expect(addPos).toBeEnabled());
  fireEvent.mouseDown(addPos);
  expect(
    screen.queryByText("名词", { selector: ".ui-select-item-option-content" })
  ).toBeNull();
  fireEvent.click(
    await screen.findByText("动词", {
      selector: ".ui-select-item-option-content"
    })
  );
  expect(tabs.getByRole("tab", { name: /动词/ })).toHaveAttribute(
    "aria-selected",
    "true"
  );
  const meanings = within(screen.getByRole("tabpanel"));
  fireEvent.click(meanings.getByRole("button", { name: "添加中文常见译词" }));
  fireEvent.change(meanings.getByRole("textbox", { name: "中文常见译词 1" }), {
    target: { value: "集中于" }
  });
  fireEvent.keyDown(tabs.getByRole("button", { name: "拖动动词" }), {
    key: "ArrowUp"
  });
  const visiblePosOrder = () =>
    screen
      .getAllByRole("tab")
      .map((tab) =>
        within(tab)
          .getByRole("button", { name: /^拖动/ })
          .getAttribute("aria-label")
      );
  expect(visiblePosOrder()).toEqual(["拖动动词", "拖动名词"]);
  fireEvent.click(steps.getByRole("button", { name: /^词形与发音/ }));
  expect(visiblePosOrder()).toEqual(["拖动动词", "拖动名词"]);
  expect(
    within(screen.getByRole("tablist")).getByRole("tab", { name: /动词/ })
  ).toHaveAttribute("aria-selected", "true");
  expect(
    screen.getByLabelText("编辑过去式内容", { selector: "button" })
  ).toBeVisible();
  fireEvent.click(
    within(screen.getByRole("tablist")).getByRole("tab", { name: /名词/ })
  );
  fireEvent.click(steps.getByRole("button", { name: /^词义与例句/ }));
  expect(
    within(screen.getByRole("tablist")).getByRole("tab", { name: /名词/ })
  ).toHaveAttribute("aria-selected", "true");
  fireEvent.click(
    within(screen.getByRole("tablist")).getByRole("tab", { name: /动词/ })
  );
  expect(meanings.getByRole("textbox", { name: "中文常见译词 1" })).toHaveValue(
    "集中于"
  );
  fireEvent.click(textAction("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
  const saved: NextDraft = api.save.mock.calls[0]![1].draft;
  expect(saved.form_editor!.pos.map((pos) => pos.pos)).toEqual([
    "verb",
    "noun"
  ]);
  expect(saved.meanings[0]).toEqual(original.meanings[0]);
  expect(saved.meanings[1]).toMatchObject({
    part_of_speech: "verb",
    equivalents: [{ locale: "zh-Hans", text: "集中于" }]
  });
}, 15_000);

it("Step3 保存后重新打开保留词性顺序和词义，只读时禁用标签操作", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  const forms = formsFixture();
  forms.pos.unshift(
    ...formsFixture({ pos: "verb", pos_id: crypto.randomUUID(), forms: [] }).pos
  );
  api.get.mockResolvedValue({
    ...entry,
    draft: {
      ...entry.draft,
      form_editor: applyFormsStructure(emptyFormEditor(), forms) as NonNullable<
        NextDraft["form_editor"]
      >,
      meanings: [
        {
          id: crypto.randomUUID(),
          part_of_speech: "verb",
          definitions: [],
          equivalents: [
            { id: crypto.randomUUID(), locale: "zh-Hans", text: "集中" }
          ]
        }
      ]
    }
  });
  const mounted = mount(api);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  fireEvent.change(screen.getByRole("textbox", { name: "中文常见译词 1" }), {
    target: { value: "集中于" }
  });
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
  const saved: NextDraft = api.save.mock.calls[0]![1].draft;
  await waitForEntryReady();
  mounted.unmount();
  api.get.mockResolvedValue({ ...entry, revision: 2, draft: saved });
  mount(api);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  const tabs = within(screen.getByRole("tablist"));
  expect(
    tabs
      .getAllByRole("tab")
      .map((tab) =>
        within(tab)
          .getByRole("button", { name: /^拖动/ })
          .getAttribute("aria-label")
      )
  ).toEqual(["拖动动词", "拖动名词"]);
  expect(screen.getByRole("textbox", { name: "中文常见译词 1" })).toHaveValue(
    "集中于"
  );
  act(() =>
    useAuthStore.setState({
      profile: { ...useAuthStore.getState().profile!, permissions: [] }
    })
  );
  expect(tabs.getByRole("button", { name: "拖动动词" })).toBeDisabled();
  expect(tabs.getByRole("button", { name: "删除动词" })).toBeDisabled();
  expect(
    tabs
      .getAllByRole("combobox", { name: "添加基本词性" })
      .every((select) => select.hasAttribute("disabled"))
  ).toBe(true);
});

it("词性配置失效后，Step3 新增词性使用最新词形模板", async () => {
  const source = vi.spyOn(partOfSpeechDataSource, "catalog");
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  const mounted = mount(api);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  const addPos = await screen.findByRole("button", { name: "添加词性" });
  await waitFor(() => expect(addPos).toBeEnabled());
  source.mockResolvedValue({
    ...partOfSpeechCatalogFixture,
    catalog_version: 2,
    items: partOfSpeechCatalogFixture.items.map((item) =>
      item.code === "verb"
        ? { ...item, default_form_types: ["past_tense"] }
        : item
    )
  });
  await act(() =>
    mounted.client.invalidateQueries({ queryKey: partOfSpeechKeys.all })
  );
  fireEvent.click(addPos);
  fireEvent.click(await screen.findByRole("menuitem", { name: "动词" }));
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
  const saved: NextDraft = api.save.mock.calls[0]![1].draft;
  expect(
    saved.form_editor!.pos[0]!.forms.map((form) => form.form_type)
  ).toEqual(["base", "past_tense"]);
});

it.each(["词形与发音", "词义与例句"])(
  "在%s标签删除词性，取消保留数据，确认后只移除对应的词形和全部语言词义",
  async (step) => {
    const api = requests();
    api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
    const forms = formsFixture();
    forms.pos.push(
      ...formsFixture({ pos: "verb", pos_id: crypto.randomUUID(), forms: [] })
        .pos
    );
    const original: NextDraft = {
      ...entry.draft,
      form_editor: applyFormsStructure(emptyFormEditor(), forms) as NonNullable<
        NextDraft["form_editor"]
      >,
      meanings: [
        {
          id: crypto.randomUUID(),
          part_of_speech: "noun",
          definitions: [
            {
              id: crypto.randomUUID(),
              locale: "en-US",
              text: "a center",
              style: "definition"
            }
          ],
          equivalents: [
            { id: crypto.randomUUID(), locale: "zh-Hant", text: "中心" }
          ]
        },
        {
          id: crypto.randomUUID(),
          part_of_speech: "verb",
          definitions: [],
          equivalents: [
            { id: crypto.randomUUID(), locale: "zh-Hans", text: "集中于" }
          ]
        }
      ]
    };
    api.get.mockResolvedValue({ ...entry, draft: original });
    mount(api);
    await screen.findByRole("button", { name: "编辑原形内容" });
    fireEvent.click(stepButton(new RegExp(`^${step}`)));
    fireEvent.click(screen.getByRole("button", { name: "删除名词" }));
    let dialog = within(await screen.findByRole("dialog"));
    expect(dialog.getByText(/会移除此词性下的词形.*所有语言/)).toBeVisible();
    fireEvent.click(dialog.getByRole("button", { name: "取消" }));
    expect(screen.getByRole("tab", { name: /名词/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "删除名词" }));
    dialog = within(await screen.findByRole("dialog"));
    fireEvent.click(dialog.getByRole("button", { name: "删除" }));
    expect(screen.queryByRole("tab", { name: /名词/ })).toBeNull();
    expect(screen.queryByRole("button", { name: "删除动词" })).toBeNull();
    expect(screen.getByRole("button", { name: "拖动动词" })).toBeDisabled();
    fireEvent.click(stepButton(/^词义与例句/));
    expect(screen.getByRole("textbox", { name: "中文常见译词 1" })).toHaveValue(
      "集中于"
    );
    fireEvent.click(button("保存完整草稿"));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    const saved: NextDraft = api.save.mock.calls[0]![1].draft;
    expect(saved.form_editor!.pos).toEqual([original.form_editor!.pos[1]]);
    expect(saved.form_editor!.contents).toEqual([]);
    expect(saved.meanings).toEqual([original.meanings[1]]);
  }
);

it("Step3 复用语义区间的名称、排序与归属，删除区间解除隐藏词性的归属并完整保存", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, meaning_groups: true });
  const group = {
    id: crypto.randomUUID(),
    name_zh: "位置",
    name_en: "position"
  };
  const original: NextDraft = {
    ...entry.draft,
    meaning_groups: [group],
    meanings: [
      {
        id: crypto.randomUUID(),
        part_of_speech: "noun",
        meaning_group_id: group.id,
        definitions: [],
        equivalents: []
      },
      {
        id: crypto.randomUUID(),
        part_of_speech: "verb",
        meaning_group_id: group.id,
        definitions: [
          {
            id: crypto.randomUUID(),
            locale: "en-US",
            text: "to center",
            style: "definition"
          }
        ],
        equivalents: []
      }
    ]
  };
  api.get.mockResolvedValue({ ...entry, draft: original });
  mount(api);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  fireEvent.click(button("语义区间"));
  expect(button("删除语义区间 1")).toBeDisabled();
  fireEvent.click(button("添加语义区间"));
  fireEvent.change(screen.getByRole("textbox", { name: "语义区间 2 中文" }), {
    target: { value: "机构" }
  });
  fireEvent.change(screen.getByRole("textbox", { name: "语义区间 2 英文" }), {
    target: { value: "institution" }
  });
  fireEvent.keyDown(screen.getByLabelText("拖动语义区间 2"), {
    key: "ArrowUp"
  });
  expect(screen.getByRole("textbox", { name: "语义区间 1 中文" })).toHaveValue(
    "机构"
  );
  fireEvent.click(button("完成"));
  fireEvent.mouseDown(
    screen.getByRole("combobox", { name: "词义 1 所属语义区间" })
  );
  fireEvent.click(
    screen
      .getAllByText("机构")
      .find((node) => node.classList.contains("ui-select-item-option-content"))!
  );
  expect(
    screen
      .getByRole("combobox", { name: "词义 1 所属语义区间" })
      .closest(".ui-select")
  ).toHaveTextContent("机构");
  fireEvent.click(button("语义区间"));
  fireEvent.click(button("删除语义区间 2"));
  fireEvent.click(button("完成"));
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
  const saved = api.save.mock.calls[0]![1].draft;
  expect(saved.meaning_groups).toEqual([
    { id: expect.any(String), name_zh: "机构", name_en: "institution" }
  ]);
  expect(saved.meaning_groups![0]!.id).not.toBe(group.id);
  expect(saved.meanings[0]!.meaning_group_id).toBe(
    saved.meaning_groups![0]!.id
  );
  const ungrouped = { ...original.meanings[1]! };
  delete ungrouped.meaning_group_id;
  expect(saved.meanings[1]).toEqual(ungrouped);
  await waitForEntryReady();
});

it("语义区间在只读词条中不能新增、修改、删除或排序", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, meaning_groups: true });
  api.get.mockResolvedValue({
    ...entry,
    owner_id: "other",
    draft: {
      ...entry.draft,
      meaning_groups: [
        { id: crypto.randomUUID(), name_zh: "位置", name_en: "position" },
        { id: crypto.randomUUID(), name_zh: "机构", name_en: "institution" }
      ]
    }
  });
  mount(api);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  fireEvent.click(button("语义区间"));
  expect(
    screen.getByRole("textbox", { name: "语义区间 1 中文" })
  ).toBeDisabled();
  expect(button("添加语义区间")).toBeDisabled();
  expect(button("删除语义区间 1")).toBeDisabled();
  expect(button("拖动语义区间 1")).toBeDisabled();
  fireEvent.keyDown(screen.getByLabelText("拖动语义区间 1"), {
    key: "ArrowDown"
  });
  expect(screen.getByRole("textbox", { name: "语义区间 1 中文" })).toHaveValue(
    "位置"
  );
  expect(api.save).not.toHaveBeenCalled();
});

it("语法结构排序后新增释义默认选首项，保存回读保留全部引用", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, grammar_structures: true });
  const grammar = (id: string, pos: string, text: string) => ({
    id,
    part_of_speech: pos,
    variants: ["en-GB", "en-US"].map((locale) => ({
      id: crypto.randomUUID(),
      locale,
      content: { version: 2 as const, text, annotations: [] }
    }))
  });
  const first = { ...grammar("first", "noun", "a job"), sub_pos: "N-COUNT" };
  const second = {
    ...grammar("second", "noun", "a position"),
    sub_pos: "N-COUNT"
  };
  const other = grammar("other", "verb", "to work");
  const draft: NextDraft = {
    ...entry.draft,
    grammar_structures: [first, other, second],
    meanings: [
      {
        id: "meaning",
        part_of_speech: "noun",
        sub_pos: "N-COUNT",
        definitions: [
          {
            id: "definition",
            locale: "en-GB",
            style: "definition",
            text: "paid work",
            grammar_structure_id: first.id
          }
        ],
        equivalents: []
      }
    ]
  };
  const url = `/lexicon-next/${id}?target_locale=en-GB&medium_locale=zh-Hans`;
  api.get.mockResolvedValue({ ...entry, draft });
  const mounted = mount(api, url);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  fireEvent.click(button("语法结构"));
  const handle = await screen.findByRole("button", { name: "拖动语法结构 2" });
  await waitFor(() => expect(handle).toBeEnabled());
  fireEvent.keyDown(handle, { key: "ArrowUp" });
  const firstEditor = () => button("编辑语法结构 1 英式英语内容");
  expect(firstEditor()).toHaveTextContent("a position");
  fireEvent.click(button("完成"));
  await edit("中文释义", "工作");
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
  const saved: NextDraft = api.save.mock.calls[0]![1].draft;
  expect(saved.grammar_structures).toEqual([second, other, first]);
  expect(saved.meanings[0]?.definitions).toMatchObject([
    draft.meanings[0]!.definitions[0]!,
    { locale: "zh-Hans", text: "工作", grammar_structure_id: second.id }
  ]);

  await waitForEntryReady();
  mounted.unmount();
  api.get.mockResolvedValue({ ...entry, revision: 2, draft: saved });
  mount(api, url);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  fireEvent.click(button("语法结构"));
  expect(firstEditor()).toHaveTextContent("a position");
  expect(
    screen
      .getByRole("combobox", { name: "中文释义 1 语法结构" })
      .closest(".ui-select")
  ).toHaveTextContent("a position");
});

it("目录缓存更新后，停留在预览页也立即去除失效结构且不改草稿", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, grammar_structures: true });
  const draft: NextDraft = {
    schema_version: 1,
    headword: "job",
    forms: [],
    grammar_structures: [
      {
        id: "g",
        part_of_speech: "noun",
        sub_pos: "N-COUNT",
        variants: ["en-GB", "en-US"].map((locale) => ({
          id: locale,
          locale,
          content: { version: 2, text: "a job", annotations: [] }
        }))
      }
    ],
    meanings: [
      {
        id: "s",
        part_of_speech: "noun",
        sub_pos: "N-COUNT",
        definitions: [
          {
            id: "d",
            locale: "en-GB",
            style: "definition",
            text: "paid work",
            grammar_structure_id: "g"
          }
        ],
        equivalents: []
      }
    ]
  };
  const original = structuredClone(draft);
  api.get.mockResolvedValue({ ...entry, draft });
  const mounted = mount(
    api,
    `/lexicon-next/${id}?target_locale=en-GB&medium_locale=zh-Hans`
  );
  await waitForEntryReady();
  await waitFor(() =>
    expect(
      mounted.client.getQueryData(partOfSpeechKeys.catalog())
    ).toBeDefined()
  );
  fireEvent.click(stepButton(/^预览/));
  const pane = screen.getByRole("region", { name: "草稿预览" });
  expect(within(pane).getByLabelText("语法结构")).toHaveTextContent("a job");
  const changed = structuredClone(partOfSpeechCatalogFixture);
  changed.items.find((item) => item.code === "noun")!.sub_parts = changed.items
    .find((item) => item.code === "noun")!
    .sub_parts.filter((item) => item.code !== "N-COUNT");
  await act(async () => {
    mounted.client.setQueryData(partOfSpeechKeys.catalog(), changed);
  });
  await waitFor(() =>
    expect(within(pane).queryByLabelText("语法结构")).toBeNull()
  );
  expect(within(pane).getByText("语法结构尚未完整配置")).toBeVisible();
  expect(api.save).not.toHaveBeenCalled();
  await expect(api.get.mock.results[0]!.value).resolves.toMatchObject({
    draft: original
  });
});

it("词义总体数据复用 V1 控件并随完整草稿保存，切换英美不复制词义", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({
    ...caps,
    meaning_metadata: true,
    meaning_groups: true,
    grammar_structures: true
  });
  const meaning = {
    id: "meaning-metadata",
    part_of_speech: null,
    sub_pos: "N-COUNT",
    level: "A1",
    frequency: "0",
    depends_on_context: false,
    definitions: [],
    equivalents: []
  };
  api.get.mockResolvedValue({
    ...entry,
    draft: { ...entry.draft, meanings: [meaning] }
  });
  mount(api);
  await waitForEntryReady();
  fireEvent.click(stepButton(/词义与例句/));
  fireEvent.mouseDown(
    await screen.findByRole("combobox", { name: "词义 1 词性" })
  );
  fireEvent.click(
    await screen.findByText("名词", {
      selector: ".ui-select-item-option-content"
    })
  );
  const level = await screen.findByRole("combobox", { name: "词义 1 等级" });
  fireEvent.mouseDown(level);
  fireEvent.click(
    await screen.findByText("B2", {
      selector: ".ui-select-item-option-content"
    })
  );
  fireEvent.click(button("更多属性"));
  const properties = screen.getByRole("group", { name: "更多属性" });
  expect(properties).not.toContainElement(level);
  expect(screen.getByRole("combobox", { name: "词义 1 等级" })).toBe(level);
  fireEvent.change(
    within(properties).getByRole("spinbutton", { name: "词义 1 频率" }),
    {
      target: { value: "95.5" }
    }
  );
  fireEvent.click(
    within(properties).getByRole("switch", { name: "词义 1 是否依赖语境" })
  );
  fireEvent.click(button("收起属性"));
  expect(screen.queryByRole("spinbutton", { name: "词义 1 频率" })).toBeNull();
  fireEvent.click(button("更多属性"));
  expect(
    screen.getByRole("switch", { name: "词义 1 是否依赖语境" })
  ).toBeChecked();
  await chooseLanguage("美式英语");
  expect(screen.getByRole("spinbutton", { name: "词义 1 频率" })).toHaveValue(
    "95.50"
  );
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalled());
  expect(api.save.mock.calls[0]![1]).toMatchObject({
    expected_revision: 1,
    draft: {
      meanings: [
        {
          ...meaning,
          part_of_speech: "noun",
          level: "B2",
          frequency: "95.5",
          depends_on_context: true
        }
      ]
    }
  });
  await waitForEntryReady();
  expect(screen.getByRole("button", { name: "删除词义 1" })).toBeDisabled();
  fireEvent.click(button("添加词义"));
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
  expect(api.save.mock.calls[1]![1].draft.meanings).toHaveLength(2);
  expect(api.save.mock.calls[1]![1].draft.meanings[1]).toMatchObject({
    level: "A1",
    frequency: "0",
    depends_on_context: false
  });
});

it.each([false, true])(
  "译词新能力为 %s 时按协商结果校验旧草稿的重复译词",
  async (available) => {
    const api = requests();
    api.capabilities.mockResolvedValue({
      ...caps,
      equivalent_metadata: available
    });
    const equivalents = [
      { id: "legacy-one", locale: "zh-Hans", text: "ＪＯＢ" },
      { id: "legacy-two", locale: "zh-Hans", text: "job" }
    ];
    api.get.mockResolvedValue({
      ...entry,
      draft: {
        ...entry.draft,
        meanings: [
          {
            id: "meaning",
            part_of_speech: "noun",
            definitions: [],
            equivalents
          }
        ]
      }
    });
    mount(api);
    await screen.findByTestId("lexicon-next-editor");
    fireEvent.click(stepButton(/^预览/));
    fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
      target: { value: "center" }
    });
    fireEvent.click(button("保存完整草稿"));
    if (available) {
      await waitFor(() =>
        expect(
          screen
            .getAllByRole("alert")
            .some(
              (alert) =>
                alert.textContent === "当前词义与媒介语言内已有该译词。"
            )
        ).toBe(true)
      );
      expect(api.save).not.toHaveBeenCalled();
    } else {
      await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
      expect(api.save.mock.calls[0]![1].draft.meanings[0].equivalents).toEqual(
        equivalents
      );
      expect(api.save.mock.calls[0]![1].draft.headword).toBe("center");
    }
  }
);

it("确认释义能力后开放双语表格，完整稿保存保留其他语言、音频及并发版本", async () => {
  const api = requests();
  let ready!: (value: NextCapabilities) => void;
  api.capabilities.mockImplementation(
    () =>
      new Promise((resolve) => {
        ready = resolve;
      })
  );
  const original: NextDraft = {
    ...entry.draft,
    forms: [{ id: "form", locale: "en-US", text: "center" }],
    grammar_structures: [],
    meanings: [
      {
        id: "meaning",
        part_of_speech: "noun",
        level: "B2",
        definitions: [
          {
            id: "def-en",
            locale: "en-GB",
            text: "a centre",
            style: "definition",
            level: "A1",
            grammar_unbound: true,
            content: {
              version: 2,
              text: "a centre",
              annotations: [
                { type: "emphasis", start: 2, end: 8, level: "core" }
              ]
            },
            voice_profile: {
              voices: [
                {
                  voice_id: "sonia",
                  locale: "en-GB",
                  enabled: true,
                  rate_percent: 0,
                  audio_asset_id: "existing-generated"
                }
              ]
            }
          },
          {
            id: "def-zh",
            locale: "zh-Hans",
            text: "中心",
            style: "definition"
          },
          { id: "def-us", locale: "en-US", text: "a center", style: "sentence" }
        ],
        equivalents: [{ id: "equivalent", locale: "zh-Hans", text: "中心" }]
      },
      { id: "other", part_of_speech: "verb", definitions: [], equivalents: [] }
    ]
  };
  api.get.mockResolvedValue({ ...entry, revision: 7, draft: original });
  mount(api);
  expect(screen.queryByRole("table", { name: "英文释义" })).toBeNull();
  expect(api.get).not.toHaveBeenCalled();
  await act(async () =>
    ready({ ...caps, definition_details: true, meaning_metadata: true })
  );
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  expect(screen.getByRole("table", { name: "英文释义" })).toBeVisible();
  expect(screen.getByRole("button", { name: "编辑英文释义 1" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "编辑中文释义 1" })).toBeNull();
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "词义 1 等级" }));
  fireEvent.click(
    await screen.findByText("B1", {
      selector: ".ui-select-item-option-content"
    })
  );
  const field = screen.getByRole("combobox", { name: "英文释义 1 等级" });
  fireEvent.click(field);
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "C1" }));
  fireEvent.change(screen.getByRole("textbox", { name: "中文释义 1" }), {
    target: { value: "中央位置" }
  });
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
  expect(api.save).toHaveBeenCalledWith(id, {
    expected_revision: 7,
    draft: {
      ...original,
      meanings: [
        {
          ...original.meanings[0],
          level: "B1",
          definitions: [
            {
              ...original.meanings[0]!.definitions[0],
              locale: "en",
              level: "C1"
            },
            { ...original.meanings[0]!.definitions[1], text: "中央位置" },
            { ...original.meanings[0]!.definitions[2], locale: "en" }
          ]
        },
        original.meanings[1]
      ]
    }
  });
});

it("通用词义使用当前方言设置，切换英美并保存共用释义只提交同一个 ID", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, definition_details: true });
  const definition = {
    id: "one",
    locale: "en-GB",
    text: "the middle",
    style: "definition"
  };
  api.get.mockResolvedValue({
    ...entry,
    dialect_meanings: [],
    draft: {
      ...entry.draft,
      meanings: [
        {
          id: "s1",
          part_of_speech: "noun",
          definitions: [definition],
          equivalents: []
        }
      ]
    }
  });
  mount(api);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  expect(screen.queryByRole("radio", { name: "英式专用" })).toBeNull();
  const more = screen.getByRole("button", { name: "更多属性" });
  expect(more).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(more);
  const properties = screen.getByRole("group", { name: "更多属性" });
  expect(more).toHaveAttribute("aria-controls", properties.id);
  fireEvent.click(within(properties).getByRole("radio", { name: "英式专用" }));
  fireEvent.click(screen.getByRole("button", { name: "收起属性" }));
  expect(screen.queryByRole("radio", { name: "英式专用" })).toBeNull();
  expect(
    within(screen.getByRole("region", { name: "词义 1" })).getByText(
      /英式专用.*待配对/
    )
  ).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "更多属性" }));
  expect(screen.getByRole("radio", { name: "英式专用" })).toBeChecked();
  expect(screen.queryByRole("button", { name: "设为英美共用" })).toBeNull();
  fireEvent.click(screen.getByRole("radio", { name: "英美通用" }));
  await chooseLanguage("美式英语");
  fireEvent.click(screen.getByRole("combobox", { name: "英文释义 1 等级" }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "C1" }));
  expect(screen.getByRole("table", { name: "英文释义" })).toHaveTextContent(
    "the middle"
  );
  await chooseLanguage("英式英语");
  fireEvent.click(
    await screen.findByRole("button", { name: "保留草稿并切换" })
  );
  expect(screen.getByRole("table", { name: "英文释义" })).toHaveTextContent(
    "the middle"
  );
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
  expect(api.save.mock.calls[0]![1].draft.meanings[0].definitions).toEqual([
    { ...definition, locale: "en", level: "C1" }
  ]);
});

function checkTextHistory(
  dialog: HTMLElement,
  editor: HTMLElement,
  change: string
) {
  const tools = within(
    within(dialog).getByRole("group", { name: "正文编辑工具" })
  );
  const undo = tools.getByRole("button", { name: "上一步" });
  const redo = tools.getByRole("button", { name: "下一步" });
  const before = (editor as HTMLTextAreaElement).value;
  expect(undo).toBeDisabled();
  fireEvent.change(editor, { target: { value: change } });
  expect(undo).toBeEnabled();
  fireEvent.click(undo);
  expect(editor).toHaveValue(before);
  expect(redo).toBeEnabled();
  fireEvent.click(redo);
  expect(editor).toHaveValue(change);
}

it("释义弹窗未应用时锁住语言切换和保存，取消不写宿主正文", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, definition_details: true });
  const definition = {
    id: "def",
    locale: "en-GB",
    text: "centre",
    style: "definition" as const
  };
  api.get.mockResolvedValue({
    ...entry,
    draft: {
      ...entry.draft,
      meanings: [
        {
          id: "meaning",
          part_of_speech: "noun",
          definitions: [definition],
          equivalents: []
        }
      ]
    }
  });
  mount(api);
  await screen.findByTestId("lexicon-next-editor");
  fireEvent.click(stepButton(/^预览/));
  fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
    target: { value: "center" }
  });
  fireEvent.click(stepButton(/^词义与例句/));
  await waitFor(() => expect(button("编辑英文释义 1")).toBeEnabled());
  fireEvent.click(button("编辑英文释义 1"));
  const dialog = await screen.findByRole("dialog");
  const editor = await within(dialog).findByRole(
    "textbox",
    { name: "英文释义 1" },
    { timeout: 10_000 }
  );
  checkTextHistory(dialog, editor, "unapplied body");
  expect(button("保存完整草稿")).toBeDisabled();
  expect(screen.getByRole("combobox", { name: "目标语言" })).toBeDisabled();
  fireEvent.click(button("保存完整草稿"));
  expect(api.save).not.toHaveBeenCalled();
  fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
  await waitFor(() => expect(button("保存完整草稿")).toBeEnabled());
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
  expect(api.save.mock.calls[0]![1].draft.meanings[0].definitions).toEqual([
    definition
  ]);
});

it("已归档词条的新版释义表格保持只读", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, definition_details: true });
  api.workspaceEntry.mockResolvedValue(listRow({ status: "archived" }));
  api.get.mockResolvedValue({
    ...entry,
    draft: {
      ...entry.draft,
      meanings: [
        {
          id: "meaning",
          part_of_speech: "noun",
          definitions: [
            {
              id: "en1",
              locale: "en-GB",
              text: "centre",
              style: "definition",
              level: "A1"
            },
            {
              id: "en2",
              locale: "en-GB",
              text: "middle",
              style: "definition",
              level: "B2"
            },
            { id: "zh", locale: "zh-Hans", text: "中心", style: "definition" }
          ],
          equivalents: []
        }
      ]
    }
  });
  mount(api);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  expect(
    screen.getByText("已归档", { selector: ".forms-heading .ui-tag" })
  ).toBeVisible();
  expect(button("编辑英文释义 1")).toBeDisabled();
  expect(button("添加英文释义")).toBeDisabled();
  expect(
    screen.getByRole("combobox", { name: "英文释义 1 等级" })
  ).toBeDisabled();
  expect(screen.getByRole("textbox", { name: "中文释义 1" })).toBeDisabled();
  fireEvent.keyDown(button("拖动英文释义 1"), { key: "ArrowDown" });
  expect(api.save).not.toHaveBeenCalled();
});

it("Step3下一步和当前草稿预览都读取当前目标语言例句", async () => {
  useAuthStore.setState({
    profile: {
      ...useAuthStore.getState().profile!,
      permissions: ["words.access", "words.edit", "sentences.access"]
    }
  });
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, sentences: true });
  api.get.mockResolvedValue({
    ...entry,
    draft: {
      ...entry.draft,
      meanings: [
        {
          id: "meaning",
          part_of_speech: "noun",
          definitions: [],
          equivalents: [],
          sentence_ids: ["example"]
        }
      ]
    }
  });
  const source: NextSentence = {
    id: "example",
    target_language: "en",
    owner_id: "editor",
    revision: 1,
    reference_count: 1,
    updated_at: entry.updated_at,
    draft: {
      schema_version: 1,
      variants: [
        {
          id: "example-uk",
          locale: "en-GB",
          level: "A2",
          content: { version: 2, text: "Scoped example", annotations: [] },
          translations: []
        },
        {
          id: "example-us",
          locale: "en-US",
          level: "A2",
          content: {
            version: 2,
            text: "Other target example",
            annotations: []
          },
          translations: []
        }
      ]
    }
  };
  const pendingExample = deferred<NextSentence>();
  api.sentence
    .mockReturnValueOnce(pendingExample.promise)
    .mockResolvedValue(source);
  mount(api, `/lexicon-next/${id}?target_locale=en-GB&medium_locale=zh-Hans`);
  await screen.findByTestId("lexicon-next-editor");
  fireEvent.click(button("展开词条概览"));
  const overviewDialog = within(
    screen.getByRole("dialog", { name: "词条概览" })
  );
  expect(overviewDialog.getByText("正在读取例句")).toBeVisible();
  pendingExample.resolve(source);
  expect(await overviewDialog.findByText("3/7")).toBeVisible();
  fireEvent.click(button("展开多维例句"));
  const overview = within(screen.getByRole("region", { name: "多维例句摘要" }));
  expect(await overview.findByText("Scoped example")).toBeVisible();
  expect(overview.getByText("1 项")).toBeVisible();
  expect(api.sentence).toHaveBeenCalledOnce();
  fireEvent.click(
    within(screen.getByRole("dialog", { name: "词条概览" })).getByRole(
      "button",
      { name: "收起词条概览" }
    )
  );
  fireEvent.click(button(/词义与例句/));
  fireEvent.click(button("下一步：预览"));
  await waitFor(() =>
    expect(
      screen
        .getAllByText("Scoped example")
        .filter((node) => !isInaccessible(node))
    ).toHaveLength(1)
  );
  expect(screen.queryByText("Other target example")).toBeNull();
  expect(
    screen.queryByRole("button", { name: "当前草稿预览（含未保存修改）" })
  ).toBeNull();
  fireEvent.click(stepButton(/^词义与例句/));
  fireEvent.click(button("当前草稿预览（含未保存修改）"));
  expect(
    within(screen.getByRole("region", { name: "草稿预览" })).getByText(
      "Scoped example"
    )
  ).toBeVisible();
  expect(api.sentence).toHaveBeenCalledWith("example");
  expect(api.view).not.toHaveBeenCalled();
  expect(api.save).not.toHaveBeenCalled();
});

it("Step 2 未指定词性时保留已有词形但禁止录入，选定词性后开放", async () => {
  const api = requests();
  const legacyForms = [
    { id: "old-form", locale: "en-GB", text: "existing spelling" }
  ];
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  api.get.mockResolvedValue({
    ...entry,
    draft: {
      ...entry.draft,
      forms: legacyForms,
      form_editor: emptyFormEditor()
    }
  });
  mount(api);
  const addPos = await screen.findByRole("button", { name: "添加词性" });
  fireEvent.click(button("已有词形"));
  expect(screen.getByRole("textbox", { name: "英式英语词形 1" })).toHaveValue(
    "existing spelling"
  );
  expect(
    screen.getByRole("textbox", { name: "英式英语词形 1" })
  ).toBeDisabled();
  for (const name of [
    "添加通用英语词形",
    "添加英式英语词形",
    "添加美式英语词形"
  ]) {
    expect(button(name)).toBeDisabled();
  }
  expect(
    screen.queryByLabelText("编辑原形内容", { selector: "button" })
  ).toBeNull();
  await waitFor(() => expect(addPos).toBeEnabled());
  fireEvent.click(addPos);
  fireEvent.click(await screen.findByRole("menuitem", { name: "名词" }));
  expect(
    await screen.findByLabelText("编辑原形内容", { selector: "button" })
  ).toBeEnabled();
  expect(screen.getByRole("textbox", { name: "英式英语词形 1" })).toBeEnabled();
  for (const name of [
    "添加通用英语词形",
    "添加英式英语词形",
    "添加美式英语词形"
  ]) {
    expect(button(name)).toBeEnabled();
  }
  fireEvent.click(button("保存草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
  expect(api.save.mock.calls[0]![1].draft.forms).toEqual(legacyForms);
});

it("Step2 新增词性和双向切换时，Step3 选中同一词性", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  api.get.mockResolvedValue({
    ...entry,
    draft: {
      ...entry.draft,
      form_editor: applyFormsStructure(emptyFormEditor(), formsFixture())
    }
  });
  mount(api);
  await screen.findByLabelText("编辑原形内容", { selector: "button" });
  const posPicker = within(screen.getByRole("tablist")).getByRole("combobox", {
    name: "添加基本词性"
  });
  await waitFor(() => expect(posPicker).toBeEnabled());
  fireEvent.mouseDown(posPicker);
  fireEvent.click(
    await screen.findByText("动词", {
      selector: ".ui-select-item-option-content"
    })
  );
  const selectedTab = (name: RegExp) =>
    within(screen.getByRole("tablist")).getByRole("tab", { name });
  expect(selectedTab(/动词/)).toHaveAttribute("aria-selected", "true");
  fireEvent.click(button("下一步：词义与例句"));
  expect(selectedTab(/动词/)).toHaveAttribute("aria-selected", "true");
  fireEvent.click(selectedTab(/名词/));
  fireEvent.click(button("上一步"));
  expect(selectedTab(/名词/)).toHaveAttribute("aria-selected", "true");
  fireEvent.click(selectedTab(/动词/));
  fireEvent.click(stepButton(/^词义与例句/));
  expect(selectedTab(/动词/)).toHaveAttribute("aria-selected", "true");
  expect(api.save).not.toHaveBeenCalled();
});

it("可展开词条列表中的完整常见词义，操作入口仍可用", async () => {
  const matchMedia = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...matchMedia(query),
    matches: true
  }));
  grantListPermissions();
  const api = requests();
  const gloss = "位于事物中间的部分，也可以是聚集人、活动或资源的主要地点。";
  api.workspaceList.mockResolvedValue({
    items: [listRow({ gloss })],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
  });
  mount(api, "/lexicon-next?headword=centre");
  expect(await screen.findByText("符合筛选 1 条")).toBeVisible();
  fireEvent.click(
    await screen.findByRole("button", { name: "展开「centre」的完整词义" })
  );
  const details = await screen.findByRole("region", { name: "完整词义" });
  expect(details).toHaveTextContent(gloss);
  expect(
    screen.getByRole("button", { name: "更多操作：centre" })
  ).toBeEnabled();
  expect(api.command).not.toHaveBeenCalled();
});

function unifiedSentenceRequests(
  dialectPairs = false,
  locale: "zh-Hans" | "en-US" | "zh-Hant" = "zh-Hans",
  sentenceAssociations = false,
  tags: string[] = []
) {
  vi.spyOn(
    voiceEditorSource.adminVoicePreviewAdapter,
    "listVoices"
  ).mockResolvedValue([
    {
      id: "sonia",
      label: "Sonia",
      locale: "en-GB",
      gender: "female",
      styles: [],
      supportsRate: true,
      supportsPitch: true,
      isDefault: true
    },
    {
      id: "guy",
      label: "Guy",
      locale: "en-US",
      gender: "male",
      styles: [],
      supportsRate: true,
      supportsPitch: true,
      isDefault: true
    }
  ]);
  vi.spyOn(
    voiceEditorSource,
    "loadAdminVoiceRecommendations"
  ).mockResolvedValue([
    {
      id: "uk-default",
      name: "Sonia",
      locale: "en-GB",
      groupId: "global",
      groupName: "全局常用",
      setting: { voice_id: "sonia", enabled: true, rate_percent: 0 }
    },
    {
      id: "us-default",
      name: "Guy",
      locale: "en-US",
      groupId: "global",
      groupName: "全局常用",
      setting: { voice_id: "guy", enabled: true, rate_percent: 0 }
    }
  ]);
  vi.spyOn(
    voiceEditorSource.adminVoicePreviewAdapter,
    "resolveVoices"
  ).mockImplementation(async ({ accent }) => ({
    voices: [
      {
        voice_id: accent === "gb" ? "sonia" : "guy",
        version_id: accent === "gb" ? "uk-default" : "us-default",
        version_name: accent === "gb" ? "Sonia" : "Guy",
        locale: accent === "gb" ? "en-GB" : "en-US",
        enabled: true,
        rate_percent: 0
      }
    ],
    source: {
      kind: "recommendation",
      group_id: "global",
      recommendation_id: accent === "gb" ? "uk-default" : "us-default",
      is_global: true
    }
  }));
  useAuthStore.setState({
    profile: {
      ...useAuthStore.getState().profile!,
      permissions: [
        "words.access",
        "words.edit",
        "sentences.access",
        "sentences.edit",
        "sentences.create"
      ]
    }
  });
  const legacySource = {
    id: "legacy-source",
    source_type: "human_composed" as const,
    title: "历史来源",
    url: "",
    locator: ""
  };
  const source: NextSentence = {
    id: "shared",
    target_language: "en",
    owner_id: "editor",
    revision: 3,
    updated_at: entry.updated_at,
    reference_count: 2,
    draft: {
      schema_version: 1,
      variants: [
        {
          id: "uk",
          locale: "en-GB",
          level: "A1",
          content: { version: 2, text: "Stored British.", annotations: [] },
          metadata: {
            register_ids: [],
            domain_ids: [],
            sources: [legacySource]
          },
          translations: [
            {
              id: "hans",
              locale: "zh-Hans",
              style: "balanced_fluency",
              content: { version: 2, text: "已保存译文", annotations: [] },
              metadata: { freedom: null, sources: [legacySource] }
            },
            {
              id: "hant",
              locale: "zh-Hant",
              style: "balanced_fluency",
              content: { version: 2, text: "保留繁體", annotations: [] }
            }
          ]
        },
        {
          id: "us",
          locale: "en-US",
          level: "A1",
          content: { version: 2, text: "Stored American.", annotations: [] },
          translations: []
        }
      ]
    }
  };
  const api = requests();
  if (tags.length)
    api.equivalentCatalog.mockResolvedValue({
      registers: [],
      domains: [],
      tags: tags.map((name_zh) => ({ id: name_zh, name_zh, name_en: name_zh }))
    });
  api.capabilities.mockResolvedValue({
    ...caps,
    sentences: true,
    sentence_details: true,
    sentence_associations: sentenceAssociations,
    sentence_drafts: true,
    relations: true,
    definition_details: true,
    dialect_pairs: dialectPairs
  });
  const saved: NextEntry = {
    ...entry,
    ...(dialectPairs && {
      dialect_meanings: [
        {
          meaning_id: "meaning",
          usage: "en-GB",
          paired: true,
          no_equivalent: false,
          note: "",
          target: {
            entry_id: "peer",
            meaning_id: "peer-meaning",
            revision: 8,
            headword: "apartment",
            gloss: "公寓",
            part_of_speech: "noun"
          }
        }
      ]
    }),
    sentence_resources: [source],
    draft: {
      ...entry.draft,
      meanings: [
        {
          id: "meaning",
          part_of_speech: "noun",
          definitions: [],
          equivalents: [],
          relations: [
            {
              id: "retained-relation",
              relation: "synonym",
              pending_target_headword: "middle",
              pending_target_gloss: "中间",
              score: "80"
            }
          ],
          sentence_ids: [source.id]
        }
      ]
    }
  };
  api.get.mockResolvedValue(saved);
  let storedSentence = source;
  api.save.mockImplementation(async (_id, input) => {
    const current = structuredClone(storedSentence);
    for (const change of input.sentence_changes ?? []) {
      const previous = current.draft.variants.find(
        (v) => v.locale === change.target_locale
      );
      current.draft.variants = [
        ...current.draft.variants.filter(
          (v) => v.locale !== change.target_locale
        ),
        {
          ...change.variant,
          translations: [
            ...change.variant.translations,
            ...(previous?.translations.filter(
              (v) => v.locale !== change.medium_locale
            ) ?? [])
          ]
        }
      ];
    }
    if (input.sentence_changes?.length) current.revision++;
    storedSentence = current;
    return {
      ...saved,
      revision: input.expected_revision + 1,
      draft: input.draft,
      sentence_resources: [current]
    };
  });
  const { unmount } = mount(
    api,
    `/lexicon-next/${id}?target_locale=en-GB&medium_locale=zh-Hans`,
    0,
    locale
  );
  return { api, source, saved, unmount };
}
it.each([
  {
    locale: "en-US",
    steps: "Entry editing steps",
    meanings: "Meanings and examples",
    edit: "Edit British English example text",
    body: "British English example text",
    apply: "Apply changes",
    picker: "Link an existing example",
    search: "Search examples",
    references: "References",
    link: "Link",
    save: "Save full draft"
  },
  {
    locale: "zh-Hant",
    steps: "詞條編輯步驟",
    meanings: "詞義與例句",
    edit: "編輯英式英語例句原文",
    body: "英式英語例句原文",
    apply: "套用修改",
    picker: "引用現有例句",
    search: "搜尋例句",
    references: "引用數",
    link: "引用",
    save: "儲存完整草稿"
  }
] as const)("例句行内编辑与引用子面板随界面语言切换 $locale", async (copy) => {
  const { api, source } = unifiedSentenceRequests(false, copy.locale);
  const variant = {
    ...source.draft.variants[0]!,
    id: "link-for-review-uk",
    translations: []
  };
  const linked = {
    ...source,
    id: "link-for-review",
    draft: { ...source.draft, variants: [variant] }
  };
  api.sentences.mockResolvedValue({
    items: [
      {
        id: linked.id,
        owner_id: linked.owner_id,
        revision: linked.revision,
        updated_at: linked.updated_at,
        reference_count: 0,
        locale: variant.locale,
        level: variant.level,
        content: variant.content,
        translation_count: 0
      }
    ],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  api.sentence.mockResolvedValue(linked);
  await screen.findByTestId("lexicon-next-editor");
  const steps = within(screen.getByRole("navigation", { name: copy.steps }));
  fireEvent.click(steps.getByRole("button", { name: copy.meanings }));
  fireEvent.click(await screen.findByLabelText(copy.edit));
  const editDialog = await screen.findByRole("dialog");
  const editor = await within(editDialog).findByRole("textbox", {
    name: copy.body
  });
  fireEvent.change(editor, { target: { value: "Revised British." } });
  const apply = within(editDialog).getByRole("button", { name: copy.apply });
  await waitFor(() => expect(apply).toBeEnabled());
  fireEvent.click(apply);
  await waitFor(() => expect(editDialog).not.toBeInTheDocument());
  fireEvent.click(textAction(copy.picker));
  const pickerDialog = await screen.findByRole("dialog");
  const picker = within(pickerDialog);
  expect(picker.getByRole("textbox", { name: copy.search })).toBeVisible();
  expect(
    picker.getByRole("columnheader", { name: copy.references })
  ).toBeVisible();
  fireEvent.click(await picker.findByRole("button", { name: copy.link }));
  await waitFor(() => expect(pickerDialog).not.toBeInTheDocument());
  expect(api.sentence).toHaveBeenCalledWith(linked.id);
  expect(api.save).not.toHaveBeenCalled();

  fireEvent.click(textAction(copy.save));
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
  const submission = api.save.mock.calls[0]![1];
  expect(submission.draft.meanings[0]?.sentence_ids).toEqual([
    source.id,
    linked.id
  ]);
  expect(submission.sentence_changes).toEqual([
    expect.objectContaining({
      id: source.id,
      variant: expect.objectContaining({
        content: expect.objectContaining({ text: "Revised British." })
      })
    })
  ]);
});

it("行内例句等级可通过列表选项点击选择，方向键选择的等级随草稿保存", async () => {
  const { api } = unifiedSentenceRequests();
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  const level = await screen.findByRole("combobox", { name: "例句等级" });

  fireEvent.mouseDown(level);
  const list = within(await screen.findByRole("listbox"));
  fireEvent.click(list.getByRole("option", { name: "A2" }));
  await waitFor(() => expect(level).toHaveAttribute("aria-expanded", "false"));

  fireEvent.mouseDown(level);
  const reopened = within(await screen.findByRole("listbox"));
  expect(
    reopened.getByRole("option", { name: "A2", selected: true })
  ).toBeVisible();
  fireEvent.keyDown(level, { key: "ArrowDown", keyCode: 40, which: 40 });
  fireEvent.keyDown(level, { key: "Enter", keyCode: 13, which: 13 });
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
  expect(api.save.mock.calls[0]![1].sentence_changes).toEqual([
    expect.objectContaining({
      target_locale: "en-GB",
      variant: expect.objectContaining({ level: "B1" })
    })
  ]);
});

it("例句多选和全选均显示实际标签名，清空时提交空数组", async () => {
  const { api } = unifiedSentenceRequests(false, "zh-Hans", false, [
    "核心义",
    "日常会话",
    "近义辨析"
  ]);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  const trigger = await screen.findByRole("button", { name: "选择标签" });
  await waitFor(() => expect(trigger).toBeEnabled());
  fireEvent.click(trigger);
  for (const name of ["核心义", "日常会话", "近义辨析"]) {
    fireEvent.click(await screen.findByRole("checkbox", { name }));
    expect(trigger).toHaveTextContent(name);
  }
  expect(trigger).toHaveTextContent("核心义");
  fireEvent.click(screen.getByRole("checkbox", { name: "全选" }));
  fireEvent.click(screen.getByRole("button", { name: "确认" }));
  expect(trigger).toHaveTextContent("未选择");
  fireEvent.click(textAction("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalled());
  expect(
    api.save.mock.calls[0]![1].sentence_changes[0].variant.metadata.tag_ids
  ).toEqual([]);
});
it("英文例句点击进入编辑器，未应用时锁住宿主操作，取消保留原文", async () => {
  const { api } = unifiedSentenceRequests();
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  const trigger = await screen.findByRole("button", {
    name: "编辑英式英语例句原文"
  });
  expect(trigger).toHaveTextContent("Stored British.");
  fireEvent.change(
    screen.getByRole("textbox", { name: "译文 1 简体中文正文" }),
    {
      target: { value: "宿主译文" }
    }
  );
  expect(button("保存完整草稿")).toBeEnabled();
  fireEvent.click(trigger);
  const dialog = await screen.findByRole("dialog");
  expect(
    within(dialog).getByText("编辑英式英语例句", { exact: true })
  ).toBeVisible();
  const editor = await within(dialog).findByRole("textbox", {
    name: "英式英语例句原文"
  });
  checkTextHistory(dialog, editor, "Not applied.");
  expect(trigger).toHaveTextContent("Stored British.");
  expect(button("保存完整草稿")).toBeDisabled();
  expect(screen.getByRole("combobox", { name: "目标语言" })).toBeDisabled();
  fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
  await waitFor(() => expect(button("保存完整草稿")).toBeEnabled());
  expect(trigger).toHaveTextContent("Stored British.");
  fireEvent.click(trigger);
  expect(
    await screen.findByRole("textbox", { name: "英式英语例句原文" })
  ).toHaveValue("Stored British.");
  expect(api.save).not.toHaveBeenCalled();
  expect(api.createSentence).not.toHaveBeenCalled();
  expect(api.saveSentence).not.toHaveBeenCalled();
});
async function editSentenceOriginal(locale: string, text: string) {
  fireEvent.click(await screen.findByLabelText(`编辑${locale}例句原文`));
  const dialog = await screen.findByRole("dialog");
  expect(
    within(dialog).getByText(`编辑${locale}例句`, { exact: true })
  ).toBeVisible();
  const editor = await within(dialog).findByLabelText(`${locale}例句原文`);
  fireEvent.change(editor, { target: { value: text } });
  const apply = within(dialog)
    .getByText("应用修改", { selector: "button span", exact: true })
    .closest("button")!;
  await waitFor(() => expect(apply).toBeEnabled());
  fireEvent.click(apply);
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
}

it("移除已有例句先确认引用影响，取消保留输入，确认只改草稿引用", async () => {
  const { api } = unifiedSentenceRequests();
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  const remove = await screen.findByLabelText("移除引用");
  const input = screen.getByLabelText("译文 1 简体中文正文");
  fireEvent.change(input, { target: { value: "还未保存的译文" } });
  fireEvent.click(remove);
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("Stored British.");
  expect(dialog).toHaveTextContent("还未保存的译文");
  expect(dialog).toHaveTextContent("不会");
  fireEvent.click(within(dialog).getByRole("button", { name: "取消" }));
  expect(input).toHaveValue("还未保存的译文");
  fireEvent.click(remove);
  fireEvent.click(
    within(await screen.findByRole("dialog")).getByRole("button", {
      name: "移除引用"
    })
  );
  expect(screen.queryByLabelText("移除引用")).toBeNull();
  expect(api.save).not.toHaveBeenCalled();
  expect(api.saveSentence).not.toHaveBeenCalled();
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
  const inputDraft = api.save.mock.calls[0]![1];
  expect(inputDraft.draft.meanings[0]?.sentence_ids ?? []).toEqual([]);
  expect(inputDraft.sentence_changes ?? []).toEqual([]);
});
it("新增例句只录入译文也受保护，单独移除译文同样可以取消", async () => {
  const { api } = unifiedSentenceRequests();
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  fireEvent.click(textAction("添加例句"));
  const input = screen.getAllByLabelText("译文 1 简体中文正文")[1]!;
  fireEvent.change(input, { target: { value: "只填写了译文" } });
  fireEvent.click(screen.getAllByLabelText("移除译文 1")[1]!);
  const translation = await screen.findByRole("dialog");
  expect(translation).toHaveTextContent("只填写了译文");
  fireEvent.click(within(translation).getByRole("button", { name: "取消" }));
  expect(input).toHaveValue("只填写了译文");
  fireEvent.click(screen.getAllByLabelText("移除引用")[1]!);
  const dialog = await screen.findByRole("dialog");
  expect(dialog).toHaveTextContent("只填写了译文");
  fireEvent.click(within(dialog).getByRole("button", { name: "移除例句" }));
  expect(screen.getAllByLabelText("移除引用")).toHaveLength(1);
  expect(screen.getByLabelText("译文 1 简体中文正文")).toHaveValue(
    "已保存译文"
  );
  expect(api.save).not.toHaveBeenCalled();
});
it("例句弹窗编辑和草稿预览零写入，统一保存提交英美两侧并忽略空白译文占位", async () => {
  const { api, source } = unifiedSentenceRequests();
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  fireEvent.click(textAction("添加例句"));
  fireEvent.click(textAction("保存完整草稿"));
  await screen.findAllByText("请填写例句原文，或移除空白例句。");
  expect(api.save).not.toHaveBeenCalled();
  fireEvent.click(screen.getAllByLabelText("移除引用")[1]!);
  await waitFor(() =>
    expect(screen.queryByText("请填写例句原文，或移除空白例句。")).toBeNull()
  );
  expect(screen.queryByLabelText("英式英语例句原文")).toBeNull();
  expect(screen.queryByRole("dialog")).toBeNull();
  const freedomSlider = screen.getByLabelText("译文 1 自由度滑块");
  expect(freedomSlider).toHaveAttribute("aria-disabled", "false");
  expect(freedomSlider).toHaveAttribute("aria-valuenow", "0");
  const freedomInput = screen.getByLabelText("译文 1 自由度");
  expect(freedomInput).toHaveAttribute("aria-valuenow", "0");
  fireEvent.keyDown(freedomSlider, { key: "ArrowRight" });
  expect(freedomInput).toHaveAttribute("aria-valuenow", "0.1");
  fireEvent.change(freedomInput, { target: { value: "52" } });
  expect(freedomSlider).toHaveAttribute("aria-disabled", "false");
  expect(freedomSlider).toHaveAttribute("aria-valuenow", "52");
  fireEvent.change(freedomInput, { target: { value: "" } });
  expect(freedomInput).toHaveAttribute("aria-valuenow", "0");
  expect(freedomSlider).toHaveAttribute("aria-disabled", "false");
  expect(freedomSlider).toHaveAttribute("aria-valuenow", "0");
  await editSentenceOriginal("英式英语", "Local British.");
  fireEvent.change(screen.getByLabelText("译文 1 简体中文正文"), {
    target: { value: "本地译文" }
  });
  fireEvent.click(textAction("添加译文"));
  expect(screen.getByLabelText("译文 2 简体中文正文")).toHaveValue("");
  await chooseLanguage("美式英语");
  fireEvent.click(
    await screen.findByRole("button", { name: "保留草稿并切换" })
  );
  await editSentenceOriginal("美式英语", "Local American.");
  await chooseLanguage("英式英语");
  fireEvent.click(
    await screen.findByRole("button", { name: "保留草稿并切换" })
  );
  expect(
    await screen.findByLabelText("编辑英式英语例句原文")
  ).toHaveTextContent("Local British.");
  fireEvent.click(textAction("下一步：预览"));
  const preview = screen.getByLabelText("多维例句预览");
  expect(preview).toAppearBefore(
    screen.getByRole("region", { name: "拓展词" })
  );
  expect(within(preview).getByText("Local British.")).toBeVisible();
  expect(within(preview).getByText("本地译文")).toBeVisible();
  expect(api.save).not.toHaveBeenCalled();
  expect(api.createSentence).not.toHaveBeenCalled();
  expect(api.saveSentence).not.toHaveBeenCalled();
  expect(api.sentence).not.toHaveBeenCalled();
  fireEvent.click(textAction("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
  expect(api.save.mock.calls[0]![1].draft.meanings[0].relations).toEqual([
    expect.objectContaining({ id: "retained-relation", score: "80" })
  ]);
  const changes: NextSentenceDraftChange[] =
    api.save.mock.calls[0]![1].sentence_changes!;
  expect(
    changes.map((c) => [
      c.expected_revision,
      c.target_locale,
      c.variant.content.text
    ])
  ).toEqual([
    [3, "en-GB", "Local British."],
    [3, "en-US", "Local American."]
  ]);
  expect(changes[0]!.variant.metadata?.sources).toEqual(
    source.draft.variants[0]!.metadata!.sources
  );
  expect(changes[0]!.variant.translations[0]!.metadata?.freedom).toBe(0);
  expect(changes[0]!.variant.translations[0]!.metadata?.sources).toEqual(
    source.draft.variants[0]!.translations[0]!.metadata!.sources
  );
  expect(changes[0]!.variant.translations).toEqual([
    expect.objectContaining({
      id: "hans",
      content: expect.objectContaining({ text: "本地译文" })
    })
  ]);
  await waitForEntryReady();
}, 15_000);
it("例句默认保存文字，重开后才可主动生成配音并重试", async () => {
  const { env } = await import("@/lib/env");
  const previous = env.VOICE_PREVIEW;
  env.VOICE_PREVIEW = true;
  onTestFinished(() => {
    env.VOICE_PREVIEW = previous;
  });
  const { api, unmount } = unifiedSentenceRequests();
  const profile = useAuthStore.getState().profile!;
  act(() =>
    useAuthStore.setState({
      profile: {
        ...profile,
        permissions: [...profile.permissions, "speech.generate"]
      }
    })
  );
  const generate = vi
    .spyOn(voiceEditorSource.adminVoicePreviewAdapter, "generateAudio")
    .mockRejectedValue(new HttpError(503, "配音服务不可用"));
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  await editSentenceOriginal("英式英语", "The farmer led the horses.");
  fireEvent.change(screen.getByLabelText("译文 1 简体中文正文"), {
    target: { value: "农夫牵着马。" }
  });
  fireEvent.click(textAction("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
  expect(generate).not.toHaveBeenCalled();
  const input = api.save.mock.calls[0]![1];
  expect(input.expected_revision).toBe(1);
  expect(input.draft.meanings[0].sentence_ids).toEqual(["shared"]);
  expect(input.sentence_changes).toMatchObject([
    {
      expected_revision: 3,
      variant: {
        content: { text: "The farmer led the horses." },
        translations: [{ content: { text: "农夫牵着马。" } }]
      }
    }
  ]);
  expect(
    input.sentence_changes[0].variant.voice_profile?.voices.some(
      (voice: { audio_asset_id?: string }) => voice.audio_asset_id
    )
  ).not.toBe(true);
  await screen.findByText("例句配音待补");
  api.get.mockResolvedValue(await api.save.mock.results[0]!.value);
  unmount();
  env.VOICE_PREVIEW = false;
  const offline = mount(api);
  await waitForEntryReady();
  expect(screen.queryByRole("button", { name: "生成例句配音" })).toBeNull();
  fireEvent.click(stepButton(/^词义与例句/));
  await editSentenceOriginal("英式英语", "The farmer led two horses.");
  fireEvent.click(textAction("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
  expect(generate).not.toHaveBeenCalled();
  api.get.mockResolvedValue(await api.save.mock.results[1]!.value);
  offline.unmount();
  env.VOICE_PREVIEW = true;
  mount(api);
  const retry = await screen.findByRole("button", { name: "生成例句配音" });
  expect(retry).toBeEnabled();
  fireEvent.click(retry);
  await waitFor(() => expect(generate).toHaveBeenCalledTimes(1));
  await waitFor(() => expect(retry).toBeEnabled());
  expect(api.save).toHaveBeenCalledTimes(2);
  generate.mockResolvedValue({
    id: "new-audio",
    locale: "en-GB",
    gender: "female",
    content_type: "audio/mpeg",
    original_name: "generated.mp3",
    size_bytes: 128,
    created_at: entry.updated_at
  });
  fireEvent.click(retry);
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(3));
  expect(api.save.mock.calls[2]![1]).toMatchObject({
    expected_revision: 3,
    sentence_changes: [
      {
        expected_revision: 5,
        variant: {
          content: { text: "The farmer led two horses." },
          voice_profile: {
            voices: [expect.objectContaining({ audio_asset_id: "new-audio" })]
          }
        }
      }
    ]
  });
  await waitFor(() => expect(retry).not.toBeInTheDocument());
}, 15_000);

it("例句配音失败重试保留另一语言和同次转为共用的释义原声设置", async () => {
  const { api, source, saved } = unifiedSentenceRequests(true);
  saved.dialect_meanings = [];
  const voice = {
    voice_id: "sonia",
    locale: "en-GB" as const,
    enabled: true,
    rate_percent: -5
  };
  saved.draft.meanings[0]!.definitions = [
    {
      id: "original-uk",
      locale: "en-GB",
      style: "definition",
      text: "the middle",
      content: { version: 2, text: "the middle", annotations: [] },
      voice_profile: {
        voices: [voice],
        dubbing: {
          area: "meaning",
          uk: { mode: "local" },
          us: { mode: "local" }
        }
      }
    }
  ];
  source.draft.variants[0]!.voice_profile = {
    voices: [],
    dubbing: {
      area: "example",
      uk: { mode: "inherit" },
      us: { mode: "inherit" }
    }
  };
  const otherLanguage = {
    voices: [{ voice_id: "us-voice", enabled: true, rate_percent: 0 }]
  };
  source.draft.variants[1]!.voice_profile = otherLanguage;
  api.save.mockRejectedValueOnce(
    new HttpError(
      400,
      "当前口音没有满足声音、参数和读法能力的已选推荐，请明确选择或修复配置",
      [],
      "invalid_speech_preview"
    )
  );
  const generate = vi.spyOn(
    voiceEditorSource.adminVoicePreviewAdapter,
    "generateAudio"
  );
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  fireEvent.click(screen.getByRole("combobox", { name: "英文释义 1 等级" }));
  fireEvent.click(await screen.findByRole("menuitemradio", { name: "C1" }));
  await editSentenceOriginal("英式英语", "The children watched the horses.");
  fireEvent.click(textAction("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
  const input = api.save.mock.calls[1]![1];
  expect(input.expected_revision).toBe(1);
  expect(input.sentence_changes).toMatchObject([
    {
      expected_revision: 3,
      target_locale: "en-GB",
      variant: { content: { text: "The children watched the horses." } }
    }
  ]);
  expect(input.sentence_changes[0].variant.voice_profile).toBeUndefined();
  expect(input.draft.meanings[0].definitions).toEqual([
    {
      ...saved.draft.meanings[0]!.definitions[0],
      level: "C1",
      locale: "en",
      voice_profile: {
        voices: [voice],
        dubbing: {
          area: "meaning",
          uk: { mode: "local" },
          us: { mode: "inherit" }
        }
      }
    }
  ]);
  expect(generate).not.toHaveBeenCalled();
  const persisted = await api.save.mock.results[1]!.value;
  expect(
    persisted.sentence_resources[0].draft.variants.find(
      (variant: { locale: string }) => variant.locale === "en-US"
    ).voice_profile
  ).toEqual(otherLanguage);
}, 15_000);

it("例句多个推荐音色部分成功时，刷新后只重试缺失音色", async () => {
  const { env } = await import("@/lib/env");
  const previous = env.VOICE_PREVIEW;
  env.VOICE_PREVIEW = true;
  onTestFinished(() => {
    env.VOICE_PREVIEW = previous;
  });
  const { api, unmount } = unifiedSentenceRequests();
  const profile = useAuthStore.getState().profile!;
  act(() =>
    useAuthStore.setState({
      profile: {
        ...profile,
        permissions: [...profile.permissions, "speech.generate"]
      }
    })
  );
  const voices = ["first-voice", "second-voice"].map((version_id) => ({
    voice_id: "sonia",
    version_id,
    version_name: version_id,
    locale: "en-GB" as const,
    enabled: true,
    rate_percent: 0
  }));
  vi.mocked(
    voiceEditorSource.adminVoicePreviewAdapter.resolveVoices!
  ).mockResolvedValue({
    voices,
    source: {
      kind: "recommendation",
      group_id: "global",
      recommendation_id: "uk-default",
      is_global: true
    }
  });
  const makeAsset = (id: string) => ({
    id,
    locale: "en-GB" as const,
    gender: "female" as const,
    content_type: "audio/mpeg",
    original_name: "generated.mp3",
    size_bytes: 128,
    created_at: entry.updated_at
  });
  const generate = vi
    .spyOn(voiceEditorSource.adminVoicePreviewAdapter, "generateAudio")
    .mockResolvedValueOnce(makeAsset("first-audio"))
    .mockRejectedValueOnce(new HttpError(503, "第二个音色不可用"))
    .mockResolvedValueOnce(makeAsset("second-audio"));
  fireEvent.click(await screen.findByRole("button", { name: "生成例句配音" }));
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
  expect(
    api.save.mock.calls[0]![1].sentence_changes[0].variant.voice_profile.voices
  ).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        version_id: "first-voice",
        audio_asset_id: "first-audio"
      }),
      expect.objectContaining({ version_id: "second-voice", enabled: true })
    ])
  );
  unmount();
  // 旧稿缺少语法结构，重新打开时会展示空模板。只补配音不能把它写回。
  const previousEntry = await api.save.mock.results[0]!.value;
  const originalDraft = {
    ...previousEntry.draft,
    form_editor: applyFormsStructure(emptyFormEditor(), formsFixture())
  };
  api.capabilities.mockResolvedValue({
    ...(await api.capabilities.mock.results[0]!.value),
    form_editor: true,
    grammar_structures: true
  });
  api.get.mockResolvedValue({ ...previousEntry, draft: originalDraft });
  mount(api);
  fireEvent.click(await screen.findByRole("button", { name: "生成例句配音" }));
  await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
  expect(api.save.mock.calls[1]![1].draft).toEqual(originalDraft);
  expect(
    generate.mock.calls.map(([input]) => input.setting.version_id)
  ).toEqual(["first-voice", "second-voice", "second-voice"]);
  await waitFor(() =>
    expect(screen.queryByRole("button", { name: "生成例句配音" })).toBeNull()
  );
}, 15_000);

it.each([
  { reloadPairs: false, serverRevision: 4 },
  { reloadPairs: false, serverRevision: 5 },
  { reloadPairs: true, serverRevision: 4 },
  { reloadPairs: true, serverRevision: 5 }
])(
  "比较后仅保存已编辑例句（重载方言配对：$reloadPairs，服务器例句版本：$serverRevision）",
  async ({ reloadPairs, serverRevision }) => {
    const { api, saved, source } = unifiedSentenceRequests(reloadPairs);
    const save = api.save.getMockImplementation()!;
    let currentRevision = 4;
    api.save.mockImplementation(async (id, input) => {
      if (input.dialect_changes?.length) {
        throw new HttpError(409, "对方词义已变化", [], "revision_conflict", {
          type: "urn:tsz:problem:revision_conflict",
          title: "Revision conflict",
          status: 409,
          detail: "对方词义已变化",
          code: "revision_conflict",
          field: "dialect_changes"
        });
      }
      if (input.sentence_changes?.[0]?.expected_revision !== currentRevision) {
        throw new HttpError(409, "例句已更新", [], "revision_conflict", {
          type: "urn:tsz:problem:revision_conflict",
          title: "Revision conflict",
          status: 409,
          detail: "例句已更新",
          code: "revision_conflict",
          field: "sentence_changes"
        });
      }
      return save(id, input);
    });
    await waitForEntryReady();
    fireEvent.click(stepButton(/^词义与例句/));
    const english = await screen.findByRole("button", {
      name: "编辑英式英语例句原文"
    });
    await editSentenceOriginal("英式英语", "Keep local example.");
    if (reloadPairs) {
      fireEvent.click(button("更多属性"));
      fireEvent.click(await screen.findByRole("button", { name: "解除配对" }));
    }
    fireEvent.click(button("保存完整草稿"));
    const remote = structuredClone(source);
    remote.revision = 4;
    remote.draft.variants[0]!.content.text = "Server example.";
    remote.draft.variants[1]!.content.text =
      "Unedited American server example.";
    const remoteEntry = {
      ...saved,
      revision: reloadPairs ? saved.revision : 4,
      dialect_meanings: saved.dialect_meanings?.map((pair) => ({
        ...pair,
        target: pair.target && { ...pair.target, revision: 9 }
      })),
      sentence_resources: [remote]
    };
    api.get.mockResolvedValue(remoteEntry);
    if (reloadPairs) {
      fireEvent.click(
        await screen.findByRole("button", { name: "只重载方言配对" })
      );
      await waitFor(() => expect(button("保存完整草稿")).toBeEnabled());
      fireEvent.click(button("保存完整草稿"));
    }
    await screen.findByText("服务器版本已更新。本地草稿已保留，请先比较版本。");
    expect(english).toHaveTextContent("Keep local example.");
    expect(
      api.save.mock.calls[0]![1].sentence_changes?.[0]?.expected_revision
    ).toBe(3);
    fireEvent.click(button("比较服务器版本"));
    const compare = (
      await screen.findByText(`服务器 · 版本 ${remoteEntry.revision}`)
    ).closest<HTMLElement>('[role="dialog"]')!;
    expect(within(compare).getByText("Keep local example.")).toBeVisible();
    expect(within(compare).getByText("Server example.")).toBeVisible();
    fireEvent.click(
      within(compare).getByRole("button", {
        name: "保留本地草稿并继续保存"
      })
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "保留本地并继续" })
    );
    await waitFor(() =>
      expect(english).toHaveTextContent("Keep local example.")
    );
    expect(button("保存完整草稿")).toBeEnabled();
    currentRevision = serverRevision;
    fireEvent.click(button("保存完整草稿"));
    await waitFor(() =>
      expect(api.save).toHaveBeenCalledTimes(reloadPairs ? 3 : 2)
    );
    const lastInput = api.save.mock.calls.at(-1)![1];
    expect(lastInput.expected_revision).toBe(remoteEntry.revision);
    expect(lastInput.dialect_changes).toBeUndefined();
    expect(lastInput.sentence_changes).toEqual([
      expect.objectContaining({
        expected_revision: 4,
        target_locale: "en-GB",
        variant: expect.objectContaining({
          content: expect.objectContaining({ text: "Keep local example." })
        })
      })
    ]);
    if (serverRevision === 5) {
      await screen.findByRole("button", { name: "比较服务器版本" });
      expect(english).toHaveTextContent("Keep local example.");
    } else {
      await waitFor(() => expect(button("保存完整草稿")).toBeDisabled());
      expect(
        screen.queryByRole("button", { name: "比较服务器版本" })
      ).toBeNull();
    }
  },
  15_000
);

it("服务器不支持当前草稿版本时阻止进入编辑器", async () => {
  const api = requests();
  api.draftSchema.mockResolvedValue({
    draft_schema_version: 2,
    supported_draft_schema_versions: [2]
  });
  mount(api);
  await screen.findByText("当前服务不支持此草稿版本");
  expect(screen.queryByText("保存完整草稿")).toBeNull();
  expect(api.save).not.toHaveBeenCalled();
});

it("无法读取草稿版本兼容性时保留安全阻断并允许重试", async () => {
  const api = requests();
  api.draftSchema.mockRejectedValue(new HttpError(404, "not found"));
  mount(api);
  await screen.findByText("无法确认草稿版本兼容性");
  expect(screen.getByRole("button", { name: "重试" })).toBeEnabled();
  expect(api.save).not.toHaveBeenCalled();
});

it("其他标签页只改变发布生命周期时，比较重载后使用新版本恢复预检", async () => {
  useAuthStore.setState({
    profile: {
      ...useAuthStore.getState().profile!,
      permissions: ["words.access", "words.edit", "words.publish"]
    }
  });
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, publishing: true });
  api.publication.mockResolvedValueOnce({
    entry_id: id,
    status: "draft",
    lifecycle_revision: 1,
    has_unpublished_changes: true,
    current: null
  });
  api.publication.mockResolvedValue({
    entry_id: id,
    status: "published",
    lifecycle_revision: 2,
    has_unpublished_changes: false,
    current: null
  });
  api.publicationPreview.mockRejectedValueOnce(
    new HttpError(409, "词条版本已变化", [], "revision_conflict")
  );
  api.publicationPreview.mockResolvedValue({
    entry_id: id,
    revision: 1,
    lifecycle_revision: 2,
    preview_token: "a".repeat(64),
    can_publish: false,
    issues: [],
    warnings: []
  });
  mount(api);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^预览/));
  fireEvent.click(button("复核并准备配音"));
  await screen.findByRole("button", { name: "比较服务器版本" });
  await waitFor(() => expect(button("比较服务器版本")).toBeEnabled());
  fireEvent.click(button("比较服务器版本"));
  await screen.findByText("服务器 · 版本 1");
  fireEvent.click(button("放弃本地修改并重载"));
  fireEvent.click(await screen.findByRole("button", { name: "放弃并重载" }));
  await waitFor(() => expect(button("复核并准备配音")).toBeEnabled());
  fireEvent.click(button("复核并准备配音"));
  await waitFor(() => expect(api.publicationPreview).toHaveBeenCalledTimes(2));
  expect(api.publicationPreview).toHaveBeenLastCalledWith(id, {
    poll_only: false,
    base_revision: 1,
    base_lifecycle_revision: 2
  });
});

it("比较发布冲突的状态读取失败时保留未保存草稿并允许重试", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, publishing: true });
  api.publication.mockResolvedValue({
    entry_id: id,
    status: "draft",
    lifecycle_revision: 1,
    has_unpublished_changes: true,
    current: null
  });
  api.save.mockRejectedValue(new HttpError(409, "服务器版本已变化"));
  mount(api);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^预览/));
  fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
    target: { value: "local-unsaved" }
  });
  fireEvent.click(button("保存完整草稿"));
  await screen.findByRole("button", { name: "比较服务器版本" });
  api.workspaceEntry.mockRejectedValueOnce(new HttpError(503, "状态暂不可用"));
  fireEvent.click(button("比较服务器版本"));
  await screen.findByText("状态暂不可用");
  expect(screen.getByRole("textbox", { name: "词条" })).toHaveValue(
    "local-unsaved"
  );
  expect(button("比较服务器版本")).toBeEnabled();
  fireEvent.click(button("比较服务器版本"));
  await screen.findByText("服务器 · 版本 1");
  expect(screen.getByRole("textbox", { name: "词条" })).toHaveValue(
    "local-unsaved"
  );
});

it("列表显示真实词头和当前词义等级，不展示其他词形", async () => {
  const matchMedia = window.matchMedia;
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({
    ...matchMedia(query),
    matches: true
  }));
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [
      {
        ...listRow(),
        headword: "give up",
        forms: [{ id: "form", locale: "en", text: "center" }],
        levels: ["A1", "B2"]
      }
    ],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  mount(api, "/lexicon-next");
  const row = (await screen.findByText("give up")).closest("tr")!;
  expect(within(row).getByText("give up")).toBeVisible();
  expect(within(row).queryByText("center")).toBeNull();
  expect(within(row).getByText("A1")).toBeVisible();
  expect(within(row).getByText("B2")).toBeVisible();
});

it("发布缺项可切到缺失方言并聚焦对应语法编辑入口", async () => {
  const scrollIntoView = HTMLElement.prototype.scrollIntoView;
  HTMLElement.prototype.scrollIntoView = vi.fn();
  onTestFinished(() => {
    HTMLElement.prototype.scrollIntoView = scrollIntoView;
  });
  useAuthStore.setState({
    profile: {
      ...useAuthStore.getState().profile!,
      permissions: ["words.access", "words.edit", "words.publish"]
    }
  });
  const api = requests();
  api.capabilities.mockResolvedValue({
    ...caps,
    publishing: true,
    grammar_structures: true
  });
  api.get.mockResolvedValue({
    ...entry,
    draft: {
      ...entry.draft,
      grammar_structures: [
        {
          id: "grammar-focus",
          part_of_speech: "noun",
          variants: [
            {
              id: "gb-focus",
              locale: "en-GB",
              content: { version: 2, text: "a centre", annotations: [] }
            },
            {
              id: "us-focus",
              locale: "en-US",
              content: { version: 2, text: "", annotations: [] }
            }
          ]
        }
      ]
    }
  });
  api.publication.mockResolvedValue({
    entry_id: id,
    status: "draft",
    lifecycle_revision: 1,
    has_unpublished_changes: true,
    current: null
  });
  api.publicationPreview.mockResolvedValue({
    entry_id: id,
    revision: 1,
    lifecycle_revision: 1,
    can_publish: false,
    preview_token: "a".repeat(64),
    issues: [
      {
        node_id: "grammar-focus",
        field: "variants",
        message: "请完整填写语法结构的英美内容"
      }
    ],
    warnings: []
  });
  const { router } = mount(api);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^预览/));
  fireEvent.click(button("复核并准备配音"));
  fireEvent.click(await screen.findByRole("button", { name: "查看检查结果" }));
  const problem = await screen.findByRole("button", {
    name: "去补充 请完整填写语法结构的英美内容"
  });
  expect(problem.closest("li")).toHaveTextContent("名词 · 美式英语语法结构 1");
  await waitFor(() => expect(problem).toBeEnabled());
  fireEvent.click(problem);
  await waitFor(() =>
    expect(router.state.location.search).toContain("target_locale=en-US")
  );
  await waitFor(() =>
    expect(
      screen.getByRole("button", { name: "编辑语法结构 1 美式英语内容" })
    ).toHaveFocus()
  );
});

it.each([
  {
    label: "恢复旧本地草稿后重试",
    restore: true,
    revision: 1,
    side: "uk",
    other: "us"
  },
  {
    label: "恢复旧草稿后显式解决版本冲突",
    restore: true,
    revision: 2,
    side: "us",
    other: "uk"
  },
  {
    label: "当前草稿直接保存",
    restore: false,
    revision: 1,
    side: "us",
    other: "uk"
  }
] as const)(
  "$label保留词形配置和录音，清除各层正式音频绑定并修复失效推荐",
  async ({ restore, revision, side, other }) => {
    const api = requests();
    api.capabilities.mockResolvedValue({
      ...caps,
      form_editor: true,
      reading_spelling_speech: true
    });
    const form = commonFormFixture({
      pronunciations: [
        pronunciationFixture(),
        pronunciationFixture({
          id: UUIDS.pronunciation_2,
          actual_pron: "sɛntə"
        })
      ]
    });
    const form_editor = applyFormsStructure(
      emptyFormEditor(),
      formsFixture({ forms: [form] })
    );
    if (!isSharedForms(form_editor)) throw new Error("expected shared fixture");
    const baseDraft: NextDraft & { form_editor: typeof form_editor } = {
      ...entry.draft,
      form_editor,
      meanings: [
        {
          id: crypto.randomUUID(),
          part_of_speech: "noun",
          definitions: [],
          equivalents: []
        }
      ]
    };
    const draft = structuredClone(baseDraft);
    const regional = draft.form_editor.contents[0]!.regional_variants;
    if (regional.mode !== "common") throw new Error("expected common fixture");

    const voices = {
      uk: { voice_id: "sonia", locale: "en-GB" },
      us: { voice_id: "andrew", locale: "en-US" }
    } as const;
    const voice = {
      ...voices[side],
      version_id: crypto.randomUUID(),
      version_name: "配音",
      rate_percent: -15,
      enabled: true,
      audio_asset_id: crypto.randomUUID()
    };
    const oppositeVoice = {
      ...voice,
      ...voices[other],
      version_id: crypto.randomUUID(),
      audio_asset_id: crypto.randomUUID()
    };
    const recommendationSide = (
      setting: typeof voice | typeof oppositeVoice
    ) => ({
      mode: "local" as const,
      recommendations: [
        {
          group_id: crypto.randomUUID(),
          recommendation_id: crypto.randomUUID(),
          voice_id: setting.voice_id,
          contribution_id: setting.version_id
        }
      ]
    });
    const sharedDubbing = {
      area: "word" as const,
      uk: recommendationSide(side === "uk" ? voice : oppositeVoice),
      us: recommendationSide(side === "us" ? voice : oppositeVoice)
    };
    const content = {
      version: 2 as const,
      text: regional.common.spelling,
      annotations: []
    };
    const recording = {
      id: crypto.randomUUID(),
      locale: "en-GB" as const,
      gender: "female" as const,
      original_name: "editor-recording.mp3",
      content_type: "audio/mpeg",
      size_bytes: 1024,
      created_at: "2026-12-04T00:00:00Z",
      is_default: true
    };
    draft.meanings[0]!.definitions.push({
      id: crypto.randomUUID(),
      locale: "en-GB",
      style: "definition",
      text: "a public building",
      voice_profile: { voices: [voice] },
      audio_assets: [recording]
    });
    regional.common.spelling_speech = {
      content,
      audio_assets: [recording],
      voice_profile: { voices: [voice, oppositeVoice], dubbing: sharedDubbing }
    };
    const target = regional.common.pronunciations[0]!;
    target.voice_profile = { voices: [voice] };
    target.audio_assets = [recording];
    target.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      [side]: {
        source: "spelling",
        ipa: "sɛntə",
        ups: "",
        ipa_speech: { content, voice_profile: { voices: [voice] } },
        ups_speech: { content, voice_profile: { voices: [voice] } },
        spelling_speech: {
          content,
          audio_assets: [recording],
          voice_profile: { voices: [voice], dubbing: sharedDubbing }
        }
      },
      [other]: {
        source: "spelling",
        ipa: "",
        ups: "",
        spelling_speech: {
          content,
          voice_profile: {
            voices: [oppositeVoice],
            dubbing: { ...sharedDubbing, [side]: { mode: "inherit" } }
          }
        }
      }
    };
    const expected = structuredClone(draft);
    const expectedRegion = expected.form_editor.contents[0]!.regional_variants;
    if (expectedRegion.mode !== "common")
      throw new Error("expected common fixture");
    const { audio_asset_id: _savedVoiceAudio, ...voiceConfig } = voice;
    const { audio_asset_id: _oppositeAudio, ...oppositeConfig } = oppositeVoice;
    const expectedRow = expectedRegion.common.pronunciations[0]!;
    expectedRegion.common.spelling_speech!.voice_profile.voices = [
      voiceConfig,
      oppositeConfig
    ];
    expectedRow.voice_profile = { voices: [voiceConfig] };
    expectedRow.synthesis![side]!.ipa_speech!.voice_profile.voices = [
      voiceConfig
    ];
    expectedRow.synthesis![side]!.ups_speech!.voice_profile.voices = [
      voiceConfig
    ];
    expectedRow.synthesis![side]!.spelling_speech!.voice_profile.voices = [
      voiceConfig
    ];
    expectedRow.synthesis![other]!.spelling_speech!.voice_profile.voices = [
      oppositeConfig
    ];
    const expectedProfile =
      expectedRegion.common.pronunciations[0]!.synthesis![side]!
        .spelling_speech!.voice_profile;
    expectedProfile.dubbing = {
      ...expectedProfile.dubbing!,
      [other]: { mode: "inherit" }
    };
    api.get.mockResolvedValue({
      ...entry,
      revision,
      draft: restore ? baseDraft : draft
    });
    const shouldRetry = restore && revision === entry.revision;
    if (restore) {
      vi.spyOn(localDraftStore, "readNextLocalDraft").mockResolvedValue({
        snapshot_version: 1,
        account_id: "editor",
        entry_id: id,
        target_locale: "en-GB",
        medium_locale: "zh-Hans",
        base_revision: entry.revision,
        draft_schema_version: 1,
        draft,
        edited_pairs: {},
        sentence_resources: [],
        updated_at: "2026-12-04T00:00:00Z"
      });
      if (shouldRetry)
        api.save.mockRejectedValueOnce(new Error("测试保存失败"));
    }
    mount(
      api,
      `/lexicon-next/${id}?target_locale=en-GB&medium_locale=zh-Hans&step=forms`
    );
    if (restore) {
      fireEvent.click(
        await screen.findByRole("button", { name: "恢复本地草稿" })
      );
      if (revision !== entry.revision) {
        await screen.findByText(/本地草稿基于版本 1，服务器当前为版本 2/);
        expect(button("保存草稿")).toBeDisabled();
        expect(api.save).not.toHaveBeenCalled();
        fireEvent.click(button("比较服务器版本"));
        fireEvent.click(
          await screen.findByRole("button", { name: "保留本地草稿并继续保存" })
        );
        fireEvent.click(
          await screen.findByRole("button", { name: "保留本地并继续" })
        );
      }
    } else {
      // A normal edit also runs through the save guard.
      await screen.findByRole("button", { name: "编辑原形内容" });
      fireEvent.click(stepButton(/^预览/));
      fireEvent.change(screen.getByRole("textbox", { name: "词条" }), {
        target: { value: "centre edited" }
      });
      expected.headword = "centre edited";
    }
    const save = restore ? "保存草稿" : "保存完整草稿";
    await waitFor(() => expect(button(save)).toBeEnabled());
    fireEvent.click(button(save));
    await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
    expect(api.save.mock.calls[0]![1]).toEqual({
      expected_revision: revision,
      draft: expected
    });
    if (shouldRetry) {
      await screen.findByText("测试保存失败");
      fireEvent.click(button("保存草稿"));
      await screen.findByText("草稿已保存");
      expect(api.save.mock.calls[1]![1]).toEqual(api.save.mock.calls[0]![1]);
    }
    expect(
      target.synthesis[side]?.spelling_speech?.voice_profile.dubbing
    ).toEqual(sharedDubbing);
  }
);

it.each([false, true])(
  "恢复 washroom 后只保存配置与人工录音（默认继承=%s）",
  async (defaultInherited) => {
    const { env } = await import("@/lib/env");
    const previous = env.VOICE_PREVIEW;
    env.VOICE_PREVIEW = true;
    onTestFinished(() => {
      env.VOICE_PREVIEW = previous;
    });
    const profile = useAuthStore.getState().profile!;
    useAuthStore.setState({
      profile: {
        ...profile,
        permissions: [...profile.permissions, "speech.generate"]
      }
    });
    const api = requests();
    api.capabilities.mockResolvedValue({
      ...caps,
      form_editor: true,
      reading_spelling_speech: true
    });
    const form_editor = applyFormsStructure(
      emptyFormEditor(),
      formsFixture({
        forms: [
          commonFormFixture({
            spelling: "washroom",
            pronunciations: [
              pronunciationFixture(),
              pronunciationFixture({ id: UUIDS.pronunciation_2 })
            ]
          })
        ]
      })
    );
    if (!isSharedForms(form_editor)) throw new Error("expected shared forms");
    const content = { version: 2 as const, text: "washroom", annotations: [] };
    const voice = {
      voice_id: "en-gb-libbyneural",
      locale: "en-GB" as const,
      version_id: crypto.randomUUID(),
      version_name: "Libby",
      enabled: true,
      rate_percent: -17
    };
    const opposite = {
      ...voice,
      voice_id: "en-us-andrewneural",
      locale: "en-US" as const,
      version_id: crypto.randomUUID(),
      audio_asset_id: crypto.randomUUID()
    };
    const recording = {
      id: crypto.randomUUID(),
      locale: "en-US" as const,
      gender: "male" as const,
      original_name: "washroom.mp3",
      content_type: "audio/mpeg",
      size_bytes: 512,
      created_at: entry.updated_at,
      is_default: true
    };
    const region = form_editor.contents[0]!.regional_variants;
    if (region.mode !== "common") throw new Error("expected common variant");
    region.common.pronunciations[0]!.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      uk: {
        source: "spelling",
        ipa: "",
        ups: "",
        spelling_speech: {
          content,
          voice_profile: {
            voices: [{ ...voice, version_id: crypto.randomUUID() }]
          }
        }
      }
    };
    const draft = {
      ...entry.draft,
      headword: "washroom",
      form_editor,
      meanings: [
        {
          id: crypto.randomUUID(),
          part_of_speech: "noun",
          definitions: [],
          equivalents: []
        }
      ]
    };
    const old = structuredClone(draft);
    const oldRegion = old.form_editor.contents[0]!.regional_variants;
    if (oldRegion.mode !== "common") throw new Error("expected common variant");
    oldRegion.common.pronunciations[1]!.synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      uk: {
        source: "spelling",
        ipa: "",
        ups: "",
        spelling_speech: {
          content,
          voice_profile: defaultInherited
            ? { voices: [] }
            : {
                voices: [voice],
                dubbing: {
                  area: "word",
                  uk: { mode: "local" },
                  us: {
                    mode: "local",
                    recommendations: [
                      {
                        group_id: crypto.randomUUID(),
                        recommendation_id: crypto.randomUUID(),
                        voice_id: opposite.voice_id,
                        contribution_id: opposite.version_id
                      }
                    ]
                  }
                }
              }
        }
      },
      us: {
        source: "spelling",
        ipa: "",
        ups: "",
        spelling_speech: {
          content,
          voice_profile: { voices: [opposite] },
          audio_assets: [recording]
        }
      }
    };
    api.get.mockResolvedValue({ ...entry, draft });
    const readLocal = vi
      .spyOn(localDraftStore, "readNextLocalDraft")
      .mockResolvedValue({
        snapshot_version: 1,
        account_id: "editor",
        entry_id: id,
        target_locale: "en-GB",
        medium_locale: "zh-Hans",
        base_revision: 1,
        draft_schema_version: 1,
        draft: old,
        edited_pairs: {},
        sentence_resources: [],
        updated_at: "2026-12-04T00:00:00Z"
      });
    vi.spyOn(
      voiceEditorSource.adminVoicePreviewAdapter,
      "resolveVoices"
    ).mockImplementation(async ({ profile, accent }) => ({
      voices:
        defaultInherited && accent === "gb" && !profile.voices.length
          ? [voice]
          : profile.voices,
      source: { kind: "local" }
    }));
    const generate = vi
      .spyOn(voiceEditorSource.adminVoicePreviewAdapter, "generateAudio")
      .mockRejectedValue(new Error("普通保存不应生成正式音频"));
    const route =
      "/lexicon-next/" +
      id +
      "?target_locale=en-GB&medium_locale=zh-Hans&step=forms";
    const mounted = mount(api, route);
    fireEvent.click(
      await screen.findByRole("button", { name: "恢复本地草稿" })
    );
    expect(generate).not.toHaveBeenCalled();
    const saveButton = button("保存草稿");
    fireEvent.click(saveButton);
    fireEvent.click(saveButton);
    await screen.findByText("草稿已保存");
    expect(generate).not.toHaveBeenCalled();
    expect(api.save).toHaveBeenCalledOnce();
    const first = api.save.mock.calls[0]![1];
    const binding = (input: NextDraft) => {
      const rv = input.form_editor!.contents[0]!.regional_variants;
      if (rv.mode !== "common") throw new Error("expected common variant");
      return rv.common.pronunciations;
    };
    const firstVoice = binding(first.draft)[1]!.synthesis!.uk!.spelling_speech!
      .voice_profile;
    if (defaultInherited) expect(firstVoice).toEqual({ voices: [] });
    else expect(firstVoice.dubbing?.us).toEqual({ mode: "inherit" });
    expect(firstVoice.voices[0]?.audio_asset_id).toBeUndefined();
    const { audio_asset_id: _historical, ...oppositeConfig } = opposite;
    const savedSpeech = binding(first.draft)[1]!.synthesis!.us!
      .spelling_speech!;
    expect(savedSpeech.voice_profile.voices).toEqual([oppositeConfig]);
    expect(savedSpeech.audio_assets).toEqual([recording]);
    expect(binding(first.draft)[0]).toEqual(binding(old)[0]);
    api.get.mockResolvedValue(await api.save.mock.results.at(-1)!.value);
    readLocal.mockResolvedValue(undefined);
    mounted.unmount();
    mount(api, route);
    fireEvent.click(
      await screen.findByRole("button", { name: "编辑原形内容" })
    );
    expect(
      await within(await screen.findByRole("dialog")).findByText("washroom.mp3")
    ).toBeVisible();
    expect(generate).not.toHaveBeenCalled();
    expect(api.save).toHaveBeenCalledOnce();
  }
);

it("智能词库按接口能力为新增读法保存独立拼写配音", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({
    ...caps,
    form_editor: true,
    reading_spelling_speech: true
  });
  const form_editor = applyFormsStructure(emptyFormEditor(), formsFixture());
  api.get.mockResolvedValue({
    ...entry,
    draft: { ...entry.draft, form_editor }
  });
  mount(api, `/lexicon-next/${id}?step=forms`);
  fireEvent.click(await screen.findByRole("button", { name: "编辑原形内容" }));
  fireEvent.click(
    await screen.findByRole("button", { name: "在第 1 条后新增发音" })
  );
  fireEvent.click(
    within(screen.getByRole("dialog", { name: /内容设置/ })).getByRole(
      "button",
      { name: "保存草稿" }
    )
  );
  await waitFor(() => expect(api.save).toHaveBeenCalled());
  const sent = api.save.mock.calls.at(-1)![1].draft.form_editor;
  const region = sent!.contents[0]!.regional_variants;
  if (region.mode !== "common") throw new Error("expected common fixture");
  expect(region.common.pronunciations).toHaveLength(2);
  expect(
    region.common.pronunciations[0]!.synthesis?.uk?.spelling_speech
  ).toBeUndefined();
  expect(
    region.common.pronunciations[1]!.synthesis?.uk?.spelling_speech?.content
      .text
  ).toBe(region.common.spelling);
});

it("旧词形弹窗保存后采用服务端结果，立即可以检查发布", async () => {
  useAuthStore.setState({
    profile: {
      ...useAuthStore.getState().profile!,
      permissions: ["words.access", "words.edit", "words.publish"]
    }
  });
  const api = requests();
  api.capabilities.mockResolvedValue({
    ...caps,
    form_editor: true,
    publishing: true
  });
  api.publication.mockResolvedValue({
    entry_id: id,
    status: "draft",
    lifecycle_revision: 1,
    has_unpublished_changes: true,
    current: null
  });
  const form_editor = applyFormsStructure(
    emptyFormEditor(),
    formsFixture({
      forms: [
        commonFormFixture({
          pronunciations: [
            pronunciationFixture({
              voice_profile: {
                voices: [
                  {
                    voice_id: "sonia",
                    enabled: true,
                    rate_percent: 0,
                    locale: "en-GB",
                    audio_asset_id: crypto.randomUUID()
                  }
                ]
              }
            })
          ]
        })
      ]
    })
  );
  api.get.mockResolvedValue({
    ...entry,
    draft: { ...entry.draft, form_editor }
  });
  api.save.mockImplementation(async (_id, input) => ({
    ...entry,
    revision: entry.revision + 1,
    draft: input.draft
  }));
  mount(api, `/lexicon-next/${id}?step=forms`);
  fireEvent.click(await screen.findByRole("button", { name: "编辑原形内容" }));
  fireEvent.click(
    within(screen.getByRole("dialog", { name: /内容设置/ })).getByRole(
      "button",
      { name: "保存草稿" }
    )
  );
  await screen.findByText("草稿已保存");
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(api.save).toHaveBeenCalledOnce();
  fireEvent.click(stepButton(/^预览/));
  await waitFor(() => expect(button("复核并准备配音")).toBeEnabled());
});

it("无关联权限不能级联删除带关联的词性或词义，但仍能删除其他词义", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({
    ...caps,
    form_editor: true,
    definition_details: true,
    definition_associations: true
  });
  const forms = formsFixture();
  forms.pos.push(
    ...formsFixture({ pos: "verb", pos_id: crypto.randomUUID(), forms: [] }).pos
  );
  const draft: NextDraft = {
    ...entry.draft,
    form_editor: applyFormsStructure(emptyFormEditor(), forms) as NonNullable<
      NextDraft["form_editor"]
    >,
    meanings: [
      {
        id: crypto.randomUUID(),
        part_of_speech: "noun",
        definitions: [
          {
            id: crypto.randomUUID(),
            locale: "en-US",
            text: "a center",
            style: "definition",
            associations: [
              {
                id: crypto.randomUUID(),
                source_dialect: "us",
                source_segments: [{ start: 2, end: 8, surface: "center" }],
                target: { state: "pending", kind: "word", headword: "center" }
              }
            ]
          }
        ],
        equivalents: []
      },
      {
        id: crypto.randomUUID(),
        part_of_speech: "noun",
        definitions: [],
        equivalents: []
      },
      {
        id: crypto.randomUUID(),
        part_of_speech: "verb",
        definitions: [],
        equivalents: []
      }
    ]
  };
  api.get.mockResolvedValue({ ...entry, draft });
  mount(api);
  await screen.findByRole("button", { name: "编辑原形内容" });
  expect(screen.getByRole("button", { name: "删除名词" })).toBeDisabled();
  fireEvent.click(stepButton(/^词义与例句/));
  expect(screen.getByRole("button", { name: "删除名词" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "删除词义 1" })).toBeDisabled();
  fireEvent.click(
    within(screen.getByRole("navigation", { name: "词义目录" })).getByRole(
      "button",
      { name: /^2\./ }
    )
  );
  expect(screen.getByRole("button", { name: "删除词义 2" })).toBeEnabled();
  expect(api.save).not.toHaveBeenCalled();
});

it.each([true, false])(
  "多标签草稿只在服务声明支持时保存（能力 %s）",
  async (enabled) => {
    const api = requests();
    api.capabilities.mockResolvedValue({
      ...caps,
      grammar_structures: true,
      ...(enabled && { grammar_multi_sub_pos: true })
    });
    const grammar = {
      id: "g",
      part_of_speech: "noun",
      sub_pos_codes: ["N-UNCOUNT", "N-COUNT"],
      variants: ["en-GB", "en-US"].map((locale) => ({
        id: locale,
        locale,
        content: { version: 2, text: "work", annotations: [] }
      }))
    };
    api.get.mockResolvedValue({
      ...entry,
      draft: {
        ...entry.draft,
        meanings: [
          {
            id: "meaning",
            part_of_speech: "noun",
            sub_pos: "N-COUNT",
            definitions: [],
            equivalents: []
          }
        ],
        grammar_structures: [grammar]
      }
    });
    mount(api, `/lexicon-next/${id}?target_locale=en-GB&medium_locale=zh-Hans`);
    await waitForEntryReady();
    await edit("中文释义", "工作");
    fireEvent.click(button("保存完整草稿"));
    if (!enabled) {
      expect(
        (await screen.findAllByText(/当前服务不支持.*多个细分词性/))[0]
      ).toBeVisible();
      expect(api.save).not.toHaveBeenCalled();
      return;
    }
    await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
    const saved: NextDraft = api.save.mock.calls[0]![1].draft;
    expect(saved.grammar_structures).toEqual([grammar]);
    expect(saved.meanings[0]?.definitions[0]?.grammar_structure_id).toBe("g");
  }
);

it("词义页的例句按短语查询并在完整草稿中保留待关联短语", async () => {
  const { api } = unifiedSentenceRequests(false, "zh-Hans", true);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  fireEvent.click(await screen.findByLabelText("编辑英式英语例句原文"));
  const dialog = within(await screen.findByRole("dialog"));
  const editor = await dialog.findByLabelText("英式英语例句原文");
  fireEvent.change(editor, { target: { value: "They dress up daily." } });
  fireEvent.click(dialog.getByRole("button", { name: "关联短语" }));
  for (const word of ["关联 dress（2）", "关联 up（3）"]) {
    fireEvent.mouseDown(screen.getByLabelText(word), { button: 0 });
  }
  fireEvent.click(await screen.findByRole("button", { name: "选择关联短语" }));
  fireEvent.click(
    await screen.findByRole("radio", { name: "词条未创建，记为待关联" })
  );
  expect(api.matchEntries).toHaveBeenCalledWith(
    expect.objectContaining({ surface: "dress up" }),
    undefined,
    { associationKind: "phrase" }
  );
  fireEvent.click(screen.getByRole("button", { name: "确认关联" }));
  fireEvent.click(dialog.getByRole("button", { name: "应用修改" }));
  await waitFor(() => expect(button("保存完整草稿")).toBeEnabled());
  fireEvent.click(button("保存完整草稿"));
  await waitFor(() => expect(api.save).toHaveBeenCalledOnce());
  expect(api.save.mock.calls[0]![1].sentence_changes).toMatchObject([
    {
      variant: {
        associations: [
          { target: { state: "pending", kind: "phrase", headword: "dress up" } }
        ]
      }
    }
  ]);
});

it("短语的检查引用显示例句中的关联片段和目标词义", async () => {
  grantListPermissions();
  const api = requests();
  api.workspaceList.mockResolvedValue({
    items: [listRow({ kind: "phrase", headword: "dress up" })],
    pagination: { total: 1, page: 1, page_size: 20, total_pages: 1 }
  });
  api.inboundReferences.mockResolvedValue({
    entry_id: id,
    sentence_references_visible: true,
    total: 1,
    items: [
      {
        kind: "sentence",
        source_id: "sentence",
        source_node_id: "variant",
        link_id: "link",
        source_archived: false,
        source_text: "They dress up daily.",
        source_segments: [{ start: 5, end: 13, surface: "dress up" }],
        target_meaning_id: "meaning-id",
        target_meaning_label: "装扮",
        in_draft: true,
        in_publication: false
      }
    ]
  });
  mount(api, "/lexicon-next");
  fireEvent.mouseEnter(
    await screen.findByRole("button", { name: "更多操作：dress up" })
  );
  fireEvent.click(await screen.findByRole("menuitem", { name: "检查引用" }));
  const drawer = within(await screen.findByRole("dialog"));
  expect(await drawer.findByText("词义 装扮")).toBeVisible();
  expect(
    drawer.getByText("dress up", { selector: "mark" }).parentElement
  ).toHaveTextContent("They dress up daily.");
});

it("词形窗口版本冲突能直接比较、返回编辑，再显式放弃并重载", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({ ...caps, form_editor: true });
  const form_editor = applyFormsStructure(
    emptyFormEditor(),
    formsFixture({ forms: [commonFormFixture({ spelling: "centre" })] })
  );
  if (!("forms_format" in form_editor))
    throw new Error("expected shared forms");
  const server = { ...entry, draft: { ...entry.draft, form_editor } };
  api.get.mockResolvedValue(server);
  api.save.mockRejectedValueOnce(new HttpError(409, "version"));
  mount(api);
  fireEvent.click(await screen.findByRole("button", { name: "编辑原形内容" }));
  const editor = await screen.findByRole("dialog", { name: /内容设置/ });
  const toggle = within(editor).getByRole("switch", { name: "词形不规则变化" });
  fireEvent.click(toggle);
  const changed = toggle.getAttribute("aria-checked");
  fireEvent.click(within(editor).getByRole("button", { name: "保存草稿" }));
  const compare = await within(editor).findByRole("button", {
    name: "保留修改并比较"
  });
  const remote = structuredClone(server);
  const regions = remote.draft.form_editor.contents[0]!.regional_variants;
  if (regions.mode !== "common") throw new Error("expected common");
  regions.common.pronunciations[0]!.synthesis = {
    ipa: "",
    ups: "",
    alphabet: "ipa",
    use_spelling: true,
    us: {
      source: "spelling",
      ipa: "",
      ups: "",
      spelling_speech: {
        content: { version: 2, text: "centre", annotations: [] },
        voice_profile: {
          voices: [
            {
              voice_id: "en-us-arianeural",
              locale: "en-US",
              enabled: true,
              rate_percent: -10,
              volume_percent: 85
            }
          ]
        }
      }
    }
  };
  api.get.mockResolvedValue({ ...remote, revision: 7 });
  fireEvent.click(compare);
  const modal = (await screen.findByText("比较草稿")).closest<HTMLElement>(
    '[role="dialog"]'
  )!;
  expect(within(modal).getByText(/服务器 · 版本 7/)).toBeVisible();
  expect(within(modal).getAllByText(/不规则变化/).length).toBeGreaterThan(0);
  const voiceRow = within(modal)
    .getByText(/Aria.*0.90×.*85%/)
    .closest("tr")!;
  expect(voiceRow).toHaveTextContent("美式");
  expect(voiceRow).toHaveTextContent("第 1 条");
  expect(voiceRow).not.toHaveTextContent("英式");
  fireEvent.click(within(modal).getByRole("button", { name: "关闭" }));
  await waitFor(() => expect(editor).toBeVisible());
  expect(toggle).toHaveAttribute("aria-checked", changed);
  fireEvent.click(compare);
  fireEvent.click(
    await screen.findByRole("button", { name: "放弃本地修改并重载" })
  );
  fireEvent.click(await screen.findByRole("button", { name: "放弃并重载" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(api.save).toHaveBeenCalledTimes(1);
  fireEvent.click(button("编辑原形内容"));
  expect(
    await screen.findByRole("switch", { name: "词形不规则变化" })
  ).not.toHaveAttribute("aria-checked", changed);
}, 15_000);

it("词形比较可识别纯标注修改及同名录音替换", async () => {
  const { FormComparison } =
    await import("../features/lexicon-next/FormComparison");
  const recording = {
    id: "audio-first",
    locale: "en-GB" as const,
    gender: "female" as const,
    original_name: "take.mp3",
    content_type: "audio/mpeg",
    size_bytes: 123,
    created_at: "2026-12-22T00:00:00Z",
    is_default: true
  };
  const forms = applyFormsStructure(
    emptyFormEditor(),
    formsFixture({
      forms: [
        commonFormFixture({
          pronunciations: [pronunciationFixture({ audio_assets: [recording] })]
        })
      ]
    })
  );
  if (!("forms_format" in forms)) throw new Error("expected shared forms");
  const local = { ...entry.draft, form_editor: forms };
  const server = structuredClone(local);
  const region = server.form_editor.contents[0]!.regional_variants;
  if (region.mode !== "common") throw new Error("expected common");
  const p = region.common.pronunciations[0]!;
  p.actual_pron_rich = {
    version: 2,
    text: p.actual_pron,
    annotations: [{ type: "liaison", start: 0, end: 2 }]
  };
  const view = render(<FormComparison local={local} server={server} />);
  expect(screen.getAllByText(/实际发音标注/)).toHaveLength(2);
  delete p.actual_pron_rich;
  p.audio_assets = [{ ...recording, id: "audio-second" }];
  view.rerender(<FormComparison local={local} server={server} />);
  expect(screen.queryByText(/实际发音标注/)).toBeNull();
  expect(screen.getByText(/audio-first/)).toBeVisible();
  expect(screen.getByText(/audio-second/)).toBeVisible();
});

it("仅在语义区间详情编辑时也要保护刷新与返回，取消不改草稿", async () => {
  const api = requests();
  api.capabilities.mockResolvedValue({
    ...caps,
    meaning_groups: true,
    meaning_group_subtitles: true
  });
  const group = {
    id: crypto.randomUUID(),
    name_zh: "位置",
    name_en: "position"
  };
  api.get.mockResolvedValue({
    ...entry,
    draft: {
      ...entry.draft,
      meaning_groups: [group],
      meanings: [
        {
          id: crypto.randomUUID(),
          part_of_speech: "noun",
          meaning_group_id: group.id,
          definitions: [],
          equivalents: []
        }
      ]
    }
  });
  const { router } = mount(api);
  await waitForEntryReady();
  fireEvent.click(stepButton(/^词义与例句/));
  const canReload = () =>
    window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  fireEvent.click(button("语义区间"));
  fireEvent.click(
    await screen.findByRole("button", { name: /编辑语义区间.*位置/ })
  );
  const dialog = within(
    (await screen.findByText("编辑语义区间")).closest<HTMLElement>(
      '[role="dialog"]'
    )!
  );
  expect(canReload()).toBe(true);
  const input = dialog.getByDisplayValue("位置");
  fireEvent.change(input, { target: { value: "位置和方向" } });
  expect(canReload()).toBe(false);
  await act(async () => router.navigate("/words"));
  expect(router.state.location.pathname).toBe(`/lexicon-next/${id}`);
  fireEvent.click(await screen.findByRole("button", { name: "继续编辑" }));
  expect(input).toHaveValue("位置和方向");
  fireEvent.click(dialog.getByRole("button", { name: "取消" }));
  expect(canReload()).toBe(true);
  expect(screen.getByDisplayValue("位置")).toBeVisible();
  expect(button("保存完整草稿")).toBeDisabled();
  expect(api.save).not.toHaveBeenCalled();
});
