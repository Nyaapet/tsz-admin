import { describe, expect, it, vi } from "vitest";
import {
  createHttpClient,
  createLexiconNextEndpoints,
  createLexiconWorkspace,
  HttpError
} from "@tsz/api-client";

const id = "00000000-0000-4000-8000-000000000001";
function setup() {
  const http = createHttpClient({ baseUrl: "/api/v1/admin" });
  const shared = createLexiconNextEndpoints(http);
  const session = vi.fn(() => 1);
  return {
    client: createLexiconWorkspace(http, shared, session),
    shared,
    session,
    get: vi.spyOn(http, "get")
  };
}
const capabilities = {
  schema_version: 1,
  language_rules_version: "lexicon-next-en-zh-1",
  manual_drafts: true,
  generation: false,
  publishing: true,
  languages: []
};

describe("新版词库轻量读取", () => {
  it("只对基础能力省略生成探测头，且不会改掉原实例的协商头", async () => {
    const { client, get } = setup();
    get.mockResolvedValue(capabilities);
    await client.manualCapabilities();
    await client.capabilities();
    const [manual, full] = get.mock.calls.map(
      ([, options]) => new Headers(options?.headers)
    );
    expect(manual!.has("x-tsz-next-generation")).toBe(false);
    expect(full!.get("x-tsz-next-generation")).toBe("v1");
    expect(manual!.get("x-tsz-next-create-idempotency")).toBe("v1");
    expect(manual!.get("x-tsz-next-definitions")).toBe("v1");
  });
  it("首次写入等候共享实例协商，切换账号后不得以新账号提交", async () => {
    const { client, get, session, shared } = setup();
    let done!: () => void;
    get.mockReturnValue(
      new Promise((resolve) => {
        done = () => resolve(capabilities);
      })
    );
    const save = vi.spyOn(shared, "save");
    const reading = client.capabilities();
    const writing = client.save(id, {
      expected_revision: 1,
      draft: { schema_version: 1, headword: "centre", forms: [], senses: [] }
    });
    expect(save).not.toHaveBeenCalled();
    session.mockReturnValue(2);
    done();
    await reading;
    await expect(writing).rejects.toThrow();
    expect(save).not.toHaveBeenCalled();
    expect(get).toHaveBeenCalledTimes(1);
  });
  it("过渡部署只探测一次缺失路由，窗口到期后能够自动恢复", async () => {
    const { client, get } = setup();
    const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
    try {
      get
        .mockRejectedValueOnce(new HttpError(404, "missing"))
        .mockResolvedValue({ items: [] });
      expect(await client.entryStates([id])).toBeUndefined();
      expect(await client.entryStates([id])).toBeUndefined();
      expect(get).toHaveBeenCalledTimes(1);
      clock.mockReturnValue(62000);
      expect(await client.entryStates([id])).toEqual([]);
    } finally {
      clock.mockRestore();
    }
  });
  it("权限错误不能回退为草稿读取，校验拒绝缺失或重复的例句版本", async () => {
    const { client, get } = setup();
    const row = {
      entry_id: id,
      status: "draft",
      revision: 2,
      lifecycle_revision: 1,
      medium_locale: "zh-Hans",
      current: null,
      has_unpublished_changes: true
    };
    get
      .mockRejectedValueOnce(new HttpError(403, "denied"))
      .mockResolvedValueOnce({ items: [row] })
      .mockResolvedValueOnce({
        items: [
          {
            ...row,
            sentence_revisions: [
              { id, revision: 2 },
              { id, revision: 3 }
            ]
          }
        ]
      });
    await expect(client.entryStates([id], true)).rejects.toMatchObject({
      status: 403
    });
    await expect(client.entryStates([id], true)).rejects.toThrow();
    await expect(client.entryStates([id], true)).rejects.toThrow();
  });
});
