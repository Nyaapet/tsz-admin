import type {
  AdminPermissions,
  AdminProfile,
  PermissionAuditsResponse,
  PermissionChangeInput,
  PermissionChangeResponse,
  PermissionPreviewInput,
  PermissionPreviewResponse,
  PermissionTag,
  PermissionTagChangeInput,
  UnifiedPermissionCatalog
} from "@tsz/types";

type MockDefinition = readonly [
  string,
  string,
  string,
  string,
  string,
  readonly string[]
];

const definitions: UnifiedPermissionCatalog["permissions"] = (
  [
    [
      "wordlists.visibility",
      "wordlists",
      "设置词表公开状态",
      "action",
      "high",
      ["wordlists.access"]
    ],
    [
      "wordlists.recommend",
      "wordlists",
      "推荐词表",
      "action",
      "medium",
      ["wordlists.access"]
    ],
    [
      "wordlists.delete",
      "wordlists",
      "删除词表",
      "action",
      "high",
      ["wordlists.access"]
    ],
    ["wordlists.access", "wordlists", "词表查看", "page", "low", []],
    [
      "wordlists.review",
      "wordlists",
      "词表审核",
      "action",
      "medium",
      ["wordlists.access"]
    ],
    [
      "wordlists.withdraw",
      "wordlists",
      "词表下架",
      "action",
      "high",
      ["wordlists.access"]
    ],
    ["coins.access", "coins", "天生币查询", "page", "medium", []],
    ["coins.credit", "coins", "人工入账", "action", "high", ["coins.access"]],
    [
      "coins.reverse",
      "coins",
      "人工入账冲正",
      "action",
      "high",
      ["coins.access"]
    ],
    ["words.access", "words", "查看词条", "page", "low", []],
    ["words.create", "words", "创建词条", "action", "medium", ["words.access"]],
    [
      "words.edit",
      "words",
      "编辑词条文本和发音",
      "action",
      "medium",
      ["words.access"]
    ],
    [
      "words.associate",
      "words",
      "为词条关联单词或短语",
      "action",
      "medium",
      ["words.access"]
    ],
    [
      "words.edit_others",
      "words",
      "有权编辑其他人创建的词条",
      "scope",
      "high",
      ["words.access"]
    ],
    ["words.publish", "words", "发布词条", "action", "high", ["words.access"]],
    ["words.archive", "words", "删除词条", "action", "high", ["words.access"]],
    [
      "words.restore",
      "words",
      "从垃圾桶恢复词条",
      "action",
      "high",
      ["words.access"]
    ],
    ["sentences.access", "sentences", "查看全部例句", "page", "low", []],
    [
      "sentences.create",
      "sentences",
      "创建例句",
      "action",
      "medium",
      ["sentences.access", "words.edit"]
    ],
    [
      "sentences.edit",
      "sentences",
      "编辑例句文本和发音",
      "action",
      "medium",
      ["sentences.access", "words.access"]
    ],
    [
      "sentences.edit_others",
      "sentences",
      "有权编辑他人的例句",
      "scope",
      "high",
      ["sentences.access"]
    ],
    [
      "sentences.publish",
      "sentences",
      "发布公开例句",
      "action",
      "high",
      ["sentences.access"]
    ],
    [
      "sentences.withdraw",
      "sentences",
      "撤回例句",
      "action",
      "high",
      ["sentences.access"]
    ],
    ["users.access", "users", "查看全部用户名单", "page", "medium", []],
    [
      "users.read_basic",
      "users",
      "查看用户基本信息",
      "action",
      "high",
      ["users.access"]
    ],
    [
      "users.read_sensitive",
      "users",
      "查看用户电话和邮箱",
      "action",
      "high",
      ["users.access"]
    ],
    ["users.edit", "users", "编辑用户资料", "action", "high", ["users.access"]],
    [
      "users.set_status",
      "users",
      "封禁用户",
      "action",
      "high",
      ["users.read_basic"]
    ],
    [
      "teacherapply.access",
      "teacherapply",
      "查看教师资格申请列表",
      "page",
      "medium",
      []
    ],
    [
      "teacherapply.review",
      "teacherapply",
      "审核教师资格",
      "action",
      "high",
      ["teacherapply.access"]
    ],
    [
      "lexicon_settings.access",
      "lexicon_settings",
      "查看词库配置",
      "page",
      "low",
      []
    ],
    [
      "lexicon_settings.edit_basic",
      "lexicon_settings",
      "编辑基本词性配置",
      "action",
      "high",
      ["lexicon_settings.access"]
    ],
    [
      "lexicon_settings.edit_sub",
      "lexicon_settings",
      "编辑细分词性配置",
      "action",
      "high",
      ["lexicon_settings.access"]
    ],
    [
      "lexicon_settings.delete",
      "lexicon_settings",
      "删除词库配置",
      "action",
      "high",
      ["lexicon_settings.access"]
    ],
    [
      "speech.upload_audio",
      "words",
      "语音合成 上传音频",
      "action",
      "medium",
      []
    ],
    [
      "speech.generate",
      "speech",
      "预览新语音",
      "action",
      "medium",
      ["words.access"]
    ],
    ["speech.global_dubbing", "speech", "全局配音", "action", "high", []]
  ] satisfies readonly MockDefinition[]
).map(([key, module_key, label, kind, risk_level, requires]) => ({
  key,
  module_key,
  label,
  description: `${label}的本地 mock 说明，用于检验长文本、依赖关系和响应式表格布局。`,
  kind,
  requires: [...requires],
  risk_level
}));

