import {
  within,
  act,
  fireEvent,
  render as renderView,
  screen,
  waitFor
} from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { HttpError } from "@tsz/api-client";
import type {
  NextPublication,
  NextPublicationPreview,
  NextPublicationState
} from "@tsz/types";
import { MemoryRouter } from "react-router-dom";
import { PublicationPanel } from "./PublicationPanel";
function render(view: React.ReactElement) {
  return renderView(view, { wrapper: MemoryRouter });
}

const state: NextPublicationState = {
  entry_id: "entry",
  status: "draft",
  lifecycle_revision: 1,
  has_unpublished_changes: true,
  current: null
};
const preview: NextPublicationPreview = {
  entry_id: "entry",
  revision: 2,
  lifecycle_revision: 1,
  preview_token: "a".repeat(64),
  can_publish: true,
  issues: [],
  warnings: [
    {
      node_id: "meaning",
      field: "audio_assets",
      message: "缺少音频，本次仅发布文本内容"
    }
  ]
};
const published: NextPublication = {
  id: "publication",
  entry_id: "entry",
  revision: 2,
  lifecycle_revision: 2,
  published_by_admin_id: "actor",
  published_at: "2026-11-16T00:00:00Z",
  snapshot: {
    draft: { schema_version: 1, headword: "centre", forms: [], meanings: [] },
    sentence_resources: [],
    relation_targets: []
  }
};
function props() {
  return {
    entryId: "entry",
    revision: 2,
    state,
    loading: false,
    stateError: null,
    dirty: false,
    disabled: false,
    canPublish: true,
    requests: {
      publicationPreview: vi.fn().mockResolvedValue(preview),
      publish: vi.fn().mockResolvedValue(published)
    },
    onBusyChange: vi.fn(),
    onRefresh: vi.fn(),
    onPublished: vi.fn().mockResolvedValue(undefined),
    onConflict: vi.fn()
  };
}
it("查看状态只轮询，明确准备后才允许启动配音", async () => {
  const p = props();
  p.requests.publicationPreview.mockResolvedValueOnce({
    ...preview,
    can_publish: false,
    issues: [
      {
        node_id: "entry",
        field: "form_audio_unprepared",
        message: "尚未准备配音"
      }
    ]
  });
  render(<PublicationPanel {...p} />);
  fireEvent.click(screen.getByRole("button", { name: "查看检查状态" }));
  await screen.findByText("尚未准备配音");
  expect(p.requests.publicationPreview.mock.calls).toEqual([
    [
      "entry",
      {
        poll_only: true,
        base_revision: 2,
        base_lifecycle_revision: 1
      }
    ]
  ]);
  fireEvent.click(screen.getByRole("button", { name: "复核并准备配音" }));
  await screen.findByRole("button", { name: "确认发布" });
  expect(p.requests.publicationPreview).toHaveBeenNthCalledWith(
    2,
    "entry",
    expect.objectContaining({ poll_only: false })
  );
  expect(p.requests.publish).not.toHaveBeenCalled();
});

async function openResults() {
  fireEvent.click(
    await screen.findByRole("button", { name: /^查看(检查结果|详情)$/ })
  );
  return screen.findByRole("dialog", { name: /发布检查/ });
}
async function check() {
  if (screen.queryByRole("button", { name: /^查看(检查结果|详情)$/ })) {
    await openResults();
    fireEvent.click(screen.getByText("重新复核与配音"));
  }

  fireEvent.click(screen.getByRole("button", { name: "复核并准备配音" }));
  await screen.findByRole("button", { name: "确认发布" });
}

it("shows follow-along readiness separately from text publication and locates the missing base audio", async () => {
  const p = props();
  p.requests.publicationPreview.mockResolvedValueOnce({
    ...preview,
    follow_along_readiness: [
      { locale: "en-GB", state: "ready" },
      {
        locale: "en-US",
        state: "missing_source",
        form_id: "base",
        pronunciation_id: "reading"
      }
    ]
  });
  const locate = vi.fn();
  render(<PublicationPanel {...p} onLocateIssue={locate} />);
  await check();
  await openResults();
  expect(screen.getByText("英式可跟读")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "配置美式示范音" }));
  expect(locate).toHaveBeenCalledWith(
    expect.objectContaining({
      node_id: "reading",
      target_locale: "en-US",
      field: "follow_along_readiness"
    })
  );
});

