import { describe, expect, it } from "vitest";
import {
  V3_VALIDATION_ISSUE_CODES,
  type BindContactRequest,
  type UnbindContactRequest,
  type ContactVerificationCodeRequest,
  type ChangePasswordRequest
} from "@tsz/types";
import { createAdminEndpoints } from "./admin";
import runtimeSchemaBundle from "./admin-word-v3.runtime-schema.json";
import { createEndpoints } from "./endpoints";
import snapshot from "./openapi.snapshot.json";

// 契约测试:把 createEndpoints 实际发出的每条 (method, path) 与后端权威 spec 的
// 路径快照(openapi.snapshot.json,由 `pnpm --filter @tsz/api-client sync:openapi` 生成)对账。
//
// 为什么需要它:其余所有测试都把 http/api 层 mock 掉,只能证明「前端调了自己定义的路径」——
// 自证自话。臆造的路径、写错的方法、拼错的 URL,在那些 mock 测试里全是绿的,直到线上 404。
// 这里引入前端之外的事实来源(后端 spec)做证伪。
//
// 注意它抓的是「契约漂移」(路径/方法在 spec 里不存在),不是「后端实现缺口」
// (spec 有、服务器还没实现 → 仍会 404)。后者需要打真后端的冒烟测试,见 smoke。

const specPaths = snapshot.paths as Record<string, string[]>;
const IDEMPOTENT_LEXICON_OPERATIONS = [
  "post /admin/lexicon/sentences/{id}/publications",
  "post /admin/lexicon/sentences/{id}/publications/{publication_id}/rollback",
  "post /admin/lexicon/sentences/{id}/withdraw",
  "post /admin/lexicon/sentences/{id}/restore",
  "post /admin/lexicon/entries/archive-batch",
  "post /admin/lexicon/entries/delete-batch",
  "post /admin/lexicon/entries/restore-batch",
  "post /admin/lexicon/entries/{id}/archive",
  "post /admin/lexicon/entries/{id}/publications",
  "post /admin/lexicon/entries/{id}/publications/{publication_id}/restore-draft",
  "post /admin/lexicon/entries/{id}/publications/{publication_id}/rollback",
  "post /admin/lexicon/entries/{id}/restore",
  "post /admin/lexicon/entries/publications/batch"
] as const;

const SPELLING_MARKUP_OPERATIONS: readonly string[] = [
  "get /admin/lexicon/entries/{id}",
  "get /admin/lexicon/entries/{id}/publications",
  "get /admin/lexicon/entries/{id}/publications/{publication_id}",
  "put /admin/lexicon/entries/{id}/steps/forms",
  "put /admin/lexicon/entries/{id}/steps/meanings",
  "post /admin/lexicon/entries/{id}/publications",
  "post /admin/lexicon/entries/{id}/publications/{publication_id}/restore-draft",
  "post /admin/lexicon/entries/{id}/publications/{publication_id}/rollback",
  "post /admin/lexicon/entries/publications/batch",
  "post /admin/lexicon/entries/{id}/archive",
  "post /admin/lexicon/entries/{id}/restore",
  "post /admin/lexicon/entries/archive-batch",
  "post /admin/lexicon/entries/restore-batch"
];

const FORM_CONTENTS_OPERATIONS = [
  ...SPELLING_MARKUP_OPERATIONS,
  "post /admin/lexicon/entries/{id}/steps/forms/impact"
];

const WORDLIST_ANNOTATION_OPERATIONS = [
  "get /wordlists/{id}/items",
  "get /me/wordlists/{id}/items",
  "get /admin/wordlists/{id}/items",
  "get /admin/wordlists/{id}/review-requests/{request_id}/items"
];
const WORDLIST_CUSTOM_OPERATIONS: readonly string[] = [
  ...WORDLIST_ANNOTATION_OPERATIONS,
  "get /me/wordlists/{id}/edit",
  "get /me/wordlists/{id}/availability",
  "get /wordlists/{id}/availability"
];
const SENTENCE_FORMATTING_OPERATIONS: readonly string[] = [
  ...SPELLING_MARKUP_OPERATIONS,
  "get /admin/lexicon/sentences",
  "get /admin/lexicon/sentences/{id}",
  "post /admin/lexicon/sentences",
  "put /admin/lexicon/sentences/{id}",
  "get /admin/lexicon/sentences/{id}/publications",
  "get /admin/lexicon/sentences/{id}/publications/{publication_id}",
  "post /admin/lexicon/sentences/{id}/publications",
  "post /admin/lexicon/sentences/{id}/publications/{publication_id}/rollback",
  "post /admin/lexicon/sentences/{id}/withdraw",
  "post /admin/lexicon/sentences/{id}/restore",
  "get /wordlists/{id}/items",
  "get /me/wordlists/{id}/items",
  "get /admin/wordlists/{id}/items",
  "get /admin/wordlists/{id}/review-requests/{request_id}/items"
];

// 已知「后端尚未提供 / 待对接」的端点白名单。每条都必须真不在 spec 里——
// 等后端实现后,本测试会反过来要求你把它从这里删掉(见下方「台账保鲜」断言),
// 删掉后它就自动纳入正式校验。新增端点若既不在 spec 也不在此处,测试会红。
//
// 形如 "<method> <path>";路径里的占位段用 "_"(见下方 SENTINEL)。
const PENDING = new Set<string>([
  // ---- 后端已切换为 tsz-rust(重写进行中),spec 只含 auth 核心 7 条路由。 ----
  // 以下按 tsz-rust 落地节奏逐步从白名单移除(T 系列见 tsz-rust/docs/frontend-integration.md §6)。

  // 尚未提供的旧词库列表与评论接口。
  "get /words",
  "post /comments",
  // 角色治理尚未实现，页面保持未挂路由；统一权限目录已经实现，不在白名单中。
  "patch /admin/admins/_/role",
  "get /admin/roles",
  "post /admin/roles",
  "patch /admin/roles/_",
  "delete /admin/roles/_"
]);

// 调用端点函数时给位置参数填的哨兵值,使 `/wordlists/${id}` 这类模板渲染成 `/wordlists/_`。
const SENTINEL = "_";

/** 录下端点工厂真正发出的 (method, path),不触网。prefix 用于补回 baseUrl 里的段。 */
function collectCalls(
  factory: (http: never) => unknown,
  prefix = ""
): { method: string; path: string }[] {
  const calls: { method: string; path: string }[] = [];
  const record =
    (method: string) =>
    (path: string): unknown => {
      calls.push({ method, path: `${prefix}${path}` });
      // 永不 settle 的 Promise:有的端点在 http.* 结果上链 .then 做响应装配
      // (如 me),返回 undefined 会让链式调用同步炸掉;永挂起则链上回调
      // 永不执行——收集器只关心「发出的调用」,不关心响应。
      return new Promise(() => {});
    };
  const http = {
    get: record("get"),
    getBlob: record("get"),
    upload: record("post"),
    post: record("post"),
    postStream: record("post"),
    put: record("put"),
    patch: record("patch"),
    del: record("delete") // http.del → HTTP DELETE
  };

  // 遍历端点树,用哨兵参数调用每个函数,触发其内部的 http.* 记录。
  const walk = (node: unknown, name = "", parent = "") => {
    if (typeof node === "function") {
      (node as (...a: unknown[]) => unknown)(
        name === "previewContent"
          ? `/speech/previews/${"a".repeat(64)}/content`
          : name === "interactionStats" ||
              name === "interactionStates" ||
              name === "tipStates"
            ? [SENTINEL]
            : SENTINEL,
        name === "save" && parent === "lexiconNext"
          ? {
              expected_revision: 1,
              draft: {
                schema_version: 1,
                headword: SENTINEL,
                forms: [],
                senses: []
              }
            }
          : name === "customAudio" || name === "myCustomAudio"
            ? [SENTINEL]
            : SENTINEL,
        name === "reviewCustomAudio" ? [SENTINEL] : SENTINEL,
        SENTINEL
      );
    } else if (node && typeof node === "object") {
      Object.entries(node).forEach(([key, value]) => walk(value, key, name));
    }
  };
  walk(factory(http as never));
  return calls;
}

/** 把 spec 路径(可能含 {param})编成匹配具体路径的正则。 */
function specMatchers(): { re: RegExp; methods: Set<string> }[] {
  return Object.entries(specPaths).map(([path, methods]) => ({
    re: new RegExp(
      "^" + path.replace(/\{[^}]+\}/g, "[^/]+").replace(/[.]/g, "\\.") + "$"
    ),
    methods: new Set(methods)
  }));
}

function normalize(call: { method: string; path: string }) {
  const path = call.path.split("?")[0]!; // 去掉 query
  return { method: call.method, path, key: `${call.method} ${path}` };
}

// admin 端点绑定在 baseUrl=/api/v1/admin 上,相对路径须补回 /admin 前缀才能对上快照。
const calls = [
  ...collectCalls((http) => createEndpoints(http)),
  ...collectCalls((http) => createAdminEndpoints(http), "/admin")
];
const matchers = specMatchers();

function inSpec(method: string, path: string): boolean {
  return matchers.some((m) => m.methods.has(method) && m.re.test(path));
}

