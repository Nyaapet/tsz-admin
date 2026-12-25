import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { NextEntry, NextWorkspaceEntry } from "@tsz/types";
import { expect, it, vi } from "vitest";
import { api } from "@/lib/auth";
import { NextTargetPicker } from "./NextTargetPicker";

function candidate(
  id: string,
  headword: string,
  fields: Partial<NextWorkspaceEntry> = {}
): NextWorkspaceEntry {
  return {
    id,
    headword,
    target_language: "en",
    kind: "word",
    status: "draft",
    owner_id: "owner",
    revision: 1,
    lifecycle_revision: 1,
    created_at: "2026-12-16T00:00:00Z",
    updated_at: "2026-12-16T00:00:00Z",
    created_by_name: "测试",
    updated_by_name: "测试",
    annotation: null,
    annotation_revision: 1,
    annotation_visible: false,
    part_of_speech: [],
    gloss: null,
    forms: [],
    ...fields
  };
}

function setup(items: NextWorkspaceEntry[]) {
  const first = items[0]!;
  const matchEntries = vi
    .fn<typeof api.lexiconNext.matchEntries>()
    .mockResolvedValue({
      surface: first.headword,
      items,
      pagination: {
        page: 1,
        page_size: 20,
        total: items.length,
        total_pages: 1
      }
    });
  const get = vi
    .fn<typeof api.lexiconNext.get>()
    .mockImplementation(async (id) => {
      const entry = items.find((entry) => entry.id === id)!;
      const draft: NextEntry["draft"] = {
        schema_version: 1,
        headword: entry.headword,
        forms: [],
        meanings: []
      };
      return { ...entry, draft };
    });
  const onSelect = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <NextTargetPicker
        literal={first.headword}
        associationKind={first.kind}
        targetLocale="en-GB"
        mediumLocale="zh-Hans"
        requests={{ ...api.lexiconNext, matchEntries, get }}
        onSelect={onSelect}
      />
    </QueryClientProvider>
  );
  return { matchEntries, get, onSelect };
}

it("同名候选打开前即可用词性、代表词义和发布状态区分", async () => {
  const { get, onSelect } = setup([
    candidate("verb", "bury", {
      part_of_speech: ["verb"],
      gloss: "埋藏",
      status: "published"
    }),
    candidate("noun", "bury", { part_of_speech: ["noun"] })
  ]);

  expect(
    await screen.findByRole("button", {
      name: /bury.*动词.*埋藏.*已发布/
    })
  ).toBeVisible();
  const draft = screen.getByRole("button", { name: /bury.*名词.*草稿/ });
  expect(get).not.toHaveBeenCalled();

  fireEvent.click(draft);
  await waitFor(() => expect(get).toHaveBeenCalledExactlyOnceWith("noun"));
  expect(draft).toHaveAttribute("aria-pressed", "true");
  expect(onSelect).not.toHaveBeenCalled();
});

it("同名短语优先展示可见标注，隐藏标注时用代表词义区分", async () => {
  const { get, matchEntries } = setup([
    candidate("welcome", "warm welcome", {
      kind: "phrase",
      annotation_visible: true,
      annotation: "接待用语",
      gloss: "欢迎来访"
    }),
    candidate("salutation", "warm welcome", {
      kind: "phrase",
      annotation: "内部标注",
      gloss: "热烈欢迎"
    })
  ]);

  const annotated = await screen.findByRole("button", {
    name: /warm welcome.*接待用语/
  });
  expect(annotated).not.toHaveTextContent("欢迎来访");
  expect(
    screen.getByRole("button", { name: /warm welcome.*热烈欢迎/ })
  ).toBeVisible();
  expect(screen.queryByText("内部标注")).not.toBeInTheDocument();
  expect(get).not.toHaveBeenCalled();
  expect(matchEntries).toHaveBeenCalledWith(
    expect.objectContaining({ surface: "warm welcome" }),
    undefined,
    { associationKind: "phrase" }
  );
});
