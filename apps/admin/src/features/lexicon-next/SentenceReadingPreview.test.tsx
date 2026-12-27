import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NextSentence } from "@tsz/types";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import {
  SentenceReadingPreview,
  TranslationSessionProvider
} from "./SentenceReadingPreview";
import { SentenceExamplesPreview } from "./MeaningSentenceExamples";
import { PronunciationPreviewProvider } from "@/features/dictionary/word-creation/PronunciationPreview";
import { useAuthStore } from "@/lib/auth";
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  usePermission: () => true
}));
vi.mock("@/features/dictionary/word-creation/PronunciationPreview", () => ({
  PronunciationPreviewProvider: ({
    children
  }: {
    children: React.ReactNode;
  }) => <div data-testid="player-scope">{children}</div>,
  PronunciationPreviewControls: () => <span data-testid="player" />
}));
beforeEach(() => {
  useAuthStore.setState({
    profile: {
      id: "actor",
      phone: "fixture",
      display_name: "fixture",
      role: "admin",
      permission_version: 1,
      catalog_version: "fixture",
      permissions: ["words.access", "sentences.access", "sentences.edit"],
      preferences: { dialect: "uk" }
    }
  });
});
afterEach(() => useAuthStore.setState({ profile: null }));
const resource = (id: string, level: string): NextSentence => ({
  id,
  revision: 1,
  owner_id: "actor",
  target_language: "en",
  updated_at: "2026-11-15T00:00:00Z",
  reference_count: 1,
  draft: {
    schema_version: 1,
    variants: [
      {
        id: `variant-${id}`,
        locale: "en-GB",
        level,
        content: { version: 2, text: `${id} example.`, annotations: [] },
        translations: [0, 50, 100].map((freedom) => ({
          id: `${id}-${freedom}`,
          locale: "zh-Hans",
          style: "balanced_fluency",
          metadata: { freedom: freedom === 0 ? null : freedom, sources: [] },
          content: { version: 2, text: `${id}译文${freedom}`, annotations: [] }
        }))
      }
    ]
  }
});
function setup(
  sentence = vi.fn(async (id: string) =>
    resource(id, id === "low" ? "A1" : "B1")
  ),
  onEditLevel?: (variantId: string) => void
) {
  const requests = {
    sentence,
    equivalentCatalog: vi.fn(async () => ({ registers: [], domains: [] }))
  } as unknown as LexiconNextRequests;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  render(
    <QueryClientProvider client={client}>
      <SentenceReadingPreview
        ids={["low", "high"]}
        meaningLevel="B1"
        target="en-GB"
        medium="zh-Hans"
        requests={requests}
        onEditLevel={onEditLevel}
      />
    </QueryClientProvider>
  );
  return { requests, client };
}
it("等级切换保留译文选择；滑块和键盘只选择已有译文，不发写请求", async () => {
  const { requests } = setup();
  await screen.findByText("high example.");
  expect(screen.getByText("high译文50")).toBeVisible();
  expect(screen.getByText("意译")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "切换译文" }));
  expect(screen.getByText("high译文100")).toBeVisible();
  expect(screen.getByText("创译 Max")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "A1 · 1" }));
  await screen.findByText("low example.");
  fireEvent.click(screen.getByRole("button", { name: "B1 · 1" }));
  expect(screen.getByText("high译文100")).toBeVisible();
  fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowLeft" });
  expect(screen.getByText("high译文50")).toBeVisible();
  fireEvent.keyDown(screen.getByRole("slider"), { key: "Home" });
  expect(screen.getByText("high译文0")).toBeVisible();
  expect(requests.sentence).toHaveBeenCalledTimes(2);
});
it("加载失败显示重试，成功后显示原文", async () => {
  const sentence = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockImplementation(async (id: string) =>
      resource(id, id === "low" ? "A1" : "B1")
    );
  setup(sentence);
  await screen.findByText("例句加载失败");
  expect(screen.queryByText("当前筛选条件下暂无例句")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "重试" }));
  await screen.findAllByText("high example.");
});

