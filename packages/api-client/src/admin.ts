import { createLexiconTaxonomyEndpoints } from "./lexicon-taxonomies";
import { validateRuntimeSchema } from "./runtime-schema";
import { createLexiconNextEndpoints } from "./lexicon-next";
import {
  createDubbingGroupsV3Endpoints,
  decodeDubbingGroupsV3
} from "./dubbing-groups-v3";
import { createAiLedgerEndpoints } from "./ai-ledger";
import { createLexiconAssistantEndpoints } from "./lexicon-assistant";
import { createOpenCodeEndpoints } from "./opencode";
import { createChatGPTEndpoints } from "./chatgpt";
import { createPublicationAudioEndpoints } from "./publication-audio";
import { createRelatedSuggestionEndpoints } from "./related-suggestions";
import { SENTENCE_FORMATTING_HEADERS } from "./sentence-formatting";
import { createAdminWordlistEndpoints } from "./wordlists";
import { createAdminCoinEndpoints } from "./admin-coins";
import {
  createCoinEndpoints,
  decodeCoinWallet,
  decodeUserCoinEntryPage
} from "./coins";
import {
  createPermissionEndpoints,
  decodeAdminProfile
} from "./admin-permissions";
import { createSharedSentenceEndpoints } from "./shared-sentences";
import { createAdminTeacherCertificationEndpoints } from "./teacher-certification";
// 平台后台（admin）专用端点。后台是与 web 学员/教师**完全独立**的身份体系：
// 独立登录 / 独立 token / 独立 refresh cookie（path=/api/v1/admin）。
// 这些端点要绑定到 baseUrl=/api/v1/admin 的 HttpClient 上，路径才会落到 /api/v1/admin/*。
import type {
  UpdateAdminInput,
  UpdateEntryAnnotationInput,
  RollbackPublicationV3Input,
  RestoreDraftFromPublicationV3Input,
  EntryRestoreInput,
  EntryRestoreBatchInput,
  AdminListQuery,
  AdminListResponse,
  AdminRole,
  AdminUser,
  CoinEntriesQuery,
  CertificationFile,
  AdminUserListQuery,
  AdminUserListResponse,
  AdminUserUpdateInput,
  UserRegistrationRegion,
  AdminSpeechPreviewResponse,
  AdminSpeechVoiceListResponse,
  AdminVoiceLibraryResponse,
  AdminVoiceLibraryItem,
  SaveAdminVoiceSettingsInput,
  SaveAdminVoiceDescriptionInput,
  SaveAdminDubbingGroupsInput,
  AudioAssetUrlResponse,
  ConfirmAudioAssetInput,
  ConfirmAudioAssetResponse,
  CreateAudioUploadInput,
  CreateAudioUploadResponse,
  AdminWordListQuery,
  AdminWordCreator,
  AdminWordStats,
  AdminStatus,
  CreateAdminInput,
  CreateAdminSpeechPreviewInput,
  CreateAdminWordV3Input,
  CreateAdminResponse,
  CreateRoleRequest,
  DeleteDraftInput,
  EntryDeleteBatchInput,
  DetectLexiconSurfaceV3Input,
  EntryArchiveImpactInput,
  EntryLifecycleBatchInput,
  EntryLifecycleInput,
  PreviewFormsImpactInputV3,
  PublishAdminWordV3Input,
  SearchComponentTargetsV3Input,
  Admin,
  AdminAuthResponse,
  UpdateAdminPreferencesInput,
  UpdateAdminPreferencesResponse,
  PermissionCatalogResponse,
  PartOfSpeechCatalogResponse,
  FormSharingTemplate,
  UpdateFormSharingTemplate,
  PartOfSpeechConfig,
  FormTypeConfig,
  CreateFormTypeInput,
  FormTypeConfigListQuery,
  FormTypeConfigListResponse,
  UpdateFormTypeInput,
  PartOfSpeechConfigListQuery,
  PartOfSpeechConfigListResponse,
  RelatedSearchQuery,
  ResetPasswordResponse,
  RoleListResponse,
  SaveFormsStepInputV3,
  SaveMeaningsStepInputV3,
  UpdateEntryAudioInputV3,
  SubPartOfSpeechConfig,
  SubPartOfSpeechListResponse,
  CreatePartOfSpeechInput,
  CreateSubPartOfSpeechInput,
  DeletePartOfSpeechQuery,
  UpdatePartOfSpeechInput,
  UpdateSubPartOfSpeechInput,
  ValidateAdminWordV3Input,
  UpdateRoleRequest
} from "@tsz/types";
import type { RefreshResponse } from "./endpoints";
import {
  decodeEntryAnnotationResponse,
  decodeAdminWordAnyEnvelope,
  decodeAdminWordAnyListResponse,
  decodeAdminWordDraftAnyEnvelope,
  decodeAdminWordPublicationEnvelope,
  decodeAdminWordPublicationListResponse,
  decodeAdminWordV3Envelope,
  decodeBatchPublicationResponseV3,
  decodeDetectLexiconResponseV3,
  decodeDraftValidationResponseV3,
  decodeEntryLifecycleBatchAnyResponse,
  decodeFormsImpactResponseV3,
  decodeEntryArchiveImpact,
  decodeInboundReferencesV3,
  decodeSearchComponentTargetsV3Response,
  InvalidAdminWordResponseError,
  decodeRelatedSearchResponseAny,
  decodeSurfaceMatchPageV3,
  decodeEntryDeleteBatchResponse
} from "./admin-word-schema";
import type { HttpClient } from "./http";
import { decodeAdminDashboardOverview } from "./admin-dashboard";

