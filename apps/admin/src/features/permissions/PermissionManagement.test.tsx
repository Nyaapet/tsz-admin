import { renderListStyles } from "@/list-layout.test-helper";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import type { InterfaceLocale } from "@tsz/shared/i18n";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { App } from "@nyaapet/ui/admin/overlays";
import { HttpError } from "@tsz/api-client";
import type { UnifiedPermissionCatalog } from "@tsz/types";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "@/lib/auth";
import { PermissionManagement } from "./PermissionManagement";

const catalog: UnifiedPermissionCatalog = {
  catalog_version: "v1",
  permissions: [
    {
      key: "words.access",
      module_key: "words",
      label: "查看词条",
      description: "词条目录",
      kind: "page",
      requires: [],
      risk_level: "low"
    },
    {
      key: "words.edit",
      module_key: "words",
      label: "编辑本人词条",
      description: "编辑词条",
      kind: "action",
      requires: ["words.access"],
      risk_level: "medium"
    },
    {
      key: "users.access",
      module_key: "users",
      label: "查看用户",
      description: "用户目录",
      kind: "page",
      requires: [],
      risk_level: "medium"
    }
  ],
  tags: [
    {
      id: "t1",
      name: "内容编辑",
      color: "blue",
      version: 3,
      permissions: ["words.edit"]
    },
    {
      id: "t2",
      name: "高频操作",
      color: "purple",
      version: 5,
      permissions: ["words.edit", "users.access"]
    }
  ]
};
beforeEach(() => {
  vi.spyOn(api.permissionSystem, "catalog").mockResolvedValue(catalog);
  vi.spyOn(api.permissionSystem, "changeTags").mockResolvedValue(catalog.tags);
  vi.spyOn(api.permissionSystem, "commit").mockResolvedValue({
    request_id: "r",
    targets: []
  });
  vi.spyOn(api.permissionSystem, "preview").mockResolvedValue({
    catalog_version: "v1",
    targets: []
  });
  vi.spyOn(api.permissionSystem, "grantedAdmins").mockResolvedValue({
    items: [
      { admin_id: "a", display_name: "已授权小王", permission_version: 2 }
    ],
    total: 22,
    page: 1,
    page_size: 20,
    super_admins_are_implicit: true
  });
  vi.spyOn(api.admins, "list").mockResolvedValue({
    items: [
      {
        id: "a",
        role: "admin",
        status: "active",
        phone: "13800138000",
        display_name: "普通小王",
        can_publish_lexicon: false,
        created_at: "2026-10-01",
        updated_at: "2026-10-01"
      }
    ],
    pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
  });
});
afterEach(() => vi.restoreAllMocks());
function mount() {
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <App>
        <PermissionManagement />
      </App>
    </QueryClientProvider>
  );
}
function chooseRow(label: string) {
  const row = screen.getByText(label).closest("tr")!;
  fireEvent.click(row.querySelector('[role="checkbox"]')!);
  return row;
}
async function selectTag(label: string, name: string) {
  fireEvent.mouseDown(screen.getByLabelText(label));
  await waitFor(() =>
    expect(
      document.querySelector(`.ui-select-item-option[title="${name}"]`)
    ).not.toBeNull()
  );
  fireEvent.click(
    document.querySelector(`.ui-select-item-option[title="${name}"]`)!
  );
}
function chooseTagRow(name: string) {
  const drawer = within(document.querySelector(".ui-drawer")!);
  const row = drawer.getByText(name).closest("tr")!;
  fireEvent.click(row.querySelector('[role="checkbox"]')!);
  return row;
}
function confirmTagChange(action: "添加" | "移除") {
  fireEvent.click(screen.getByRole("button", { name: `确认${action}` }));
}

describe("权限目录分页", () => {
  const permissions = Array.from({ length: 23 }, (_, index) => ({
    ...catalog.permissions[index < 12 ? 0 : 1]!,
    key: `words.item_${index + 1}`,
    label: `目录项 ${index + 1}`
  }));
  const goTo = (page: number) =>
    fireEvent.click(screen.getByRole("button", { name: `第 ${page} 页` }));
  const visibleRows = () => document.querySelectorAll("tbody tr[data-row-key]");

  beforeEach(async () => {
    vi.mocked(api.permissionSystem.catalog).mockResolvedValue({
      ...catalog,
      permissions
    });
    mount();
    await screen.findByText("目录项 1");
  });

  it("默认每页 10 条，切换 20 或 50 条回到首页，翻页不重取目录", async () => {
    expect(screen.getByText("共 23 条")).toBeVisible();
    expect(visibleRows()).toHaveLength(10);
    goTo(2);
    expect(screen.getByText("目录项 11")).toBeVisible();
    expect(screen.queryByText("目录项 1")).toBeNull();
    await selectTag("每页条数", "20 条/页");
    expect(visibleRows()).toHaveLength(20);
    expect(screen.getByText("目录项 1")).toBeVisible();
    goTo(2);
    expect(visibleRows()).toHaveLength(3);
    await selectTag("每页条数", "50 条/页");
    expect(visibleRows()).toHaveLength(23);
    expect(api.permissionSystem.catalog).toHaveBeenCalledTimes(1);
  });

  it("全选仅勾选本页，跨页保留勾选，筛选外计数只统计不匹配的权限", () => {
    chooseRow("目录项 1");
    goTo(3);
    expect(visibleRows()).toHaveLength(3);
    fireEvent.click(screen.getByRole("checkbox", { name: "选择本页" }));
    expect(screen.getByText("已选 4 项")).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: "页面 12" }));
    expect(screen.getByText("共 12 条")).toBeVisible();
    expect(screen.getByText("已选 4 项 · 筛选外 3 项")).toBeVisible();
    const first = screen.getByText("目录项 1").closest("tr")!;
    expect(within(first).getByRole("checkbox")).toBeChecked();
    goTo(2);
    fireEvent.click(screen.getByRole("button", { name: "重置" }));
    expect(screen.getByText("目录项 1")).toBeVisible();
    expect(screen.getByText("已选 4 项")).toBeVisible();
  });

  it("即时筛选覆盖完整目录，每次修改和提交搜索都返回第一页", async () => {
    goTo(2);
    const input = screen.getByPlaceholderText("权限名称 / 说明");
    fireEvent.change(input, { target: { value: "编辑词条" } });
    expect(screen.getByText("共 11 条")).toBeVisible();
    expect(screen.getByText("目录项 13")).toBeVisible();
    goTo(2);
    expect(screen.getByText("目录项 23")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "搜索" }));
    expect(await screen.findByText("目录项 13")).toBeVisible();
  });

  it("风险下拉单选后回到首页，清空只移除风险条件", async () => {
    fireEvent.change(screen.getByPlaceholderText("权限名称 / 说明"), {
      target: { value: "编辑词条" }
    });
    goTo(2);
    await selectTag("风险", "中风险");
    expect(screen.getByText("目录项 13")).toBeVisible();
    expect(screen.getByText("共 11 条")).toBeVisible();
    await selectTag("风险", "高风险");
    expect(visibleRows()).toHaveLength(0);
    const risk = screen.getByRole("combobox", { name: "风险" });
    fireEvent.click(
      risk.closest(".ui-select")!.querySelector(".ui-select-clear")!
    );
    expect(screen.getByText("共 11 条")).toBeVisible();
    expect(screen.getByPlaceholderText("权限名称 / 说明")).toHaveValue(
      "编辑词条"
    );
  });

  it("刷新后目录缩小时回退到有效末页，恢复数据时不跳回原页", async () => {
    goTo(3);
    vi.mocked(api.permissionSystem.catalog).mockResolvedValueOnce({
      ...catalog,
      permissions: permissions.slice(0, 15)
    });
    fireEvent.click(screen.getByRole("button", { name: "刷新" }));
    await screen.findByText("共 15 条");
    expect(screen.getByText("目录项 11")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "刷新" }));
    await screen.findByText("共 23 条");
    expect(screen.getByText("目录项 11")).toBeVisible();
  });
});