it("共享只读例句排在前面时，未分级提示定位首条可编辑例句", async () => {
  const locate = vi.fn();
  setup(
    vi.fn(async (id) => ({
      ...resource(id, ""),
      owner_id: id === "low" ? "other" : "actor"
    })),
    locate
  );
  expect(await screen.findByText("有 2 条例句待设等级")).toBeVisible();
  expect(screen.queryByText("当前筛选条件下暂无例句")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "设置例句等级" }));
  expect(locate).toHaveBeenCalledWith("variant-high");
});

it("没有可编辑例句时仅提示待设等级，不显示无法操作的入口", async () => {
  setup(
    vi.fn(async (id) => ({ ...resource(id, ""), owner_id: "other" })),
    vi.fn()
  );
  expect(await screen.findByText("有 2 条例句待设等级")).toBeVisible();
  expect(screen.queryByRole("button", { name: "设置例句等级" })).toBeNull();
});

it("Step 4 允许只读切换例句口音、定位指定译文及查看来源，不覆盖已保存资源", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const first = resource("first", "A2"),
    other = resource("second", "A2").draft.variants[0]!;
  other.locale = "en-US";
  other.metadata = {
    register_ids: [],
    domain_ids: [],
    sources: [
      {
        id: "source",
        title: "课本",
        source_type: "adapted",
        locator: "第 2 课",
        url: ""
      }
    ]
  };
  first.draft.variants.push(other);
  const original = structuredClone(first);
  const requests = {
    sentence: vi.fn(),
    equivalentCatalog: vi.fn(async () => ({ registers: [], domains: [] }))
  } as unknown as LexiconNextRequests;
  render(
    <QueryClientProvider client={client}>
      <SentenceReadingPreview
        review
        preferredTranslation="first-0"
        ids={["first"]}
        target="en-GB"
        medium="zh-Hans"
        resources={{ first }}
        requests={requests}
      />
    </QueryClientProvider>
  );
  expect(screen.getByText("first译文0")).toBeVisible();
  fireEvent.click(screen.getByRole("radio", { name: "美式" }));
  expect(screen.getByText("second example.")).toBeVisible();
  expect(screen.queryByText("first example.")).toBeNull();
  fireEvent.click(screen.getByText("来源与关联"));
  expect(screen.getByText(/引用数/)).toBeVisible();
  expect(screen.getByText(/改编 · 课本 · 第 2 课/)).toBeVisible();
  expect(requests.sentence).not.toHaveBeenCalled();
  expect(first).toEqual(original);
});

it("同一词义例句的摘要和明细同步切换译文，仍在二次核对时优先展示指定译文", async () => {
  const first = resource("first", "A2");
  const props = {
    review: true,
    preferredTranslation: "first-0",
    ids: ["first"],
    target: "en-GB" as const,
    medium: "zh-Hans",
    resources: { first },
    requests: {
      sentence: vi.fn(),
      equivalentCatalog: vi.fn(async () => ({ registers: [], domains: [] }))
    } as unknown as LexiconNextRequests
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <TranslationSessionProvider>
        <SentenceReadingPreview {...props} compact />
        <SentenceReadingPreview {...props} />
      </TranslationSessionProvider>
    </QueryClientProvider>
  );
  expect(screen.getAllByText("first译文0")).toHaveLength(2);
  fireEvent.keyDown(screen.getByRole("slider"), { key: "End" });
  expect(screen.getAllByText("first译文100")).toHaveLength(2);
  fireEvent.click(screen.getAllByRole("button", { name: "切换译文" })[0]!);
  expect(screen.queryByText("first译文100")).toBeNull();
});

it("未启用例句详情时，Step 4 读取可用口音，编辑预览仍按指定口音显示", async () => {
  const first = resource("first", "A1");
  first.draft.variants[0]!.locale = "en-US";
  const props = {
    ids: ["first"],
    target: "en-GB",
    medium: "zh-Hans",
    requests: {
      sentence: vi.fn(async () => first),
      equivalentCatalog: vi.fn(async () => ({ registers: [], domains: [] }))
    } as unknown as LexiconNextRequests
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SentenceExamplesPreview {...props} review />
      <SentenceExamplesPreview {...props} />
    </QueryClientProvider>
  );
  expect(await screen.findByText("first example.")).toBeVisible();
  expect(screen.getByText("first译文50")).toBeVisible();
  expect(screen.getByText("尚未填写英式英语例句")).toBeVisible();
});

