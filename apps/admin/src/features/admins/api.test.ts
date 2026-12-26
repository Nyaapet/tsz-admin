import { describe, expect, it } from "vitest";
import type {
  PermissionPreviewResponse,
  UnifiedPermissionCatalog
} from "@tsz/types";
import { buildAdminPermissionSummary } from "./api";

const catalog: UnifiedPermissionCatalog = {
  catalog_version: "catalog-v1",
  tags: [],
  permissions: [
    {
      key: "words.access",
      module_key: "words",
      label: "查看词条",
      description: "查看词条",
      kind: "page",
      requires: [],
      risk_level: "low"
    },
    {
      key: "words.edit",
      module_key: "words",
      label: "编辑词条",
      description: "编辑词条",
      kind: "action",
      requires: ["words.access"],
      risk_level: "medium"
    },
    {
      key: "sentences.access",
      module_key: "sentences",
      label: "查看例句",
      description: "查看例句",
      kind: "page",
      requires: [],
      risk_level: "low"
    }
  ]
};
const preview: PermissionPreviewResponse = {
  catalog_version: "catalog-v1",
  targets: [
    {
      admin_id: "admin-a",
      expected_version: 2,
      before: [
        "words.access",
        "words.edit",
        "sentences.access",
        "unknown.permission"
      ],
      after: [
        "words.access",
        "words.edit",
        "sentences.access",
        "unknown.permission"
      ],
      grant: [],
      revoke: [],
      dependency_grants: [],
      dependency_revocations: []
    }
  ]
};

describe("buildAdminPermissionSummary", () => {
  it("counts permissions and deduplicates modules while ignoring unknown keys", () => {
    expect(buildAdminPermissionSummary(catalog, preview)).toEqual({
      "admin-a": { count: 4, modules: ["words", "sentences"] }
    });
  });
});
