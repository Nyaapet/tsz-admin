import { describe, expect, it } from "vitest";
import { createAdminPreviewMock } from "./admin-preview-mock";

describe("管理员管理预览 mock", () => {
  it("提供可筛选分页的管理员列表和权限预览", async () => {
    const mock = createAdminPreviewMock();

    const page = await mock.admins.list({
      display_name: "周宁",
      page: 1,
      page_size: 10
    });

    expect(page.items).toHaveLength(2);
    expect(page.pagination.total).toBe(2);
    expect(page.items.map((item) => item.status)).toEqual([
      "active",
      "disabled"
    ]);

    const catalog = await mock.permissionSystem.catalog();
    const permissions = await mock.permissionSystem.forAdmin("preview-admin-1");
    const preview = await mock.permissionSystem.preview({
      catalog_version: catalog.catalog_version,
      targets: [{ admin_id: "preview-admin-1" }],
      grant: [],
      revoke: [permissions.permissions[0]!]
    });

    expect(preview.targets[0]?.before).toContain(permissions.permissions[0]);
    expect(preview.targets[0]?.revoke).toContain(permissions.permissions[0]);
    expect(preview.targets[0]?.dependency_revocations).toContain("words.edit");
  });
});
