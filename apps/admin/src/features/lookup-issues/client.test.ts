import { describe, expect, it, vi } from "vitest";
import { createHttpClient, createLookupIssuesEndpoints } from "@tsz/api-client";

describe("查词问题客户端", () => {
  it("按类别、状态、负责人和页码请求队列", async () => {
    const http = createHttpClient({ baseUrl: "/api/v1/admin" });
    const get = vi.spyOn(http, "get").mockResolvedValue({
      items: [],
      pagination: { total: 0, total_pages: 0, page: 2, page_size: 20 }
    });
    await createLookupIssuesEndpoints(http).list({
      category: "missing_word",
      status: "pending",
      assignee_id: "admin",
      page: 2,
      page_size: 20
    });
    const url = new URL(get.mock.calls[0]![0], "https://example.test");
    expect(url.pathname).toBe("/lexicon-next/lookup-issues");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      category: "missing_word",
      status: "pending",
      assignee_id: "admin",
      page: "2",
      page_size: "20"
    });
  });

  it("更新提交当前版本和处理理由", async () => {
    const http = createHttpClient({ baseUrl: "/api/v1/admin" });
    const patch = vi.spyOn(http, "patch").mockResolvedValue({
      id: "issue-id",
      category: "missing_word",
      status: "in_progress",
      revision: 4,
      term: "apple",
      entry_id: null,
      publication_id: null,
      target_id: null,
      assignee_id: null,
      reason: "已确认缺词",
      report_count: 1,
      created_at: "2026-12-17T00:00:00Z",
      updated_at: "2026-12-17T00:00:00Z"
    });
    await createLookupIssuesEndpoints(http).update("issue-id", {
      expected_revision: 3,
      status: "in_progress",
      reason: "已确认缺词"
    });
    expect(patch).toHaveBeenCalledWith("/lexicon-next/lookup-issues/issue-id", {
      expected_revision: 3,
      status: "in_progress",
      reason: "已确认缺词"
    });
  });

  it("拒绝无法识别的状态和错误记录版本", async () => {
    const http = createHttpClient({ baseUrl: "/api/v1/admin" });
    vi.spyOn(http, "get").mockResolvedValue({
      items: [{ id: "bad", status: "unexpected", revision: 0 }],
      pagination: { total: 1, total_pages: 1, page: 1, page_size: 20 }
    });
    await expect(createLookupIssuesEndpoints(http).list({})).rejects.toThrow(
      "查词问题响应不符合接口契约"
    );
  });

  it("接受 OpenAPI 允许省略的可空定位字段", async () => {
    const http = createHttpClient({ baseUrl: "/api/v1/admin" });
    vi.spyOn(http, "get").mockResolvedValue({
      items: [
        {
          id: "issue-id",
          category: "missing_word",
          status: "pending",
          revision: 1,
          report_count: 1,
          created_at: "2026-12-17T00:00:00Z",
          updated_at: "2026-12-17T00:00:00Z"
        }
      ],
      pagination: { total: 1, total_pages: 1, page: 1, page_size: 20 }
    });
    await expect(
      createLookupIssuesEndpoints(http).list({})
    ).resolves.toMatchObject({
      items: [{ id: "issue-id" }]
    });
  });
});