function collectComponentSchemaRefs(value: unknown): Set<string> {
  const prefix = "#/components/schemas/";
  const pending = [value];
  const refs = new Set<string>();

  while (pending.length > 0) {
    const current = pending.pop();
    if (Array.isArray(current)) {
      pending.push(...current);
      continue;
    }
    if (current === null || typeof current !== "object") continue;
    for (const [key, item] of Object.entries(current)) {
      if (key === "$ref" && typeof item === "string") {
        expect(item.startsWith(prefix), item).toBe(true);
        refs.add(item.slice(prefix.length));
      } else {
        pending.push(item);
      }
    }
  }

  return refs;
}

describe("用户注册地区独立资源契约", () => {
  it("独立 GET 返回必填可空城市与三种状态，不暴露 IP", () => {
    expect(specPaths["/admin/users/{id}/registration-region"]).toEqual(["get"]);
    const operation =
      snapshot.operationSchemas["get /admin/users/{id}/registration-region"];
    expect(operation.request).toBeNull();
    expect(operation.responses["200"]).toEqual({
      $ref: "#/components/schemas/UserRegistrationRegion"
    });
    expect(operation.responses).toHaveProperty("403");
    expect(operation.responses).toHaveProperty("404");
    const schema = snapshot.schemas.UserRegistrationRegion;
    expect(schema.additionalProperties).toBe(false);
    expect([...schema.required].sort()).toEqual(["city", "status"]);
    expect(Object.keys(schema.properties).sort()).toEqual(["city", "status"]);
    expect(schema.properties.city.type).toEqual(["string", "null"]);
    expect(schema.properties.status).toEqual({
      $ref: "#/components/schemas/RegistrationRegionStatus"
    });
    expect(snapshot.schemas.RegistrationRegionStatus.enum).toEqual([
      "resolved",
      "not_recorded",
      "unknown"
    ]);
  });
});

describe("后台用户学习配置契约", () => {
  it("用户资料复用学生学习配置，允许未配置或按基本资料权限省略", () => {
    const schema = snapshot.schemas.AdminAccountUserResponse;
    expect(schema.required).not.toContain("learning_settings");
    expect(schema.properties.learning_settings.oneOf).toHaveLength(2);
    expect(schema.properties.learning_settings.oneOf).toEqual(
      expect.arrayContaining([
        { type: "null" },
        expect.objectContaining({
          $ref: "#/components/schemas/LearningSettings"
        })
      ])
    );
    expect(schema.properties).not.toHaveProperty("level");
    expect(schema.properties).not.toHaveProperty("dialect");
  });
});

describe("个人学习配置契约", () => {
  it("真实读取为必填可空配置，保存严格成对字段并公开锁定错误", () => {
    expect(specPaths["/me"]).toContain("get");
    expect(specPaths["/me/learning-settings"]).toContain("put");
    expect(snapshot.schemas.MeResponse.required.slice().sort()).toEqual(
      ["user", "active_role", "learning_settings", "onboarded"].sort()
    );
    expect(
      snapshot.schemas.MeResponse.properties.learning_settings.oneOf
    ).toHaveLength(2);
    expect(snapshot.schemas.MeResponse.properties.learning_settings).toEqual({
      oneOf: expect.arrayContaining([
        { type: "null" },
        { $ref: "#/components/schemas/LearningSettings" }
      ])
    });
    expect(snapshot.schemas.LearningSettings.additionalProperties).toBe(false);
    expect(snapshot.schemas.LearningSettings.required.slice().sort()).toEqual([
      "cefr_level",
      "english_variant"
    ]);
    expect(snapshot.schemas.CefrLevel.enum).toEqual([
      "A1",
      "A2",
      "B1",
      "B2",
      "C1",
      "C2"
    ]);
    expect(snapshot.schemas.EnglishVariant.enum).toEqual(["BrE", "AmE"]);
    expect(snapshot.schemas.ErrorCode.enum).toContain("cefr_level_locked");
    expect(
      snapshot.operationSchemas["put /me/learning-settings"].responses
    ).toHaveProperty("409");
  });
});

describe("昵称保存契约", () => {
  it("PATCH /me 仅允许 display_name，成功响应为安全的完整 user", () => {
    const operation = snapshot.operationSchemas["patch /me"];
    expect(operation.request).toEqual({
      $ref: "#/components/schemas/UpdateProfileRequest"
    });
    expect(operation.responses["200"]).toEqual({
      $ref: "#/components/schemas/UpdateProfileResponse"
    });
    const request = snapshot.schemas.UpdateProfileRequest;
    expect(request.additionalProperties).toBe(false);
    expect(request.required).toEqual(["display_name"]);
    expect(Object.keys(request.properties)).toEqual(["display_name"]);
    expect(snapshot.schemas.UpdateProfileResponse.properties.user).toEqual({
      $ref: "#/components/schemas/UserProfile"
    });
    const profile = snapshot.schemas.UserProfile;
    expect(Object.keys(profile.properties).sort()).toEqual(
      [
        "id",
        "display_name",
        "avatar_url",
        "phone",
        "email",
        "roles",
        "active_role"
      ].sort()
    );
    expect(profile.required.sort()).toEqual(
      ["id", "display_name", "avatar_url", "roles", "active_role"].sort()
    );
  });
});

describe("头像直传与确认契约", () => {
  it("两个写端点已实现，成功响应保持 upload/user 包裹及完整引用闭包", () => {
    const permit = snapshot.operationSchemas["post /me/avatar/upload-url"];
    const confirm = snapshot.operationSchemas["post /me/avatar"];
    expect(permit.request).toEqual({
      $ref: "#/components/schemas/AvatarUploadRequest"
    });
    expect(permit.responses["200"]).toEqual({
      $ref: "#/components/schemas/AvatarUploadResponse"
    });
    expect(confirm.responses["200"]).toEqual({
      $ref: "#/components/schemas/AvatarConfirmResponse"
    });
    expect(snapshot.schemas.AvatarUploadResponse.required).toContain("upload");
    expect(snapshot.schemas.AvatarConfirmResponse.required).toContain("user");
    expect(snapshot.schemas.AvatarConfirmResponse.properties.user).toEqual({
      $ref: "#/components/schemas/UserProfile"
    });
    expect(snapshot.schemas.AvatarUpload.required).toEqual(
      expect.arrayContaining([
        "key",
        "url",
        "headers",
        "expires_in",
        "max_bytes"
      ])
    );
    expect(snapshot.schemas.UserProfile.required).toEqual(
      expect.arrayContaining([
        "id",
        "display_name",
        "avatar_url",
        "roles",
        "active_role"
      ])
    );
    expect(specPaths["/avatars/{id}"]).toContain("get");
    for (const operation of [permit, confirm]) {
      for (const ref of collectComponentSchemaRefs(operation)) {
        expect(snapshot.schemas).toHaveProperty(ref);
      }
    }
    expect(snapshot.schemas.ErrorCode.enum).toEqual(
      expect.arrayContaining([
        "unsupported_avatar_content_type",
        "invalid_avatar_size",
        "avatar_invalid_image",
        "avatar_file_too_large",
        "invalid_avatar_key",
        "avatar_upload_not_completed",
        "avatar_upload_rate_limited",
        "avatar_storage_not_configured",
        "avatar_storage_unavailable"
      ])
    );
  });
});

describe("账号安全请求与状态码契约", () => {
  const cases = [
    [
      "/me/contact/verification-code",
      {
        operation: "bind",
        contact: "new@example.com",
        verification_channel: "phone"
      } satisfies ContactVerificationCodeRequest,
      "204"
    ],
    ["/me/contact/bind-code", { contact: "new@example.com" }, "204"],
    [
      "/me/contact/bind",
      {
        contact: "new@example.com",
        code: "123456",
        verification_channel: "phone",
        verification_code: "654321"
      } satisfies BindContactRequest,
      "204"
    ],
    [
      "/me/contact/unbind",
      {
        channel: "email",
        verification_channel: "phone",
        verification_code: "654321"
      } satisfies UnbindContactRequest,
      "204"
    ],
    [
      "/auth/password/change",
      {
        current_password: "old",
        new_password: "NewPassword123"
      } satisfies ChangePasswordRequest,
      "204"
    ],
    ["/auth/password/forgot", { identifier: "user@example.com" }, "200"],
    [
      "/auth/password/reset",
      {
        identifier: "user@example.com",
        code: "123456",
        new_password: "NewPassword123"
      },
      "200"
    ]
  ] as const;

  it.each(cases)(
    "%s 请求字段、必填项与成功状态来自真实spec",
    (path, body, status) => {
      const contract = snapshot.operationSchemas[`post ${path}`];
      const responses: Record<string, unknown> = contract.responses;
      expect(contract).toBeDefined();
      const name = contract.request.$ref.split("/").at(-1)!;
      const schemas = snapshot.schemas as Record<
        string,
        {
          required?: string[];
          properties?: Record<string, unknown>;
          additionalProperties?: boolean;
        }
      >;
      const schema = schemas[name]!;
      expect(schema.required?.slice().sort()).toEqual(Object.keys(body).sort());
      expect(Object.keys(schema.properties ?? {}).sort()).toEqual(
        Object.keys(body).sort()
      );
      expect(schema.additionalProperties).toBe(false);
      expect(responses).toHaveProperty(status);
      if (status === "204") expect(responses[status]).toBeNull();
      else
        expect(responses[status]).toEqual({
          $ref: "#/components/schemas/PasswordStatus"
        });
    }
  );

  it("渠道和操作枚举不漂移，密码状态响应不带会话或内部安全版本", () => {
    expect(snapshot.schemas.ContactChannel.enum).toEqual(["phone", "email"]);
    expect(snapshot.schemas.ContactOperation.enum).toEqual(["bind", "unbind"]);
    expect(Object.keys(snapshot.schemas.PasswordStatus.properties)).toEqual([
      "status"
    ]);
  });
});

