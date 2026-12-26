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
    post: vi.spyOn(http, "post"),
    put: vi.spyOn(http, "put"),
    client: createLexiconWorkspace(http, shared, session),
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
  it("negotiates readiness without requiring the new field from older servers", async () => {
    const { client, post } = setup();
    const legacy = {
      entry_id: id,
      revision: 1,
      lifecycle_revision: 1,
      preview_token: "a".repeat(64),
      can_publish: true,
      issues: [],
      warnings: []
    };
    const readiness = [
      { locale: "en-GB", state: "ready" },
      { locale: "en-US", state: "missing_source", form_id: id }
    ];
    const input = { base_revision: 1, base_lifecycle_revision: 1 };
    post
      .mockResolvedValueOnce(legacy)
      .mockResolvedValueOnce({ ...legacy, follow_along_readiness: readiness })
      .mockResolvedValueOnce({
        ...legacy,
        follow_along_readiness: [readiness[0], readiness[0]]
      });
    await expect(client.publicationPreview(id, input)).resolves.toEqual(legacy);
    await expect(client.publicationPreview(id, input)).resolves.toEqual({
      ...legacy,
      follow_along_readiness: readiness
    });
    expect(
      new Headers(post.mock.calls[0]?.[2]?.headers).get(
        "x-tsz-follow-along-readiness"
      )
    ).toBe("v1");
    await expect(client.publicationPreview(id, input)).rejects.toThrow(
      "跟读发布检查响应"
    );
  });

  it("按需读取本轮词形配音，拒绝损坏的引用和来自其他口音的未知字段", async () => {
    const { client, post } = setup();
    const clip = { target_id: id, locale: "en-GB", asset_id: id };
    const base = {
      entry_id: id,
      revision: 1,
      lifecycle_revision: 1,
      preview_token: "a".repeat(64),
      can_publish: true,
      issues: [],
      warnings: []
    };
    const input = { base_revision: 1, base_lifecycle_revision: 1 };
    const response = { ...base, prepared_form_audio: [clip] };
    post.mockResolvedValueOnce(response);
    await expect(client.publicationPreview(id, input)).resolves.toEqual(
      response
    );
    expect(
      new Headers(post.mock.calls[0]?.[2]?.headers).get(
        "X-TSZ-Next-Form-Audio-Preview"
      )
    ).toBe("v1");
    for (const bad of [
      { ...clip, locale: "bad" },
      { ...clip, asset_id: "not-an-id" },
      { ...clip, url: "unexpected" },
      null
    ]) {
      post.mockResolvedValueOnce({ ...base, prepared_form_audio: [bad] });
      await expect(client.publicationPreview(id, input)).rejects.toThrow();
    }
  });
  it("生成探测失败时仍可直接创建和保存，写入遵守手工协商结果", async () => {
    const { client, get, post, put } = setup();
    get
      .mockResolvedValueOnce(capabilities)
      .mockRejectedValue(new Error("probe failed"));
    await client.manualCapabilities();
    await expect(client.capabilities()).rejects.toThrow("probe failed");
    const sent = new Error("transport reached");
    post.mockRejectedValue(sent);
    put.mockRejectedValue(sent);
    await expect(
      client.create({
        target_language: "en",
        medium_locale: "zh-Hans",
        kind: "word",
        headword: "centre"
      })
    ).rejects.toBe(sent);
    const draft = {
      schema_version: 1 as const,
      headword: "centre",
      forms: [],
      meanings: []
    };
    await expect(client.save(id, { expected_revision: 1, draft })).rejects.toBe(
      sent
    );
    await expect(
      client.save(id, {
        expected_revision: 1,
        draft: {
          ...draft,
          meanings: [
            {
              id,
              part_of_speech: "noun",
              form_group_ids: [],
              definitions: [],
              equivalents: []
            }
          ]
        }
      })
    ).rejects.toThrow("专用词形");
    expect(put).toHaveBeenCalledOnce();
    expect(get).toHaveBeenCalledTimes(2);
  });
  it("首次写入等候共享实例协商，切换账号后不得以新账号提交", async () => {
    const { client, get, session, put } = setup();
    let done!: () => void;
    get.mockReturnValue(
      new Promise((resolve) => {
        done = () => resolve(capabilities);
      })
    );
    const reading = client.manualCapabilities();
    const writing = client.save(id, {
      expected_revision: 1,
      draft: { schema_version: 1, headword: "centre", forms: [], meanings: [] }
    });
    expect(put).not.toHaveBeenCalled();
    session.mockReturnValue(2);
    done();
    await reading;
    await expect(writing).rejects.toThrow();
    expect(put).not.toHaveBeenCalled();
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

it("词形助手只接受本次提问、当前版本、目标字段和真实资料对应的修改", async () => {
  const { client, post } = setup();
  const value = { spelling: "made up", dict_phonetic: "/meɪd ʌp/" };
  const input: import("@tsz/types").FormAssistantInput = {
    request_id: id,
    source_run_id: "source",
    candidate_revision: 1,
    generation: {
      run_id: id,
      base_revision: 1,
      headword: "make up",
      target: "en-GB",
      snapshot_id: "snapshot",
      sections: ["forms"],
      existing_pos: [],
      meanings: [],
      examples: []
    },
    target: {
      pos: "verb",
      form_type: "past_tense",
      dialect: "us",
      field: "dict_phonetic"
    },
    current: {
      form_type: "past_tense",
      is_regular: false,
      uk: value,
      us: value
    },
    question: "核对美音",
    history: []
  };
  const change = {
    dialect: "us",
    field: "dict_phonetic",
    before: value.dict_phonetic,
    after: "/meɪd ˈʌp/"
  };
  const valid = {
    request_id: id,
    candidate_revision: 1,
    result_type: "proposal",
    answer: "调整重音",
    changes: [change],
    sources: []
  };
  const signal = new AbortController().signal;
  post.mockResolvedValueOnce(valid);
  await expect(client.askFormCandidate(id, input, signal)).resolves.toEqual(
    valid
  );
  expect(post.mock.calls[0]?.[0]).toBe(
    `/lexicon-next/entries/${id}/generation/assistant`
  );
  for (const bad of [
    { request_id: "other" },
    { candidate_revision: 2 },
    { result_type: "answer" },
    { changes: [] },
    { changes: [change, change] },
    { changes: [{ ...change, before: "stale" }] },
    { changes: [{ ...change, dialect: "uk" }] },
    { changes: [{ ...change, field: "actual_pron" }] },
    {
      sources: [
        {
          source: "dictionary",
          status: "unavailable",
          excerpt: "",
          locator: ""
        }
      ]
    }
  ]) {
    post.mockResolvedValueOnce({ ...valid, ...bad });
    await expect(client.askFormCandidate(id, input, signal)).rejects.toThrow(
      "本次提问不符"
    );
  }
});

it("只有生成探测协商例句助手，旧后端缺字段仍可手动核对", async () => {
  const { get, client } = setup();
  get
    .mockResolvedValueOnce(capabilities)
    .mockResolvedValueOnce({ ...capabilities, example_review: true })
    .mockResolvedValueOnce(capabilities);
  await client.manualCapabilities();
  expect(await client.capabilities()).toMatchObject({ example_review: true });
  expect(
    new Headers(get.mock.calls[0]?.[1]?.headers).has(
      "x-tsz-next-example-review"
    )
  ).toBe(false);
  expect(
    new Headers(get.mock.calls[1]?.[1]?.headers).get(
      "x-tsz-next-example-review"
    )
  ).toBe("v1");
  expect((await client.capabilities()).example_review).toBeUndefined();
});
it("逐句助手拒绝过期、重复、越界或错误等级的修改", async () => {
  const { post, client } = setup();
  const input: import("@tsz/types").ExampleAssistantInput = {
    request_id: id,
    source_run_id: id,
    candidate_revision: 0,
    generation: {
      run_id: id,
      snapshot_id: "a".repeat(64),
      base_revision: 1,
      headword: "test",
      target: "en-GB",
      sections: ["examples"],
      meanings: [{ pos: "noun", gloss: "测试" }],
      existing_pos: [],
      examples: []
    },
    target: { index: 0 },
    current: { text: "A test.", level: "A1", translation: "" },
    history: [],
    question: "调整难度"
  };
  const signal = new AbortController().signal;
  const change = { field: "level", before: "A1", after: "A2" };
  const valid = {
    request_id: id,
    candidate_revision: 0,
    result_type: "proposal",
    answer: "调整为 A2",
    changes: [change],
    sources: []
  };
  post.mockResolvedValueOnce(valid);
  await expect(client.askExampleCandidate(id, input, signal)).resolves.toEqual(
    valid
  );
  expect(post.mock.calls[0]?.[0]).toBe(
    `/lexicon-next/entries/${id}/generation/example-assistant`
  );
  for (const bad of [
    { request_id: "old" },
    { candidate_revision: 1 },
    { changes: [change, change] },
    { changes: [{ ...change, before: "B2" }] },
    { changes: [{ ...change, after: "D1" }] },
    { changes: [{ field: "meaning", after: "bad" }] },
    { result_type: "answer" }
  ]) {
    post.mockResolvedValueOnce({ ...valid, ...bad });
    await expect(
      client.askExampleCandidate(id, input, signal)
    ).rejects.toThrow();
  }
});