let catalog: UnifiedPermissionCatalog = {
  catalog_version: "mock-permissions-v1",
  permissions: definitions,
  tags: [
    {
      id: "mock-content",
      name: "内容编辑",
      color: "blue",
      version: 3,
      permissions: ["words.create", "words.edit", "sentences.create"]
    },
    {
      id: "mock-wordlist",
      name: "词表管理",
      color: "gold",
      version: 2,
      permissions: [
        "wordlists.visibility",
        "wordlists.recommend",
        "wordlists.delete"
      ]
    },
    {
      id: "mock-sensitive",
      name: "敏感数据",
      color: "red",
      version: 5,
      permissions: ["users.read_sensitive", "users.set_status"]
    }
  ]
};

const permissionsByAdmin = new Map<string, string[]>([
  [
    "mock-admin-001",
    ["words.access", "words.edit", "wordlists.access", "wordlists.visibility"]
  ],
  ["mock-admin-002", ["users.access", "users.read_basic"]]
]);

const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T;

export const mockAdminProfile: AdminProfile = {
  id: "mock-super-admin",
  phone: "mock-local",
  display_name: "本地演示管理员",
  role: "super_admin",
  permission_version: 1,
  catalog_version: catalog.catalog_version,
  permissions: catalog.permissions.map((permission) => permission.key),
  preferences: { dialect: "uk" }
};

function buildPreview(
  input: PermissionPreviewInput
): PermissionPreviewResponse {
  return {
    catalog_version: catalog.catalog_version,
    targets: input.targets.map(({ admin_id, expected_version }) => {
      const before = permissionsByAdmin.get(admin_id) ?? [];
      const after = [
        ...before.filter((key) => !input.revoke.includes(key)),
        ...input.grant.filter((key) => !before.includes(key))
      ];
      return {
        admin_id,
        expected_version: expected_version ?? 1,
        before,
        after,
        grant: input.grant,
        revoke: input.revoke,
        dependency_grants: [],
        dependency_revocations: []
      };
    })
  };
}

function commit(input: PermissionChangeInput): PermissionChangeResponse {
  const targets: AdminPermissions[] = input.targets.map((target) => {
    const before = permissionsByAdmin.get(target.admin_id) ?? [];
    const permissions = [
      ...before.filter((key) => !target.revoke.includes(key)),
      ...target.grant.filter((key) => !before.includes(key))
    ];
    permissionsByAdmin.set(target.admin_id, permissions);
    return {
      admin_id: target.admin_id,
      permission_version: target.expected_version + 1,
      permissions,
      catalog_version: catalog.catalog_version
    };
  });
  return { request_id: "mock-request-001", targets };
}