it.each([
  ["en-GB", "en-US", "美式", true, false],
  ["en-GB", "en-US", "美式", false, false],
  ["en-US", "en-GB", "英式", true, false],
  ["en-US", "en-GB", "英式", false, false],
  ["en-GB", "en-US", "美式", true, true]
] as const)(
  "Step 4 当前为 %s 但仅有 %s 例句时默认选中%s，摘要 %s，空占位 %s",
  (target, locale, label, compact, blank) => {
    const first = resource("first", "A1");
    const second = resource("second", "A2");
    for (const sentence of [first, second]) {
      sentence.draft.variants[0]!.locale = locale;
    }
    if (blank) {
      const placeholder = resource("placeholder", "A1").draft.variants[0]!;
      placeholder.content.text = "   ";
      first.draft.variants.unshift(placeholder);
    }
    const requests = {
      sentence: vi.fn(),
      equivalentCatalog: vi.fn(async () => ({ registers: [], domains: [] }))
    } as unknown as LexiconNextRequests;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SentenceReadingPreview
          review
          compact={compact}
          ids={["first", "second"]}
          target={target}
          meaningLevel="A1"
          medium="zh-Hans"
          resources={{ first, second }}
          requests={requests}
        />
      </QueryClientProvider>
    );
    expect(
      screen.getByRole("radio", { name: label, checked: true })
    ).toBeVisible();
    expect(screen.getByText("first example.")).toBeVisible();
    expect(screen.getByText("first译文50")).toBeVisible();
    expect(screen.getByText("second example.")).toBeVisible();
    expect(screen.getByText("second译文50")).toBeVisible();
    expect(
      screen.getByRole("button", { name: "全部", pressed: true })
    ).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "A2 · 1" }));
    expect(screen.queryByText("first example.")).toBeNull();
    expect(screen.queryByText("first译文50")).toBeNull();
    expect(screen.getByText("second example.")).toBeVisible();
    expect(screen.getByText("second译文50")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "全部" }));
    expect(screen.getByText("first译文50")).toBeVisible();
    expect(screen.getByText("second译文50")).toBeVisible();
    expect(requests.sentence).not.toHaveBeenCalled();
  }
);

it.each(["A1", "A2"])(
  "Step 4 当前口音的多条例句同时预览，每条独立切换译文，第二条 %s",
  (grade) => {
    const first = resource("first", "A1");
    const second = resource("second", grade);
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SentenceReadingPreview
          review
          compact
          ids={["first", "second"]}
          target="en-GB"
          medium="zh-Hans"
          resources={{ first, second }}
          preferredVariant="variant-second"
          preferredTranslation="second-0"
          requests={
            {
              equivalentCatalog: vi.fn(async () => ({
                registers: [],
                domains: []
              }))
            } as unknown as LexiconNextRequests
          }
        />
      </QueryClientProvider>
    );
    expect(screen.getByText("first example.")).toBeVisible();
    expect(screen.getByText("first译文50")).toBeVisible();
    expect(screen.getByText("second example.")).toBeVisible();
    expect(screen.getByText("second译文0")).toBeVisible();
    expect(screen.getAllByTestId("player")).toHaveLength(2);
    fireEvent.click(screen.getAllByRole("button", { name: "切换译文" })[0]!);
    expect(screen.queryByText("second译文0")).toBeNull();
    expect(screen.getByText("first译文50")).toBeVisible();
  }
);