describe("api-client 契约:前端端点 vs 后端 openapi 快照", () => {
  it("Admin Lexicon 每个非空 request root 的完整 schema closure 都已入快照", () => {
    const operationSchemas = snapshot.operationSchemas as Record<
      string,
      { request: unknown }
    >;
    const schemas = snapshot.schemas as Record<string, unknown>;
    let requestCount = 0;

    for (const [operation, contract] of Object.entries(operationSchemas)) {
      if (contract.request === null) continue;
      requestCount += 1;
      const pending = [...collectComponentSchemaRefs(contract.request)];
      const visited = new Set<string>();

      while (pending.length > 0) {
        const schemaName = pending.pop();
        if (schemaName === undefined || visited.has(schemaName)) continue;
        visited.add(schemaName);
        expect(
          schemas[schemaName],
          `${operation} request closure 缺 components.schemas.${schemaName}`
        ).toBeDefined();
        pending.push(...collectComponentSchemaRefs(schemas[schemaName]));
      }
    }

    expect(requestCount).toBeGreaterThan(0);
  });

  it("C1 词库操作的 request/success/problem roots 全部来自最终 OpenAPI", () => {
    const operationSchemas = snapshot.operationSchemas as Record<
      string,
      {
        request: { $ref: string } | null;
        responses: Record<
          string,
          { $ref?: string; type?: string; items?: unknown } | null
        >;
      }
    >;
    const cases = [
      [
        "post /admin/lexicon/detections",
        "DetectLexiconSurfaceV3Input",
        "200",
        "DetectLexiconSurfaceResponseV3"
      ],
      ["get /admin/lexicon/entries", null, "200", "AdminWordListResponse"],
      [
        "post /admin/lexicon/entries",
        "CreateAdminWordV3Input",
        "410",
        "ProblemDetails"
      ],
      [
        "get /admin/lexicon/entries/{id}",
        null,
        "200",
        "AdminWordDraftV3Envelope"
      ],
      [
        "post /admin/lexicon/entries/{id}/steps/forms/impact",
        "PreviewFormsImpactInputV3",
        "200",
        "FormsImpactResponseV3"
      ],
      [
        "put /admin/lexicon/entries/{id}/steps/forms",
        "SaveFormsStepInputV3",
        "200",
        "AdminWordV3Envelope"
      ],
      [
        "put /admin/lexicon/entries/{id}/audio",
        "UpdateEntryAudioInputV3",
        "200",
        "AdminWordV3Envelope"
      ],
      [
        "put /admin/lexicon/entries/{id}/steps/meanings",
        "SaveMeaningsStepInputV3",
        "200",
        "AdminWordV3Envelope"
      ],
      [
        "post /admin/lexicon/entries/{id}/validate",
        "ValidateAdminWordV3Input",
        "200",
        "DraftValidationResponseV3"
      ],
      [
        "get /admin/lexicon/entries/{id}/publications",
        null,
        "200",
        "AdminWordPublicationListResponse"
      ],
      [
        "post /admin/lexicon/entries/{id}/publications",
        "PublishAdminWordV3Input",
        "201",
        "AdminWordV3Envelope"
      ],
      [
        "get /admin/lexicon/entries/{id}/publications/{publication_id}",
        null,
        "200",
        "AdminWordPublicationEnvelope"
      ],
      [
        "post /admin/lexicon/entries/{id}/publications/{publication_id}/restore-draft",
        "RestoreDraftFromPublicationV3Input",
        "200",
        "AdminWordV3Envelope"
      ],
      [
        "post /admin/lexicon/entries/{id}/publications/{publication_id}/rollback",
        "RollbackPublicationV3Input",
        "201",
        "AdminWordV3Envelope"
      ],
      [
        "get /admin/lexicon/surface-match-snapshots/{snapshot_id}",
        null,
        "200",
        "SurfaceMatchPageV3"
      ],
      [
        "get /admin/lexicon/entries/related-search",
        null,
        "200",
        "RelatedSearchResponse"
      ],
      [
        "post /admin/lexicon/entries/archive-batch",
        "EntryLifecycleBatchInput",
        "200",
        "EntryLifecycleBatchResponse"
      ],
      [
        "post /admin/lexicon/entries/restore-batch",
        "EntryRestoreBatchInput",
        "200",
        "EntryLifecycleBatchResponse"
      ],
      [
        "post /admin/lexicon/entries/delete-batch",
        "EntryDeleteBatchInput",
        "200",
        "EntryDeleteBatchResponse"
      ],
      [
        "post /admin/lexicon/entries/{id}/archive",
        "EntryLifecycleInput",
        "200",
        "AdminWordV3Envelope"
      ],
      [
        "post /admin/lexicon/entries/{id}/restore",
        "EntryRestoreInput",
        "200",
        "AdminWordV3Envelope"
      ]
    ] as const;

    type C1Operation = (typeof cases)[number][0];
    const problemStatuses: Record<C1Operation, readonly string[]> = {
      "post /admin/lexicon/detections": ["400", "401", "403", "422", "503"],
      "get /admin/lexicon/entries": ["400", "401", "403", "422", "500"],
      "post /admin/lexicon/entries": ["401", "403"],
      "get /admin/lexicon/entries/{id}": [
        "400",
        "401",
        "403",
        "404",
        "422",
        "500"
      ],
      "post /admin/lexicon/entries/{id}/steps/forms/impact": [
        "401",
        "403",
        "404",
        "409",
        "413",
        "422",
        "503"
      ],
      "put /admin/lexicon/entries/{id}/steps/forms": [
        "401",
        "403",
        "404",
        "409",
        "410",
        "413",
        "422",
        "503"
      ],
      "put /admin/lexicon/entries/{id}/audio": [
        "401",
        "403",
        "404",
        "409",
        "422"
      ],
      "put /admin/lexicon/entries/{id}/steps/meanings": [
        "401",
        "403",
        "404",
        "409",
        "413",
        "422",
        "503"
      ],
      "post /admin/lexicon/entries/{id}/validate": [
        "401",
        "403",
        "404",
        "409",
        "422",
        "503"
      ],
      "get /admin/lexicon/entries/{id}/publications": [
        "400",
        "401",
        "403",
        "404",
        "422",
        "500"
      ],
      "post /admin/lexicon/entries/{id}/publications": [
        "400",
        "401",
        "403",
        "404",
        "409",
        "410",
        "422",
        "503"
      ],
      "get /admin/lexicon/entries/{id}/publications/{publication_id}": [
        "400",
        "401",
        "403",
        "404",
        "422",
        "500",
        "503"
      ],
      "post /admin/lexicon/entries/{id}/publications/{publication_id}/restore-draft":
        ["400", "401", "403", "404", "409", "410", "422", "503"],
      "post /admin/lexicon/entries/{id}/publications/{publication_id}/rollback":
        ["400", "401", "403", "404", "409", "410", "422", "503"],
      "get /admin/lexicon/surface-match-snapshots/{snapshot_id}": [
        "400",
        "401",
        "403",
        "409",
        "410",
        "503"
      ],
      "get /admin/lexicon/entries/related-search": [
        "400",
        "401",
        "403",
        "422",
        "500"
      ],
      "post /admin/lexicon/entries/archive-batch": [
        "400",
        "401",
        "403",
        "404",
        "409",
        "422"
      ],
      "post /admin/lexicon/entries/restore-batch": [
        "400",
        "401",
        "403",
        "404",
        "409",
        "410",
        "422",
        "503"
      ],
      "post /admin/lexicon/entries/delete-batch": [
        "400",
        "401",
        "403",
        "404",
        "409",
        "422"
      ],
      "post /admin/lexicon/entries/{id}/archive": [
        "400",
        "401",
        "403",
        "404",
        "409",
        "422"
      ],
      "post /admin/lexicon/entries/{id}/restore": [
        "400",
        "401",
        "403",
        "404",
        "409",
        "410",
        "422",
        "503"
      ]
    };

    for (const [operation, requestName, status, responseName] of cases) {
      const contract = operationSchemas[operation];
      expect(contract, operation).toBeDefined();
      expect(contract?.request).toEqual(
        requestName === null
          ? null
          : { $ref: `#/components/schemas/${requestName}` }
      );
      expect(contract?.responses[status]).toEqual({
        $ref: `#/components/schemas/${responseName}`
      });
      const expectedProblemStatuses = problemStatuses[operation];
      expect(Object.keys(contract?.responses ?? {}).sort(), operation).toEqual(
        [status, ...expectedProblemStatuses].sort()
      );
      for (const problemStatus of expectedProblemStatuses) {
        expect(
          contract?.responses[problemStatus],
          `${operation} ${problemStatus}`
        ).toEqual({
          $ref: "#/components/schemas/ProblemDetails"
        });
      }
    }
  });

  it("词条筛选契约包含独立词面、创建人和最小创建人选项", () => {
    const parameters =
      snapshot.operationQueryParameters["get /admin/lexicon/entries"];
    expect(parameters.map((parameter) => parameter.name)).toEqual(
      expect.arrayContaining(["q", "headword", "created_by"])
    );
    const creator = parameters.find(
      (parameter) => parameter.name === "created_by"
    )!;
    expect(creator.schema).toMatchObject({ type: "string", format: "uuid" });
    expect(
      Object.keys(snapshot.schemas.AdminWordCreator.properties).sort()
    ).toEqual(["display_name", "id"]);
  });

  it("generated runtime closure 固定无主词、平级 concrete forms 与独立英美拼写列表", () => {
    // canary：把生成输入（后端 docs/openapi.json 的 sha256）钉成常量，后端 spec 变了就必须重新
    // sync 并显式改这里。每次契约同步后记得同步该值。
    expect(runtimeSchemaBundle._source_sha256).toBe(
      "0033744cb20b4366a255f6549dfb7a0f92df1870f271266d45ad3b4dc162d94f"
    );
    expect(runtimeSchemaBundle.roots).toContain("AdminWordV3");
    expect(runtimeSchemaBundle.roots).toContain("AdminWordV3Envelope");
    expect(runtimeSchemaBundle.roots).toContain("ProblemMeta");
    expect(runtimeSchemaBundle.roots).toContain("ProblemDetails");

    const defs = runtimeSchemaBundle.$defs;
    expect(defs.SenseGroupV3.required).not.toContain("name_en_rich");
    expect(defs.SenseGroupV3.required).not.toContain("voice_profile");
    expect(defs.SenseGroupV3.properties.name_en_rich).toEqual({
      $ref: "#/$defs/RichTextV3"
    });
    expect(defs.SenseGroupV3.properties.voice_profile).toEqual({
      $ref: "#/$defs/VoiceProfileV3"
    });
    expect(defs.WordSentenceV3.properties.zh_translations.maxItems).toBe(2000);
    expect(defs.RichTextVariantV3.required).not.toContain("text_links");
    expect(defs.RichTextVariantV3.properties.text_links.items).toEqual({
      $ref: "#/$defs/TextLinkV3"
    });
    expect(defs.TextLinkV3.required).toContain("source_segments");
    expect(defs.TextLinkV3.required).not.toContain("target_gloss");
    expect(defs.AdminWordV3Envelope.properties.word).toEqual({
      $ref: "#/$defs/AdminWordV3"
    });
    expect(defs.AdminWordV3.properties.schema_version.enum).toEqual([3]);
    expect(defs.WordEntryKindV3.enum).toEqual(["word", "phrase"]);
    expect(defs.WordPosFormsV3.required).not.toContain("dialect_rules");
    for (const schema of [
      "WordCommonFormVariantV3",
      "WordUkFormVariantV3",
      "WordUsFormVariantV3"
    ] as const) {
      expect(defs[schema].required).not.toContain("spelling_speech");
      expect(defs[schema].properties.spelling_speech).toMatchObject({
        $ref: "#/$defs/SpellingSpeechV3"
      });
    }
    expect(defs.PronunciationSynthesisCandidateV3.required).not.toContain(
      "spelling_speech"
    );
    expect(
      defs.PronunciationSynthesisCandidateV3.properties.spelling_speech
    ).toEqual({
      $ref: "#/$defs/SpellingSpeechV3"
    });
    expect(defs.AdminWordV3Capabilities.required).not.toContain(
      "reading_spelling_speech"
    );
    expect(defs.SpellingSpeechV3.required).toEqual([
      "content",
      "voice_profile"
    ]);
    expect(defs.SpellingSpeechV3.additionalProperties).toBe(false);

    expect(defs.WordFormGroupV3.required).toEqual([
      "id",
      "is_regular",
      "scope",
      "dialect_rules",
      "members"
    ]);
    expect(defs.FormGroupScopeV3.enum).toEqual(["general", "dedicated"]);
    expect(defs.WordSenseV3.required).not.toContain("form_group_id");
    expect(defs.WordSenseV3.properties.form_group_id).toEqual({
      type: "string",
      format: "uuid"
    });
    expect(defs.WordSenseV3.required).not.toContain("form_group_ids");
    expect(defs.WordSenseV3.properties.form_group_ids).toMatchObject({
      type: "array",
      items: { type: "string", format: "uuid" },
      maxItems: 2000
    });
    expect(defs.InboundReferenceKindV3.enum).toContain(
      "form_group_sense_binding"
    );
    expect(defs.AdminWordV3Capabilities.required ?? []).not.toContain(
      "multi_group_sense_bindings"
    );
    expect(defs.DialectModeV3.enum).toEqual(["unified", "distinguish"]);
    expect(Object.keys(defs.AdminWordV3.properties)).not.toContain("headwords");
    expect(defs.AdminWordV3.properties.detection_basis_dialect).toEqual({
      $ref: "#/$defs/SourceDialect"
    });
    expect(defs.AdminWordV3.required).not.toContain("detection_basis_dialect");
    // 标注归属：认得这个键（否则 additionalProperties:false 会整体拒收 ProblemMeta /
    // SurfaceMatchPage），但**不得**要求它——一旦变成 required，前端就没法先于后端部署，
    // 旧后端的响应会让 surface 匹配整页失败。见 tsz-rust frontend-integration.md §24.2。
    expect(defs.MatchedEntryContextV3.properties.created_by).toEqual({
      type: "string",
      format: "uuid"
    });
    expect(defs.MatchedEntryContextV3.required).not.toContain("created_by");
    expect(
      snapshot.schemas.CreateAdminWordV3Input.properties.headwords
    ).toEqual({
      $ref: "#/components/schemas/WordHeadwordsV2",
      description:
        "Step 1 最终确认值；兼容窗口内旧客户端可省略，由服务端按旧检测规则补齐。"
    });
    expect(snapshot.schemas.CreateAdminWordV3Input.required).not.toContain(
      "headwords"
    );
    expect(defs.WordPosFormsV3.required).toEqual([
      "pos_id",
      "pos",
      "forms",
      "form_groups"
    ]);
    expect(defs.WordConcreteFormV3.required).toEqual([
      "id",
      "form_type",
      "regional_variants"
    ]);
    expect(Object.keys(defs.WordConcreteFormV3.properties)).toEqual([
      "form_type",
      "id",
      "regional_variants"
    ]);
    expect(defs.WordFormGroupV3.required).toEqual([
      "id",
      "is_regular",
      "scope",
      "dialect_rules",
      "members"
    ]);
    expect(defs.WordFormGroupMemberV3.required).toEqual(["id", "form_id"]);
    expect(
      defs.WordRegionalVariantsV3.oneOf.map((branch) => ({
        mode: branch.properties.mode.enum[0],
        required: branch.required
      }))
    ).toEqual([
      { mode: "common", required: ["common", "mode"] },
      { mode: "uk_us", required: ["uk", "us", "mode"] },
      { mode: "uk_us_many", required: ["uk", "us", "mode"] }
    ]);
    expect(defs.WordConcreteFormV3.properties.form_type).toMatchObject({
      type: "string",
      pattern: "^[a-z][a-z0-9_]{0,31}$",
      maxLength: 32
    });
    expect(defs.WordPronunciationV3.required).toEqual([
      "id",
      "dict_phonetic",
      "actual_pron"
    ]);
    expect(defs.WordPronunciationV3.properties.dict_phonetic_rich).toEqual({
      $ref: "#/$defs/RichTextV3"
    });
    expect(defs.WordPronunciationV3.properties.voice_profile).toEqual({
      $ref: "#/$defs/VoiceProfileV3"
    });
    expect(defs.WordPronunciationV3.properties.audio_assets.maxItems).toBe(8);
    expect(defs.WordPronunciationV3.properties.synthesis).toEqual({
      $ref: "#/$defs/PronunciationSynthesisV3"
    });
    expect(defs.PronunciationSynthesisV3.required).toEqual([
      "alphabet",
      "ipa",
      "ups"
    ]);
    expect(defs.PronunciationSynthesisV3.additionalProperties).toBe(false);
    expect(defs.PronunciationSynthesisV3.properties.ipa.maxLength).toBe(200);
    expect(defs.PronunciationSynthesisV3.properties.ups.maxLength).toBe(1600);
    expect(defs.PronunciationSynthesisV3.properties.ups_words.maxItems).toBe(
      30
    );
    expect(defs.PronunciationSynthesisV3.properties.use_spelling).toBeDefined();
    expect(defs.PhonemeLocaleV3.enum).toEqual(["en-GB", "en-US"]);
    expect(defs.PronunciationSynthesisV3.properties.ipa_locale).toBeDefined();
    expect(defs.PronunciationSynthesisV3.properties.ups_locale).toBeDefined();
    expect(defs.PronunciationSynthesisV3.properties).not.toHaveProperty("sapi");
    expect(defs.RichTextPhonemeAlphabet.enum).toEqual(["ipa", "ups"]);
    const serializedV3 = JSON.stringify(defs.AdminWordV3);
    expect(serializedV3).not.toContain("base_form");
    expect(serializedV3).not.toContain("parent_form_id");
    expect(serializedV3).not.toContain("derived_from_form_id");
    expect(serializedV3).not.toContain("sort_order");
  });

  it("V3 meanings 写 DTO、surface 判别联合与 validation code 对齐当前 OpenAPI", () => {
    const schemas = snapshot.schemas;

    expect(schemas.SaveMeaningsStepInputV3.properties.content).toEqual({
      $ref: "#/components/schemas/DraftMeaningsStepContentWritableV3"
    });
    expect(schemas.WordSenseWritableV3.properties.sentences.items).toEqual({
      $ref: "#/components/schemas/WordSentenceWritableV3"
    });
    expect(schemas.WordSenseWritableV3.properties.relations.items).toEqual({
      $ref: "#/components/schemas/WordRelationWritableV3"
    });
    expect(
      Object.keys(schemas.WordSentenceWritableV3.properties)
    ).not.toContain("associations");
    const writableRelationBranches = schemas.WordRelationWritableV3
      .oneOf as Array<{
      additionalProperties: boolean;
      required: string[];
      properties: Record<string, unknown>;
    }>;
    const responseRelationBranches = runtimeSchemaBundle.$defs.WordRelationV3
      .oneOf as unknown as Array<{
      additionalProperties: boolean;
      required: string[];
      properties: Record<string, { enum?: string[] }>;
    }>;
    expect(writableRelationBranches).toHaveLength(2);
    expect(responseRelationBranches).toHaveLength(2);
    expect(
      writableRelationBranches.every(
        (branch) =>
          branch.additionalProperties === false &&
          !("target_headword" in branch.properties)
      )
    ).toBe(true);
    expect(
      [...writableRelationBranches, ...responseRelationBranches].every(
        (branch) =>
          !("prebound_target_word_id" in branch.properties) &&
          !("prebinding_state" in branch.properties)
      )
    ).toBe(true);
    expect(
      writableRelationBranches.some(
        (branch) =>
          "pending_target_headword" in branch.properties &&
          "pending_target_gloss" in branch.properties
      )
    ).toBe(true);
    expect(
      snapshot.operationQueryParameters[
        "get /admin/lexicon/entries/related-search"
      ].map((parameter) => parameter.name)
    ).not.toContain("include_drafts");
    expect(
      runtimeSchemaBundle.$defs.RelatedWordResultV3.properties.status
    ).toEqual({
      $ref: "#/$defs/RelatedWordStatusV3"
    });
    expect(runtimeSchemaBundle.$defs.RelatedWordStatusV3.enum).toEqual([
      "draft",
      "published"
    ]);
    expect(
      schemas.SurfaceMatchItemV3.oneOf.map((branch) => ({
        kind: branch.properties.match_kind.enum[0],
        match: branch.properties.match.$ref
      }))
    ).toEqual([
      {
        kind: "form_variant_v3",
        match: "#/components/schemas/FormSurfaceMatchV3"
      }
    ]);
    expect(schemas.FormSurfaceMatchV3.required).toContain("entry_kind");
    expect(schemas.FormSurfaceMatchV3.properties.entry_kind).toEqual({
      $ref: "#/components/schemas/WordEntryKindV3"
    });
    expect(schemas.FormSurfaceMatchV3.required).toEqual([
      "source_schema_version",
      "entry_id",
      "entry_kind",
      "status",
      "content_scope",
      "pos_id",
      "group_ids",
      "form_id",
      "variant_id",
      "form_type",
      "dialect",
      "spelling"
    ]);
    expect(schemas.V3ValidationIssueCode.enum).toEqual(
      V3_VALIDATION_ISSUE_CODES
    );
  });

  it("请求幂等、会话恢复与格式能力头保持独立契约", () => {
    const expectedHeader = {
      name: "Idempotency-Key",
      in: "header",
      required: true,
      schema: { type: "string", format: "uuid" }
    };

    const refreshHeader = {
      name: "X-Refresh-Request-Id",
      in: "header",
      required: false,
      schema: { type: ["string", "null"], format: "uuid" }
    };
    const currentOnlyHeader = {
      name: "X-Refresh-Current-Only",
      in: "header",
      required: false,
      schema: { type: ["string", "null"] }
    };
    expect(specPaths["/auth/refresh"]?.slice().sort()).toEqual([
      "head",
      "post"
    ]);
    expect(specPaths["/admin/auth/refresh"]?.slice().sort()).toEqual([
      "head",
      "post"
    ]);
    const dialectPairsHeader = {
      name: "x-tsz-next-dialect-pairs",
      in: "header",
      required: false,
      schema: { type: ["string", "null"] }
    };
    const formQuestionsHeader = {
      ...dialectPairsHeader,
      name: "x-tsz-next-form-questions"
    };
    const publishedSentenceTextsHeader = {
      ...formQuestionsHeader,
      name: "x-tsz-next-published-sentence-texts"
    };
    const creationSnapshotHeader = {
      name: "x-tsz-next-creation-snapshot",
      in: "header",
      required: false,
      schema: { type: ["string", "null"] }
    };
    const componentUsagesHeader = {
      ...creationSnapshotHeader,
      name: "x-tsz-next-component-usages"
    };
    const componentMatchHeader = {
      ...creationSnapshotHeader,
      name: "x-tsz-next-component-match"
    };
    const annotationRuleHeader = {
      name: "x-tsz-next-annotation-rule",
      in: "header",
      required: false,
      schema: { type: ["string", "null"] }
    };
    const annotationKindHeader = {
      name: "x-tsz-next-annotation-kind",
      in: "header",
      required: false,
      schema: { type: ["string", "null"] }
    };
    const grammarSubPosHeader = {
      name: "x-tsz-next-grammar-sub-pos",
      in: "header",
      required: false,
      schema: { type: ["string", "null"] }
    };
    const sectionCandidatesHeader = {
      name: "x-tsz-next-section-candidates",
      in: "header",
      required: false,
      schema: { type: ["string", "null"] }
    };
    const equivalentSuggestionsHeader = {
      ...grammarSubPosHeader,
      name: "x-tsz-next-equivalent-suggestions"
    };
    const relationTargetsHeader = {
      ...grammarSubPosHeader,
      name: "x-tsz-next-relation-targets"
    };
    const wordlistSourceHeader = {
      ...dialectPairsHeader,
      name: "X-TSZ-Wordlist-Source"
    };
    const testRunHeader = {
      ...dialectPairsHeader,
      name: "X-TSZ-Test-Run"
    };
    const readingSpellingSpeechHeader = {
      ...dialectPairsHeader,
      name: "X-TSZ-Reading-Spelling-Speech"
    };
    expect(snapshot.operationHeaders).toEqual({
      "get /wordlists/suggestions": [wordlistSourceHeader],
      "post /wordlists/import-matches": [wordlistSourceHeader],
      "post /admin/lexicon-next/entries/{id}/generation": [
        equivalentSuggestionsHeader,
        grammarSubPosHeader,
        relationTargetsHeader,
        sectionCandidatesHeader
      ],
      "post /admin/lexicon-next/entries/{id}/generation/candidates": [
        equivalentSuggestionsHeader,
        grammarSubPosHeader,
        relationTargetsHeader,
        sectionCandidatesHeader
      ],
      "post /admin/lexicon-next/detections": [
        {
          name: "x-tsz-next-dictionary-pos",
          in: "header",
          required: false,
          schema: { type: ["string", "null"] }
        }
      ],
      "get /admin/lexicon-next/entries/{id}/publication": [
        componentUsagesHeader,
        dialectPairsHeader,
        formQuestionsHeader,
        publishedSentenceTextsHeader,
        readingSpellingSpeechHeader
      ],
      "post /admin/lexicon-next/entries/{id}/publications": [
        componentUsagesHeader,
        formQuestionsHeader,
        publishedSentenceTextsHeader,
        readingSpellingSpeechHeader,
        testRunHeader
      ],
      ...Object.fromEntries(
        [
          "get /admin/lexicon-next/workspace/entries",
          "get /admin/lexicon-next/workspace/entries/{id}",
          "post /admin/lexicon-next/entry-matches"
        ].map((operation) => [
          operation,
          [
            ...(operation === "post /admin/lexicon-next/entry-matches"
              ? [
                  annotationKindHeader,
                  annotationRuleHeader,
                  componentMatchHeader
                ]
              : []),
            {
              name: "x-tsz-next-levels",
              in: "header",
              required: false,
              schema: { type: ["string", "null"] }
            },
            ...(operation === "get /admin/lexicon-next/workspace/entries"
              ? [
                  {
                    name: "x-tsz-next-name-variants",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  }
                ]
              : []),
            {
              name: "x-tsz-next-publications",
              in: "header",
              required: false,
              schema: { type: ["string", "null"] }
            }
          ]
        ])
      ),
      ...Object.fromEntries(
        [
          "post /admin/lexicon-next/test-fixtures/dialect-pair",
          "post /admin/lexicon-next/test-resources/purge"
        ].map((operation) => [
          operation,
          [
            {
              name: "X-TSZ-Test-Run",
              in: "header",
              required: true,
              schema: { type: "string" }
            }
          ]
        ])
      ),
      "put /admin/lexicon/entries/{id}/audio": [
        ...[
          "X-TSZ-Form-Content-Reassignment",
          "X-TSZ-Form-Contents",
          "X-TSZ-Multiple-Spellings",
          "X-TSZ-Phoneme-Speech",
          "X-TSZ-Sentence-Formatting",
          "X-TSZ-Spelling-Markup",
          "X-TSZ-Spelling-Speech",
          "X-TSZ-Voice-Locales",
          "X-TSZ-Voice-Models",
          "X-TSZ-Voice-Versions"
        ].map((name) => ({
          name,
          in: "header",
          required: true,
          schema: { type: "string" }
        })),
        readingSpellingSpeechHeader,
        {
          name: "X-TSZ-Spelling-Accent-Content",
          in: "header",
          required: false,
          schema: { type: ["string", "null"] }
        }
      ].sort((left, right) => left.name.localeCompare(right.name)),
      ...Object.fromEntries(
        [
          "get /admin/lexicon-next/sentences/{id}",
          "post /admin/lexicon-next/sentences",
          "put /admin/lexicon-next/sentences/{id}"
        ].map((operation) => [
          operation,
          [
            {
              name: "x-tsz-next-sentence-details",
              in: "header",
              required: false,
              schema: { type: ["string", "null"] }
            },
            ...(operation.startsWith("get ") ? [] : [testRunHeader])
          ]
        ])
      ),
      ...Object.fromEntries(
        [
          "post /admin/lexicon-next/entries",
          "get /admin/lexicon-next/entries/{id}",
          "put /admin/lexicon-next/entries/{id}"
        ].map((operation) => [
          operation,
          [
            ...(operation === "post /admin/lexicon-next/entries"
              ? [
                  {
                    ...expectedHeader,
                    required: false,
                    schema: { type: ["string", "null"], format: "uuid" }
                  }
                ]
              : [componentUsagesHeader]),
            creationSnapshotHeader,
            {
              name: "x-tsz-next-definitions",
              in: "header",
              required: false,
              schema: { type: ["string", "null"] }
            },
            dialectPairsHeader,
            formQuestionsHeader,
            {
              name: "x-tsz-next-relations",
              in: "header",
              required: false,
              schema: { type: ["string", "null"] }
            },
            {
              name: "x-tsz-next-sentence-drafts",
              in: "header",
              required: false,
              schema: { type: ["string", "null"] }
            },
            readingSpellingSpeechHeader,
            ...(operation.startsWith("get ") ? [] : [testRunHeader])
          ]
        ])
      ),
      "get /admin/lexicon-next/entries/{id}/view": [
        "component-usages",
        "definitions",
        "dialect-pairs",
        "equivalents",
        "grammar",
        "grammar-audio",
        "grammar-form-links",
        "medium-ownership",
        "relations",
        "sense-groups",
        "sense-metadata",
        "sentence-associations",
        "sentence-details",
        "sentence-drafts",
        "sentences"
      ].map((capability) => ({
        ...dialectPairsHeader,
        name: `x-tsz-next-${capability}`
      })),
      "get /admin/lexicon-next/capabilities": [
        componentUsagesHeader,
        { ...creationSnapshotHeader, name: "x-tsz-next-create-idempotency" },
        creationSnapshotHeader,
        {
          name: "x-tsz-next-definitions",
          in: "header",
          required: false,
          schema: { type: ["string", "null"] }
        },
        dialectPairsHeader,
        {
          name: "x-tsz-next-dictionary-refresh",
          in: "header",
          required: false,
          schema: { type: ["string", "null"] }
        },
        equivalentSuggestionsHeader,
        formQuestionsHeader,
        {
          name: "x-tsz-next-generation",
          in: "header",
          required: false,
          schema: { type: ["string", "null"] }
        },
        {
          name: "x-tsz-next-generation-candidates",
          in: "header",
          required: false,
          schema: { type: ["string", "null"] }
        },
        {
          name: "x-tsz-next-grammar-form-links",
          in: "header",
          required: false,
          schema: { type: ["string", "null"] }
        },
        {
          name: "x-tsz-next-relations",
          in: "header",
          required: false,
          schema: { type: ["string", "null"] }
        },
        sectionCandidatesHeader,
        {
          name: "x-tsz-next-sentence-associations",
          in: "header",
          required: false,
          schema: { type: ["string", "null"] }
        },
        {
          name: "x-tsz-next-sentence-drafts",
          in: "header",
          required: false,
          schema: { type: ["string", "null"] }
        },
        readingSpellingSpeechHeader
      ],
      "get /admin/speech/groups": [
        {
          name: "X-TSZ-Dubbing-Groups",
          in: "header",
          required: false,
          schema: { type: ["string", "null"] }
        }
      ],
      ...Object.fromEntries(
        [
          "post /admin/speech/groups",
          "put /admin/speech/groups",
          "put /admin/speech/groups/order",
          "put /admin/speech/groups/{id}",
          "delete /admin/speech/groups/{id}"
        ].map((operation) => [
          operation,
          [
            {
              name: "X-TSZ-Dubbing-Groups",
              in: "header",
              required: true,
              schema: { type: "string" }
            },
            ...(operation === "put /admin/speech/groups"
              ? [
                  {
                    name: "X-TSZ-Voice-Models",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  }
                ]
              : [])
          ]
        ])
      ),
      "post /auth/refresh": [currentOnlyHeader, refreshHeader],
      "post /admin/auth/refresh": [currentOnlyHeader, refreshHeader],
      "get /admin/speech/voices": [
        "X-TSZ-Voice-Catalog",
        "X-TSZ-Voice-Models"
      ].map((name) => ({
        name,
        in: "header",
        required: false,
        schema: { type: ["string", "null"] }
      })),
      ...Object.fromEntries(
        [
          "get /admin/speech/library",
          "put /admin/speech/library/{alias}/personal",
          "put /admin/speech/library/{alias}/description",
          "get /dictionary/entries/{id}/audio/{asset_id}"
        ].map((operation) => [
          operation,
          [
            {
              name: "X-TSZ-Voice-Models",
              in: "header",
              required: false,
              schema: { type: ["string", "null"] }
            }
          ]
        ])
      ),
      ...Object.fromEntries(
        ["get /dictionary", "get /dictionary/entries/{id}"].map((operation) => [
          operation,
          [
            "X-TSZ-Voice-Locales",
            "X-TSZ-Voice-Models",
            "X-TSZ-Voice-Versions"
          ].map((name) => ({
            name,
            in: "header",
            required: false,
            schema: { type: ["string", "null"] }
          }))
        ])
      ),
      "post /admin/speech/previews/ssml": [testRunHeader],
      ...Object.fromEntries(
        [
          "post /admin/speech/previews",
          "post /admin/lexicon/audio-assets/upload-url",
          "post /admin/lexicon/audio-assets",
          "patch /admin/lexicon/audio-assets/{id}",
          "get /admin/lexicon/audio-assets/{id}/url",
          "post /admin/speech/audio",
          "post /me/avatar/upload-url",
          "post /me/avatar",
          "post /me/teacher-certification/files"
        ].map((operation) => [
          operation,
          [
            {
              name: "X-TSZ-Test-Run",
              in: "header",
              required: false,
              schema: { type: ["string", "null"] }
            },
            ...(operation === "post /admin/speech/previews"
              ? [
                  {
                    name: "X-TSZ-Voice-Models",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  }
                ]
              : []),
            ...(operation === "post /admin/speech/audio"
              ? [
                  "X-TSZ-Voice-Locales",
                  "X-TSZ-Voice-Models",
                  "X-TSZ-Voice-Versions"
                ].map((name) => ({
                  name,
                  in: "header",
                  required: false,
                  schema: { type: ["string", "null"] }
                }))
              : [])
          ]
        ])
      ),
      ...Object.fromEntries(
        [
          ...new Set([
            ...IDEMPOTENT_LEXICON_OPERATIONS,
            ...SPELLING_MARKUP_OPERATIONS,
            ...FORM_CONTENTS_OPERATIONS,
            ...SENTENCE_FORMATTING_OPERATIONS,
            ...WORDLIST_ANNOTATION_OPERATIONS,
            ...WORDLIST_CUSTOM_OPERATIONS
          ])
        ].map((operation) => [
          operation,
          [
            ...(IDEMPOTENT_LEXICON_OPERATIONS.includes(
              operation as (typeof IDEMPOTENT_LEXICON_OPERATIONS)[number]
            )
              ? [expectedHeader]
              : []),
            ...(FORM_CONTENTS_OPERATIONS.includes(operation)
              ? [
                  {
                    name: "X-TSZ-Form-Content-Reassignment",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  },
                  {
                    name: "X-TSZ-Form-Contents",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  },
                  {
                    name: "X-TSZ-Multiple-Spellings",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  }
                ]
              : []),
            ...(SPELLING_MARKUP_OPERATIONS.includes(operation)
              ? [
                  {
                    name: "X-TSZ-Phoneme-Speech",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  },
                  readingSpellingSpeechHeader,
                  {
                    name: "X-TSZ-Spelling-Markup",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  },
                  {
                    name: "X-TSZ-Spelling-Speech",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  },
                  {
                    name: "X-TSZ-Spelling-Accent-Content",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  },
                  ...(operation === "put /admin/lexicon/entries/{id}/audio"
                    ? [
                        {
                          name: "X-TSZ-Voice-Locales",
                          in: "header",
                          required: false,
                          schema: { type: ["string", "null"] }
                        }
                      ]
                    : [])
                ]
              : []),
            ...(operation === "get /me/wordlists/{id}/items"
              ? [
                  {
                    name: "X-TSZ-Wordlist-Entry-Labels",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  },
                  {
                    name: "X-TSZ-Wordlist-Entry-Reasons",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  }
                ]
              : []),
            ...(WORDLIST_CUSTOM_OPERATIONS.includes(operation)
              ? [
                  {
                    name: "X-TSZ-Wordlist-Custom-Items",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  }
                ]
              : []),
            ...(WORDLIST_ANNOTATION_OPERATIONS.includes(operation)
              ? [
                  {
                    name: "X-TSZ-Wordlist-Annotations",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  }
                ]
              : []),
            ...(SPELLING_MARKUP_OPERATIONS.includes(operation) ||
            (SENTENCE_FORMATTING_OPERATIONS.includes(operation) &&
              operation.includes("/admin/lexicon/sentences"))
              ? [
                  {
                    name: "X-TSZ-Voice-Models",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  },
                  {
                    name: "X-TSZ-Voice-Versions",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  }
                ]
              : []),
            ...(SENTENCE_FORMATTING_OPERATIONS.includes(operation)
              ? [
                  {
                    name: "X-TSZ-Sentence-Formatting",
                    in: "header",
                    required: false,
                    schema: { type: ["string", "null"] }
                  }
                ]
              : [])
          ].sort((a, b) => a.name.localeCompare(b.name))
        ])
      )
    });
  });

  it("词条发布与生命周期字段的 required/可选性和后端一致", () => {
    const adminWord = runtimeSchemaBundle.$defs.AdminWordV3;

    expect(adminWord.required).toContain("has_unpublished_changes");
    expect(adminWord.required).toContain("lifecycle_revision");
    expect(adminWord.required).not.toContain("published_revision");
    expect(adminWord.properties.has_unpublished_changes).toEqual({
      type: "boolean"
    });
    expect(adminWord.properties.published_revision).toEqual({
      type: "integer"
    });
    expect(adminWord.properties.lifecycle_revision).toEqual({
      type: "integer"
    });
    expect(snapshot.schemas.AdminWordListItemV3.required).toEqual(
      expect.arrayContaining([
        "schema_version",
        "revision",
        "lifecycle_revision",
        "max_reachable_step",
        "has_unpublished_changes",
        "presentation",
        "dialects"
      ])
    );
    expect(snapshot.schemas.EntryLifecycleInput.required).toEqual([
      "base_revision",
      "base_lifecycle_revision"
    ]);
    expect(snapshot.schemas.RollbackPublicationV3Input.required).toEqual([
      "schema_version",
      "base_revision",
      "base_lifecycle_revision"
    ]);
    expect(
      snapshot.paths[
        "/admin/lexicon/entries/{id}/publications/{publication_id}/rollback"
      ]
    ).toEqual(["post"]);
    expect(snapshot.schemas.DeleteDraftInput).toEqual({
      type: "object",
      required: ["base_revision", "base_lifecycle_revision"],
      properties: {
        base_lifecycle_revision: {
          type: "integer",
          format: "int64",
          minimum: 1
        },
        base_revision: {
          type: "integer",
          format: "int64",
          minimum: 1
        }
      },
      additionalProperties: false
    });
    expect(snapshot.schemas.EntryLifecycleBatchResponse.required).toEqual([
      "words",
      "affected"
    ]);
    expect(snapshot.schemas.FormsImpactItemV3.properties.node_type).toEqual({
      $ref: "#/components/schemas/FormsImpactNodeTypeV3"
    });
    expect(snapshot.schemas.FormsImpactNodeTypeV3.enum).toEqual([
      "pos",
      "form_group",
      "membership",
      "form",
      "variant",
      "pronunciation",
      "phrase_component_usage",
      "surface",
      "publication",
      "grammar_structure",
      "text_variant",
      "sense",
      "definition",
      "sentence",
      "relation"
    ]);
  });

  it("节点身份类问题的定位字段与 Rust snapshot 对齐", () => {
    // admin 的 nodeIssueMessage 靠这些字段把内部规则文案改写成可定位的中文提示，
    // 字段改名或 form_type / dialect 换枚举都必须在这里先炸出来。
    const location = snapshot.schemas.DraftNodeLocation;
    expect(location.required).toEqual(["node_role", "ancestor_node_ids"]);
    expect(Object.keys(location.properties).sort()).toEqual([
      "ancestor_node_ids",
      "dialect",
      "form_group_id",
      "form_group_index",
      "form_id",
      "form_type",
      "membership_id",
      "node_role",
      "pos",
      "pos_id",
      "pronunciation_id",
      "variant_id"
    ]);
    expect(location.properties.form_type).toMatchObject({
      type: "string",
      pattern: "^[a-z][a-z0-9_]{0,31}$"
    });
    expect(location.properties.dialect.$ref).toBe(
      "#/components/schemas/Dialect"
    );
    expect(location.properties.form_group_index).toMatchObject({
      type: "integer",
      minimum: 0
    });
  });

  it("关联词搜索 V2 分页字段与匹配模式来自 Rust snapshot", () => {
    expect(
      snapshot.operationQueryParameters[
        "get /admin/lexicon/entries/related-search"
      ]
    ).toEqual([
      {
        name: "cursor",
        in: "query",
        required: false,
        schema: { type: "string" }
      },
      {
        name: "exclude_exact",
        in: "query",
        required: false,
        schema: { type: "boolean" }
      },
      {
        name: "kind",
        in: "query",
        required: false,
        schema: { $ref: "#/components/schemas/EntryKind" }
      },
      {
        name: "limit",
        in: "query",
        required: false,
        schema: {
          type: "integer",
          format: "int32",
          default: 20,
          minimum: 1,
          maximum: 100
        }
      },
      {
        name: "match_mode",
        in: "query",
        required: false,
        schema: { $ref: "#/components/schemas/RelatedSearchMatchMode" }
      },
      {
        name: "page_size",
        in: "query",
        required: false,
        schema: {
          type: "integer",
          format: "int32",
          minimum: 1,
          maximum: 100
        }
      },
      {
        name: "q",
        in: "query",
        required: false,
        schema: { type: "string" }
      }
    ]);
    expect(snapshot.schemas.RelatedSearchMatchMode.enum).toEqual([
      "exact",
      "contains"
    ]);
    expect(snapshot.schemas.RelatedSearchResponse.oneOf).toEqual([
      { $ref: "#/components/schemas/RelatedSearchLegacyResponse" },
      { $ref: "#/components/schemas/RelatedSearchV2Response" }
    ]);
    expect(
      snapshot.schemas.RelatedSearchLegacyResponse.additionalProperties
    ).toBe(false);
    expect(snapshot.schemas.RelatedSearchV2Response.additionalProperties).toBe(
      false
    );
    expect(snapshot.schemas.RelatedSearchV2Response.required).toEqual([
      "results",
      "total",
      "next_cursor"
    ]);
    expect(
      snapshot.schemas.RelatedSearchV2Response.properties.next_cursor
    ).toEqual({ type: ["string", "null"] });
    expect(snapshot.schemas.RelatedSearchV2Response.properties.total).toEqual({
      type: "integer",
      format: "int64",
      minimum: 0
    });
  });

  it("surface warning/page/create/problem 契约全部来自同一 Rust snapshot", () => {
    expect(
      specPaths["/admin/lexicon/surface-match-snapshots/{snapshot_id}"]
    ).toEqual(["get"]);
    expect(snapshot.schemas.SurfaceMatchPageV3.oneOf).toHaveLength(3);
    expect(
      snapshot.schemas.SurfaceMatchEnabledTerminalPageV3.properties
        .impact_confirmation_token
    ).toEqual({ type: "string", format: "uuid" });
    expect(
      snapshot.schemas.DraftNodeLocation.properties.form_type
    ).toMatchObject({ type: "string", pattern: "^[a-z][a-z0-9_]{0,31}$" });
    expect(
      snapshot.schemas.SurfaceMatchPageBaseV3.properties.items
    ).toMatchObject({
      type: "array",
      maxItems: 50
    });
    expect(
      snapshot.schemas.CreateAdminWordV3Input.properties
        .confirmed_surface_match_token
    ).toMatchObject({ type: "string" });
    expect(snapshot.schemas.CreateAdminWordV3Input.required).not.toContain(
      "confirmed_surface_match_token"
    );
    expect(snapshot.schemas.ProblemMeta.properties).toEqual(
      expect.objectContaining({
        surface_match_page: {
          $ref: "#/components/schemas/SurfaceMatchPageV3"
        },
        current_policy_name: {
          $ref: "#/components/schemas/SurfacePolicyNameV2"
        },
        current_policy_epoch: {
          type: "integer",
          format: "int64",
          minimum: 0
        }
      })
    );
  });

  it("speech 目录与试听 wire 和后端一致", () => {
    expect(snapshot.schemas.VoiceResponse.required).toEqual([
      "alias",
      "display_name",
      "is_common",
      "locale",
      "gender",
      "capabilities"
    ]);
    expect(snapshot.schemas.VoiceCapabilities.required).toEqual([
      "styles",
      "min_rate_percent",
      "max_rate_percent",
      "min_pitch_semitones",
      "max_pitch_semitones"
    ]);
    expect(snapshot.schemas.CreatePreviewRequest.required).toEqual([
      "content",
      "voice_alias"
    ]);
    expect(snapshot.schemas.CreatePreviewRequest.additionalProperties).toBe(
      false
    );
    expect(snapshot.schemas.PreviewCacheStatus.enum).toEqual([
      "hit",
      "generated"
    ]);
    expect(snapshot.schemas.PreviewResponse.required).toEqual([
      "content_path",
      "cache_status",
      "audio_url",
      "expires_at",
      "url_expires_in_seconds"
    ]);
  });

  it("错误码枚举含 payload_too_large(413 分支的契约依据)", () => {
    // 词条整步保存的请求体上限是 8,192,000 字节;超限后端固定回 413 +
    // payload_too_large,不再伪装成 422 invalid_request_body。前端据此分支给出
    // 「内容过大,请拆分」而不是「格式错误」,所以这个码必须真在契约里。
    expect(snapshot.schemas.ErrorCode.enum).toContain("payload_too_large");
    expect(snapshot.schemas.ErrorCode.enum).toContain("invalid_request_body");
  });

  it("每条前端端点要么命中 spec,要么在 PENDING 白名单里(无臆造端点)", () => {
    const orphans = calls
      .map(normalize)
      .filter((c) => !inSpec(c.method, c.path) && !PENDING.has(c.key))
      .map((c) => c.key);

    expect(
      orphans,
      `以下端点既不在后端 spec、也不在 PENDING 白名单——可能是路径/方法写错或臆造。\n` +
        `若确属后端尚未实现,显式加入 endpoints.contract.test.ts 的 PENDING:\n  ${orphans.join("\n  ")}`
    ).toEqual([]);
  });

  it("命中 spec 的端点,其 HTTP 方法也必须与 spec 一致", () => {
    // 路径在 spec 但方法不符(如把 PATCH /me 写成 PUT)也要红。
    const methodMismatch = calls
      .map(normalize)
      .filter((c) => !PENDING.has(c.key))
      .filter((c) => {
        const pathExists = matchers.some((m) => m.re.test(c.path));
        return pathExists && !inSpec(c.method, c.path);
      })
      .map((c) => c.key);

    expect(
      methodMismatch,
      `以下端点路径在 spec 里存在,但用了 spec 未声明的方法:\n  ${methodMismatch.join("\n  ")}`
    ).toEqual([]);
  });

  it("收集器无死白名单:PENDING 里每条都确由 createEndpoints 实际发出", () => {
    // 防止收集器静默漏看某个端点:若 PENDING 写了一条但根本没被发出(拼写漂移/
    // 端点被删),这里会红,提醒清理——也反证收集器确实覆盖到了这些路径。
    const emitted = new Set(calls.map((c) => normalize(c).key));
    const dead = [...PENDING].filter((entry) => !emitted.has(entry));

    expect(
      dead,
      `PENDING 里以下端点未被任何 createEndpoints 函数发出(已删除或拼错):\n  ${dead.join("\n  ")}`
    ).toEqual([]);
  });

  it("台账保鲜:PENDING 里的端点确实仍不在 spec(后端补上后须从白名单移除)", () => {
    const nowInSpec = [...PENDING].filter((entry) => {
      const [method, path] = entry.split(" ");
      return inSpec(method!, path!);
    });

    expect(
      nowInSpec,
      `以下端点后端已在 spec 中提供,请从 PENDING 白名单移除以纳入正式校验:\n  ${nowInSpec.join("\n  ")}`
    ).toEqual([]);
  });
});