describe("权限目录、标签和授权人员", () => {
  it("上传音频可从两类筛选且保留同一行选择", async () => {
    vi.mocked(api.permissionSystem.catalog).mockResolvedValue({
      ...catalog,
      permissions: [
        ...catalog.permissions,
        {
          key: "speech.upload_audio",
          module_key: "words",
          label: "语音合成 上传音频",
          description: "上传音频",
          kind: "action",
          requires: [],
          risk_level: "medium"
        }
      ]
    });
    mount();
    await screen.findByText("语音合成 上传音频");
    chooseRow("语音合成 上传音频");
    await selectTag("所属板块", "语音合成管理");
    expect(
      document.querySelectorAll('tr[data-row-key="speech.upload_audio"]')
    ).toHaveLength(1);
    expect(document.querySelector('tr[data-row-key="words.edit"]')).toBeNull();
    expect(
      document.querySelector(
        'tr[data-row-key="speech.upload_audio"] [role="checkbox"]'
      )
    ).toBeChecked();
    await selectTag("所属板块", "词库管理");
    expect(
      document.querySelectorAll('tr[data-row-key="speech.upload_audio"]')
    ).toHaveLength(1);
    expect(
      document.querySelector(
        'tr[data-row-key="speech.upload_audio"] [role="checkbox"]'
      )
    ).toBeChecked();
    expect(screen.getByText("已选 1 项")).toBeInTheDocument();
  });

  it("单一标签管理入口在同一抽屉提供批量设置与标签目录", async () => {
    mount();
    await screen.findByText("编辑本人词条");
    chooseRow("编辑本人词条");
    const managerButtons = [...document.querySelectorAll("button")].filter(
      (button) => button.textContent?.trim() === "标签管理"
    );
    expect(managerButtons).toHaveLength(1);
    fireEvent.click(managerButtons[0]!);
    const drawer = within(document.querySelector(".ui-drawer")!);
    expect(drawer.getByText("标签管理")).toBeInTheDocument();
    expect(
      drawer
        .getByText("内容编辑")
        .closest("tr")!
        .querySelector('[role="checkbox"]')
    ).toBeChecked();
    expect(drawer.getByText("勾选后确认")).toBeInTheDocument();
    expect(drawer.getByText("新建标签")).toBeVisible();
    expect(drawer.getByText("内容编辑")).toBeVisible();
    expect(document.querySelectorAll('[role="dialog"]')).toHaveLength(1);
  });

  it("固定标签列表忽略旧列偏好并始终保留操作列", async () => {
    localStorage.setItem(
      "tsz:admin:table-columns:v1:permission-tags",
      JSON.stringify([{ key: "操作", visible: false, fixed: false }])
    );
    mount();
    await screen.findByText("编辑本人词条");
    fireEvent.click(screen.getByRole("button", { name: "标签管理" }));
    const drawer = within(await screen.findByRole("dialog"));
    expect(drawer.getAllByText("编辑")).toHaveLength(2);
    expect(drawer.getAllByText("删除")).toHaveLength(2);
    expect(
      drawer.queryByRole("button", { name: /列设置/ })
    ).not.toBeInTheDocument();
  });

  it("标签列表回显已选权限的归属状态", async () => {
    mount();
    await screen.findByText("编辑本人词条");
    chooseRow("编辑本人词条");
    fireEvent.click(screen.getByRole("button", { name: "标签管理" }));
    const drawer = within(await screen.findByRole("dialog"));
    expect(
      within(drawer.getByText("内容编辑").closest("tr")!).getByRole("checkbox")
    ).toBeChecked();
    expect(
      within(drawer.getByText("高频操作").closest("tr")!).getByRole("checkbox")
    ).toBeChecked();
  });

  it("权限列表按标签保存的颜色显示", async () => {
    mount();
    const row = (await screen.findByText("编辑本人词条")).closest("tr")!;
    expect(within(row).getByText("内容编辑").closest(".ui-tag")).toHaveClass(
      "ui-tag-blue"
    );
    expect(within(row).getByText("高频操作").closest(".ui-tag")).toHaveClass(
      "ui-tag-purple"
    );
  });

  it("新建标签可选择自定义颜色", async () => {
    const create = vi
      .spyOn(api.permissionSystem, "createTag")
      .mockResolvedValue({
        id: "custom",
        name: "自定义标签",
        color: "#2053FF",
        version: 0,
        permissions: []
      });
    mount();
    await screen.findByText("编辑本人词条");
    fireEvent.click(screen.getByRole("button", { name: "标签管理" }));
    fireEvent.click(screen.getByRole("button", { name: "新建标签" }));
    fireEvent.change(screen.getByLabelText("标签名称"), {
      target: { value: "自定义标签" }
    });
    fireEvent.click(screen.getByRole("radio", { name: "自定义" }));
    expect(screen.getByRole("radio", { name: "自定义" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith("自定义标签", "#2053FF")
    );
  });

  it("添加标签需二次确认，取消确认不写入", async () => {
    mount();
    await screen.findByText("编辑本人词条");
    fireEvent.click(
      document.querySelector(
        'tr[data-row-key="words.access"] [role="checkbox"]'
      )!
    );
    fireEvent.click(screen.getByText("标签管理"));
    const row = within(document.querySelector(".ui-drawer")!)
      .getByText("内容编辑")
      .closest("tr")!;
    expect(within(row).getByRole("checkbox")).not.toBeChecked();
    chooseTagRow("内容编辑");
    expect(screen.getByText("确认添加至标签")).toBeInTheDocument();
    expect(api.permissionSystem.changeTags).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /取\s*消/ }));
    expect(within(row).getByRole("checkbox")).not.toBeChecked();
    expect(api.permissionSystem.changeTags).not.toHaveBeenCalled();
  });

  it("标签写入暂时失败后保留确认弹窗，可直接重试", async () => {
    const change = vi
      .mocked(api.permissionSystem.changeTags)
      .mockRejectedValueOnce(new Error("网络异常"))
      .mockResolvedValue(catalog.tags);
    mount();
    const row = (await screen.findByText("编辑本人词条")).closest("tr")!;
    fireEvent.click(
      within(row).getByRole("button", { name: "从内容编辑移除编辑本人词条" })
    );
    fireEvent.click(screen.getByRole("button", { name: "确认移除" }));
    await screen.findByText("网络异常");
    expect(screen.getByText("确认从标签移除")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "确认移除" }));
    await waitFor(() => expect(change).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByText("确认从标签移除")).not.toBeVisible()
    );
  });

  it("权限列只显示名称，不展示技术标识，勾选仍使用原权限键", async () => {
    mount();
    await screen.findByText("编辑本人词条");
    for (const permission of catalog.permissions) {
      expect(screen.queryByText(permission.key)).toBeNull();
      const row = document.querySelector(
        `tr[data-row-key="${permission.key}"]`
      )!;
      expect(row.querySelectorAll("td")[1]).toHaveTextContent(permission.label);
    }
    chooseRow("编辑本人词条");
    expect(screen.getByText("已选 1 项")).toBeInTheDocument();
  });
  it("权限行可直接移除单个标签，保留其他标签和管理员授权", async () => {
    vi.mocked(api.permissionSystem.catalog)
      .mockResolvedValueOnce(catalog)
      .mockResolvedValue({
        ...catalog,
        tags: catalog.tags.map((tag) =>
          tag.id === "t1" ? { ...tag, version: 4, permissions: [] } : tag
        )
      });
    mount();
    const row = (await screen.findByText("编辑本人词条")).closest("tr")!;
    fireEvent.click(
      within(row).getByRole("button", { name: "从内容编辑移除编辑本人词条" })
    );
    expect(api.permissionSystem.changeTags).not.toHaveBeenCalled();
    expect(screen.getByText("确认从标签移除")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /取\s*消/ }));
    expect(api.permissionSystem.changeTags).not.toHaveBeenCalled();
    fireEvent.click(
      within(row).getByRole("button", { name: "从内容编辑移除编辑本人词条" })
    );
    fireEvent.click(screen.getByRole("button", { name: "确认移除" }));
    await waitFor(() =>
      expect(api.permissionSystem.changeTags).toHaveBeenCalledWith({
        catalog_version: "v1",
        targets: [
          { tag_id: "t1", expected_version: 3, add: [], remove: ["words.edit"] }
        ]
      })
    );
    await waitFor(() => expect(within(row).queryByText("内容编辑")).toBeNull());
    expect(within(row).getByText("高频操作")).toBeInTheDocument();
    expect(api.permissionSystem.preview).not.toHaveBeenCalled();
    expect(api.permissionSystem.commit).not.toHaveBeenCalled();
  });
  it("权限行的标签摘要入口打开同一抽屉，不覆盖表格原有选择", async () => {
    mount();
    await screen.findByText("编辑本人词条");
    const selectedRow = chooseRow("查看用户");
    const row = screen.getByText("编辑本人词条").closest("tr")!;
    fireEvent.click(
      within(row).getByRole("button", {
        name: "设置编辑本人词条标签"
      })
    );
    const drawer = within(await screen.findByRole("dialog"));
    expect(drawer.getByText("设置标签 · 编辑本人词条")).toBeInTheDocument();
    expect(
      within(drawer.getByText("内容编辑").closest("tr")!).getByRole("checkbox")
    ).toBeChecked();
    expect(selectedRow.querySelector('[role="checkbox"]')).toBeChecked();
    expect(api.permissionSystem.changeTags).not.toHaveBeenCalled();
  });
  it("关闭标签管理时不修改标签归属", async () => {
    mount();
    await screen.findByText("编辑本人词条");
    expect(screen.queryByText("设置标签")).toBeNull();
    expect(screen.queryByText("新建标签")).toBeNull();
    chooseRow("编辑本人词条");
    fireEvent.click(screen.getByText("标签管理"));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("已选 1 项权限")).toBeInTheDocument();
    fireEvent.change(within(dialog).getByLabelText("搜索标签"), {
      target: { value: "内容" }
    });
    expect(within(dialog).queryByText("高频操作")).toBeNull();
    fireEvent.click(dialog.querySelector(".ui-drawer-close")!);
    expect(api.permissionSystem.changeTags).not.toHaveBeenCalled();
    expect(api.permissionSystem.commit).not.toHaveBeenCalled();
  });
  it("取消已勾选标签即移除所选权限，保留抽屉和管理员授权", async () => {
    vi.mocked(api.permissionSystem.catalog)
      .mockResolvedValueOnce(catalog)
      .mockResolvedValue({
        ...catalog,
        tags: catalog.tags.map((tag) =>
          tag.id === "t1" ? { ...tag, version: 4, permissions: [] } : tag
        )
      });
    mount();
    await screen.findByText("编辑本人词条");
    chooseRow("编辑本人词条");
    fireEvent.click(screen.getByText("标签管理"));
    chooseTagRow("内容编辑");
    expect(api.permissionSystem.changeTags).not.toHaveBeenCalled();
    confirmTagChange("移除");
    await waitFor(() =>
      expect(api.permissionSystem.changeTags).toHaveBeenCalledWith({
        catalog_version: "v1",
        targets: [
          { tag_id: "t1", expected_version: 3, add: [], remove: ["words.edit"] }
        ]
      })
    );
    expect(screen.getByText("标签列表")).toBeInTheDocument();
    await waitFor(() =>
      expect(
        within(
          within(document.querySelector(".ui-drawer")!)
            .getByText("内容编辑")
            .closest("tr")!
        ).getByRole("checkbox")
      ).not.toBeChecked()
    );
    expect(api.permissionSystem.preview).not.toHaveBeenCalled();
    expect(api.permissionSystem.commit).not.toHaveBeenCalled();
  });
  it("标签目录提供新建、编辑和删除，不修改管理员授权", async () => {
    const create = vi
      .spyOn(api.permissionSystem, "createTag")
      .mockResolvedValue({
        id: "t3",
        name: "审核",
        color: "default",
        version: 1,
        permissions: []
      });
    const update = vi
      .spyOn(api.permissionSystem, "updateTag")
      .mockResolvedValue(undefined);
    const remove = vi
      .spyOn(api.permissionSystem, "deleteTag")
      .mockResolvedValue(undefined);
    mount();
    await screen.findByText("编辑本人词条");
    fireEvent.click(screen.getByText("标签管理"));
    const drawer = await screen.findByRole("dialog");
    expect(within(drawer).queryByRole("checkbox")).toBeNull();
    fireEvent.click(within(drawer).getByText("新建标签"));
    const tagName = screen.getByLabelText("标签名称");
    await waitFor(() => expect(tagName).toBeVisible());
    const modal = within(tagName.closest(".ui-modal")!);
    fireEvent.change(tagName, { target: { value: "审核" } });
    const green = modal.getByLabelText("绿色");
    expect(green.closest("label")).toBeVisible();
    fireEvent.click(green);
    fireEvent.click(modal.getByRole("button", { name: /保\s*存/ }));
    await waitFor(() => expect(create).toHaveBeenCalledWith("审核", "green"));
    await waitFor(() =>
      expect(screen.getByLabelText("标签名称")).not.toBeVisible()
    );
    const row = within(drawer).getByText("内容编辑").closest("tr")!;
    fireEvent.click(within(row).getByText("编辑"));
    await waitFor(() => expect(tagName).toBeVisible());
    expect(modal.getByLabelText("蓝色")).toBeChecked();
    fireEvent.change(screen.getByLabelText("标签名称"), {
      target: { value: "词条维护" }
    });
    const purple = modal.getByLabelText("紫色");
    expect(purple.closest("label")).toBeVisible();
    fireEvent.click(purple);
    fireEvent.click(modal.getByRole("button", { name: /保\s*存/ }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith("t1", "词条维护", "purple", 3)
    );
    await waitFor(() =>
      expect(screen.getByLabelText("标签名称")).not.toBeVisible()
    );
    fireEvent.click(within(row).getByText("删除"));
    const confirm = (
      await screen.findByText("删除标签？管理员已分配的权限不受影响。")
    ).closest('[role="dialog"]')!;
    fireEvent.click(
      within(confirm as HTMLElement).getByRole("button", { name: /删\s*除/ })
    );
    await waitFor(() => expect(remove).toHaveBeenCalledWith("t1", 3));
    expect(api.permissionSystem.changeTags).not.toHaveBeenCalled();
    expect(api.permissionSystem.commit).not.toHaveBeenCalled();
  });
  it("新建标签后可在同一抽屉为已选权限打标", async () => {
    const newTag = {
      id: "t3",
      name: "审核标签",
      color: "default",
      version: 0,
      permissions: []
    };
    vi.mocked(api.permissionSystem.catalog)
      .mockResolvedValueOnce(catalog)
      .mockResolvedValueOnce({ ...catalog, tags: [...catalog.tags, newTag] })
      .mockResolvedValue({
        ...catalog,
        tags: [
          ...catalog.tags,
          { ...newTag, version: 1, permissions: ["words.edit"] }
        ]
      });
    vi.spyOn(api.permissionSystem, "createTag").mockResolvedValue(newTag);
    mount();
    await screen.findByText("编辑本人词条");
    chooseRow("编辑本人词条");
    fireEvent.click(screen.getByText("标签管理"));
    fireEvent.click(screen.getByText("新建标签"));
    fireEvent.change(screen.getByLabelText("标签名称"), {
      target: { value: "审核标签" }
    });
    fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
    await screen.findByText("审核标签");
    chooseTagRow("审核标签");
    confirmTagChange("添加");
    await waitFor(() =>
      expect(api.permissionSystem.changeTags).toHaveBeenCalledWith({
        catalog_version: "v1",
        targets: [
          { tag_id: "t3", expected_version: 0, add: ["words.edit"], remove: [] }
        ]
      })
    );
    await waitFor(() =>
      expect(
        within(
          within(document.querySelector(".ui-drawer")!)
            .getByText("审核标签")
            .closest("tr")!
        ).getByRole("checkbox")
      ).toBeChecked()
    );
    expect(screen.getByText("标签列表")).toBeInTheDocument();
    expect(api.permissionSystem.commit).not.toHaveBeenCalled();
  });
  it("标签重名时保留新建表单和输入，允许修改后重试", async () => {
    const create = vi
      .spyOn(api.permissionSystem, "createTag")
      .mockRejectedValueOnce(new HttpError(409, "conflict"))
      .mockResolvedValue({
        id: "t3",
        name: "新的标签",
        color: "default",
        version: 0,
        permissions: []
      });
    mount();
    await screen.findByText("编辑本人词条");
    fireEvent.click(screen.getByText("标签管理"));
    fireEvent.click(screen.getByText("新建标签"));
    fireEvent.change(screen.getByLabelText("标签名称"), {
      target: { value: "内容编辑" }
    });
    fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
    await screen.findByText("标签名称已存在，请使用其他名称");
    await waitFor(() =>
      expect(screen.getByLabelText("标签名称")).toBeVisible()
    );
    expect(screen.getByLabelText("标签名称")).toHaveValue("内容编辑");
    fireEvent.change(screen.getByLabelText("标签名称"), {
      target: { value: "新的标签" }
    });
    fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
    await waitFor(() =>
      expect(create).toHaveBeenLastCalledWith("新的标签", "default")
    );
    await waitFor(() =>
      expect(screen.getByLabelText("标签名称")).not.toBeVisible()
    );
  });
  it("编辑名称冲突保留表单，但版本冲突仍要求重新查看", async () => {
    vi.spyOn(api.permissionSystem, "updateTag").mockRejectedValue(
      new HttpError(409, "conflict")
    );
    mount();
    await screen.findByText("编辑本人词条");
    fireEvent.click(screen.getByText("标签管理"));
    const drawer = document.querySelector(".ui-drawer")!;
    fireEvent.click(
      within(
        within(drawer as HTMLElement)
          .getByText("内容编辑")
          .closest("tr")!
      ).getByText("编辑")
    );
    fireEvent.change(screen.getByLabelText("标签名称"), {
      target: { value: "高频操作" }
    });
    fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
    await screen.findByText("标签名称已存在，请使用其他名称");
    await waitFor(() =>
      expect(screen.getByLabelText("标签名称")).toBeVisible()
    );
    vi.mocked(api.permissionSystem.catalog).mockResolvedValue({
      ...catalog,
      tags: catalog.tags.map((tag) =>
        tag.id === "t1" ? { ...tag, version: tag.version + 1 } : tag
      )
    });
    fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
    await screen.findByText("标签已被更新，请重新查看后再保存");
    await waitFor(() =>
      expect(screen.getByLabelText("标签名称")).not.toBeVisible()
    );
  });
  it("标签被他人删除时刷新列表，可在剩余标签重试", async () => {
    vi.mocked(api.permissionSystem.catalog)
      .mockResolvedValueOnce(catalog)
      .mockResolvedValue({ ...catalog, tags: [catalog.tags[1]!] });
    vi.mocked(api.permissionSystem.changeTags).mockRejectedValueOnce(
      new HttpError(404, "tag not found")
    );
    mount();
    await screen.findByText("编辑本人词条");
    fireEvent.click(
      document.querySelector(
        'tr[data-row-key="words.access"] [role="checkbox"]'
      )!
    );
    fireEvent.click(screen.getByText("标签管理"));
    chooseTagRow("内容编辑");
    confirmTagChange("添加");
    await screen.findByText("标签已被删除，请重新选择");
    expect(
      within(document.querySelector(".ui-drawer")!).queryByText("内容编辑")
    ).toBeNull();
    expect(api.permissionSystem.catalog).toHaveBeenCalledTimes(2);
    chooseTagRow("高频操作");
    confirmTagChange("添加");
    await waitFor(() =>
      expect(api.permissionSystem.changeTags).toHaveBeenLastCalledWith({
        catalog_version: "v1",
        targets: [
          {
            tag_id: "t2",
            expected_version: 5,
            add: ["words.access"],
            remove: []
          }
        ]
      })
    );
    expect(api.permissionSystem.commit).not.toHaveBeenCalled();
  });
  it("筛选和重置不清除已选权限，空结果也可恢复目录", async () => {
    mount();
    await screen.findByText("编辑本人词条");
    const row = chooseRow("编辑本人词条");
    expect(row.querySelector('[role="checkbox"]')).toBeChecked();
    await selectTag("权限标签", "内容编辑");
    await selectTag("所属板块", "用户管理");
    fireEvent.change(screen.getByPlaceholderText("权限名称 / 说明"), {
      target: { value: "不存在的权限" }
    });
    expect(document.querySelector('tr[data-row-key="words.edit"]')).toBeNull();
    expect(screen.getByText("已选 1 项 · 筛选外 1 项")).toBeInTheDocument();
    fireEvent.click(screen.getByText("重置"));
    expect(screen.getByPlaceholderText("权限名称 / 说明")).toHaveValue("");
    expect(screen.getByLabelText("所属板块")).toHaveValue("");
    expect(screen.getByLabelText("权限标签")).toHaveValue("");
    expect(
      document.querySelector('tr[data-row-key="users.access"]')
    ).toBeInTheDocument();
    expect(
      document.querySelector('tr[data-row-key="words.access"]')
    ).toBeInTheDocument();
    expect(
      screen
        .getByText("编辑本人词条")
        .closest("tr")!
        .querySelector('[role="checkbox"]')
    ).toBeChecked();
    expect(api.permissionSystem.commit).not.toHaveBeenCalled();
  });
  it("批量选择的底部操作常驻，状态显示中文，跨页保留选中管理员", async () => {
    const admin = {
      id: "a",
      role: "admin" as const,
      status: "active" as const,
      phone: "19900000001",
      display_name: "管理员甲",
      can_publish_lexicon: false,
      created_at: "2026-10-01",
      updated_at: "2026-10-01"
    };
    vi.mocked(api.admins.list).mockImplementation(async (query) => ({
      items:
        query?.page === 2
          ? [
              {
                ...admin,
                id: "b",
                display_name: "管理员乙",
                status: "disabled" as const
              }
            ]
          : [admin],
      pagination: {
        page: query?.page ?? 1,
        page_size: 20,
        total: 30,
        total_pages: 2
      }
    }));
    renderListStyles("features/permissions/permission-management.css");
    mount();
    await screen.findByText("编辑本人词条");
    chooseRow("编辑本人词条");
    fireEvent.click(screen.getByText("批量授权"));
    await screen.findByText("管理员甲");
    const drawer = document.querySelector(".ui-drawer")!;
    const footer = drawer.querySelector(".ui-drawer-footer")!;
    expect(
      within(footer as HTMLElement).getByText(
        "已选 0 人（单次最多选择 100 人）"
      )
    ).toBeInTheDocument();
    expect(
      within(footer as HTMLElement)
        .getByText("下一步：确认权限变更")
        .closest("button")
    ).toBeDisabled();
    expect(screen.getByText("已启用")).toHaveClass("ui-tag-green");
    expect(screen.getByText("199****0001")).toBeInTheDocument();
    expect(screen.queryByText("19900000001")).toBeNull();
    expect(screen.queryByText("active")).toBeNull();
    chooseRow("管理员甲");
    const scroller = drawer.querySelector<HTMLDivElement>(
      '.ui-drawer-body div[style*="overflow: auto"]'
    )!;
    expect(drawer.querySelector(".ui-drawer-body .ui-typography")).toHaveStyle({
      maxHeight: "20%",
      overflowY: "auto"
    });
    scroller.scrollTop = 100;
    fireEvent.click(drawer.querySelector(".ui-pagination-item-2")!);
    await screen.findByText("管理员乙");
    expect(scroller.scrollTop).toBe(0);
    expect(screen.getByText("已禁用")).toHaveClass("ui-tag-default");
    expect(screen.queryByText("disabled")).toBeNull();
    chooseRow("管理员乙");
    expect(
      screen.getByText("已选 2 人（单次最多选择 100 人）")
    ).toBeInTheDocument();
    scroller.scrollTop = 200;
    fireEvent.click(drawer.querySelector(".ui-pagination-item-1")!);
    const first = await screen.findByText("管理员甲");
    expect(scroller.scrollTop).toBe(0);
    expect(
      first.closest("tr")!.querySelector('[role="checkbox"]')
    ).toBeChecked();
    fireEvent.click(screen.getByText("下一步：确认权限变更"));
    await waitFor(() =>
      expect(api.permissionSystem.preview).toHaveBeenCalledWith({
        catalog_version: "v1",
        targets: [
          { admin_id: "a", expected_version: undefined },
          { admin_id: "b", expected_version: undefined }
        ],
        grant: ["words.edit"],
        revoke: []
      })
    );
    expect(api.permissionSystem.commit).not.toHaveBeenCalled();
  });
  it.each([
    ["12345", "****"],
    ["1234567", "****"],
    ["12345678", "123****5678"]
  ])("手机号 %s 脱敏时至少隐藏一个字符", async (phone, masked) => {
    vi.mocked(api.admins.list).mockResolvedValue({
      items: [
        {
          id: "a",
          role: "admin",
          status: "active",
          phone,
          display_name: "边界测试账号",
          can_publish_lexicon: false,
          created_at: "2026-10-01",
          updated_at: "2026-10-01"
        }
      ],
      pagination: { page: 1, page_size: 20, total: 1, total_pages: 1 }
    });
    mount();
    await screen.findByText("编辑本人词条");
    chooseRow("编辑本人词条");
    fireEvent.click(screen.getByText("批量授权"));
    await screen.findByText("边界测试账号");
    expect(screen.getByText(masked)).toBeInTheDocument();
    expect(screen.queryByText(phone)).toBeNull();
  });
  it("撤销授权沿用预览流程，不直接提交", async () => {
    mount();
    await screen.findByText("编辑本人词条");
    chooseRow("编辑本人词条");
    fireEvent.click(screen.getByText("撤销授权"));
    await screen.findByText("普通小王");
    chooseRow("普通小王");
    fireEvent.click(screen.getByText("下一步：确认权限变更"));
    await waitFor(() =>
      expect(api.permissionSystem.preview).toHaveBeenCalledWith({
        catalog_version: "v1",
        targets: [{ admin_id: "a", expected_version: undefined }],
        grant: [],
        revoke: ["words.edit"]
      })
    );
    expect(api.permissionSystem.commit).not.toHaveBeenCalled();
  });
  it("单独展示权限范围说明，并支持按说明搜索", async () => {
    mount();
    const permission = await screen.findByText("编辑本人词条");
    fireEvent.click(screen.getByRole("button", { name: "展开说明" }));
    expect(
      screen.getByText("详细说明", { selector: "th" })
    ).toBeInTheDocument();
    expect(
      within(permission.closest("tr")!).getByText("编辑词条")
    ).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("权限名称 / 说明"), {
      target: { value: "词条目录" }
    });
    expect(
      document.querySelector('tr[data-row-key="words.access"]')
    ).toBeInTheDocument();
    expect(document.querySelector('tr[data-row-key="words.edit"]')).toBeNull();
    expect(api.permissionSystem.commit).not.toHaveBeenCalled();
  });
  it("搜索与多对多权限标签；标签分类不调用grant/commit", async () => {
    mount();
    await screen.findByText("编辑本人词条");
    expect(screen.getAllByText("高频操作")).toHaveLength(2);
    await selectTag("权限标签", "内容编辑");
    expect(screen.getByText("编辑本人词条")).toBeInTheDocument();
    const row = document.querySelector('tr[data-row-key="words.edit"]')!;
    expect(within(row as HTMLElement).getByText("内容编辑")).toBeVisible();
    expect(within(row as HTMLElement).getByText("高频操作")).toBeVisible();
    expect(
      document.querySelector('tr[data-row-key="words.access"]')
    ).toBeNull();
    expect(screen.queryByText("查看用户")).toBeNull();
    expect(api.permissionSystem.preview).not.toHaveBeenCalled();
    expect(api.permissionSystem.commit).not.toHaveBeenCalled();
  });
  it("按标签筛选时优先显示命中的标签", async () => {
    mount();
    await screen.findByText("编辑本人词条");
    await selectTag("权限标签", "高频操作");
    const row = document.querySelector('tr[data-row-key="words.edit"]')!;
    expect(within(row as HTMLElement).getByText("高频操作")).toBeVisible();
    expect(within(row as HTMLElement).getByText("内容编辑")).toBeVisible();
    expect(
      [...row.querySelectorAll("td")]
        .find((cell) => cell.textContent?.includes("高频操作"))
        ?.querySelector(".ui-tag")?.textContent
    ).toContain("高频操作");
  });
  it("两个标签在单元格中同一行展示", async () => {
    mount();
    const row = (await screen.findByText("编辑本人词条")).closest("tr")!;
    const tagCell = [...row.querySelectorAll("td")].find((cell) =>
      cell.textContent?.includes("内容编辑")
    )!;
    const visibleTags = tagCell.querySelectorAll(".ui-tag");
    expect(visibleTags).toHaveLength(2);
    expect(visibleTags[0]).toHaveTextContent("内容编辑");
    expect(visibleTags[1]).toHaveTextContent("高频操作");
    expect(tagCell.firstElementChild).toHaveStyle("white-space: nowrap");
    expect(
      tagCell.querySelector('[aria-label="查看编辑本人词条其余1个标签"]')
    ).toBeNull();
    expect(
      tagCell.querySelector('[aria-label="设置编辑本人词条标签"]')
    ).not.toBeNull();
  });
  it("十几个标签在表格中保持单行，并可打开完整列表", async () => {
    const manyTags = Array.from({ length: 13 }, (_, index) => ({
      id: `many-${index}`,
      name: `测试标签${index + 1}`,
      color: "default",
      version: 0,
      permissions: ["words.edit"]
    }));
    vi.mocked(api.permissionSystem.catalog).mockResolvedValue({
      ...catalog,
      tags: manyTags
    });
    mount();
    const row = (await screen.findByText("编辑本人词条")).closest("tr")!;
    expect(within(row).getByText("测试标签1")).toBeVisible();
    expect(within(row).getByText("测试标签2")).toBeVisible();
    expect(within(row).queryByText("测试标签13")).toBeNull();
    fireEvent.click(
      within(row).getByRole("button", { name: "查看编辑本人词条其余11个标签" })
    );
    const drawer = within(await screen.findByRole("dialog"));
    expect(drawer.getByText("设置标签 · 编辑本人词条")).toBeInTheDocument();
    expect(drawer.getAllByRole("checkbox")).toHaveLength(13);
  });
  it("多权限部分归属显示半选，勾选时只补齐缺失权限", async () => {
    mount();
    await screen.findByText("编辑本人词条");
    chooseRow("编辑本人词条");
    chooseRow("查看用户");
    fireEvent.click(screen.getByText("标签管理"));
    const row = within(document.querySelector(".ui-drawer")!)
      .getByText("内容编辑")
      .closest("tr")!;
    expect(within(row).getByRole("checkbox")).toBePartiallyChecked();
    expect(within(row).getByText("1/2")).toBeInTheDocument();
    chooseTagRow("内容编辑");
    confirmTagChange("添加");
    await waitFor(() =>
      expect(api.permissionSystem.changeTags).toHaveBeenCalledOnce()
    );
    expect(api.permissionSystem.changeTags).toHaveBeenCalledWith({
      catalog_version: "v1",
      targets: [
        {
          tag_id: "t1",
          expected_version: 3,
          add: ["users.access"],
          remove: []
        }
      ]
    });
    expect(api.permissionSystem.commit).not.toHaveBeenCalled();
  });
  it("具体权限分页查看管理员，不显示额外的超管提示", async () => {
    mount();
    const more = await screen.findByRole("button", {
      name: "编辑本人词条 更多"
    });
    expect(screen.queryByText("查看管理员")).toBeNull();
    fireEvent.click(more);
    const item = await screen.findByRole("menuitem", { name: "查看管理员" });
    item.focus();
    expect(
      fireEvent.keyDown(item, {
        key: "Enter",
        code: "Enter",
        which: 13,
        keyCode: 13
      })
    ).toBe(false);
    const adminName = await screen.findByText("已授权小王");
    expect(screen.getByText("管理员名单")).toBeInTheDocument();
    expect(screen.queryByText("管理员名单 · words.edit")).toBeNull();
    expect(
      within(adminName.closest("tr")!).getByRole("button", { name: "复制" })
    ).toBeInTheDocument();
    expect(within(adminName.closest("tr")!).getByText("a")).toBeInTheDocument();
    expect(api.permissionSystem.grantedAdmins).toHaveBeenCalledWith(
      "words.edit",
      1
    );
    expect(
      screen.queryByText("超级管理员无需单独分配权限，因此不在名单中。")
    ).toBeNull();
    fireEvent.click(
      document.querySelector(".ui-drawer .ui-pagination-item-2")!
    );
    await waitFor(() =>
      expect(api.permissionSystem.grantedAdmins).toHaveBeenCalledWith(
        "words.edit",
        2
      )
    );
    fireEvent.click(screen.getByRole("button", { name: "关闭" }));
    await waitFor(() => expect(more).toHaveFocus());
    expect(screen.queryByRole("menu")).toBeNull();
  });
  it.each(["部分", "全部"])(
    "刷新时已选权限%s下线会结束本次批量操作，避免以改变后的范围预览",
    async (scope) => {
      mount();
      await screen.findByText("编辑本人词条");
      if (scope === "部分") chooseRow("编辑本人词条");
      chooseRow("查看用户");
      let finish!: (next: UnifiedPermissionCatalog) => void;
      vi.mocked(api.permissionSystem.catalog).mockReturnValueOnce(
        new Promise((resolve) => {
          finish = resolve;
        })
      );
      fireEvent.click(screen.getByRole("button", { name: "刷新" }));
      fireEvent.click(screen.getByText("批量授权"));
      await screen.findByText("普通小王");
      finish({
        ...catalog,
        permissions: catalog.permissions.filter((p) => p.key !== "users.access")
      });
      await screen.findByText("共 2 项权限");
      expect(screen.queryByRole("dialog")).toBeNull();
      if (scope === "部分") expect(screen.getByText("已选 1 项")).toBeVisible();
      else expect(screen.queryByText("批量授权")).toBeNull();
      expect(api.permissionSystem.preview).not.toHaveBeenCalled();
      expect(api.permissionSystem.commit).not.toHaveBeenCalled();
    }
  );
  it("从目录批量授权先选普通管理员，再共用preview而不直接提交", async () => {
    mount();
    await screen.findByText("编辑本人词条");
    chooseRow("编辑本人词条");
    const controls = within(
      screen.getByRole("group", { name: "权限批量操作" })
    );
    expect(controls.getByRole("status")).toHaveTextContent("已选 1 项");
    fireEvent.click(controls.getByRole("button", { name: "批量授权" }));
    await screen.findByText("普通小王");
    expect(api.admins.list).toHaveBeenCalledWith({
      role: "admin",
      display_name: undefined,
      page: 1,
      page_size: 20
    });
    const footer = within(screen.getByRole("group", { name: "已选管理员" }));
    const next = footer.getByRole("button", { name: "下一步：确认权限变更" });
    expect(next).toBeDisabled();
    chooseRow("普通小王");
    expect(footer.getByRole("status")).toHaveTextContent(/1.*100/);
    expect(next).toBeEnabled();
    fireEvent.click(next);
    await waitFor(() =>
      expect(api.permissionSystem.preview).toHaveBeenCalledWith({
        catalog_version: "v1",
        targets: [{ admin_id: "a", expected_version: undefined }],
        grant: ["words.edit"],
        revoke: []
      })
    );
    expect(api.permissionSystem.commit).not.toHaveBeenCalled();
  });
});

