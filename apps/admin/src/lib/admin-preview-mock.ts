import type { createAdminEndpoints } from "@tsz/api-client";
import type {
  Admin,
  AdminLevel,
  AdminListQuery,
  AdminProfile,
  AdminStatus,
  AdminPermissions,
  CreateAdminInput,
  CreateAdminResponse,
  PermissionChangeInput,
  PermissionChangeResponse,
  PermissionChangePreview,
  PermissionPreviewInput,
  PermissionPreviewResponse,
  UnifiedPermissionCatalog,
  UpdateAdminInput
} from "@tsz/types";

type AdminApi = ReturnType<typeof createAdminEndpoints>;

const catalog: UnifiedPermissionCatalog = {
  catalog_version: "preview-catalog-v1",
  tags: [
    {
      id: "tag-lexicon-editor",
      name: "词条编辑",
      color: "blue",
      version: 1,
      permissions: ["words.access", "words.create", "words.edit"]
    },
    {
      id: "tag-review",
      name: "内容审核",
      color: "orange",
      version: 1,
      permissions: ["words.review", "words.publish"]
    }
  ],
  permissions: (
    [
      [
        "words.access",
        "words",
        "查看词条",
        "查看平台全部词条",
        "page",
        [],
        "low"
      ],
      [
        "words.create",
        "words",
        "创建词条",
        "在智能词库中创建新词条",
        "action",
        ["words.access"],
        "medium"
      ],
      [
        "words.edit",
        "words",
        "编辑词条文本和发音",
        "编辑词条文本和发音",
        "action",
        ["words.access"],
        "medium"
      ],
      [
        "words.review",
        "words",
        "审核词条",
        "审核其他管理员创建的词条",
        "action",
        ["words.access"],
        "high"
      ],
      [
        "words.publish",
        "words",
        "发布词条",
        "将词条发布为公开内容",
        "action",
        ["words.access"],
        "high"
      ],
      [
        "sentences.access",
        "sentences",
        "查看例句",
        "查看平台全部例句",
        "page",
        [],
        "low"
      ],
      [
        "sentences.edit",
        "sentences",
        "编辑例句文本和发音",
        "编辑例句内容",
        "action",
        ["sentences.access", "words.access"],
        "medium"
      ],
      [
        "users.access",
        "users",
        "查看全部用户名单",
        "查看平台内所有用户",
        "page",
        [],
        "medium"
      ],
      [
        "users.read_basic",
        "users",
        "查看用户基本信息",
        "查看用户账号状态和基本资料",
        "action",
        ["users.access"],
        "high"
      ],
      [
        "speech.generate",
        "speech",
        "预览新语音",
        "请求生成新的语音合成音频",
        "action",
        ["words.access"],
        "medium"
      ]
    ] as const
  ).map(
    ([key, module_key, label, description, kind, requires, risk_level]) => ({
      key,
      module_key,
      label,
      description,
      kind,
      requires: [...requires],
      risk_level
    })
  )
};

const names = [
  "林晓雯（产品经理）",
  "周宁",
  "周宁",
  "顾言（教研）",
  "杨老师",
  "英语教研组 · 词库复核与例句维护",
  "陈思语",
  "孙可欣",
  "许明远",
  "何静",
  "刘悦",
  "江南"
];

function admin(
  id: string,
  display_name: string,
  index: number,
  role: AdminLevel = "admin",
  status: AdminStatus = "active"
): Admin {
  return {
    id,
    phone:
      `1${(38 + (index % 6)).toString()}${String(20160000 + index * 731).padStart(8, "0")}`.slice(
        0,
        11
      ),
    display_name,
    role,
    can_publish_lexicon: role === "super_admin",
    status,
    created_at: `2026-12-${String(26 - (index % 8)).padStart(2, "0")}T${String(17 - (index % 8)).padStart(2, "0")}:22:00Z`,
    updated_at: "2026-12-26T17:22:00Z",
    created_by:
      role === "super_admin" || index > 7
        ? null
        : {
            id: "creator-yang",
            display_name: index % 3 === 0 ? "杨老师" : "Administrator"
          }
  };
}

function permissionSeed(index: number): string[] {
  if (index % 5 === 0)
    return [
      "words.access",
      "words.create",
      "words.edit",
      "sentences.access",
      "sentences.edit"
    ];
  if (index % 5 === 1) return ["words.access"];
  if (index % 5 === 2) return ["users.access", "users.read_basic"];
  if (index % 5 === 3) return [];
  return ["sentences.access", "sentences.edit", "speech.generate"];
}

function createAdmins(): Admin[] {
  return Array.from({ length: 24 }, (_, index) => {
    const name = index < names.length ? names[index]! : `管理员 ${index + 1}`;
    return admin(
      `preview-admin-${index + 1}`,
      name,
      index,
      index === 4 ? "super_admin" : "admin",
      [2, 7, 13, 18, 22].includes(index) ? "disabled" : "active"
    );
  });
}