it("全部等级遵守阅读上限，筛掉未分级例句后仍可继续调整筛选", async () => {
  const low = resource("low", "A1");
  const high = resource("high", "B1");
  const pending = resource("pending", "");
  low.draft.variants[0]!.metadata = {
    register_ids: ["r1"],
    domain_ids: [],
    sources: []
  };
  const requests = {
    equivalentCatalog: vi.fn(async () => ({
      registers: [{ id: "r1", name_zh: "口语", name_en: "Spoken" }],
      domains: []
    }))
  } as unknown as LexiconNextRequests;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SentenceReadingPreview
        review
        compact
        ids={["low", "high", "pending"]}
        target="en-GB"
        medium="zh-Hans"
        resources={{ low, high, pending }}
        requests={requests}
      />
    </QueryClientProvider>
  );
  const choose = async (name: string, option: string) => {
    const box = screen.getByRole("combobox", { name });
    await waitFor(() => expect(box).toBeEnabled());
    fireEvent.mouseDown(box);
    fireEvent.click(
      await screen.findByText(option, {
        selector:
          ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
      })
    );
  };
  expect(screen.getByText("high译文50")).toBeVisible();
  expect(screen.getByText("pending译文50")).toBeVisible();
  await choose("英语阅读水平", "A1");
  expect(screen.queryByText("high译文50")).toBeNull();
  expect(screen.getByText("low译文50")).toBeVisible();
  expect(screen.getByText("pending译文50")).toBeVisible();
  await choose("筛选语体色彩", "口语");
  expect(screen.queryByText("pending译文50")).toBeNull();
  expect(screen.getByRole("combobox", { name: "筛选语体色彩" })).toBeVisible();
  expect(screen.getByText("low译文50")).toBeVisible();
});

it.each([true, false])(
  "仅有美式未分级例句时直接显示原文、译文及来源，保留手动口音选择，摘要 %s",
  async (compact) => {
    const first = resource("first", "");
    first.draft.variants[0]!.locale = "en-US";
    const requests = {
      sentence: vi.fn(),
      equivalentCatalog: vi.fn(async () => ({ registers: [], domains: [] }))
    } as unknown as LexiconNextRequests;
    render(
      <QueryClientProvider client={new QueryClient()}>
        <SentenceReadingPreview
          review
          compact={compact}
          ids={["first"]}
          target="en-GB"
          medium="zh-Hans"
          resources={{ first }}
          requests={requests}
        />
      </QueryClientProvider>
    );
    expect(screen.queryByRole("group", { name: "例句等级" })).toBeNull();
    const accents = within(
      screen.getByRole("radiogroup", { name: "例句口音" })
    );
    expect(
      accents.getByRole("radio", { name: "美式", checked: true })
    ).toBeVisible();
    expect(screen.getByText("first example.")).toBeVisible();
    expect(screen.getByText("first译文50")).toBeVisible();
    fireEvent.click(screen.getByText("来源与关联"));
    expect(screen.getByText(/引用数/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "设置例句等级" })).toBeNull();
    fireEvent.click(accents.getByRole("radio", { name: "英式" }));
    expect(screen.queryByText("first example.")).toBeNull();
    expect(screen.getByText("尚未填写英式英语例句")).toBeVisible();
    fireEvent.click(accents.getByRole("radio", { name: "美式" }));
    expect(screen.getByText("first example.")).toBeVisible();
    expect(requests.sentence).not.toHaveBeenCalled();
  }
);

it("Step 4 摘要与例句明细共用同一个只读播放上下文", () => {
  const props = {
    review: true,
    ids: ["first"],
    target: "en-GB",
    medium: "zh-Hans",
    resources: { first: resource("first", "A2") },
    requests: {
      equivalentCatalog: vi.fn(async () => ({ registers: [], domains: [] }))
    } as unknown as LexiconNextRequests
  };
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PronunciationPreviewProvider readOnly>
        <SentenceReadingPreview {...props} compact />
        <SentenceReadingPreview {...props} />
      </PronunciationPreviewProvider>
    </QueryClientProvider>
  );
  const [summary, drawer] = screen.getAllByTestId("player");
  expect(drawer!.closest('[data-testid="player-scope"]')).toBe(
    summary!.closest('[data-testid="player-scope"]')
  );
});
