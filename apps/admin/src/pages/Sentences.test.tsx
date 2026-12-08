import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { App } from "@tsz/ui/admin/overlays";
import type {
  NextSentence,
  NextSentenceListItem,
  NextSentenceQuery
} from "@tsz/types";
import { MemoryRouter } from "react-router-dom";
import { expect, it, vi } from "vitest";
import { SentencesPage } from "./Sentences";

const mocks = vi.hoisted(() => ({
  legacyList: vi.fn(async () => ({ items: [], total: 0 })),
  list: vi.fn(),
  detail: vi.fn()
}));

vi.mock("@/lib/auth", () => ({
  api: {
    sentences: { list: mocks.legacyList },
    lexiconNext: { sentences: mocks.list, sentence: mocks.detail }
  },
  useAuthStore: (select: (state: object) => unknown) =>
    select({
      profile: {
        id: "reader",
        role: "admin",
        permissions: ["sentences.access"]
      }
    }),
  usePermission: (permission: string) => permission === "sentences.access"
}));

it("搜索全部口音的新例句并从同一页面查看新版详情", async () => {
  const example: NextSentenceListItem = {
    id: "adbd9d91-1d42-467b-84b7-7850920cb3d5",
    owner_id: "editor",
    revision: 1,
    updated_at: "2026-12-08T01:00:00Z",
    reference_count: 2,
    locale: "en-GB",
    level: "B1",
    content: { version: 2, text: "The theatre is busy.", annotations: [] },
    translation_count: 1
  };
  const {
    id,
    owner_id,
    revision,
    updated_at,
    reference_count,
    locale,
    level,
    content
  } = example;
  const detail: NextSentence = {
    id,
    owner_id,
    revision,
    updated_at,
    reference_count,
    target_language: "en",
    draft: {
      schema_version: 1,
      variants: [
        {
          id: "uk",
          locale,
          level,
          content,
          translations: [
            {
              id: "translation",
              locale: "zh-Hans",
              style: "balanced_fluency",
              content: { version: 2, text: "剧院很热闹。", annotations: [] }
            }
          ]
        }
      ]
    }
  };
  mocks.detail.mockResolvedValue(detail);
  mocks.list.mockImplementation(async (query: NextSentenceQuery) => {
    const items =
      query.target_locale === "all" && query.keyword === "theatre"
        ? [example]
        : [];
    return {
      items,
      pagination: {
        page: query.page,
        page_size: query.page_size,
        total: items.length,
        total_pages: items.length
      }
    };
  });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter>
        <App>
          <SentencesPage />
        </App>
      </MemoryRouter>
    </QueryClientProvider>
  );

  await screen.findByText("暂无例句");
  fireEvent.change(screen.getByRole("textbox", { name: "例句关键词" }), {
    target: { value: " theatre " }
  });
  fireEvent.click(screen.getByRole("button", { name: "搜索" }));
  const row = (await screen.findByText("The theatre is busy.")).closest("tr")!;
  expect(within(row).queryByRole("button", { name: "编辑" })).toBeNull();
  fireEvent.click(within(row).getByRole("button", { name: "查看" }));
  expect(await screen.findByText("剧院很热闹。")).toBeVisible();
  expect(mocks.detail).toHaveBeenCalledWith(example.id);
  expect(mocks.legacyList).not.toHaveBeenCalled();
});