export interface AdminPreviewMock {
  profile: AdminProfile;
  admins: {
    list: (query?: AdminListQuery) => Promise<{
      items: Admin[];
      pagination: {
        page: number;
        page_size: number;
        total: number;
        total_pages: number;
      };
    }>;
    create: (input: CreateAdminInput) => Promise<CreateAdminResponse>;
    update: (id: string, input: UpdateAdminInput) => Promise<Admin>;
    requestCreateCode: () => Promise<void>;
    setStatus: (id: string, status: AdminStatus) => Promise<Admin>;
    resetPassword: (id: string) => Promise<{ temporary_password: string }>;
  };
  permissionSystem: {
    catalog: () => Promise<UnifiedPermissionCatalog>;
    forAdmin: (id: string) => Promise<AdminPermissions>;
    preview: (
      input: PermissionPreviewInput
    ) => Promise<PermissionPreviewResponse>;
    commit: (input: PermissionChangeInput) => Promise<PermissionChangeResponse>;
  };
}

export function createAdminPreviewMock(): AdminPreviewMock {
  const admins = createAdmins();
  const permissions = new Map(
    admins.map((item, index) => [item.id, permissionSeed(index)])
  );
  const versions = new Map(admins.map((item) => [item.id, 1]));

  const profile: AdminProfile = {
    id: "preview-super-admin",
    phone: "13800138000",
    display_name: "杨老师",
    role: "super_admin",
    permission_version: 1,
    catalog_version: catalog.catalog_version,
    permissions: catalog.permissions.map((item) => item.key),
    preferences: {
      dialect: "uk",
      interface_locale: "zh-Hans",
      lexicon_languages: null
    }
  };

  const find = (id: string) => {
    const item = admins.find((candidate) => candidate.id === id);
    if (!item) throw new Error("preview admin not found");
    return item;
  };
  const list = async (query: AdminListQuery = {}) => {
    const page = query.page ?? 1;
    const page_size = query.page_size ?? 10;
    const filtered = admins.filter(
      (item) =>
        (!query.role || item.role === query.role) &&
        (!query.phone || item.phone.includes(query.phone)) &&
        (!query.display_name || item.display_name.includes(query.display_name))
    );
    const start = (page - 1) * page_size;
    return {
      items: filtered.slice(start, start + page_size),
      pagination: {
        page,
        page_size,
        total: filtered.length,
        total_pages: Math.max(1, Math.ceil(filtered.length / page_size))
      }
    };
  };

  const preview = async (
    input: PermissionPreviewInput
  ): Promise<PermissionPreviewResponse> => ({
    catalog_version: input.catalog_version,
    targets: input.targets.map((target): PermissionChangePreview => {
      const before = [...(permissions.get(target.admin_id) ?? [])];
      const after = before.filter((key) => !input.revoke.includes(key));
      const definitions = new Map(
        catalog.permissions.map((permission) => [permission.key, permission])
      );
      const addWithRequires = (key: string) => {
        if (after.includes(key)) return;
        const definition = definitions.get(key);
        for (const required of definition?.requires ?? [])
          addWithRequires(required);
        after.push(key);
      };
      for (const key of input.grant) addWithRequires(key);
      let changed = true;
      while (changed) {
        changed = false;
        for (const key of [...after]) {
          const definition = definitions.get(key);
          if (
            definition?.requires.some((required) => !after.includes(required))
          ) {
            after.splice(after.indexOf(key), 1);
            changed = true;
          }
        }
      }
      const removed = before.filter((key) => !after.includes(key));
      return {
        admin_id: target.admin_id,
        expected_version: versions.get(target.admin_id) ?? 1,
        before,
        after,
        grant: after.filter((key) => !before.includes(key)),
        revoke: removed,
        dependency_grants: [],
        dependency_revocations: removed.filter(
          (key) => !input.revoke.includes(key)
        )
      };
    })
  });

  const mock: AdminPreviewMock = {
    profile,
    admins: {
      list,
      create: async (input) => {
        const created = admin(
          `preview-admin-${admins.length + 1}`,
          input.display_name ?? "演示管理员",
          admins.length
        );
        created.phone = input.phone;
        admins.unshift(created);
        permissions.set(created.id, []);
        versions.set(created.id, 1);
        return { admin: created, temporary_password: "Preview-Password-123" };
      },
      update: async (id, input) => {
        const item = find(id);
        item.display_name = input.display_name;
        return item;
      },
      requestCreateCode: async () => undefined,
      setStatus: async (id, status) => {
        const item = find(id);
        item.status = status;
        return item;
      },
      resetPassword: async () => ({
        temporary_password: "Preview-Password-123"
      })
    },
    permissionSystem: {
      catalog: async () => catalog,
      forAdmin: async (id) => ({
        admin_id: id,
        permission_version: versions.get(id) ?? 1,
        permissions: [...(permissions.get(id) ?? [])],
        catalog_version: catalog.catalog_version
      }),
      preview,
      commit: async (input) => {
        const targets = input.targets.map((target) => {
          permissions.set(target.admin_id, [
            ...target.grant,
            ...(permissions.get(target.admin_id) ?? []).filter(
              (key) => !target.revoke.includes(key)
            )
          ]);
          versions.set(
            target.admin_id,
            (versions.get(target.admin_id) ?? 1) + 1
          );
          return {
            admin_id: target.admin_id,
            permission_version: versions.get(target.admin_id)!,
            permissions: [...(permissions.get(target.admin_id) ?? [])],
            catalog_version: catalog.catalog_version
          };
        });
        return { request_id: "preview-request", targets };
      }
    }
  };
  return mock;
}

export function installAdminPreviewMock(api: AdminApi): AdminPreviewMock {
  const mock = createAdminPreviewMock();
  Object.assign(api.admins, mock.admins);
  Object.assign(api.permissionSystem, mock.permissionSystem);
  api.profile = async () => mock.profile;
  return mock;
}