describe("逐条确认例句", () => {
  const usage = {
    node_id: "gb-variant",
    field: "sentence_usage_review",
    message: "请核对英式例句用法",
    meaning_id: "meaning-1",
    sentence_id: "sentence-1",
    variant_id: "gb-variant",
    target_locale: "en-GB" as const,
    review_item_id: "review-usage",
    content_version: "usage-version"
  };
  const translation = {
    ...usage,
    node_id: "us-translation",
    field: "sentence_translation_review",
    message: "请核对美式例句译文",
    variant_id: "us-variant",
    translation_id: "us-translation",
    target_locale: "en-US" as const,
    review_item_id: "review-translation",
    content_version: "translation-version"
  };
  const describeReview = (issue: { node_id: string }) =>
    issue.node_id === usage.node_id
      ? {
          label: "词义 1 · 英式英语例句用法",
          original: "We met at the centre."
        }
      : {
          label: "词义 1 · 美式英语例句译文",
          original: "We met at the center.",
          translation: "我们在中心见面。"
        };
  const result = (item: typeof usage | typeof translation) => ({
    review_item_id: item.review_item_id,
    content_version: item.content_version,
    confirmed: true
  });

  it("只确认当前一项，仍有疑点时禁止发布，全部通过后仍需人工确认发布", async () => {
    const p = props();
    p.requests.publicationPreview
      .mockResolvedValueOnce({
        ...preview,
        can_publish: false,
        issues: [usage, translation]
      })
      .mockResolvedValueOnce({
        ...preview,
        can_publish: false,
        issues: [translation]
      })
      .mockResolvedValueOnce({ ...preview, preview_token: "c".repeat(64) });
    const confirmReviewItem = vi
      .fn()
      .mockResolvedValueOnce(result(usage))
      .mockResolvedValueOnce(result(translation));
    render(
      <PublicationPanel
        {...p}
        confirmReviewItem={confirmReviewItem}
        describeReview={describeReview}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "复核并准备配音" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "2 项例句待确认" })
    );
    const first = await screen.findByRole("button", {
      name: /确认此项.*英式英语/
    });
    expect(screen.getByText("We met at the centre.")).toBeVisible();
    expect(screen.queryByText("我们在中心见面。")).toBeNull();
    const pointer = { clientX: 310, clientY: 220, detail: 1 };
    fireEvent.click(first, pointer);
    fireEvent.click(first, pointer);
    await waitFor(() =>
      expect(screen.queryByText(usage.message)).not.toBeInTheDocument()
    );
    expect(confirmReviewItem).toHaveBeenCalledExactlyOnceWith(
      "entry",
      usage.review_item_id,
      {
        request_id: expect.any(String),
        base_revision: 2,
        content_version: usage.content_version
      }
    );
    expect(p.requests.publicationPreview).toHaveBeenNthCalledWith(2, "entry", {
      base_revision: 2,
      base_lifecycle_revision: 1,
      poll_only: true
    });
    expect(await screen.findByText(translation.message)).toBeVisible();
    expect(screen.getByText("我们在中心见面。")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "确认发布" })
    ).not.toBeInTheDocument();
    const nextReview = screen.getByRole("button", {
      name: /确认此项.*美式英语/
    });
    fireEvent.click(nextReview, { ...pointer, detail: 2 });
    expect(confirmReviewItem).toHaveBeenCalledTimes(1);
    fireEvent.click(nextReview);
    expect(
      await screen.findByRole("button", { name: "确认发布" })
    ).toBeEnabled();
    expect(confirmReviewItem.mock.lastCall).toEqual([
      "entry",
      translation.review_item_id,
      expect.objectContaining({ content_version: translation.content_version })
    ]);
    expect(p.requests.publish).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "确认发布" }));
    expect(p.requests.publish.mock.lastCall?.[1]).toMatchObject({
      preview_token: "c".repeat(64)
    });
  });

  it("确认响应丢失时保留原请求，过期冲突作废旧确认并要求重新检查", async () => {
    const p = props();
    p.requests.publicationPreview.mockResolvedValue({
      ...preview,
      can_publish: false,
      issues: [translation]
    });
    const confirmReviewItem = vi
      .fn()
      .mockRejectedValueOnce(new Error("连接中断"))
      .mockRejectedValueOnce(
        new HttpError(409, "例句版本已变化", [], "revision_conflict")
      );
    render(
      <PublicationPanel
        {...p}
        confirmReviewItem={confirmReviewItem}
        describeReview={describeReview}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: "复核并准备配音" }));
    fireEvent.click(
      await screen.findByRole("button", { name: "1 项例句待确认" })
    );
    const confirm = await screen.findByRole("button", {
      name: /确认此项.*美式英语/
    });
    fireEvent.click(confirm);
    await screen.findByText(/连接中断/);
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    await waitFor(() => expect(p.onConflict).toHaveBeenCalledOnce());
    expect(confirmReviewItem.mock.calls[1]).toEqual(
      confirmReviewItem.mock.calls[0]
    );
    expect(
      screen.queryByRole("button", { name: /确认此项/ })
    ).not.toBeInTheDocument();
    expect(p.requests.publish).not.toHaveBeenCalled();
  });
});