it("标签保存等待期间禁止修改颜色名称和取消", async () => {
  let finish!: (value: (typeof catalog.tags)[number]) => void;
  const create = vi
    .spyOn(api.permissionSystem, "createTag")
    .mockReturnValueOnce(
      new Promise((resolve) => {
        finish = resolve;
      })
    );
  mount();
  await screen.findByText("编辑本人词条");
  fireEvent.click(screen.getByText("标签管理"));
  fireEvent.click(screen.getByText("新建标签"));
  const field = screen.getByLabelText("标签名称");
  fireEvent.change(field, { target: { value: "慢保存标签" } });
  const dialog = field.closest<HTMLElement>('[role="dialog"]')!;
  fireEvent.click(within(dialog).getByRole("button", { name: /保\s*存/ }));
  await waitFor(() =>
    expect(create).toHaveBeenCalledWith("慢保存标签", "default")
  );
  expect(field).toBeDisabled();
  for (const radio of within(dialog).getAllByRole("radio"))
    expect(radio).toBeDisabled();
  expect(within(dialog).getByLabelText("自定义颜色")).toBeDisabled();
  const cancel = within(dialog).getByRole("button", { name: /取\s*消/ });
  expect(cancel).toBeDisabled();
  fireEvent.click(cancel);
  expect(dialog).not.toHaveClass("ui-zoom-leave");
  finish({ ...catalog.tags[0]!, name: "慢保存标签" });
  await waitFor(() => expect(field).not.toBeVisible());
});
it("标签删除失败保留确认目标，再次确认可以重试", async () => {
  const remove = vi
    .spyOn(api.permissionSystem, "deleteTag")
    .mockRejectedValueOnce(new Error("temporary failure"))
    .mockResolvedValueOnce(undefined);
  mount();
  await screen.findByText("编辑本人词条");
  fireEvent.click(screen.getByText("标签管理"));
  const row = within(document.querySelector(".ui-drawer")!)
    .getByText("内容编辑")
    .closest("tr")!;
  fireEvent.click(within(row).getByText("删除"));
  const dialog = (
    await screen.findByText("删除标签？管理员已分配的权限不受影响。")
  ).closest<HTMLElement>('[role="dialog"]')!;
  fireEvent.click(within(dialog).getByRole("button", { name: /删\s*除/ }));
  await screen.findByText("temporary failure");
  expect(
    within(dialog).getByText("确认删除“内容编辑”标签？")
  ).toBeInTheDocument();
  const confirm = within(dialog).getByRole("button", { name: /删\s*除/ });
  await waitFor(() => expect(confirm).toBeEnabled());
  fireEvent.click(confirm);
  await waitFor(() => expect(remove).toHaveBeenCalledTimes(2));
  expect(remove).toHaveBeenLastCalledWith("t1", 3);
  await waitFor(() => expect(dialog).not.toBeInTheDocument());
});

