import { beforeAll, describe, expect, it, vi } from "vitest";
import runtimeSchemaBundleJson from "./admin-word-v3.runtime-schema.json";
import type {
  RuntimeSchemaRoot,
  validateRuntimeSchema as validateRuntimeSchemaType
} from "./runtime-schema";

type RuntimeSchema = {
  $ref?: string;
  type?: string | string[];
  enum?: unknown[];
  required?: string[];
  properties?: Record<string, RuntimeSchema>;
  additionalProperties?: boolean | RuntimeSchema;
  items?: RuntimeSchema;
  oneOf?: RuntimeSchema[];
  anyOf?: RuntimeSchema[];
  allOf?: RuntimeSchema[];
  format?: string;
  pattern?: string;
  minimum?: number;
  maximum?: number;
  minLength?: number;
  maxLength?: number;
  minItems?: number;
  maxItems?: number;
};

type RuntimeSchemaBundle = {
  roots: string[];
  $defs: Record<string, RuntimeSchema>;
};

const runtimeSchemaBundle =
  runtimeSchemaBundleJson as unknown as RuntimeSchemaBundle;

const ROOTS = [
  "LexiconTaxonomy",
  "LexiconTaxonomyKind",
  "PaginatedResponse_LexiconTaxonomy",
  "NextWorkspaceEntry",
  "NextWorkspaceList",
  "NextInboundReferences",
  "NextWorkspaceStats",
  "NextWorkspaceCreator",
  "NextListCommand",
  "NextListCommandResult",
  "NextAnnotationInput",
  "NextAnnotationResult",
  "NextAssessmentState",
  "ReviewNextPublication",
  "NextPublicationBase",
  "NextPublishInput",
  "NextPublicationState",
  "NextAgentInput",
  "NextAgentResult",
  "NextAgentSource",
  "NextDictionaryRefreshInput",
  "NextGenerationCandidates",
  "NextPublicationPreview",
  "NextPublication",
  "NextEntry",
  "NextEntryList",
  "NextCapabilities",
  "NextDraftSchemaCompatibility",
  "NextEquivalentCatalog",
  "NextEntryView",
  "NextSentence",
  "NextSentenceList",
  "CreateNextSentence",
  "SaveNextSentence",
  "CreateNextEntry",
  "NextDetection",
  "NextDetectionInput",
  "NextDetectionResult",
  "NextEntryMatchInput",
  "NextEntryMatches",
  "SaveNextDraft",
  "InterfaceCapabilities",
  "InterfaceLocaleV1",
  "LocalizedNotification",
  "UserInterfacePreferencesResponse",
  "LexiconAssistantCapability",
  "LexiconAssistantResponse",
  "LexiconAssistantEvent",
  "LexiconFormCandidatesResponse",
  "DubbingGroupsResponse",
  "ResolveDubbingResponse",
  "LearningCapabilities",
  "AiLedgerPage",
  "AiCostLedgerPage",
  "AiCostOverview",
  "OpenCodeModelProbeReport",
  "OpenCodeModelList",
  "OpenCodeProviderList",
  "OpenCodeConnectedProviderList",
  "OpenCodeModelSelection",
  "OpenCodeConnection",
  "ChatGPTSetup",
  "ChatGPTAccounts",
  "ChatGPTLogin",
  "ChatGPTLoginStatus",
  "ChatGPTLogout",
  "OpenCodeLogin",
  "OpenCodeLoginStatus",

  "MemoryOverview",
  "MemoryPage",
  "MemoryItem",
  "ReviewSession",
  "ReviewReceipt",
  "DictionaryPage",
  "DictionaryEntry",
  "AudioAssetUrlResponse",
  "AudioStatuses",
  "LearningRewardDay",
  "LoginRewardDay",
  "LearningPreview",
  "LearningPlanPreview",
  "LearningPlan",
  "LearningPlanPage",
  "LearningCyclePreview",
  "LearningCycle",
  "LearningCyclePage",
  "LearningPlanRunPage",
  "LibrarySelection",

  "LearningTask",
  "LearningTaskDetail",
  "LearningTaskPage",
  "LearningRun",
  "LearningRunPage",
  "LearningQuestionPage",
  "LearningQuestionAudio",
  "LearningAnswerReceipt",

  "WordlistInteractionStatsBatch",
  "WordlistInteractionState",
  "WordlistInteractionStates",
  "WordlistFavoritePage",
  "LibraryPage",
  "LibraryImpact",
  "WordlistTip",
  "WordlistTipPage",
  "WordlistTipStates",
  "AdminWordlist",
  "AdminWordlistPage",
  "WordlistDeleteImpact",
  "Wordlist",
  "WordlistPage",
  "WordlistItems",
  "WordlistAvailability",
  "EntryArchiveImpact",
  "MyWordlistItems",
  "WordlistCatalog",
  "WordlistSuggestions",
  "WordlistImportMatches",
  "WordlistEditSnapshot",
  "WordlistReview",
  "WordlistReviews",
  "AdminWordlistReviews",
  "InvitationCode",
  "InvitationOverview",
  "InvitationRecordPage",
  "AccountDeletionRequest",
  "AccountDeletionState",
  "CoinAccountPage",
  "ManualCoinOperation",
  "ManualCoinOperationPage",
  "CoinWallet",
  "CoinEntryPage",
  "UserCoinEntryPage",
  "AdminDashboardOverview",
  "SharedSentence",
  "SentencePublication",
  "SentenceWithdrawalImpact",
  "SentenceVisibilityResponse",
  "SharedSentenceList",
  "SentenceEntryTargets",
  "EntryAnnotationResponse",
  "AdminWordV3",
  "AdminWordV3Envelope",
  "BatchPublicationResponseV3",
  "AdminWordDraftV3Envelope",
  "AdminWordListResponse",
  "EntryLifecycleBatchResponse",
  "DraftValidationResponseV3",
  "PublicationAudioReview",
  "FormsImpactResponseV3",
  "InboundReferencesV3",
  "SurfaceMatchPageV3",
  "RelatedSearchResponse",
  "RelatedEntrySuggestions",
  "RelatedEntrySenses",
  "DetectLexiconSurfaceResponseV3",
  "SearchComponentTargetsV3Response",
  "AdminWordPublicationListResponse",
  "AdminWordPublicationEnvelope",
  "V3DraftValidationIssue",
  "ProblemMeta",
  "ProblemDetails"
] as const satisfies readonly RuntimeSchemaRoot[];