describe("新版发布确认", () => {
  it("同一条音频提醒按位置展示并分别定位，未知节点仍允许确认发布", async () => {
    const p = props();
    const uk = { ...preview.warnings[0]!, node_id: "uk" };
    const us = { ...uk, node_id: "us" };
    const unknown = { ...uk, node_id: "unknown", message: "其他发布提醒" };
    p.requests.publicationPreview.mockResolvedValueOnce({
      ...preview,
      warnings: [uk, us, unknown]
    });
    const locate = vi.fn();
    render(
      <PublicationPanel
        {...p}
        onLocateIssue={locate}
        describeWarning={(issue) =>
          issue.node_id === "uk"
            ? { label: "词义 1 · 英式英语释义", canLocate: true }
            : issue.node_id === "us"
              ? { label: "词义 1 · 美式英语释义", canLocate: true }
              : undefined
        }
      />
    );
    await check();
    await openResults();
    expect(screen.getByText(unknown.message)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: /英式英语释义/ }));
    await openResults();
    fireEvent.click(screen.getByRole("button", { name: /美式英语释义/ }));
    expect(locate.mock.calls).toEqual([[uk], [us]]);
    expect(screen.getByRole("button", { name: "确认发布" })).toBeEnabled();
  });

  it("先检查已保存版本，展示音频提醒，显式确认才发布并回读", async () => {
    const p = props();
    render(<PublicationPanel {...p} />);
    await check();
    expect(p.requests.publicationPreview).toHaveBeenCalledWith("entry", {
      poll_only: false,
      base_revision: 2,
      base_lifecycle_revision: 1
    });
    await openResults();
    expect(screen.getByText("发布提醒")).toBeVisible();
    expect(screen.getByText("缺少音频，本次仅发布文本内容")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "关闭" }));
    const result = screen.getByRole("region", { name: "发布检查结果" });
    expect(result).toContainElement(
      screen.getByRole("button", { name: "确认发布" })
    );
    await check();
    expect(p.requests.publicationPreview).toHaveBeenCalledTimes(2);
    expect(p.requests.publish).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "确认发布" }));
    await waitFor(() => expect(p.onPublished).toHaveBeenCalledWith(published));
    expect(p.requests.publish).toHaveBeenCalledWith(
      "entry",
      expect.objectContaining({
        base_revision: 2,
        base_lifecycle_revision: 1,
        preview_token: preview.preview_token,
        request_id: expect.any(String)
      })
    );
    await waitFor(() => expect(p.onBusyChange).toHaveBeenLastCalledWith(false));
  });
  it("用户检查后轮询准备状态，失败停止轮询，显式重试通过后才能确认", async () => {
    const p = props();
    const response = (field: string, message: string) => ({
      ...preview,
      can_publish: false,
      issues: [{ field, node_id: "form", message }],
      warnings: []
    });
    p.requests.publicationPreview
      .mockResolvedValueOnce(
        response("form_audio_preparing", "正在准备词形音频")
      )
      .mockResolvedValueOnce(response("form_audio_failed", "服务暂不可用"))
      .mockResolvedValueOnce(preview);
    const locate = vi.fn();
    render(<PublicationPanel {...p} onLocateIssue={locate} />);
    expect(p.requests.publicationPreview).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "复核并准备配音" }));
    await screen.findByText("正在准备词形音频");
    expect(screen.queryByRole("button", { name: "确认发布" })).toBeNull();
    const retry = await screen.findByRole(
      "button",
      { name: "重试准备词形音频" },
      { timeout: 5500 }
    );
    expect(p.requests.publicationPreview).toHaveBeenNthCalledWith(2, "entry", {
      base_revision: 2,
      base_lifecycle_revision: 1,
      poll_only: true
    });
    fireEvent.click(screen.getByRole("button", { name: "服务暂不可用" }));
    expect(locate).toHaveBeenCalledWith({
      field: "form_audio_failed",
      node_id: "form",
      message: "服务暂不可用"
    });
    expect(screen.queryByRole("button", { name: "确认发布" })).toBeNull();
    fireEvent.click(retry);
    await screen.findByRole("button", { name: "确认发布" });
    expect(p.requests.publicationPreview).toHaveBeenNthCalledWith(3, "entry", {
      poll_only: false,
      base_revision: 2,
      base_lifecycle_revision: 1
    });
    expect(p.requests.publish).not.toHaveBeenCalled();
  });
  it("刷新只查询同账户同版本已发起的准备，切换账户或修订不启动任务", async () => {
    const p = props();
    p.requests.publicationPreview.mockResolvedValueOnce({
      ...preview,
      can_publish: false,
      issues: [
        {
          field: "form_audio_preparing",
          node_id: "form",
          message: "正在准备词形音频"
        }
      ]
    });
    const first = render(<PublicationPanel {...p} accountId="author" />);
    fireEvent.click(screen.getByRole("button", { name: "复核并准备配音" }));
    await screen.findByText("正在准备词形音频");
    first.unmount();
    const other = render(<PublicationPanel {...p} accountId="another" />);
    other.rerender(<PublicationPanel {...p} accountId="author" revision={3} />);
    expect(p.requests.publicationPreview).toHaveBeenCalledTimes(1);
    other.rerender(<PublicationPanel {...p} accountId="author" />);
    await screen.findByRole("button", { name: "确认发布" });
    expect(p.requests.publicationPreview).toHaveBeenCalledTimes(2);
    expect(p.requests.publicationPreview).toHaveBeenLastCalledWith("entry", {
      base_revision: 2,
      base_lifecycle_revision: 1,
      poll_only: true
    });
  });
  it("后台准备记录失效时引导重新检查，避免将整词条定位到无关内容", async () => {
    const p = props();
    p.requests.publicationPreview.mockResolvedValueOnce({
      ...preview,
      can_publish: false,
      issues: [
        {
          field: "form_audio_unprepared",
          node_id: "entry",
          message: "请检查发布以准备词形配音"
        }
      ]
    });
    render(<PublicationPanel {...p} onLocateIssue={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "复核并准备配音" }));
    expect(await screen.findByText("请检查发布以准备词形配音")).toBeVisible();
    expect(
      screen.queryByRole("button", { name: "请检查发布以准备词形配音" })
    ).toBeNull();
    expect(screen.queryByRole("button", { name: "确认发布" })).toBeNull();
    expect(
      screen.getByRole("button", { name: "复核并准备配音" })
    ).toBeEnabled();
  });
  it("请求未结束时拒绝重复点击，未知结果按原请求重试，回读失败也保持同一身份", async () => {
    const p = props();
    let reject!: (reason: Error) => void;
    p.requests.publish.mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        })
    );
    p.onPublished.mockRejectedValueOnce(new Error("read failed"));
    render(<PublicationPanel {...p} />);
    await check();
    const button = screen.getByRole("button", { name: "确认发布" });
    fireEvent.click(button);
    fireEvent.click(button);
    expect(p.requests.publish).toHaveBeenCalledTimes(1);
    await act(async () => reject(new Error("network")));
    fireEvent.click(
      await screen.findByRole("button", { name: "重试确认发布结果" })
    );
    await waitFor(() => expect(p.onPublished).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "重试确认发布结果" })
      ).toBeEnabled()
    );
    fireEvent.click(screen.getByRole("button", { name: "重试确认发布结果" }));
    await waitFor(() => expect(p.onPublished).toHaveBeenCalledTimes(2));
    const commands = p.requests.publish.mock.calls.map((call) => call[1]);
    expect(commands).toHaveLength(3);
    expect(
      commands.every(
        (input) => JSON.stringify(input) === JSON.stringify(commands[0])
      )
    ).toBe(true);
  });
  it("草稿变化废弃确认，未保存、无权限或状态读取失败均不能发布", async () => {
    const p = props();
    const view = render(<PublicationPanel {...p} />);
    await check();
    view.rerender(<PublicationPanel {...p} dirty />);
    expect(screen.queryByRole("button", { name: "确认发布" })).toBeNull();
    expect(screen.queryByRole("button", { name: "复核并准备配音" })).toBeNull();
    view.rerender(<PublicationPanel {...p} canPublish={false} />);
    expect(screen.queryByRole("button", { name: "复核并准备配音" })).toBeNull();
    view.rerender(<PublicationPanel {...p} stateError={new Error("failed")} />);
    expect(
      screen.getByRole("button", { name: "复核并准备配音" })
    ).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "重试" }));
    expect(p.onRefresh).toHaveBeenCalledTimes(1);
    expect(p.requests.publish).not.toHaveBeenCalled();
  });
  it("关联例句更新时作废同一词条修订的发布令牌", async () => {
    const p = props();
    const view = render(
      <PublicationPanel {...p} sentenceRevisionKey="sentence:3" />
    );
    await check();
    view.rerender(<PublicationPanel {...p} sentenceRevisionKey="sentence:4" />);
    expect(
      screen.queryByRole("button", { name: "确认发布" })
    ).not.toBeInTheDocument();
    expect(p.requests.publish).not.toHaveBeenCalled();
  });

  it("阻塞项禁止确认；版本冲突清除旧令牌并进入比较流程", async () => {
    const p = props();
    const equivalentIssue = {
      node_id: "meaning",
      field: "equivalents",
      message: "请填写所属媒介语言的解释或译词，或明确无对应译词"
    };
    p.requests.publicationPreview.mockResolvedValueOnce({
      ...preview,
      can_publish: false,
      issues: [
        { node_id: "meaning", field: "level", message: "请选择词义等级" },
        equivalentIssue
      ]
    });
    p.requests.publish.mockRejectedValueOnce(
      new HttpError(409, "expired", [], "revision_conflict")
    );
    const locate = vi.fn();
    render(<PublicationPanel {...p} onLocateIssue={locate} />);
    fireEvent.click(screen.getByRole("button", { name: "复核并准备配音" }));
    await openResults();
    fireEvent.click(
      await screen.findByRole("button", { name: "请选择词义等级" })
    );
    expect(locate).toHaveBeenCalledWith({
      node_id: "meaning",
      field: "level",
      message: "请选择词义等级"
    });
    await openResults();
    fireEvent.click(
      screen.getByRole("button", { name: "请填写所属媒介语言的解释或常见译词" })
    );
    expect(locate).toHaveBeenCalledWith(equivalentIssue);
    expect(screen.queryByRole("button", { name: "确认发布" })).toBeNull();
    await check();
    fireEvent.click(screen.getByRole("button", { name: "确认发布" }));
    await waitFor(() => expect(p.onConflict).toHaveBeenCalledTimes(1));
    expect(screen.queryByRole("button", { name: "确认发布" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "重试确认发布结果" })
    ).toBeNull();
  });
  it("未知结果期间撤销发布权，仍能重试原请求并按服务端拒绝解除锁定", async () => {
    const p = props();
    p.requests.publish.mockRejectedValueOnce(new Error("network"));
    p.requests.publish.mockRejectedValueOnce(
      new HttpError(403, "已撤销发布权限")
    );
    const view = render(<PublicationPanel {...p} />);
    await check();
    fireEvent.click(screen.getByRole("button", { name: "确认发布" }));
    await screen.findByText(/发布结果尚未确认/);
    view.rerender(<PublicationPanel {...p} canPublish={false} />);
    fireEvent.click(screen.getByRole("button", { name: "重试确认发布结果" }));
    await screen.findByText("已撤销发布权限");
    expect(p.requests.publish.mock.calls[1]![1]).toEqual(
      p.requests.publish.mock.calls[0]![1]
    );
    await waitFor(() => expect(p.onBusyChange).toHaveBeenLastCalledWith(false));
    expect(
      screen.queryByRole("button", { name: "重试确认发布结果" })
    ).toBeNull();
  });

  it("未知结果重试遇到版本冲突时先回读，已发布则确认原请求完成", async () => {
    const p = props();
    p.requests.publish.mockRejectedValueOnce(new Error("network"));
    p.requests.publish.mockRejectedValueOnce(
      new HttpError(409, "版本已变化", [], "revision_conflict")
    );
    p.onRefresh.mockResolvedValue({
      data: {
        ...state,
        status: "published",
        lifecycle_revision: 2,
        has_unpublished_changes: false,
        current: published
      }
    });
    render(<PublicationPanel {...p} />);
    await check();
    fireEvent.click(screen.getByRole("button", { name: "确认发布" }));
    await screen.findByText(/发布结果尚未确认/);
    fireEvent.click(screen.getByRole("button", { name: "重试确认发布结果" }));
    await waitFor(() => expect(p.onPublished).toHaveBeenCalledWith(published));
    expect(p.onRefresh).toHaveBeenCalledTimes(1);
    expect(p.onConflict).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "重试确认发布结果" })
    ).toBeNull();
  });
});

