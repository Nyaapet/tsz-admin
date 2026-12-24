import { fireEvent, render, screen } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { NextSentence } from "@tsz/types";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import { SentenceReadingPreview } from "./SentenceReadingPreview";
import { useAuthStore } from "@/lib/auth";
vi.mock("@/lib/auth", async (original) => ({
  ...(await original<typeof import("@/lib/auth")>()),
  usePermission: () => true
}));
vi.mock("@/features/dictionary/word-creation/PronunciationPreview", () => ({
  PronunciationPreviewProvider: ({ children }: { children: React.ReactNode }) =>
    children,
  PronunciationPreviewControls: () => null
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
  fireEvent.click(screen.getByRole("button", { name: "切换译文" }));
  expect(screen.getByText("high译文100")).toBeVisible();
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
