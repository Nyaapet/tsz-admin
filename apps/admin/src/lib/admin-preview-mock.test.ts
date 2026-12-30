import { describe, expect, it } from "vitest";
import { createAdminPreviewMock } from "./admin-preview-mock";

describe("管理员管理预览 mock", () => {
  it("账单分页展示不同记录，末页只包含剩余条目", async () => {
    const { users } = createAdminPreviewMock();
    const first = await users.entries("preview-user-01", {
      page: 1,
      page_size: 10
    });
    const last = await users.entries("preview-user-01", {
      page: 4,
      page_size: 10,
      snapshot: first.snapshot
    });
    expect(first.items).toHaveLength(10);
    expect(last.pagination.page).toBe(4);
    expect(last.items).toHaveLength(1);
    expect(last.items[0]?.id).not.toBe(first.items[0]?.id);
  });
  it("本地用户编辑与启禁用仅改变当前预览，列表重读反映结果", async () => {
    const { users } = createAdminPreviewMock();
    const id = "preview-user-01";
    await users.update(id, { display_name: "本地昵称" });
    await users.setStatus(id, "disabled");
    expect((await users.list()).items[0]).toMatchObject({
      id,
      display_name: "本地昵称",
      status: "disabled"
    });
    await users.setStatus(id, "active");
    expect((await users.list()).items[0]?.status).toBe("active");
    expect(
      (await createAdminPreviewMock().users.list()).items[0]?.display_name
    ).toBe("明亮林麝0693");
    await expect(
      users.update("unrelated", { display_name: "不应保存" })
    ).rejects.toThrow();
  });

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