it("词形配置契约包含增删改、必填revision与统一目录名称", () => {
  expect(specPaths["/admin/settings/form-types"]).toEqual(["get", "post"]);
  expect(
    snapshot.operationQueryParameters["get /admin/settings/form-types"]
  ).toContainEqual({
    name: "kind",
    in: "query",
    required: false,
    schema: { $ref: "#/components/schemas/EntryKind" }
  });
  expect(specPaths["/admin/settings/form-types/{id}"]).toEqual([
    "delete",
    "patch"
  ]);
  expect(snapshot.schemas.FormTypeConfig.required).toEqual(
    expect.arrayContaining([
      "code",
      "name_zh",
      "short_name_zh",
      "name_en",
      "abbreviation",
      "full_name_en",
      "is_default",
      "revision",
      "usage_count"
    ])
  );
  expect(
    snapshot.schemas.CatalogResponse.properties.form_types.items.$ref
  ).toBe("#/components/schemas/FormTypeCatalogItem");
  expect(snapshot.schemas.FormTypeCatalogItem.required).toContain("is_default");
  expect(
    snapshot.schemas.CreateFormTypeRequest.properties.is_default.type
  ).toBe("boolean");
  expect(snapshot.schemas.CreateFormTypeRequest.required).not.toContain(
    "is_default"
  );
  expect(snapshot.schemas.UpdateFormTypeRequest.required).not.toContain(
    "is_default"
  );
  // 词形变化有自己的请求体：新建必须指定所属基本词性，修改可改挂但不改编码。
  expect(snapshot.schemas.CreateFormTypeRequest.required).toContain(
    "part_of_speech_id"
  );
  expect(snapshot.schemas.UpdateFormTypeRequest.required).toContain(
    "base_revision"
  );
  expect(snapshot.schemas.UpdateFormTypeRequest.properties).toHaveProperty(
    "part_of_speech_id"
  );
  expect(snapshot.schemas.UpdateFormTypeRequest.properties).not.toHaveProperty(
    "code"
  );
});