it("切换语言保留所选权限和标签草稿，显式保存保留原名及颜色码", async () => {
  const create = vi.spyOn(api.permissionSystem, "createTag").mockResolvedValue({
    id: "new-tag",
    name: "保留标签 Raw",
    color: "blue",
    version: 1,
    permissions: []
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <QueryClientProvider client={client}>
        <App>
          <PermissionManagement />
        </App>
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  const entryButton = await screen.findByRole("button", { name: "查看词条" });
  fireEvent.click(
    entryButton.closest("tr")!.querySelector('[role="checkbox"]')!
  );
  fireEvent.click(screen.getByRole("button", { name: "标签管理" }));
  fireEvent.click(screen.getByRole("button", { name: "新建标签" }));
  const name = screen.getByRole("textbox", { name: "标签名称" });
  fireEvent.change(name, { target: { value: "保留标签 Raw" } });
  fireEvent.click(screen.getByRole("radio", { name: "蓝色" }));
  const calls = vi.mocked(api.permissionSystem.catalog).mock.calls.length;
  for (const locale of ["en-GB", "zh-Hant", "en-US", "zh-Hans"] as const) {
    view.rerender(content(locale));
    expect(name).toHaveValue("保留标签 Raw");
    expect(create).not.toHaveBeenCalled();
    expect(api.permissionSystem.catalog).toHaveBeenCalledTimes(calls);
    expect(api.permissionSystem.changeTags).not.toHaveBeenCalled();
  }
  expect(screen.getByText("已选 1 项权限")).toBeVisible();
  fireEvent.click(
    within(name.closest('[role="dialog"]')!).getByRole("button", {
      name: "保存"
    })
  );
  await waitFor(() =>
    expect(create).toHaveBeenCalledWith("保留标签 Raw", "blue")
  );
});

it("目录名称检索跨语言保持相同结果与已选权限，不重新请求", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <QueryClientProvider client={client}>
        <App>
          <PermissionManagement />
        </App>
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
  const view = render(content("en-GB"));
  await screen.findByRole("button", { name: "View entries" });
  const search = screen.getByPlaceholderText("Permission name / description");
  fireEvent.change(search, { target: { value: "View entries" } });
  const row = screen
    .getByRole("button", { name: "View entries" })
    .closest("tr")!;
  const checkbox = row.querySelector<HTMLInputElement>('[role="checkbox"]')!;
  fireEvent.click(checkbox);
  const calls = vi.mocked(api.permissionSystem.catalog).mock.calls.length;
  for (const locale of ["zh-Hans", "zh-Hant", "en-US", "en-GB"] as const) {
    view.rerender(content(locale));
    expect(search).toHaveValue("View entries");
    expect(document.querySelectorAll("tbody tr[data-row-key]")).toHaveLength(1);
    expect(checkbox).toBeChecked();
    expect(api.permissionSystem.catalog).toHaveBeenCalledTimes(calls);
    expect(api.permissionSystem.commit).not.toHaveBeenCalled();
  }
});

it("沿用用户管理的页头和筛选卡，权限分类与匹配数放在表格工具栏", async () => {
  mount();
  await screen.findByText("编辑本人词条");
  const header = screen
    .getByRole("heading", { name: "权限管理" })
    .closest(".account-list-header");
  expect(header).toContainElement(screen.getByRole("button", { name: "刷新" }));
  expect(header).toContainElement(screen.getByText("变更记录"));
  expect(header).toContainElement(screen.getByText("标签管理"));
  const filters = screen
    .getByPlaceholderText("权限名称 / 说明")
    .closest(".admin-filter-card");
  expect(filters).toContainElement(screen.getByLabelText("所属板块"));
  expect(filters).toContainElement(screen.getByLabelText("权限标签"));
  const risk = screen.getByRole("combobox", { name: "风险" });
  expect(filters).toContainElement(risk);
  expect(screen.queryByRole("button", { name: /^(高|中|低)风险$/ })).toBeNull();
  expect(filters).toContainElement(screen.getByText("重置"));
  const toolbar = within(screen.getByRole("group", { name: "表格操作" }));
  expect(toolbar.getByText("共 3 项权限")).toBeInTheDocument();
  expect(
    toolbar.getByRole("radiogroup", { name: "权限列表" })
  ).toBeInTheDocument();
  expect(toolbar.getByRole("radio", { name: "全部权限 3" })).toBeChecked();
  expect(toolbar.getByRole("radio", { name: "页面 2" })).toBeInTheDocument();
  expect(toolbar.queryByRole("combobox", { name: "风险" })).toBeNull();
  expect(toolbar.getByRole("button", { name: "展开说明" })).toBeVisible();
  expect(toolbar.getByRole("button", { name: "列设置" })).toBeVisible();
  const headers = screen
    .getAllByRole("columnheader")
    .map((header) => header.textContent?.trim());
  expect(headers).toContain("风险");
  expect(headers).toContain("操作");
});

it("即时筛选后提交搜索会修整关键词并聚焦匹配数，重置恢复全部权限", async () => {
  mount();
  await screen.findByText("编辑本人词条");
  const keyword = screen.getByPlaceholderText("权限名称 / 说明");
  fireEvent.change(keyword, { target: { value: " 编辑本人词条 " } });
  fireEvent.click(screen.getByRole("button", { name: "搜索" }));
  await waitFor(() => expect(keyword).toHaveValue("编辑本人词条"));
  expect(screen.getByText("共 1 项权限")).toHaveFocus();
  expect(screen.getByText("编辑本人词条")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "重置" }));
  expect(keyword).toHaveValue("");
  expect(screen.getByText("共 3 项权限")).toBeVisible();
  expect(api.permissionSystem.catalog).toHaveBeenCalledTimes(1);
});