it("检查结果可展开和关闭，查看提醒不会重提配音，撤权立即收起", async () => {
  const p = props();
  const ui = render(<PublicationPanel {...p} />);
  fireEvent.click(screen.getByRole("button", { name: "查看检查状态" }));
  const details = await screen.findByRole("button", { name: "查看详情" });
  fireEvent.click(details);
  expect(
    await screen.findByRole("dialog", { name: /发布检查/ })
  ).toHaveTextContent("缺少音频");
  expect(p.requests.publicationPreview).toHaveBeenCalledOnce();
  expect(p.requests.publish).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "关闭" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  fireEvent.click(details);
  ui.rerender(<PublicationPanel {...p} canPublish={false} />);
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.queryByRole("button", { name: "确认发布" })).toBeNull();
});

it("从快速状态检查过渡到发布时不接收相同位置的连续点击", async () => {
  const p = props();
  render(<PublicationPanel {...p} />);
  const checkButton = screen.getByRole("button", { name: "查看检查状态" });
  fireEvent.click(checkButton, { detail: 1, clientX: 100, clientY: 10 });
  const confirm = await screen.findByRole("button", { name: "确认发布" });
  fireEvent.click(confirm, { detail: 2, clientX: 100, clientY: 10 });
  expect(p.requests.publish).not.toHaveBeenCalled();
  fireEvent.click(confirm, { detail: 1, clientX: 630, clientY: 10 });
  expect(p.requests.publish).toHaveBeenCalledOnce();
});