it("成分定向查询 entry_id 是可选 UUID，保留分页游标契约", () => {
  const input = snapshot.schemas.SearchComponentTargetsV3Input;
  expect(input.properties.entry_id).toMatchObject({
    type: "string",
    format: "uuid"
  });
  expect(input.required).not.toContain("entry_id");
  expect(input.properties.cursor).toMatchObject({ type: "string" });
});

describe("统一新密码契约", () => {
  it("注册、重置、改密一致使用 15–128 字符且错误码完整", () => {
    for (const schema of [
      snapshot.schemas.RegisterRequest.properties.password,
      snapshot.schemas.PasswordResetRequest.properties.new_password,
      snapshot.schemas.PasswordChangeRequest.properties.new_password,
      snapshot.schemas.ChangePasswordRequest.properties.new_password
    ]) {
      expect(schema).toMatchObject({
        type: "string",
        minLength: 15,
        maxLength: 128
      });
    }
    expect(snapshot.schemas.ErrorCode.enum).toEqual(
      expect.arrayContaining(["password_too_weak", "password_compromised"])
    );
  });
});

it("手机号必绑错误与业务 403 保持契约，补绑和资料读取端点仍可用", () => {
  expect(snapshot.schemas.ErrorCode.enum).toEqual(
    expect.arrayContaining(["phone_binding_required", "phone_unbind_forbidden"])
  );
  for (const operation of [
    "patch /me",
    "put /me/learning-settings",
    "post /me/avatar",
    "post /me/avatar/upload-url",
    "post /me/contact/unbind"
  ]) {
    expect(
      snapshot.operationSchemas[
        operation as keyof typeof snapshot.operationSchemas
      ].responses
    ).toHaveProperty("403");
  }
  expect(snapshot.operationSchemas["get /me"].responses).toHaveProperty("200");
  expect(
    snapshot.operationSchemas["post /me/contact/bind"].responses
  ).toHaveProperty("204");
});