it("行内查看详情与更多菜单均只操作当前行，保留其他行的勾选", async () => {
  mount();
  const row = (await screen.findByText("编辑本人词条")).closest("tr")!;
  chooseRow("查看用户");
  fireEvent.click(within(row).getByRole("button", { name: "查看详情" }));
  const detail = await screen.findByRole("dialog", { name: "编辑本人词条" });
  expect(within(detail).getByText("words.edit")).toBeVisible();
  fireEvent.click(within(detail).getByRole("button", { name: "关闭" }));
  const more = within(row).getByRole("button", { name: "编辑本人词条 更多" });
  fireEvent.mouseEnter(more);
  await screen.findByRole("menuitem", { name: "设置标签" });
  fireEvent.click(more);
  expect(more).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(screen.getByRole("menuitem", { name: "设置标签" }));
  expect(await screen.findByText("设置标签 · 编辑本人词条")).toBeVisible();
  expect(screen.getByText("已选 1 项")).toBeInTheDocument();
  expect(api.permissionSystem.changeTags).not.toHaveBeenCalled();
});

it("前置权限和详细说明限制为两行，悬停仍可读到完整的本地化文本", async () => {
  const description =
    "编辑词条及其关联例句，包含释义、发音以及完整的用法说明。";
  vi.mocked(api.permissionSystem.catalog).mockResolvedValue({
    ...catalog,
    permissions: catalog.permissions.map((p) =>
      p.key === "words.edit"
        ? { ...p, description, requires: ["words.access", "users.access"] }
        : p
    )
  });
  mount();
  const row = within((await screen.findByText("编辑本人词条")).closest("tr")!);
  fireEvent.click(screen.getByRole("button", { name: "展开说明" }));
  for (const value of ["查看词条、查看用户", description]) {
    const cell = row.getByText(value);
    expect(cell).toHaveAttribute("title", value);
    expect(cell.style.webkitLineClamp).toBe("2");
  }
});