const SPELLING_MARKUP_HEADERS = {
  ...SENTENCE_FORMATTING_HEADERS,
  "X-TSZ-Spelling-Markup": "v1",
  "X-TSZ-Spelling-Speech": "v1",
  "X-TSZ-Spelling-Accent-Content": "v1",
  "X-TSZ-Phoneme-Speech": "v1",
  "X-TSZ-Reading-Spelling-Speech": "v1",
  "X-TSZ-Voice-Versions": "v6",
  "X-TSZ-Voice-Locales": "v1",
  "X-TSZ-Voice-Models": "v1",
  "X-TSZ-Form-Contents": "v1",
  "X-TSZ-Form-Content-Reassignment": "v1",
  "X-TSZ-Multiple-Spellings": "v1"
};

// admin 账号体系的 wire 类型已收敛到 @tsz/types（wire 类型唯一家）。此处 re-export，
// 保持既有 `import { AdminProfile, ... } from "@tsz/api-client"` 的消费方不破。
export type {
  Admin,
  AdminAuthResponse,
  AdminChangePasswordInput,
  AdminLevel,
  AdminListQuery,
  AdminListResponse,
  AdminDialectPreference,
  AdminPreferences,
  AdminProfile,
  AdminRole,
  AdminStatus,
  AdminUser,
  AdminUserListQuery,
  AdminUserListResponse,
  AdminUserUpdateInput,
  CreateAdminInput,
  CreateAdminResponse,
  CreateRoleRequest,
  MenuPermission,
  PageMeta,
  PermissionCatalogItem,
  PermissionCatalogResponse,
  PermissionKey,
  ResetPasswordResponse,
  RoleListResponse,
  SetAdminRoleRequest,
  UpdateAdminPreferencesInput,
  UpdateAdminPreferencesResponse,
  UpdateRoleRequest
} from "@tsz/types";

/** 把可选查询参数编成 query string;跳过 undefined / null / 空串,空对象返回 ""。 */
function qs(params: Record<string, string | number | undefined>): string {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== "") sp.set(k, String(v));
  }
  const s = sp.toString();
  return s ? `?${s}` : "";
}

function requireWordPathIdentity<T extends { word: { id: string } }>(
  response: T,
  wordId: string,
  responsePath: string
): T {
  if (response.word.id !== wordId) {
    throw new InvalidAdminWordResponseError(
      responsePath,
      "enum_mismatch",
      "string"
    );
  }
  return response;
}

/**
 * 批量永久删除是原子语义：要么全删、要么整批不动，因此 affected 必然等于请求条数。
 * 不比对的话，后端若漂移成部分成功，UI 会照单全收地提示「已永久删除 N 个词条」，
 * 让管理员以为其余几条也清理了。
 */
function requireDeleteBatchAffected<T extends { affected: number }>(
  response: T,
  requested: number
): T {
  if (response.affected !== requested) {
    throw new InvalidAdminWordResponseError(
      "affected",
      response.affected < requested ? "below_minimum" : "above_maximum",
      "number"
    );
  }
  return response;
}

function requireLifecycleBatchIdentity<
  T extends { words: Array<{ id: string }>; affected: number }
>(response: T, input: EntryLifecycleBatchInput, responsePath: string): T {
  if (response.words.length !== input.entries.length) {
    throw new InvalidAdminWordResponseError(
      `${responsePath}.words`,
      response.words.length < input.entries.length
        ? "too_few_items"
        : "too_many_items",
      "array"
    );
  }

  const requestedIds = new Set(input.entries.map((entry) => entry.id));
  const responseIds = new Set<string>();
  response.words.forEach((word, index) => {
    if (!requestedIds.has(word.id) || responseIds.has(word.id)) {
      throw new InvalidAdminWordResponseError(
        `${responsePath}.words[${index}].id`,
        "enum_mismatch",
        "string"
      );
    }
    responseIds.add(word.id);
  });

  if (response.affected > input.entries.length) {
    throw new InvalidAdminWordResponseError(
      `${responsePath}.affected`,
      "above_maximum",
      "number"
    );
  }
  return response;
}

/**
 * 装配 admin 端点。传入的 http 必须以 /api/v1/admin 为 baseUrl，
 * 这样这里的相对路径（/auth/login、/profile）才会命中后台独立路由，
 * 且 refresh cookie 的 path（/api/v1/admin）天然匹配。
 */