it("拼写展示字段可选且不接受 null，三种地区变体复用 V2 契约", () => {
  for (const name of [
    "WordCommonFormVariantV3",
    "WordUkFormVariantV3",
    "WordUsFormVariantV3"
  ] as const) {
    const schema = snapshot.schemas[name];
    expect(schema.required).not.toContain("spelling_rich");
    expect(schema.properties.spelling_rich).toEqual(
      expect.objectContaining({ $ref: "#/components/schemas/RichTextV2V3" })
    );
    expect(runtimeSchemaBundle.$defs[name].properties.spelling_rich).toEqual({
      $ref: "#/$defs/RichTextV2V3"
    });
  }
  expect(snapshot.schemas.V3ValidationIssueCode.enum).toContain(
    "spelling_rich_text_invalid"
  );
});

it("group ordering only accepts persisted IDs and its own revision", () => {
  const operation = snapshot.operationSchemas["put /admin/speech/groups/order"];
  expect(operation.request).toEqual({
    $ref: "#/components/schemas/SaveDubbingGroupOrderRequest"
  });
  expect(operation.responses["200"]).toEqual({
    $ref: "#/components/schemas/DubbingGroupsResponse"
  });
  const schema = snapshot.schemas.SaveDubbingGroupOrderRequest;
  expect(schema.additionalProperties).toBe(false);
  expect(schema.required).toEqual(["group_ids", "base_revision"]);
  expect(Object.keys(schema.properties).sort()).toEqual([
    "base_revision",
    "group_ids"
  ]);
});

it("默认共享配置的 GET/PUT 与 catalog 来自同一后端契约", () => {
  expect(specPaths["/admin/settings/parts-of-speech/form-sharing"]).toEqual([
    "get",
    "put"
  ]);
  expect(snapshot.schemas.CatalogResponse.properties.form_sharing.$ref).toBe(
    "#/components/schemas/FormSharingTemplate"
  );
  expect(snapshot.schemas.FormSharingMember.required).toEqual(
    expect.arrayContaining(["part_of_speech_id", "form_type_id"])
  );
  expect(snapshot.schemas.UpdateFormSharingTemplate.required).toEqual(
    expect.arrayContaining(["base_revision", "groups"])
  );
  expect(snapshot.schemas.FormSharingGroup.properties.members.minItems).toBe(2);
  expect(snapshot.schemas.FormSharingGroup.additionalProperties).toBe(false);
});