it("勾选后仍可切换类型和风险，刷新时保留筛选外的选择并剔除已下线权限", async () => {
  mount();
  await screen.findByText("编辑本人词条");
  chooseRow("编辑本人词条");
  chooseRow("查看用户");
  fireEvent.click(screen.getByRole("radio", { name: /页面/ }));
  expect(screen.getByText("共 2 项权限")).toBeInTheDocument();
  expect(screen.getByText("已选 2 项 · 筛选外 1 项")).toBeInTheDocument();
  await selectTag("风险", "低风险");
  expect(screen.getByText("共 1 项权限")).toBeInTheDocument();
  vi.mocked(api.permissionSystem.catalog).mockResolvedValueOnce({
    ...catalog,
    permissions: catalog.permissions.filter(
      (permission) => permission.key !== "users.access"
    )
  });
  fireEvent.click(screen.getByRole("button", { name: "刷新" }));
  await screen.findByText("已选 1 项 · 筛选外 1 项");
  expect(screen.getByRole("radio", { name: "页面 1" })).toBeChecked();
  const risk = screen
    .getByRole("combobox", { name: "风险" })
    .closest(".ui-select");
  expect(risk).toHaveTextContent("低风险");
  expect(screen.getByText("共 1 项权限")).toBeInTheDocument();
  fireEvent.click(screen.getByText("重置"));
  expect(risk).toHaveTextContent("全部");
  const row = screen.getByText("编辑本人词条").closest("tr")!;
  expect(within(row).getByRole("checkbox")).toBeChecked();
  expect(screen.getByText("共 2 项权限")).toBeInTheDocument();
});