const UUID_V4 = "7a4fcb34-2f9b-4b20-8f7c-01bb5361ab77";
const UUID_V5 = "2ed6657d-e927-568b-95e1-2665a8aea6a2";
const UUID_V7 = "01890f5f-4fb1-7cc2-98c6-3f37ac1b2206";
const RFC3339 = "2026-08-24T17:30:00.123+08:00";

let validateRuntimeSchema: typeof validateRuntimeSchemaType;

function resolveRef(ref: string): RuntimeSchema {
  const prefix = "#/$defs/";
  if (!ref.startsWith(prefix)) {
    throw new Error(`unexpected generated ref: ${ref}`);
  }
  const name = ref.slice(prefix.length);
  const schema = runtimeSchemaBundle.$defs[name];
  if (!schema) throw new Error(`missing generated ref: ${name}`);
  return schema;
}

function buildValidValue(
  schema: RuntimeSchema,
  activeRefs = new Set<string>()
): unknown {
  if (schema.$ref) {
    if (activeRefs.has(schema.$ref)) {
      throw new Error(
        `required recursive schema is not fixture-safe: ${schema.$ref}`
      );
    }
    const nextRefs = new Set(activeRefs).add(schema.$ref);
    return buildValidValue(resolveRef(schema.$ref), nextRefs);
  }

  if (schema.enum && schema.enum.length > 0) return schema.enum[0];
  if (schema.oneOf && schema.oneOf.length > 0) {
    return buildValidValue(schema.oneOf[0]!, activeRefs);
  }
  if (schema.anyOf && schema.anyOf.length > 0) {
    return buildValidValue(schema.anyOf[0]!, activeRefs);
  }
  if (schema.allOf && schema.allOf.length > 0) {
    const values = schema.allOf.map((part) =>
      buildValidValue(part, activeRefs)
    );
    if (values.every((value) => isRecord(value))) {
      return Object.assign({}, ...values);
    }
    return values[0];
  }

  const type = Array.isArray(schema.type)
    ? (schema.type.find((candidate) => candidate !== "null") ?? "null")
    : schema.type;
  switch (type) {
    case "object":
      return Object.fromEntries(
        (schema.required ?? []).map((property) => {
          const propertySchema = schema.properties?.[property];
          if (!propertySchema) {
            throw new Error(`required property has no schema: ${property}`);
          }
          return [property, buildValidValue(propertySchema, activeRefs)];
        })
      );
    case "array":
      return Array.from({ length: schema.minItems ?? 0 }, () =>
        buildValidValue(schema.items!, activeRefs)
      );
    case "string":
      if (schema.pattern === "^(A1|A2|B1|B2|C1|C2)$") return "A1";
      if (schema.pattern === "^[A-F0-9]{16}$") return "0123456789ABCDEF";
      if (schema.pattern === "^[0-9a-f]{64}$") return "a".repeat(64);
      if (schema.pattern && new RegExp(schema.pattern).test("1")) return "1";
      if (schema.format === "uuid") return UUID_V4;
      if (schema.format === "date-time") return RFC3339;
      if (schema.format === "date") return "2026-10-07";
      return "x".repeat(Math.max(schema.minLength ?? 0, 1));
    case "integer":
    case "number":
      return schema.minimum ?? 0;
    case "boolean":
      return false;
    case "null":
      return null;
    default:
      throw new Error(`fixture cannot build schema type: ${String(type)}`);
  }
}