export function createAdminEndpoints(
  http: HttpClient,
  getSessionGeneration?: () => number
) {
  let audioGenerationQueue: Promise<unknown> = Promise.resolve();
  return {
    lexiconTaxonomies: createLexiconTaxonomyEndpoints(http),
    aiLedger: createAiLedgerEndpoints(http),
    lexiconAssistant: createLexiconAssistantEndpoints(http),
    lexiconNext: createLexiconNextEndpoints(http),
    opencode: createOpenCodeEndpoints(http),
    chatgpt: createChatGPTEndpoints(http),
    dashboard: {
      /** GET /admin/dashboard/overview — 管理端首页聚合统计。 */
      overview: (opts?: { signal?: AbortSignal }) =>
        http
          .get<unknown>("/dashboard/overview", opts)
          .then(decodeAdminDashboardOverview)
    },
    coins: createCoinEndpoints(http),
    wordlists: createAdminWordlistEndpoints(http),
    coinManagement: createAdminCoinEndpoints(http),
    permissionSystem: createPermissionEndpoints(http),
    teacherCertification: createAdminTeacherCertificationEndpoints(http),
    sentences: createSharedSentenceEndpoints(http),
    auth: {
      /**
       * POST /admin/auth/login-code — 2FA 第一步：给手机号发登录验证码。
       * 后端恒 202（反枚举，查无此号/冷却也 202）；无凭证要求 → skipAuth。
       */
      requestLoginCode: (phone: string) =>
        http.post<void>("/auth/login-code", { phone }, { skipAuth: true }),
      /**
       * POST /admin/auth/login — 手机号 + 密码 + 验证码三要素 2FA。
       * 登录标识仅手机号（Q9：admin 无 email，后端 get_by_phone 精确匹配）。
       */
      login: (phone: string, password: string, code: string) =>
        http.post<AdminAuthResponse>(
          "/auth/login",
          { phone, password, code },
          { skipAuth: true }
        ),
      /** POST /admin/auth/refresh — 刷新 access token（refresh cookie 自动携带，无 body）。 */
      refresh: () => http.post<RefreshResponse>("/auth/refresh"),
      /** POST /admin/auth/logout — 吊销当前会话 refresh token（cookie 自动携带）。 */
      logout: () => http.post<void>("/auth/logout"),
      /** POST /admin/auth/logout-all — 吊销该 admin 全部会话（带 Bearer）。 */
      logoutAll: () => http.post<void>("/auth/logout-all"),
      /**
       * POST /admin/auth/change-password — 登录管理员改自己的密码（带 Bearer）→ 204。
       * must_change_password 未清前少数可达端点之一。400 = 新密码同旧/不满足策略；
       * 401 = 当前密码错误。
       */
      changePassword: (currentPassword: string, newPassword: string) =>
        http.post<void>(
          "/auth/change-password",
          { current_password: currentPassword, new_password: newPassword },
          { retryOnUnauthorized: (code) => code === "invalid_token" }
        )
    },
    /** GET /admin/profile — 门禁探针：200=有效 admin / 401=未登录。 */
    profile: () => http.get<unknown>("/profile").then(decodeAdminProfile),
    /**
     * PATCH /admin/profile/preferences — 改**自己的**个人偏好。
     * 目标恒为 token subject，请求体里没有管理员 ID，改不到别人。
     * 200 返回落库后的完整偏好；422 = dialect 不在枚举内（invalid_request_body）。
     */
    updateProfilePreferences: (input: UpdateAdminPreferencesInput) =>
      http.patch<UpdateAdminPreferencesResponse>("/profile/preferences", input),
    /** 语音富文本试听；wire 映射由 admin 业务层承担。 */
    speech: {
      resolve: (
        input: {
          profile: import("@tsz/types").VoiceProfileV3;
          source: import("@tsz/types").GeneratedSpeechSource;
          accent: "gb" | "us";
        },
        signal?: AbortSignal
      ) =>
        http
          .post<import("@tsz/types").AdminResolveDubbingResponse>(
            "/speech/resolve",
            input,
            { signal, headers: { "X-TSZ-Voice-Versions": "v6" } }
          )
          .then((value) => {
            if (!validateRuntimeSchema("ResolveDubbingResponse", value).valid)
              throw new Error("配音解析响应不符合接口契约");
            return value;
          }),
      generateAudio: (
        input: import("@tsz/types").GenerateVoiceAudioRequest,
        signal?: AbortSignal
      ) => {
        const generation = getSessionGeneration?.();
        const result = audioGenerationQueue.then(async () => {
          signal?.throwIfAborted();
          if (generation !== getSessionGeneration?.())
            throw new Error("session changed");
          // HTTP 取消不会停止后端生成。保留已发请求直到响应，再启动下一段，
          // 避免正文变化、切换音色或多个编辑器撞上同一账号的生成锁。
          const response = await http.post<
            import("@tsz/types").GenerateVoiceAudioResponse
          >("/speech/audio", input, {
            headers: {
              "X-TSZ-Voice-Versions": "v6",
              "X-TSZ-Voice-Locales": "v1",
              "X-TSZ-Voice-Models": "v1"
            }
          });
          signal?.throwIfAborted();
          return response;
        });
        audioGenerationQueue = result.catch(() => undefined);
        return result;
      },
      voices: (signal?: AbortSignal) =>
        http.get<AdminSpeechVoiceListResponse>("/speech/voices", {
          signal,
          headers: { "X-TSZ-Voice-Models": "v1", "X-TSZ-Voice-Catalog": "v1" }
        }),
      preview: (input: CreateAdminSpeechPreviewInput, signal?: AbortSignal) =>
        http.post<AdminSpeechPreviewResponse>("/speech/previews", input, {
          signal,
          headers: { "X-TSZ-Voice-Models": "v1" }
        }),
      renderSsml: (
        input: {
          source: import("@tsz/types").GeneratedSpeechSource;
          setting: import("@tsz/types").VoiceSettingV3;
        },
        signal?: AbortSignal
      ) => http.post<{ ssml: string }>("/speech/ssml", input, { signal }),
      manualPreview: (
        input: {
          voice_alias: string;
          ssml: string;
          output_format?: "mp3" | "wav";
        },
        signal?: AbortSignal
      ) =>
        http.post<AdminSpeechPreviewResponse>("/speech/previews/ssml", input, {
          signal
        }),
      previewContent: (path: string, signal?: AbortSignal) => {
        if (!/^\/speech\/previews\/[0-9a-f]{64}\/content$/.test(path))
          throw new Error("Invalid preview content path");
        return http.getBlob(path, { signal });
      },
      ...createDubbingGroupsV3Endpoints(http),
      groups: (signal?: AbortSignal) =>
        createDubbingGroupsV3Endpoints(http).groupsV3(signal),
      saveGroup: (
        group: import("@tsz/types").AdminDubbingGroup,
        base_revision: number,
        create = false
      ) =>
        createDubbingGroupsV3Endpoints(http).saveIndependentGroup(
          { group, base_revision },
          create
        ),
      deleteGroup: (id: string, base_revision: number) =>
        createDubbingGroupsV3Endpoints(http).deleteGroupV3(id, base_revision),
      audioUpdateSettings: (signal?: AbortSignal) =>
        http.get<import("@tsz/types").AdminDubbingUpdateSettings>(
          "/speech/audio-update-settings",
          { signal }
        ),
      saveAudioUpdateSettings: (
        input: import("@tsz/types").SaveAdminDubbingUpdateSettings
      ) =>
        http.put<import("@tsz/types").AdminDubbingUpdateSettings>(
          "/speech/audio-update-settings",
          input
        ),
      audioUpdates: (id: string, signal?: AbortSignal) =>
        http.get<import("@tsz/types").AdminDubbingAudioUpdates>(
          `/speech/groups/${encodeURIComponent(id)}/audio-updates`,
          { signal }
        ),
      allAudioUpdates: (signal?: AbortSignal) =>
        http.get<import("@tsz/types").AdminDubbingAudioUpdates>(
          "/speech/audio-updates",
          { signal }
        ),
      cancelAudioUpdate: (id: string) =>
        http.post<void>(
          `/speech/audio-updates/${encodeURIComponent(id)}/cancel`
        ),
      retryAudioUpdate: (id: string) =>
        http.post<void>(
          `/speech/audio-updates/${encodeURIComponent(id)}/retry`
        ),
      saveGroups: (input: SaveAdminDubbingGroupsInput) =>
        http
          .put<unknown>("/speech/groups", input, {
            headers: {
              "X-TSZ-Voice-Models": "v1",
              "X-TSZ-Dubbing-Groups": "v4"
            }
          })
          .then(decodeDubbingGroupsV3),
      library: (signal?: AbortSignal) =>
        http.get<AdminVoiceLibraryResponse>("/speech/library", {
          signal,
          headers: { "X-TSZ-Voice-Models": "v1" }
        }),
      saveSettings: (alias: string, input: SaveAdminVoiceSettingsInput) =>
        http.put<AdminVoiceLibraryItem>(
          `/speech/library/${encodeURIComponent(alias)}/personal`,
          input,
          {
            headers: { "X-TSZ-Voice-Models": "v1" }
          }
        ),
      saveAccent: (
        alias: string,
        input: {
          accent: import("@tsz/types").VoiceAccent;
          base_revision: number;
        }
      ) =>
        http.put<AdminVoiceLibraryItem>(
          `/speech/library/${encodeURIComponent(alias)}/accent`,
          input
        ),
      restoreDescription: (alias: string, input: { base_revision: number }) =>
        http.post<AdminVoiceLibraryItem>(
          `/speech/library/${encodeURIComponent(alias)}/description/restore`,
          input
        ),
      saveDescription: (alias: string, input: SaveAdminVoiceDescriptionInput) =>
        http.put<AdminVoiceLibraryItem>(
          `/speech/library/${encodeURIComponent(alias)}/description`,
          input,
          {
            headers: { "X-TSZ-Voice-Models": "v1" }
          }
        )
    },
    /**
     * 音频资产（真人录音）：OSS 预签名直传三步——申请许可 → 前端直传 → confirm 落库。
     * 契约以 tsz-rust/docs/openapi.json 与 tsz-rust/docs/object-storage-design.md 为准。
     */
    audioAssets: {
      content: (id: string, signal?: AbortSignal) =>
        http.getBlob(
          `/lexicon/audio-assets/${encodeURIComponent(id)}/content`,
          { signal }
        ),
      /** POST /admin/lexicon/audio-assets/upload-url — 三步之①；存储未开通返回 501。 */
      createUpload: (input: CreateAudioUploadInput, signal?: AbortSignal) =>
        http.post<CreateAudioUploadResponse>(
          "/lexicon/audio-assets/upload-url",
          input,
          { signal }
        ),
      /** POST /admin/lexicon/audio-assets — 三步之③；服务端核验对象后返回资产。 */
      confirm: (input: ConfirmAudioAssetInput, signal?: AbortSignal) =>
        http.post<ConfirmAudioAssetResponse>("/lexicon/audio-assets", input, {
          signal
        }),
      update: (
        id: string,
        input: import("@tsz/types").UpdateAudioAssetInput,
        signal?: AbortSignal
      ) =>
        http.patch<import("@tsz/types").UpdateAudioAssetResponse>(
          `/lexicon/audio-assets/${encodeURIComponent(id)}`,
          input,
          { signal }
        ),
      /** GET /admin/lexicon/audio-assets/{id}/url — 试听用短期签名 URL。 */
      url: (id: string, signal?: AbortSignal) =>
        http.get<AudioAssetUrlResponse>(
          `/lexicon/audio-assets/${encodeURIComponent(id)}/url`,
          { signal }
        )
    },
    /**
     * 智能词库（词条创编）。字段与状态码见 tsz-rust/docs/openapi.json；
     * 树内节点 id 由前端生成（UUID v4）且跨保存稳定，updated_at 兼作乐观锁 token。
     */
    words: {
      publicationAudio: createPublicationAudioEndpoints(http),
      ...createRelatedSuggestionEndpoints(http),
      /** GET /admin/lexicon/entries — 列表页：搜索行筛选 + 分页。 */
      list: (query: AdminWordListQuery = {}) =>
        http
          .get<unknown>(
            `/lexicon/entries${qs({
              ...query,
              include_name_variants:
                query.include_name_variants === undefined
                  ? undefined
                  : String(query.include_name_variants)
            })}`
          )
          .then(decodeAdminWordAnyListResponse),
      /** 创建人选项仅要求词库访问权限，不依赖管理员管理权限。 */
      creators: () => http.get<AdminWordCreator[]>("/lexicon/entries/creators"),
      /** GET /admin/lexicon/entries/stats — 头部计数（累计 / 今日 / 本月）。 */
      stats: () => http.get<AdminWordStats>("/lexicon/entries/stats"),
      /** V3 surface detection；C1 后端 capability 未开放时会稳定返回 503。 */
      detectV3: (input: DetectLexiconSurfaceV3Input) =>
        http
          .post<unknown>("/lexicon/detections", input)
          .then(decodeDetectLexiconResponseV3),
      /** immutable warning page；非 V3 版本一律 fail closed。 */
      surfaceMatchSnapshotPage: (
        snapshotId: string,
        cursor: string,
        signal?: AbortSignal
      ) =>
        http
          .get<unknown>(
            `/lexicon/surface-match-snapshots/${snapshotId}${qs({ cursor })}`,
            { signal }
          )
          .then(decodeSurfaceMatchPageV3),
      updateAnnotation: (entryId: string, input: UpdateEntryAnnotationInput) =>
        http
          .patch<unknown>(`/lexicon/entries/${entryId}/annotation`, input)
          .then(decodeEntryAnnotationResponse),
      /** 显式 V3 create；绝不把 V2 成功响应强制断言成 V3。 */
      createV3: (idempotencyKey: string, input: CreateAdminWordV3Input) =>
        http
          .post<unknown>("/lexicon/entries", input, {
            headers: {
              ...SPELLING_MARKUP_HEADERS,
              "Idempotency-Key": idempotencyKey
            }
          })
          .then(decodeAdminWordV3Envelope),
      /** GET /admin/lexicon/entries/{id} — 草稿详情。 */
      get: (wordId: string) =>
        http
          .get<unknown>(`/lexicon/entries/${wordId}`, {
            headers: SPELLING_MARKUP_HEADERS
          })
          .then(decodeAdminWordDraftAnyEnvelope)
          .then((response) =>
            requireWordPathIdentity(response, wordId, "get.word.id")
          ),
      /** GET /admin/lexicon/entries/{id}/inbound-references — 指向本词条草稿节点的入站引用。 */
      inboundReferencesV3: (wordId: string) =>
        http
          .get<unknown>(`/lexicon/entries/${wordId}/inbound-references`)
          .then(decodeInboundReferencesV3),
      previewFormsImpactV3: (
        wordId: string,
        input: PreviewFormsImpactInputV3
      ) =>
        http
          .post<unknown>(
            `/lexicon/entries/${wordId}/steps/forms/impact`,
            input,
            {
              headers: SPELLING_MARKUP_HEADERS
            }
          )
          .then(decodeFormsImpactResponseV3),
      saveFormsStepV3: (wordId: string, input: SaveFormsStepInputV3) =>
        http
          .put<unknown>(`/lexicon/entries/${wordId}/steps/forms`, input, {
            headers: SPELLING_MARKUP_HEADERS
          })
          .then(decodeAdminWordV3Envelope),
      updateAudioV3: (wordId: string, input: UpdateEntryAudioInputV3) =>
        http
          .put<unknown>(`/lexicon/entries/${wordId}/audio`, input, {
            headers: SPELLING_MARKUP_HEADERS
          })
          .then(decodeAdminWordV3Envelope),
      saveMeaningsStepV3: (wordId: string, input: SaveMeaningsStepInputV3) =>
        http
          .put<unknown>(`/lexicon/entries/${wordId}/steps/meanings`, input, {
            headers: SPELLING_MARKUP_HEADERS
          })
          .then(decodeAdminWordV3Envelope),
      /** 按关键字检索可做短语成分目标的已发布词条。 */
      searchComponentTargetsV3: (
        input: SearchComponentTargetsV3Input,
        signal?: AbortSignal
      ) =>
        (signal
          ? http.post<unknown>(
              "/lexicon/entries/component-targets/search",
              input,
              { signal }
            )
          : http.post<unknown>(
              "/lexicon/entries/component-targets/search",
              input
            )
        ).then(decodeSearchComponentTargetsV3Response),
      validateV3: (wordId: string, input: ValidateAdminWordV3Input) =>
        http
          .post<unknown>(`/lexicon/entries/${wordId}/validate`, input)
          .then(decodeDraftValidationResponseV3),
      /** 历史 publication 双版本只读列表。 */
      listPublications: (wordId: string) =>
        http
          .get<unknown>(`/lexicon/entries/${wordId}/publications`, {
            headers: SPELLING_MARKUP_HEADERS
          })
          .then(decodeAdminWordPublicationListResponse),
      /** 历史 publication 双版本只读详情。 */
      getPublication: (wordId: string, publicationId: string) =>
        http
          .get<unknown>(
            `/lexicon/entries/${wordId}/publications/${publicationId}`,
            { headers: SPELLING_MARKUP_HEADERS }
          )
          .then(decodeAdminWordPublicationEnvelope),
      publishBatchV3: (
        idempotencyKey: string,
        input: import("@tsz/types").BatchPublicationInputV3
      ) =>
        http
          .post<unknown>("/lexicon/entries/publications/batch", input, {
            headers: {
              ...SPELLING_MARKUP_HEADERS,
              "Idempotency-Key": idempotencyKey
            }
          })
          .then((response) =>
            decodeBatchPublicationResponseV3(
              response,
              input.items.map((item) => item.entry_id),
              input.sentences?.map((item) => item.sentence_id) ?? []
            )
          ),
      publishV3: (
        wordId: string,
        idempotencyKey: string,
        input: PublishAdminWordV3Input
      ) =>
        http
          .post<unknown>(`/lexicon/entries/${wordId}/publications`, input, {
            headers: {
              ...SPELLING_MARKUP_HEADERS,
              "Idempotency-Key": idempotencyKey
            }
          })
          .then(decodeAdminWordV3Envelope),
      rollbackPublicationV3: (
        wordId: string,
        publicationId: string,
        idempotencyKey: string,
        input: RollbackPublicationV3Input
      ) =>
        http
          .post<unknown>(
            `/lexicon/entries/${wordId}/publications/${publicationId}/rollback`,
            input,
            {
              headers: {
                ...SPELLING_MARKUP_HEADERS,
                "Idempotency-Key": idempotencyKey
              }
            }
          )
          .then(decodeAdminWordV3Envelope),
      restoreDraftFromPublicationV3: (
        wordId: string,
        publicationId: string,
        idempotencyKey: string,
        input: RestoreDraftFromPublicationV3Input
      ) =>
        http
          .post<unknown>(
            `/lexicon/entries/${wordId}/publications/${publicationId}/restore-draft`,
            input,
            {
              headers: {
                ...SPELLING_MARKUP_HEADERS,
                "Idempotency-Key": idempotencyKey
              }
            }
          )
          .then(decodeAdminWordV3Envelope),
      archiveImpact: (input: EntryArchiveImpactInput) =>
        http
          .post<unknown>("/lexicon/entries/archive-impact", input)
          .then(decodeEntryArchiveImpact),
      archive: (
        wordId: string,
        idempotencyKey: string,
        input: EntryLifecycleInput
      ) =>
        http
          .post<unknown>(`/lexicon/entries/${wordId}/archive`, input, {
            headers: {
              ...SPELLING_MARKUP_HEADERS,
              "Idempotency-Key": idempotencyKey
            }
          })
          .then(decodeAdminWordAnyEnvelope)
          .then((response) =>
            requireWordPathIdentity(response, wordId, "archive.word.id")
          ),
      restore: (
        wordId: string,
        idempotencyKey: string,
        input: Omit<EntryRestoreInput, "restore_as">
      ) =>
        http
          .post<unknown>(
            `/lexicon/entries/${wordId}/restore`,
            { ...input, restore_as: "draft" },
            {
              headers: {
                ...SPELLING_MARKUP_HEADERS,
                "Idempotency-Key": idempotencyKey
              }
            }
          )
          .then(decodeAdminWordAnyEnvelope)
          .then((response) =>
            requireWordPathIdentity(response, wordId, "restore.word.id")
          ),
      archiveBatch: (idempotencyKey: string, input: EntryLifecycleBatchInput) =>
        http
          .post<unknown>("/lexicon/entries/archive-batch", input, {
            headers: {
              ...SPELLING_MARKUP_HEADERS,
              "Idempotency-Key": idempotencyKey
            }
          })
          .then(decodeEntryLifecycleBatchAnyResponse)
          .then((response) =>
            requireLifecycleBatchIdentity(response, input, "archive_batch")
          ),
      restoreBatch: (
        idempotencyKey: string,
        input: Omit<EntryRestoreBatchInput, "restore_as">
      ) =>
        http
          .post<unknown>(
            "/lexicon/entries/restore-batch",
            { ...input, restore_as: "draft" },
            {
              headers: {
                ...SPELLING_MARKUP_HEADERS,
                "Idempotency-Key": idempotencyKey
              }
            }
          )
          .then(decodeEntryLifecycleBatchAnyResponse)
          .then((response) =>
            requireLifecycleBatchIdentity(response, input, "restore_batch")
          ),
      /** DELETE /admin/lexicon/entries/{id} — 永久删除从未发布的草稿（含垃圾桶中的）。 */
      deleteDraft: (wordId: string, input: DeleteDraftInput) =>
        http.del<void>(`/lexicon/entries/${wordId}`, input),
      /** POST /admin/lexicon/entries/delete-batch — 最多 100 条原子永久删除。 */
      deleteBatch: (idempotencyKey: string, input: EntryDeleteBatchInput) =>
        http
          .post<unknown>("/lexicon/entries/delete-batch", input, {
            headers: { "Idempotency-Key": idempotencyKey }
          })
          .then(decodeEntryDeleteBatchResponse)
          .then((response) =>
            requireDeleteBatchAffected(response, input.entries.length)
          ),
      /** GET /admin/lexicon/entries/related-search — 关联词/上下文目标搜索。 */
      relatedSearch: (q: string, opts?: RelatedSearchQuery) =>
        http
          .get<unknown>(
            `/lexicon/entries/related-search${qs({
              q,
              kind: opts?.kind,
              match_mode: opts?.match_mode,
              exclude_exact:
                opts?.exclude_exact === undefined
                  ? undefined
                  : String(opts.exclude_exact),
              page_size: opts?.page_size,
              limit: opts?.limit,
              cursor: opts?.cursor
            })}`
          )
          .then(decodeRelatedSearchResponseAny)
    },
    /**
     * 系统设置 → 词性配置。catalog 供全部词条页面只读消费；管理 CRUD 为
     * super_admin 专属。契约已在 tsz-rust 落地。
     */
    partOfSpeechSettings: {
      getFormSharing: () =>
        http.get<FormSharingTemplate>("/settings/parts-of-speech/form-sharing"),
      updateFormSharing: (input: UpdateFormSharingTemplate) =>
        http.put<FormSharingTemplate>(
          "/settings/parts-of-speech/form-sharing",
          input
        ),
      listFormTypes: (query: FormTypeConfigListQuery = {}) =>
        http.get<FormTypeConfigListResponse>(
          `/settings/form-types${qs({ ...query })}`
        ),
      createFormType: (input: CreateFormTypeInput) =>
        http.post<FormTypeConfig>("/settings/form-types", input),
      updateFormType: (id: string, input: UpdateFormTypeInput) =>
        http.patch<FormTypeConfig>(`/settings/form-types/${id}`, input),
      removeFormType: (id: string, query: DeletePartOfSpeechQuery) =>
        http.del<void>(
          `/settings/form-types/${id}${qs({ base_revision: query.base_revision })}`
        ),
      /** GET /admin/settings/parts-of-speech/catalog — 完整基本/细分词性目录。 */
      catalog: () =>
        http.get<PartOfSpeechCatalogResponse>(
          "/settings/parts-of-speech/catalog"
        ),
      /** GET /admin/settings/parts-of-speech — 配置管理分页列表。 */
      list: (query: PartOfSpeechConfigListQuery = {}) =>
        http.get<PartOfSpeechConfigListResponse>(
          `/settings/parts-of-speech${qs({ ...query })}`
        ),
      /** POST /admin/settings/parts-of-speech — 新建基本词性。 */
      create: (input: CreatePartOfSpeechInput) =>
        http.post<PartOfSpeechConfig>("/settings/parts-of-speech", input),
      /** PATCH /admin/settings/parts-of-speech/{id} — 修改展示信息与排序。 */
      update: (id: string, input: UpdatePartOfSpeechInput) =>
        http.patch<PartOfSpeechConfig>(
          `/settings/parts-of-speech/${id}`,
          input
        ),
      /** DELETE /admin/settings/parts-of-speech/{id} — 仅未引用配置可删。 */
      remove: (id: string, query: DeletePartOfSpeechQuery) =>
        http.del<void>(
          `/settings/parts-of-speech/${id}${qs({ base_revision: query.base_revision })}`
        ),
      /** GET /admin/settings/parts-of-speech/{id}/sub-parts。 */
      listSubParts: (id: string) =>
        http.get<SubPartOfSpeechListResponse>(
          `/settings/parts-of-speech/${id}/sub-parts`
        ),
      /** POST /admin/settings/parts-of-speech/{id}/sub-parts。 */
      createSubPart: (id: string, input: CreateSubPartOfSpeechInput) =>
        http.post<SubPartOfSpeechConfig>(
          `/settings/parts-of-speech/${id}/sub-parts`,
          input
        ),
      /** PATCH /admin/settings/parts-of-speech/{id}/sub-parts/{subId}。 */
      updateSubPart: (
        id: string,
        subId: string,
        input: UpdateSubPartOfSpeechInput
      ) =>
        http.patch<SubPartOfSpeechConfig>(
          `/settings/parts-of-speech/${id}/sub-parts/${subId}`,
          input
        ),
      /** DELETE /admin/settings/parts-of-speech/{id}/sub-parts/{subId}。 */
      removeSubPart: (
        id: string,
        subId: string,
        query: DeletePartOfSpeechQuery
      ) =>
        http.del<void>(
          `/settings/parts-of-speech/${id}/sub-parts/${subId}${qs({ base_revision: query.base_revision })}`
        )
    },
    /**
     * 用户管理：C 端用户（web 学员/教师）的后台目录。列表 / 详情 / 启禁用 / 编辑均已落地。
     * 四条的 200 都返回同一个 AdminUser 形状；phone / email 缺值时**省略键**（不返回 null 或 ""）。
     */
    users: {
      /** 独立读取注册城市；需 users.read_registration_region。 */
      registrationRegion: (id: string, opts?: { signal?: AbortSignal }) =>
        http.get<UserRegistrationRegion>(
          `/users/${encodeURIComponent(id)}/registration-region`,
          opts
        ),
      wallet: (id: string) =>
        http
          .get<unknown>(`/users/${encodeURIComponent(id)}/coin-wallet`)
          .then(decodeCoinWallet),
      entries: (id: string, query: CoinEntriesQuery = {}) =>
        http
          .get<unknown>(
            `/users/${encodeURIComponent(id)}/coin-entries${qs({ ...query })}`
          )
          .then(decodeUserCoinEntryPage),
      identityDocuments: (id: string) =>
        http.get<CertificationFile[]>(
          `/users/${encodeURIComponent(id)}/identity-documents`
        ),
      identityFile: (
        id: string,
        fileId: string,
        opts?: { signal?: AbortSignal }
      ) =>
        http.getBlob(
          `/users/${encodeURIComponent(id)}/identity-documents/${encodeURIComponent(fileId)}`,
          opts
        ),
      /** GET /admin/users — 列表页：role/关键字/注册时间筛选 + 分页。联系方式另需 users.read_sensitive。 */
      list: (query: AdminUserListQuery = {}) =>
        http.get<AdminUserListResponse>(`/users${qs({ ...query })}`),
      /**
       * GET /admin/users/{id} — 用户详情（单个 AdminUser，与列表条目同形状）。
       * 需 users.access；基本资料和联系方式分别按授权省略。404 = 用户不存在。
       */
      get: (id: string) => http.get<AdminUser>(`/users/${id}`),
      /**
       * PATCH /admin/users/{id}/status — 启用/禁用；返回按授权裁剪的 AdminUser。需 users.set_status。
       * 禁用后登录、刷新及受保护请求均会拒绝。
       * 403 = 无权限；404 = 用户不存在；422 = status 不在枚举内或缺字段。
       */
      setStatus: (id: string, status: NonNullable<AdminUser["status"]>) =>
        http.patch<AdminUser>(`/users/${id}/status`, { status }),
      /**
       * PATCH /admin/users/{id} — 编辑昵称（请求体仅 display_name）；返回更新后的 AdminUser。
       * 需 users.edit。400 invalid_display_name（错误体带 field）；404 = 用户不存在；
       * 422 = 请求体缺 display_name。
       */
      update: (id: string, input: AdminUserUpdateInput) =>
        http.patch<AdminUser>(`/users/${id}`, input)
    },
    /**
     * 管理员账号管理（`super_admin` 专属；普通 admin 调用得 403 super admin required）。
     * 契约见 tsz-rust openapi `admin-accounts` 标签。
     */
    admins: {
      update: (adminId: string, input: UpdateAdminInput) =>
        http.patch<Admin>(`/admins/${adminId}`, input),
      /** GET /admin/admins — 列表：role/手机号/昵称筛选 + 分页。 */
      list: (query: AdminListQuery = {}) =>
        http.get<AdminListResponse>(`/admins${qs({ ...query })}`),
      /**
       * POST /admin/admins — 建号。前端不再传密码/等级：后端生成一次性临时密码、
       * 角色恒为 admin。201 返回 { admin, temporary_password }；409 = 手机号已被占用。
       */
      create: (input: CreateAdminInput) =>
        http.post<CreateAdminResponse>("/admins", input),
      /** POST /admin/admins/create-code — 给当前超管的数据库手机号发送建号确认码。 */
      requestCreateCode: () => http.post<void>("/admins/create-code"),
      /**
       * PATCH /admin/admins/{id}/status — 启用/禁用；返回更新后的 Admin（含 created_by，
       * 与列表条目同形状）。403 = 目标是 super_admin（含超管改自己）；404 = 目标不存在；
       * 422 = status 不在枚举内或缺字段。禁用后受保护接口会拒绝已有访问令牌。
       */
      setStatus: (adminId: string, status: AdminStatus) =>
        http.patch<Admin>(`/admins/${adminId}/status`, { status }),
      /**
       * POST /admin/admins/{id}/reset-password — 把某 role=admin 账号重置为一次性临时密码，
       * 返回明文（仅此一次）。会先吊销目标的全部会话。
       * 403 = 目标是 super_admin（含超管重置自己，超管不在此重置）；404 = 目标不存在。
       */
      resetPassword: (adminId: string) =>
        http.post<ResetPasswordResponse>(`/admins/${adminId}/reset-password`),
      /**
       * PATCH /admin/admins/{id}/role — 给普通管理员派 / 换 / 清角色（RBAC 第二段）→ 204。
       * roleId 传 null = 收回（降为仅首页）。403 = 目标是超管（不挂角色）；
       * 404 = 管理员或 roleId 指向的角色不存在。成功后重拉角色列表刷新 member_count。
       */
      setRole: (adminId: string, roleId: string | null) =>
        http.patch<void>(`/admins/${adminId}/role`, { role_id: roleId })
    },
    /**
     * 后台 RBAC「角色治理」（`super_admin` 专属；普通 admin 调用得 403 super admin required）。
     * 契约见 openapi `Admin (roles)` 标签、tsz-rust/docs/openapi.json。
     */
    roles: {
      /** GET /admin/permissions — 权限目录（渲染勾选框；顺序即侧栏顺序，别硬编码 key）。 */
      permissions: () => http.get<PermissionCatalogResponse>("/permissions"),
      /** GET /admin/roles — 角色列表（系统角色最前，permissions 按 key 字母序）。 */
      list: () => http.get<RoleListResponse>("/roles"),
      /**
       * POST /admin/roles — 建角色。201 返回新 AdminRole；409 = 重名（大小写不敏感）；
       * 400 = 名称非法或勾了目录外 key（code=unknown_permission_key）。
       */
      create: (input: CreateRoleRequest) =>
        http.post<AdminRole>("/roles", input),
      /**
       * PATCH /admin/roles/{id} — 改名/描述/权限集（部分更新；permissions 传了就是全量替换）。
       * 200 返回更新后的 AdminRole；403 = 系统角色禁改；404 = 已被删；409 = 重名；400 同 create。
       */
      update: (roleId: string, input: UpdateRoleRequest) =>
        http.patch<AdminRole>(`/roles/${roleId}`, input),
      /**
       * DELETE /admin/roles/{id} — 删角色 → 204，名下管理员自动解绑降为仅首页。
       * 403 = 系统角色禁删；404 = 不存在。删前用 member_count 二次确认。
       */
      remove: (roleId: string) => http.del<void>(`/roles/${roleId}`)
    }
  };
}

export type AdminEndpoints = ReturnType<typeof createAdminEndpoints>;