it("回读线上版本与草稿一致后保留已发布提示，新改动会使提示失效", () => {
  const p = props();
  const state = {
    ...p.state,
    status: "published" as const,
    lifecycle_revision: 2,
    current: published,
    has_unpublished_changes: false
  };
  const open = vi.fn();
  const { rerender } = render(
    <PublicationPanel {...p} state={state} onViewPublished={open} />
  );
  expect(screen.getByText(/已核实线上版本 v2/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "查看已发布版本" }));
  expect(open).toHaveBeenCalledOnce();
  expect(p.requests.publish).not.toHaveBeenCalled();
  rerender(<PublicationPanel {...p} state={state} dirty />);
  expect(screen.queryByText(/已核实线上版本/)).toBeNull();
  rerender(
    <PublicationPanel
      {...p}
      state={{ ...state, has_unpublished_changes: true }}
    />
  );
  expect(screen.queryByText(/已核实线上版本/)).toBeNull();
});

it("检查服务短暂中断给出重试方式，保留只查询的恢复操作", async () => {
  const p = props();
  p.requests.publicationPreview.mockRejectedValueOnce(
    new HttpError(502, "Bad Gateway")
  );
  render(<PublicationPanel {...p} />);
  fireEvent.click(screen.getByRole("button", { name: "查看检查状态" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/检查.*重试/);
  fireEvent.click(screen.getByRole("button", { name: "查看检查状态" }));
  expect(await screen.findByRole("button", { name: "确认发布" })).toBeEnabled();
  expect(p.requests.publicationPreview.mock.calls[1]?.[1]).toMatchObject({
    poll_only: true
  });
  expect(p.requests.publish).not.toHaveBeenCalled();
});

it("配音失败在检查详情中单列阻塞原因，跟读提醒不重复同一错误", async () => {
  const p = props();
  const message = "英式原形配音失败";
  const issue = { field: "form_audio_failed", node_id: "reading", message };
  p.requests.publicationPreview.mockResolvedValue({
    ...preview,
    can_publish: false,
    issues: [issue],
    follow_along_readiness: ["en-GB", "en-US"].map((locale) => ({
      locale,
      state: "unavailable",
      message
    }))
  });
  const locate = vi.fn();
  render(<PublicationPanel {...p} onLocateIssue={locate} />);
  fireEvent.click(screen.getByRole("button", { name: "查看检查状态" }));
  const drawer = await openResults();
  expect(drawer).toHaveTextContent("词形音频准备失败");
  expect(drawer.textContent?.split(message)).toHaveLength(2);
  fireEvent.click(within(drawer).getByRole("button", { name: message }));
  expect(locate).toHaveBeenCalledWith(issue);
  expect(p.requests.publish).not.toHaveBeenCalled();
});

it("已归档词条不展示启动复核的操作和额度提示", () => {
  const p = props();
  render(
    <PublicationPanel
      {...p}
      disabled
      state={{ ...p.state, status: "archived" }}
    />
  );
  expect(screen.getByRole("heading", { name: "已归档" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "复核并准备配音" })).toBeNull();
  expect(screen.queryByText(/使用语音合成额度/)).toBeNull();
  expect(p.requests.publicationPreview).not.toHaveBeenCalled();
});
it("同一修订再次检查通过后明确说明将重新发布，仍须人工确认", async () => {
  const p = props();
  p.requests.publicationPreview.mockResolvedValue({
    ...preview,
    lifecycle_revision: 2
  });
  render(
    <PublicationPanel
      {...p}
      state={{
        ...p.state,
        status: "published",
        current: published,
        lifecycle_revision: 2,
        has_unpublished_changes: false
      }}
    />
  );
  fireEvent.click(screen.getByRole("button", { name: "查看检查状态" }));
  expect(await screen.findByRole("button", { name: "确认发布" })).toBeEnabled();
  expect(screen.getByText(/将重新发布草稿 v2/)).toBeVisible();
  expect(p.requests.publish).not.toHaveBeenCalled();
});