function validFixture(root: RuntimeSchemaRoot): unknown {
  const schema = runtimeSchemaBundle.$defs[root];
  if (!schema) throw new Error(`missing generated root: ${root}`);
  return buildValidValue(schema);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

beforeAll(async () => {
  ({ validateRuntimeSchema } = await import("./runtime-schema"));
});

describe("OpenAPI generated runtime schema", () => {
  it("录音默认播放标记可省略或为布尔值，严格读取不丢失选择", () => {
    const word = validFixture("AdminWordV3") as {
      meanings: { pos: unknown[] };
    };
    const pos = buildValidValue(
      runtimeSchemaBundle.$defs.WordPosMeaningsV3!
    ) as Record<string, unknown>;
    const grammar = buildValidValue(
      runtimeSchemaBundle.$defs.GrammarStructureV3!
    ) as Record<string, unknown>;
    const variant = buildValidValue(
      runtimeSchemaBundle.$defs.GrammarVariantV3!
    ) as Record<string, unknown>;
    const asset = buildValidValue(
      runtimeSchemaBundle.$defs.AudioAsset!
    ) as Record<string, unknown>;
    asset.locale = "en-GB";
    variant.audio_assets = [asset];
    grammar.variants = [variant];
    pos.grammar_structures = [grammar];
    word.meanings.pos = [pos];
    expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({ valid: true });
    for (const selected of [true, false]) {
      asset.is_default = selected;
      expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(true);
      expect(asset.is_default).toBe(selected);
    }
    for (const invalid of [null, "true", 1]) {
      asset.is_default = invalid;
      expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(false);
    }
  });
  it("冻结 V3 变化组级英美拼写与音标规则", () => {
    const pos = runtimeSchemaBundle.$defs.WordPosFormsV3!;
    const group = runtimeSchemaBundle.$defs.WordFormGroupV3!;
    const rules = runtimeSchemaBundle.$defs.DialectRulesV3!;
    const mode = runtimeSchemaBundle.$defs.DialectModeV3!;

    expect(pos.required).not.toContain("dialect_rules");
    expect(pos.properties?.dialect_rules).toBeUndefined();
    expect(group.required).toContain("dialect_rules");
    expect(group.required).toContain("scope");
    expect(group.properties?.dialect_rules).toEqual({
      $ref: "#/$defs/DialectRulesV3"
    });
    expect(rules.required).toEqual(["spelling_mode", "phonetic_mode"]);
    expect(rules.additionalProperties).toBe(false);
    expect(mode.enum).toEqual(["unified", "distinguish"]);
  });

  it("只打包冻结的 response/error roots，且所有 $ref 均落在最小 $defs 闭包内", () => {
    expect(runtimeSchemaBundle.roots).toEqual(ROOTS);

    const reachable = new Set<string>();
    const pending: string[] = [...ROOTS];
    while (pending.length > 0) {
      const name = pending.shift()!;
      if (reachable.has(name)) continue;
      reachable.add(name);
      const schema = runtimeSchemaBundle.$defs[name];
      expect(schema, `missing generated ref ${name}`).toBeDefined();
      const refs = [
        ...JSON.stringify(schema).matchAll(/#\/\$defs\/([^"\\]+)/g)
      ].map((match) => match[1]!);
      pending.push(...refs);
    }

    expect([...reachable].sort()).toEqual(
      Object.keys(runtimeSchemaBundle.$defs).sort()
    );
  });

  it.each(ROOTS)("%s 接受由同一闭包构造的最小合法响应", (root) => {
    expect(validateRuntimeSchema(root, validFixture(root))).toEqual({
      valid: true
    });
  });
});

describe("runtime schema fail-closed diagnostics", () => {
  it("新格式可在真实响应形状中组合，未知格式与额外属性继续被拒绝", () => {
    const word = validFixture("AdminWordV3") as {
      meanings: { sense_groups: unknown[] };
    };
    const group = buildValidValue(
      runtimeSchemaBundle.$defs.SenseGroupV3!
    ) as Record<string, unknown>;
    const rich = {
      version: 2,
      text: "a job",
      annotations: [
        { type: "bold", start: 2, end: 5 },
        { type: "italic", start: 2, end: 5 },
        { type: "underline", start: 2, end: 5 }
      ]
    };
    group.name_en_rich = rich;
    word.meanings.sense_groups = [group];
    expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({ valid: true });
    rich.annotations[0]!.type = "unknown-format";
    expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(false);
    rich.annotations[0]!.type = "bold";
    Object.assign(rich.annotations[0]!, { color: "blue" });
    expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(false);
  });

  it.each(["common", "uk", "us"] as const)(
    "拼写规则标记接受 %s 的布尔值、兼容缺省并拒绝 null",
    (dialect) => {
      const word = validFixture("AdminWordV3") as { forms: { pos: unknown[] } };
      const pos = buildValidValue(
        runtimeSchemaBundle.$defs.WordPosFormsV3!
      ) as { forms: unknown[] };
      const form = buildValidValue(
        runtimeSchemaBundle.$defs.WordConcreteFormV3!
      ) as Record<string, unknown>;
      const variant = buildValidValue(
        runtimeSchemaBundle.$defs[
          dialect === "common"
            ? "WordCommonFormVariantV3"
            : dialect === "uk"
              ? "WordUkFormVariantV3"
              : "WordUsFormVariantV3"
        ]!
      ) as Record<string, unknown>;
      form.regional_variants =
        dialect === "common"
          ? { mode: "common", common: variant }
          : {
              mode: "uk_us",
              uk:
                dialect === "uk"
                  ? variant
                  : buildValidValue(
                      runtimeSchemaBundle.$defs.WordUkFormVariantV3!
                    ),
              us:
                dialect === "us"
                  ? variant
                  : buildValidValue(
                      runtimeSchemaBundle.$defs.WordUsFormVariantV3!
                    )
            };
      pos.forms = [form];
      word.forms = { pos: [pos] };
      expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({
        valid: true
      });
      variant.is_regular = false;
      expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({
        valid: true
      });
      variant.is_regular = true;
      expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({
        valid: true
      });
      variant.is_regular = null;
      expect(validateRuntimeSchema("AdminWordV3", word)).toMatchObject({
        valid: false
      });
    }
  );

  it("显式继承、多选读法引用和特殊读法保持严格闭合契约", () => {
    const id = "00000000-0000-4000-8000-000000000001";
    const profile = {
      voices: [
        {
          version_id: id,
          version_name: "自然",
          locale: "en-GB",
          voice_id: "sonia",
          enabled: true,
          rate_percent: 0,
          style_degree: 1.2
        }
      ],
      dubbing: { area: "meaning", uk: { mode: "local" }, us: { mode: "local" } }
    };
    const reading = {
      id,
      source_segments: [{ start: 0, end: 3, surface: "cat" }],
      target_word_id: id,
      target_pos_id: id,
      target_form_id: id,
      target_variant_id: id,
      target_dialect: "common",
      reading_reference: {
        uk: {
          pronunciation_id: id,
          alphabet: "ipa",
          use_spelling: false,
          locale: "en-GB",
          revision: "version"
        }
      }
    };
    const word = validFixture("AdminWordV3") as {
      meanings: { pos: Array<Record<string, unknown>> };
    };
    const variant = {
      id,
      origin: "manual",
      value: {
        version: 2,
        text: "cat",
        annotations: [{ type: "sub", start: 0, end: 3, alias: "kitten" }]
      },
      voice_profile: profile,
      reading_links: [reading]
    };
    const pos = buildValidValue(
      runtimeSchemaBundle.$defs.WordPosMeaningsV3!
    ) as Record<string, unknown>;
    const sense = buildValidValue(
      runtimeSchemaBundle.$defs.WordSenseV3!
    ) as Record<string, unknown>;
    sense.definitions = [
      {
        id,
        definition_mode: "en_definition",
        level: "A1",
        content: { mode: "unified", common: variant }
      }
    ];
    pos.senses = [sense];
    word.meanings.pos = [pos];
    expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(true);
    profile.voices[0]!.style_degree = 2.1;
    expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(false);
    profile.voices[0]!.style_degree = 1.2;
    Object.assign(reading.reading_reference.uk, { unknown: true });
    expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(false);
  });

  it("新版局部池保留无推荐状态和来源身份，未知池版本与来源字段被严格拒绝", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const word = validFixture("AdminWordV3") as {
      meanings: { pos: Array<Record<string, unknown>> };
    };
    const pos = buildValidValue(
      runtimeSchemaBundle.$defs.WordPosMeaningsV3!
    ) as Record<string, unknown>;
    const sense = buildValidValue(
      runtimeSchemaBundle.$defs.WordSenseV3!
    ) as Record<string, unknown>;
    const profile = {
      voices: [
        {
          voice_id: "sonia",
          enabled: false,
          rate_percent: -27,
          version_id: id,
          version_name: "缓存",
          locale: "en-GB"
        }
      ],
      dubbing: { area: "meaning", uk: { mode: "local" }, us: { mode: "local" } }
    };
    sense.definitions = [
      {
        id,
        definition_mode: "en_definition",
        level: "A1",
        content: {
          mode: "unified",
          common: {
            id,
            origin: "manual",
            value: { version: 2, text: "cat", annotations: [] },
            voice_profile: profile
          }
        }
      }
    ];
    pos.senses = [sense];
    word.meanings.pos = [pos];
    expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(true);
    expect(
      runtimeSchemaBundle.$defs.VoiceProfileV3!.properties!.legacy_dubbing
    ).toMatchObject({ type: "object", additionalProperties: true });
    expect(runtimeSchemaBundle.$defs.VoiceProfileV3!.additionalProperties).toBe(
      false
    );
    expect(
      runtimeSchemaBundle.$defs.VoiceSideDubbingV3!.additionalProperties
    ).toBe(false);
    Object.assign(profile, {
      legacy_dubbing: { mode: "local", recommendations: [{ pair_id: id }] }
    });
    expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(true);
    Object.assign(profile, { legacy_dubbing: null });
    expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(false);
    Reflect.deleteProperty(profile, "legacy_dubbing");
    Object.assign(profile.dubbing, { pool_version: "unknown" });
    expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(false);
    Reflect.deleteProperty(profile.dubbing, "pool_version");
    const source = {
      group_id: id,
      recommendation_id: id,
      voice_id: "sonia",
      contribution_id: id
    };
    Object.assign(profile.dubbing.uk as object, {
      recommendations: [
        source,
        {
          ...source,
          recommendation_id: "00000000-0000-4000-8000-000000000002"
        }
      ]
    });
    expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(true);
    // 同声来源分别保留；旧单项字段不能混入新协议。
    Object.assign(profile.dubbing.uk as object, { recommendation: source });
    expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(false);
    Reflect.deleteProperty(profile.dubbing.uk, "recommendation");
    Object.assign(source, { guessed: true });
    expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(false);
  });

  it("IPA/UPS 四份配置可选且不可为 null，保留严格字段校验", () => {
    const word = validFixture("AdminWordV3") as { forms: { pos: unknown[] } };
    const pronunciation = buildValidValue(
      runtimeSchemaBundle.$defs.WordPronunciationV3!
    ) as Record<string, unknown>;
    const variant = buildValidValue(
      runtimeSchemaBundle.$defs.WordCommonFormVariantV3!
    ) as Record<string, unknown>;
    variant.pronunciations = [pronunciation];
    const form = buildValidValue(
      runtimeSchemaBundle.$defs.WordConcreteFormV3!
    ) as Record<string, unknown>;
    form.regional_variants = { mode: "common", common: variant };
    const pos = buildValidValue(
      runtimeSchemaBundle.$defs.WordPosFormsV3!
    ) as Record<string, unknown>;
    pos.forms = [form];
    word.forms = { pos: [pos] };
    const speech = {
      content: { version: 2, text: "cat", annotations: [] },
      voice_profile: { voices: [] }
    };
    const synthesis = {
      alphabet: "ipa",
      ipa: "",
      ups: "",
      uk: { ipa: "kæt", ups: "K AE T", ipa_speech: speech, ups_speech: speech },
      us: { ipa: "kæt", ups: "K AE T", ipa_speech: speech, ups_speech: speech }
    };
    pronunciation.synthesis = synthesis;
    expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({ valid: true });
    for (const candidate of [synthesis.uk, synthesis.us]) {
      for (const key of ["ipa_speech", "ups_speech"] as const) {
        for (const invalid of [
          null,
          { ...speech, unknown: true },
          { ...speech, content: { ...speech.content, version: 1 } }
        ]) {
          Object.assign(candidate, { [key]: invalid });
          expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(false);
          candidate[key] = speech;
        }
      }
    }
  });

  it.each(["common", "uk", "us"] as const)(
    "%s 拼写试听配置可选但不可为 null，严格保留正文与音色",
    (dialect) => {
      const word = validFixture("AdminWordV3") as { forms: { pos: unknown[] } };
      const pos = buildValidValue(
        runtimeSchemaBundle.$defs.WordPosFormsV3!
      ) as { forms: unknown[] };
      const form = buildValidValue(
        runtimeSchemaBundle.$defs.WordConcreteFormV3!
      ) as Record<string, unknown>;
      const schemas = {
        common: "WordCommonFormVariantV3",
        uk: "WordUkFormVariantV3",
        us: "WordUsFormVariantV3"
      };
      const variant = buildValidValue(
        runtimeSchemaBundle.$defs[schemas[dialect]]!
      ) as Record<string, unknown>;
      const regions = {
        mode: dialect === "common" ? "common" : "uk_us",
        [dialect]: variant
      };
      if (dialect !== "common")
        Object.assign(regions, {
          [dialect === "uk" ? "us" : "uk"]: buildValidValue(
            runtimeSchemaBundle.$defs[schemas[dialect === "uk" ? "us" : "uk"]]!
          )
        });
      form.regional_variants = regions;
      pos.forms = [form];
      word.forms = { pos: [pos] };
      expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({
        valid: true
      });
      const speech = {
        content: {
          version: 2,
          text: "hello there",
          annotations: [{ type: "pause", at: 5, duration_ms: 500 }]
        },
        voice_profile: {
          voices: [{ voice_id: "sonia", enabled: true, rate_percent: 0 }]
        }
      };
      variant.spelling_speech = speech;
      expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({
        valid: true
      });
      for (const invalid of [
        null,
        { ...speech, unexpected: true },
        { ...speech, content: { ...speech.content, version: 1 } },
        {
          ...speech,
          voice_profile: {
            voices: [{ voice_id: "sonia", enabled: true, rate_percent: 101 }]
          }
        }
      ]) {
        variant.spelling_speech = invalid;
        expect(validateRuntimeSchema("AdminWordV3", word)).toMatchObject({
          valid: false
        });
      }
    }
  );

  it.each([
    {
      name: "根类型错误",
      value: null,
      expected: {
        valid: false,
        path: "$",
        reason: "wrong_type",
        received_type: "null"
      }
    },
    {
      name: "整数不接受小数",
      value: { current_revision: 1.5 },
      expected: {
        valid: false,
        path: "$.current_revision",
        reason: "wrong_type",
        received_type: "number"
      }
    },
    {
      name: "minimum",
      value: { current_policy_epoch: -1 },
      expected: {
        valid: false,
        path: "$.current_policy_epoch",
        reason: "below_minimum",
        received_type: "number"
      }
    },
    {
      name: "uuid",
      value: { affected_node_ids: ["not-a-uuid"] },
      expected: {
        valid: false,
        path: "$.affected_node_ids[0]",
        reason: "invalid_format",
        received_type: "string"
      }
    },
    {
      name: "required",
      value: { reference_locations: [{}] },
      expected: {
        valid: false,
        path: "$.reference_locations[0].target_sense_id",
        reason: "missing_required_property",
        received_type: "missing"
      }
    }
  ])("$name", ({ value, expected }) => {
    expect(validateRuntimeSchema("ProblemMeta", value)).toEqual(expected);
  });

  it("extra key 只报告父节点，不泄露 key 或 raw value", () => {
    const result = validateRuntimeSchema("ProblemMeta", {
      secret_key: "secret-value"
    });

    expect(result).toEqual({
      valid: false,
      path: "$",
      reason: "unexpected_property",
      received_type: "object"
    });
    expect(JSON.stringify(result)).not.toContain("secret_key");
    expect(JSON.stringify(result)).not.toContain("secret-value");
  });

  it("enum mismatch 不泄露 received/allowed values", () => {
    const result = validateRuntimeSchema("ProblemMeta", {
      current_policy_name: "secret-enum-value"
    });

    expect(result).toEqual({
      valid: false,
      path: "$.current_policy_name",
      reason: "enum_mismatch",
      received_type: "string"
    });
    expect(JSON.stringify(result)).not.toContain("secret-enum-value");
    expect(JSON.stringify(result)).not.toContain(
      "surface_warning_acknowledgement"
    );
  });
});

describe("wire format and collection boundaries", () => {
  it("uuid 接受通用 RFC UUID（至少 v4/v5/v7），只拒绝 malformed", () => {
    expect(
      validateRuntimeSchema("ProblemMeta", { affected_node_ids: [UUID_V4] })
    ).toEqual({ valid: true });
    expect(
      validateRuntimeSchema("ProblemMeta", { affected_node_ids: [UUID_V5] })
    ).toEqual({ valid: true });
    expect(
      validateRuntimeSchema("ProblemMeta", { affected_node_ids: [UUID_V7] })
    ).toEqual({ valid: true });
    expect(
      validateRuntimeSchema("ProblemMeta", {
        affected_node_ids: ["not-a-uuid"]
      })
    ).toMatchObject({
      valid: false,
      path: "$.affected_node_ids[0]",
      reason: "invalid_format"
    });
  });

  it("date-time 按 RFC3339 校验且必须带时区", () => {
    const word = validFixture("AdminWordV3") as Record<string, unknown>;
    word.created_at = RFC3339;
    expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({ valid: true });

    word.created_at = "2024-02-29T09:30:00Z";
    expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({ valid: true });
    word.created_at = "2000-02-29T09:30:00Z";
    expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({ valid: true });

    word.created_at = "1900-02-29T09:30:00Z";
    expect(validateRuntimeSchema("AdminWordV3", word)).toMatchObject({
      valid: false,
      path: "$.created_at",
      reason: "invalid_format"
    });

    word.created_at = "2026-08-24T17:30:00";
    expect(validateRuntimeSchema("AdminWordV3", word)).toMatchObject({
      valid: false,
      path: "$.created_at",
      reason: "invalid_format",
      received_type: "string"
    });
  });

  it("maxLength 按 Unicode code point 计数", () => {
    const word = validFixture("AdminWordV3") as {
      meanings: { sense_groups: unknown[] };
    };
    const group = {
      id: UUID_V4,
      name_en: "ok",
      name_zh: "🙂".repeat(200)
    };
    word.meanings.sense_groups = [group];
    expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({ valid: true });

    group.name_zh += "🙂";
    expect(validateRuntimeSchema("AdminWordV3", word)).toMatchObject({
      valid: false,
      path: "$.meanings.sense_groups[0].name_zh",
      reason: "too_long",
      received_type: "string"
    });
  });

  it("音色风格与音调可省略，提供时严格校验且不接受 null", () => {
    const word = validFixture("AdminWordV3") as {
      meanings: { sense_groups: unknown[] };
    };
    const setting: Record<string, unknown> = {
      voice_id: "sonia",
      enabled: true,
      rate_percent: -25
    };
    word.meanings.sense_groups = [
      {
        id: UUID_V4,
        name_en: "test",
        name_zh: "测试",
        voice_profile: { voices: [setting] }
      }
    ];
    expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({ valid: true });
    setting.pitch_semitones = 2;
    setting.volume_percent = 65;
    setting.style = "cheerful";
    expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({ valid: true });
    for (const [field, value] of [
      ["pitch_semitones", null],
      ["pitch_semitones", 13],
      ["volume_percent", null],
      ["volume_percent", -1],
      ["volume_percent", 101],
      ["volume_percent", 65.5],
      ["style", null],
      ["style", "x".repeat(65)]
    ]) {
      const before = setting[field as string];
      setting[field as string] = value;
      expect(validateRuntimeSchema("AdminWordV3", word).valid).toBe(false);
      setting[field as string] = before;
    }
  });

  it("音色配置接受完整目录并保留 2000 项存储边界", () => {
    const word = validFixture("AdminWordV3") as {
      meanings: { pos: unknown[] };
    };
    const pos = buildValidValue(
      runtimeSchemaBundle.$defs.WordPosMeaningsV3!
    ) as {
      grammar_structures: unknown[];
    };
    const grammar = buildValidValue(
      runtimeSchemaBundle.$defs.GrammarStructureV3!
    ) as {
      variants: unknown[];
    };
    const variant = buildValidValue(
      runtimeSchemaBundle.$defs.GrammarVariantV3!
    ) as Record<string, unknown>;
    const profile = {
      voices: Array.from({ length: 2000 }, (_, i) => ({
        voice_id: `voice-${i}`,
        enabled: i % 2 === 0,
        rate_percent: i % 2 === 0 ? -25 : 10
      }))
    };
    variant.voice_profile = profile;
    grammar.variants = [variant];
    pos.grammar_structures = [grammar];
    word.meanings.pos = [pos];
    expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({ valid: true });
    profile.voices.push({
      voice_id: "one-too-many",
      enabled: false,
      rate_percent: 0
    });
    expect(validateRuntimeSchema("AdminWordV3", word)).toMatchObject({
      valid: false,
      reason: "too_many_items"
    });
  });

  it("maxItems 在 2000/2001 边界分别接受与拒绝", () => {
    const word = validFixture("AdminWordV3") as {
      meanings: { sense_groups: unknown[] };
    };
    const group = { id: UUID_V4, name_en: "ok", name_zh: "好" };
    word.meanings.sense_groups = Array.from({ length: 2000 }, () => group);
    expect(validateRuntimeSchema("AdminWordV3", word)).toEqual({ valid: true });

    word.meanings.sense_groups.push(group);
    expect(validateRuntimeSchema("AdminWordV3", word)).toMatchObject({
      valid: false,
      path: "$.meanings.sense_groups",
      reason: "too_many_items",
      received_type: "array"
    });
  });
});

describe("evaluator supported-keyword matrix", () => {
  it("支持 $ref/type null union/oneOf/anyOf/allOf/min/max/length/items", async () => {
    vi.resetModules();
    vi.doMock("./admin-word-v3.runtime-schema.json", () => ({
      default: {
        roots: ["AdminWordV3", "ProblemMeta"],
        $defs: {
          AdminWordV3: {
            type: "object",
            required: ["choice", "fallback", "nullable", "amount", "list"],
            properties: {
              choice: { oneOf: [{ enum: ["a"] }, { enum: ["b"] }] },
              fallback: {
                anyOf: [{ type: "integer" }, { $ref: "#/$defs/Label" }]
              },
              nullable: { type: ["string", "null"] },
              amount: { type: "number", minimum: 1, maximum: 2 },
              list: {
                type: "array",
                minItems: 1,
                maxItems: 2,
                items: { type: "boolean" }
              },
              ambiguous: { oneOf: [{ type: "number" }, { type: "integer" }] }
            },
            additionalProperties: false
          },
          ProblemMeta: {
            allOf: [
              { type: "string", minLength: 2 },
              { type: "string", maxLength: 3 }
            ]
          },
          AdminWordV3Envelope: { $ref: "#/unsupported/Ref" },
          AdminWordDraftV3Envelope: { $ref: "#/$defs/Missing" },
          AdminWordListResponse: { type: "unsupported" },
          EntryLifecycleBatchResponse: { type: "array" },
          Label: { type: "string", minLength: 2 }
        }
      }
    }));
    const mocked = await import("./runtime-schema");
    const valid = {
      choice: "a",
      fallback: "ok",
      nullable: null,
      amount: 2,
      list: [true]
    };

    expect(mocked.validateRuntimeSchema("AdminWordV3", valid)).toEqual({
      valid: true
    });
    expect(mocked.validateRuntimeSchema("ProblemMeta", "ab")).toEqual({
      valid: true
    });
    expect(mocked.validateRuntimeSchema("ProblemMeta", "a")).toMatchObject({
      reason: "too_short",
      path: "$"
    });
    expect(mocked.validateRuntimeSchema("ProblemMeta", "abcd")).toMatchObject({
      reason: "too_long",
      path: "$"
    });
    expect(
      mocked.validateRuntimeSchema("AdminWordV3", { ...valid, amount: 3 })
    ).toMatchObject({ reason: "above_maximum", path: "$.amount" });
    expect(
      mocked.validateRuntimeSchema("AdminWordV3", { ...valid, list: [] })
    ).toMatchObject({ reason: "too_few_items", path: "$.list" });
    expect(
      mocked.validateRuntimeSchema("AdminWordV3", { ...valid, choice: "c" })
    ).toMatchObject({ reason: "no_union_match", path: "$.choice" });
    expect(
      mocked.validateRuntimeSchema("AdminWordV3", {
        ...valid,
        fallback: false
      })
    ).toMatchObject({ reason: "no_union_match", path: "$.fallback" });
    expect(
      mocked.validateRuntimeSchema("AdminWordV3", { ...valid, ambiguous: 1 })
    ).toMatchObject({ reason: "ambiguous_union_match", path: "$.ambiguous" });
    expect(
      mocked.validateRuntimeSchema("AdminWordV3Envelope", {})
    ).toMatchObject({ reason: "invalid_schema", path: "$" });
    expect(
      mocked.validateRuntimeSchema("AdminWordDraftV3Envelope", {})
    ).toMatchObject({ reason: "invalid_schema", path: "$" });
    expect(
      mocked.validateRuntimeSchema("AdminWordListResponse", {})
    ).toMatchObject({ reason: "wrong_type", path: "$" });
    expect(
      mocked.validateRuntimeSchema("EntryLifecycleBatchResponse", [])
    ).toEqual({ valid: true });
    expect(
      mocked.validateRuntimeSchema(
        "DetectLexiconSurfaceResponseV3" as RuntimeSchemaRoot,
        {}
      )
    ).toMatchObject({ reason: "invalid_schema", path: "$" });

    vi.doUnmock("./admin-word-v3.runtime-schema.json");
  });
});

it("新 reader 接受缺省旧记录和新 synthesis，同时仍拒绝未知格式", () => {
  const value = buildValidValue(
    runtimeSchemaBundle.$defs.AdminWordV3!
  ) as Record<string, unknown>;
  const pos = buildValidValue(
    runtimeSchemaBundle.$defs.WordPosFormsV3!
  ) as Record<string, unknown>;
  const form = buildValidValue(
    runtimeSchemaBundle.$defs.WordConcreteFormV3!
  ) as Record<string, unknown>;
  const row = buildValidValue(
    runtimeSchemaBundle.$defs.WordPronunciationV3!
  ) as Record<string, unknown>;
  const variant = (
    form.regional_variants as { common: { pronunciations: unknown[] } }
  ).common;
  variant.pronunciations = [row];
  pos.forms = [form];
  value.forms = { pos: [pos] };
  expect(validateRuntimeSchema("AdminWordV3", value)).toEqual({ valid: true });
  row.synthesis = { alphabet: "ups", ipa: "kæt", ups: "K AE T" };
  expect(validateRuntimeSchema("AdminWordV3", value)).toEqual({ valid: true });
  row.synthesis = {
    alphabet: "ups",
    ipa: "kæt",
    ups: "K AE T",
    use_spelling: false,
    ipa_locale: "en-GB",
    ups_locale: "en-US",
    ups_words: [{ text: "cat", phoneme: "K AE T" }]
  };
  expect(validateRuntimeSchema("AdminWordV3", value)).toEqual({ valid: true });
  row.synthesis = {
    alphabet: "ups",
    ipa: "kæt",
    ups: "K AE T",
    ups_locale: "en-AU"
  };
  expect(validateRuntimeSchema("AdminWordV3", value).valid).toBe(false);
  row.synthesis = {
    alphabet: "ups",
    ipa: "",
    ups: "",
    use_spelling: false,
    uk: {
      ipa: "fɑː",
      ups: "F AA",
      ups_words: [{ text: "far", phoneme: "F AA" }]
    },
    us: {
      ipa: "fɑɹ",
      ups: "F AA R",
      ups_words: [{ text: "far", phoneme: "F AA R" }]
    }
  };
  expect(validateRuntimeSchema("AdminWordV3", value)).toEqual({ valid: true });
  const dual = row.synthesis as {
    uk: Record<string, unknown>;
    us: Record<string, unknown>;
  };
  for (const source of ["spelling", "ipa", "ups", "upload", "none"]) {
    dual.uk.source = source;
    expect(validateRuntimeSchema("AdminWordV3", value)).toEqual({
      valid: true
    });
  }
  dual.uk.source = "fallback";
  expect(validateRuntimeSchema("AdminWordV3", value).valid).toBe(false);
  delete dual.uk.source;
  dual.us.ipa = "a".repeat(201);
  expect(validateRuntimeSchema("AdminWordV3", value).valid).toBe(false);
  dual.us.ipa = "fɑɹ";
  dual.uk.unexpected = "not allowed";
  expect(validateRuntimeSchema("AdminWordV3", value).valid).toBe(false);
  delete dual.uk.unexpected;
  expect(validateRuntimeSchema("AdminWordV3", value)).toEqual({ valid: true });
  row.synthesis = { alphabet: "sapi", ipa: "kæt", ups: "K AE T" };
  expect(validateRuntimeSchema("AdminWordV3", value).valid).toBe(false);
});

it("independent UK/US spelling lists accept different lengths and reject missing or malformed sides", () => {
  for (const [target, item] of [
    ["content", "FormContentVariantV3"],
    ["binding", "FormVariantBindingV3"]
  ] as const) {
    const word = validFixture("AdminWordV3") as Record<string, unknown>;
    const content = buildValidValue(
      runtimeSchemaBundle.$defs.FormContentV3!
    ) as Record<string, unknown>;
    const binding = buildValidValue(
      runtimeSchemaBundle.$defs.FormContentBindingV3!
    ) as Record<string, unknown>;
    const pos = buildValidValue(
      runtimeSchemaBundle.$defs.SharedPosFormsV3!
    ) as Record<string, unknown>;
    pos.forms = [binding];
    word.forms = { forms_format: "shared_v1", contents: [content], pos: [pos] };
    const fixture = () => buildValidValue(runtimeSchemaBundle.$defs[item]!);
    const uk = [fixture(), fixture()];
    const us = [fixture(), fixture(), fixture()];
    const validate = (regions: unknown) => {
      if (target === "content") content.regional_variants = regions;
      else binding.regional_bindings = regions;
      return validateRuntimeSchema("AdminWordV3", word);
    };
    expect(validate({ mode: "uk_us_many", uk, us })).toEqual({ valid: true });
    for (const invalid of [
      { mode: "uk_us_many", uk: [], us },
      { mode: "uk_us_many", uk, us: [] },
      { mode: "uk_us_many", uk, us: null },
      { mode: "uk_us_many", uk, us: us[0] },
      { mode: "uk_us_many", uk }
    ])
      expect(validate(invalid).valid).toBe(false);
  }
});