export function createPermissionMock() {
  return {
    catalog: async () => clone(catalog),
    forAdmin: async (admin_id: string) => ({
      admin_id,
      permission_version: 1,
      permissions: clone(permissionsByAdmin.get(admin_id) ?? []),
      catalog_version: catalog.catalog_version
    }),
    grantedAdmins: async (permissionKey: string, page = 1, page_size = 20) => {
      const items = [...permissionsByAdmin.entries()]
        .filter(([, permissions]) => permissions.includes(permissionKey))
        .map(([admin_id]) => ({
          admin_id,
          display_name:
            admin_id === "mock-admin-001" ? "内容管理员" : "用户管理员",
          permission_version: 1
        }));
      return {
        items,
        total: items.length,
        page,
        page_size,
        super_admins_are_implicit: true
      };
    },
    preview: async (input: PermissionPreviewInput) => buildPreview(input),
    commit: async (input: PermissionChangeInput) => commit(input),
    tags: async () => clone(catalog.tags),
    createTag: async (name: string, color: string) => {
      const tag: PermissionTag = {
        id: `mock-tag-${Date.now()}`,
        name,
        color,
        version: 1,
        permissions: []
      };
      catalog = { ...catalog, tags: [...catalog.tags, tag] };
      return clone(tag);
    },
    updateTag: async (id: string, name: string, color: string) => {
      const current = catalog.tags.find((tag) => tag.id === id);
      if (!current) throw new Error("mock tag not found");
      const tag = { ...current, name, color, version: current.version + 1 };
      catalog = {
        ...catalog,
        tags: catalog.tags.map((item) => (item.id === id ? tag : item))
      };
      return clone(tag);
    },
    deleteTag: async (id: string) => {
      catalog = {
        ...catalog,
        tags: catalog.tags.filter((tag) => tag.id !== id)
      };
    },
    changeTags: async (input: PermissionTagChangeInput) => {
      const tags = catalog.tags.map((tag) => {
        const target = input.targets.find((item) => item.tag_id === tag.id);
        if (!target) return tag;
        return {
          ...tag,
          version: tag.version + 1,
          permissions: [
            ...tag.permissions.filter((key) => !target.remove.includes(key)),
            ...target.add.filter((key) => !tag.permissions.includes(key))
          ]
        };
      });
      catalog = { ...catalog, tags };
      return clone(tags);
    },
    audits: async ({
      page = 1,
      page_size = 20,
      admin_id,
      permission_key,
      since,
      until
    }: {
      page?: number;
      page_size?: number;
      admin_id?: string;
      permission_key?: string;
      since?: string;
      until?: string;
    }): Promise<PermissionAuditsResponse> => {
      const items = [
        {
          id: "mock-audit-001",
          actor_admin_id: "mock-super-admin",
          action: "grant",
          resource_type: "permission",
          resource_id: "mock-admin-001",
          request_id: "mock-request-001",
          metadata: { grant: ["words.edit"], revoke: [] },
          occurred_at: "2026-12-26T10:18:00Z"
        },
        {
          id: "mock-audit-002",
          actor_admin_id: "mock-super-admin",
          action: "tag_change",
          resource_type: "permission_tag",
          resource_id: "mock-content",
          request_id: "mock-request-002",
          metadata: { grant: ["sentences.create"], revoke: [] },
          occurred_at: "2026-12-25T16:42:00Z"
        }
      ].filter((item) => {
        if (
          admin_id &&
          item.actor_admin_id !== admin_id &&
          item.resource_id !== admin_id
        )
          return false;
        if (
          permission_key &&
          !(item.metadata.grant as string[]).includes(permission_key) &&
          !(item.metadata.revoke as string[]).includes(permission_key)
        )
          return false;
        if (since && item.occurred_at < since) return false;
        if (until && item.occurred_at > until) return false;
        return true;
      });
      return { items, total: items.length, page, page_size };
    }
  };
}

export const mockAdminsResponse = {
  items: [
    {
      id: "mock-admin-001",
      role: "admin" as const,
      status: "active" as const,
      phone: "mock-001",
      display_name: "内容管理员",
      can_publish_lexicon: false,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-26T00:00:00Z"
    },
    {
      id: "mock-admin-002",
      role: "admin" as const,
      status: "active" as const,
      phone: "mock-002",
      display_name: "用户管理员",
      can_publish_lexicon: false,
      created_at: "2026-12-01T00:00:00Z",
      updated_at: "2026-12-26T00:00:00Z"
    }
  ],
  pagination: { page: 1, page_size: 20, total: 2, total_pages: 1 }
};