it("加载失败只显示错误，重试后恢复权限目录", async () => {
  vi.mocked(api.permissionSystem.catalog).mockRejectedValueOnce(
    new Error("请求失败")
  );
  mount();
  await screen.findByText("权限列表加载失败");
  expect(screen.queryByText("暂无权限")).not.toBeInTheDocument();
  expect(screen.queryByText("共 0 项权限")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "重试" }));
  await screen.findByText("编辑本人词条");
  expect(screen.queryByText("权限列表加载失败")).not.toBeInTheDocument();
});

it("点击权限名称打开详情抽屉并展示依赖关系", async () => {
  mount();
  await screen.findByText("编辑本人词条");
  fireEvent.click(screen.getByRole("button", { name: "编辑本人词条" }));
  const drawer = await screen.findByRole("dialog");
  expect(within(drawer).getByText("权限标识")).toBeInTheDocument();
  expect(within(drawer).getByText("words.edit")).toBeInTheDocument();
  expect(within(drawer).getByText("前置权限")).toBeInTheDocument();
  expect(within(drawer).getByText("查看词条")).toBeInTheDocument();
});

it("审计抽屉独立展示所查权限状态列", async () => {
  vi.spyOn(api.permissionSystem, "audits").mockResolvedValue({
    items: [
      {
        id: "audit-1",
        occurred_at: "2026-12-26T12:00:00Z",
        actor_admin_id: "a",
        action: "admin.permissions.change",
        resource_type: "admin",
        resource_id: "a",
        request_id: "request-1",
        metadata: { grant: ["words.edit"], revoke: [] }
      },
      {
        id: "audit-2",
        occurred_at: "2026-12-26T12:01:00Z",
        actor_admin_id: "a",
        action: "admin.permission_tags.items",
        resource_type: "permission_tag",
        resource_id: "tag-1",
        request_id: "request-2",
        metadata: {
          before: { permissions: ["words.access"] },
          after: { permissions: ["words.access", "words.edit"] }
        }
      },
      {
        id: "audit-3",
        occurred_at: "2026-12-26T12:02:00Z",
        actor_admin_id: "a",
        action: "admin.permission_tags.rename",
        resource_type: "permission_tag",
        resource_id: "tag-1",
        request_id: "request-3",
        metadata: null
      }
    ],
    total: 1,
    page: 1,
    page_size: 20
  } as never);
  mount();
  await screen.findByText("编辑本人词条");
  fireEvent.click(screen.getByRole("button", { name: "变更记录" }));
  const drawer = await screen.findByRole("dialog");
  expect(
    within(drawer).getByRole("columnheader", { name: "所查权限" })
  ).toBeInTheDocument();
  expect(
    within(drawer).getByRole("columnheader", { name: "调整内容" })
  ).toBeInTheDocument();
  const permissionFilter = within(drawer).getAllByRole("searchbox")[1]!;
  fireEvent.change(permissionFilter, { target: { value: "words.edit" } });
  fireEvent.keyDown(permissionFilter, { key: "Enter", code: "Enter" });
  await waitFor(() =>
    expect(within(drawer).getAllByText("已变更")).toHaveLength(2)
  );
});
