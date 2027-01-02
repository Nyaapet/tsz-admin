import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "@nyaapet/ui/admin/overlays";
import { HttpError } from "@tsz/api-client";
import { beforeEach, expect, it, vi } from "vitest";
import type { FormSharingTemplate } from "@tsz/types";
import { useAuthStore } from "@/lib/auth";
import { partOfSpeechCatalogFixture } from "../word-creation/partOfSpeech.test.helper";
import { FormSharingSettings } from "./FormSharingSettings";

const mock = vi.hoisted(() => ({
  catalog: vi.fn(),
  get: vi.fn(),
  save: vi.fn()
}));
vi.mock("../dataSource", () => ({
  partOfSpeechDataSource: {
    catalog: () => mock.catalog(),
    getFormSharing: () => mock.get(),
    updateFormSharing: (input: unknown) => mock.save(input)
  }
}));
const initial: FormSharingTemplate = {
  revision: 2,
  groups: [
    {
      id: "group-1",
      members: [
        {
          part_of_speech_id: partOfSpeechCatalogFixture.items[0]!.id,
          form_type_id: "form-type-base"
        },
        {
          part_of_speech_id: partOfSpeechCatalogFixture.items[1]!.id,
          form_type_id: "form-type-base"
        }
      ]
    }
  ]
};
beforeEach(() => {
  vi.clearAllMocks();
  mock.catalog.mockResolvedValue({
    ...partOfSpeechCatalogFixture,
    form_sharing: initial
  });
  mock.get.mockResolvedValue(initial);
  mock.save.mockImplementation(
    async (input: {
      base_revision: number;
      groups: FormSharingTemplate["groups"];
    }) => {
      const result = {
        revision: input.base_revision + 1,
        groups: input.groups
      };
      mock.get.mockResolvedValue(result);
      return result;
    }
  );
  useAuthStore.getState().setProfile({
    id: "admin-1",
    role: "super_admin",
    phone: "",
    display_name: "test",
    permission_version: 1,
    catalog_version: "v1",
    permissions: [],
    preferences: { dialect: "uk" }
  });
});
function TestEditor() {
  const [saveTarget, setSaveTarget] = useState<HTMLDivElement | null>(null);
  return (
    <>
      <div ref={setSaveTarget} />
      <FormSharingSettings saveTarget={saveTarget} />
    </>
  );
}
function setup(
  client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  })
) {
  return render(
    <QueryClientProvider client={client}>
      <App>
        <TestEditor />
      </App>
    </QueryClientProvider>
  );
}
it("先检查 catalog 能力，旧后端不请求可能返回 403 的新端点", async () => {
  mock.catalog.mockResolvedValue(partOfSpeechCatalogFixture);
  setup();
  expect(
    await screen.findByText("当前服务不支持默认共享模板")
  ).toBeInTheDocument();
  expect(mock.get).not.toHaveBeenCalled();
});
it("共享模板使用独立权限，其他配置编辑权不能保存", async () => {
  useAuthStore.getState().setProfile({
    id: "admin-1",
    role: "admin",
    phone: "",
    display_name: "test",
    permission_version: 1,
    catalog_version: "v1",
    permissions: ["lexicon_settings.access", "lexicon_settings.edit_forms"],
    preferences: { dialect: "uk" }
  });
  setup();
  expect(await screen.findByRole("button", { name: /保\s*存/ })).toBeDisabled();
  expect(screen.getByRole("button", { name: "新增共享组合" })).toBeDisabled();
  expect(mock.save).not.toHaveBeenCalled();
});
async function openDeleteConfirmation() {
  fireEvent.click(
    await screen.findByRole("button", { name: "删除共享组合 1" })
  );
  return within(await screen.findByRole("alertdialog"));
}

it("取消删除保留组合，确认后只从草稿移除", async () => {
  setup();
  const confirmation = await openDeleteConfirmation();
  expect(
    screen.getByRole("button", { name: "删除共享组合 1" }).closest("li")
  ).toContainElement(screen.getByRole("alertdialog"));
  expect(screen.getByLabelText("共享组合 1")).toBeInTheDocument();
  fireEvent.click(confirmation.getByRole("button", { name: /取\s*消/ }));
  expect(screen.getByLabelText("共享组合 1")).toBeInTheDocument();

  const reopened = await openDeleteConfirmation();
  fireEvent.click(reopened.getByRole("button", { name: "删除组合" }));
  expect(screen.queryByLabelText("共享组合 1")).not.toBeInTheDocument();
  expect(mock.save).not.toHaveBeenCalled();
});

it("切换分区后，较早保存的结果不会覆盖较新保存的警告", async () => {
  let finish!: (value: FormSharingTemplate) => void;
  mock.save
    .mockImplementationOnce(
      () =>
        new Promise<FormSharingTemplate>((resolve) => {
          finish = resolve;
        })
    )
    .mockRejectedValueOnce(
      new HttpError(409, "stale", [], "revision_conflict")
    );
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const editor = (visible: boolean) => (
    <QueryClientProvider client={client}>
      <App>{visible && <TestEditor />}</App>
    </QueryClientProvider>
  );
  const view = render(editor(true));
  fireEvent.click(await screen.findByRole("button", { name: /保\s*存/ }));
  await waitFor(() => expect(mock.save).toHaveBeenCalledTimes(1));
  view.rerender(editor(false));
  view.rerender(editor(true));
  fireEvent.click(await screen.findByRole("button", { name: /保\s*存/ }));
  await screen.findByText("共享模板未保存，请查看页面提示");

  const earlier = client.getMutationCache().getAll()[0]!;
  await act(async () => finish({ ...initial, revision: 3 }));
  await waitFor(() => expect(earlier.state.status).toBe("success"));
  expect(
    screen.getByText("共享模板未保存，请查看页面提示")
  ).toBeInTheDocument();
  expect(screen.queryByText("共享模板已保存")).not.toBeInTheDocument();
});

it("目录移除未保存的词形时，仍可取消该选项而不删除组合", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  setup(client);
  const trigger = await screen.findByRole("button", { name: "共享组合 1" });
  fireEvent.click(trigger);
  const noun = within(await screen.findByRole("group", { name: "名词" }));
  fireEvent.click(noun.getByRole("checkbox", { name: "复数" }));
  expect(trigger).toHaveTextContent("名词 · 复数");
  mock.catalog.mockResolvedValue({
    ...partOfSpeechCatalogFixture,
    form_sharing: initial,
    form_types: partOfSpeechCatalogFixture.form_types?.filter(
      ({ code }) => code !== "plural"
    )
  });
  await act(async () => client.invalidateQueries());
  const unavailable = await screen.findByRole("group", { name: "已失效标签" });
  const checkbox = within(unavailable).getByRole("checkbox");
  expect(checkbox).toBeChecked();
  fireEvent.click(checkbox);
  expect(
    screen.queryByRole("group", { name: "已失效标签" })
  ).not.toBeInTheDocument();
  expect(trigger).not.toHaveTextContent("form-type-plural");
  fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
  await waitFor(() =>
    expect(mock.save).toHaveBeenCalledWith({
      base_revision: 2,
      groups: initial.groups
    })
  );
});

it("连续保存始终复用同一条 Toast，进行中会被成功结果替换", async () => {
  let finish!: (result: FormSharingTemplate) => void;
  mock.save.mockImplementationOnce(
    () =>
      new Promise<FormSharingTemplate>((resolve) => {
        finish = resolve;
      })
  );
  setup();
  const save = await screen.findByRole("button", { name: /保\s*存/ });
  fireEvent.click(save);
  const pendingNotice = await screen.findByText("正在保存共享模板");
  expect(pendingNotice.closest(".ui-message-notice")).toHaveAttribute(
    "data-type",
    "loading"
  );
  await waitFor(() => expect(mock.save).toHaveBeenCalledTimes(1));
  const saved = { ...initial, revision: 3 };
  mock.get.mockResolvedValue(saved);
  await act(async () => finish(saved));
  expect(screen.queryByText("正在保存共享模板")).not.toBeInTheDocument();
  expect(await screen.findByText("共享模板已保存")).toBeInTheDocument();
  await waitFor(() => expect(save).toBeEnabled());

  fireEvent.click(save);
  await waitFor(() => expect(mock.save).toHaveBeenCalledTimes(2));
  await waitFor(() => expect(save).toBeEnabled());
  expect(screen.getAllByText("共享模板已保存")).toHaveLength(1);
});

it("删除全部组合持久化为空；失败和后台重新读取均保留本地输入", async () => {
  mock.save.mockRejectedValueOnce(new Error("save failed"));
  setup();
  fireEvent.click(
    (await openDeleteConfirmation()).getByRole("button", { name: "删除组合" })
  );
  fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
  expect(await screen.findByText("save failed")).toBeInTheDocument();
  expect(
    screen.getByText("共享模板保存失败").closest(".ui-message-notice")
  ).toHaveAttribute("data-type", "error");
  expect(screen.queryByText("正在保存共享模板")).not.toBeInTheDocument();
  expect(mock.save).toHaveBeenLastCalledWith({ base_revision: 2, groups: [] });
  expect(screen.getByText("未配置默认共享组合")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
  await waitFor(() => expect(mock.save).toHaveBeenCalledTimes(2));
  expect(screen.getByText("未配置默认共享组合")).toBeInTheDocument();
});
it("不足两个成员不发送；组合使用原 UUID 发送完整稳定 ID", async () => {
  setup();
  fireEvent.click(await screen.findByRole("button", { name: /保\s*存/ }));
  await waitFor(() =>
    expect(mock.save).toHaveBeenCalledWith({
      base_revision: 2,
      groups: initial.groups
    })
  );
  fireEvent.click(screen.getByRole("button", { name: "新增共享组合" }));
  fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
  expect(
    await screen.findByText("每个共享组合须选择 2–100 个标签")
  ).toBeInTheDocument();
  expect(
    screen
      .getByText("共享模板未保存，请查看页面提示")
      .closest(".ui-message-notice")
  ).toHaveAttribute("data-type", "warning");
  expect(mock.save).toHaveBeenCalledTimes(1);
});
it("跨组占用的标签不可勾选，连续勾选和取消只在保存时发送稳定 ID", async () => {
  setup();
  fireEvent.click(await screen.findByRole("button", { name: "新增共享组合" }));
  const trigger = screen.getByRole("button", { name: "共享组合 2" });
  expect(trigger).toHaveFocus();
  fireEvent.click(trigger);

  const search = await screen.findByRole("searchbox");
  fireEvent.change(search, { target: { value: "名词" } });
  const noun = screen.getByRole("group", { name: "名词" });
  expect(screen.queryByRole("group", { name: "动词" })).not.toBeInTheDocument();
  const taken = within(noun).getByRole("checkbox", { name: "原形" });
  expect(taken).toBeDisabled();
  expect(taken).toHaveAccessibleDescription("已在共享组合 1 中");
  const plural = within(noun).getByRole("checkbox", { name: "复数" });
  fireEvent.click(plural);
  expect(plural).toBeChecked();
  fireEvent.click(plural);
  expect(plural).not.toBeChecked();
  fireEvent.click(plural);

  fireEvent.change(search, { target: { value: "过去式" } });
  const past = within(screen.getByRole("group", { name: "动词" })).getByRole(
    "checkbox",
    { name: "过去式" }
  );
  fireEvent.click(past);
  expect(past).toBeChecked();
  expect(trigger).toHaveTextContent("名词 · 复数");
  expect(trigger).toHaveTextContent("动词 · 过去式");
  expect(mock.save).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
  await waitFor(() =>
    expect(mock.save).toHaveBeenCalledWith({
      base_revision: 2,
      groups: [
        initial.groups[0],
        {
          id: expect.any(String),
          members: [
            {
              part_of_speech_id: "pos-config-noun",
              form_type_id: "form-type-plural"
            },
            {
              part_of_speech_id: "pos-config-verb",
              form_type_id: "form-type-past_tense"
            }
          ]
        }
      ]
    })
  );
});

it("下拉打开后聚焦搜索，Escape 关闭并返回触发按钮", async () => {
  setup();
  const trigger = await screen.findByRole("button", { name: "共享组合 1" });
  fireEvent.click(trigger);
  const search = await screen.findByRole("searchbox");
  expect(search).toHaveFocus();
  fireEvent.keyDown(search, { key: "Escape" });
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  expect(trigger).toHaveFocus();
});

it("409 保留编辑且停止重试，只有显式重新加载才放弃本地版本", async () => {
  mock.save.mockRejectedValue(
    new HttpError(409, "stale", [], "revision_conflict")
  );
  setup();
  fireEvent.click(
    (await openDeleteConfirmation()).getByRole("button", { name: "删除组合" })
  );
  fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
  expect(await screen.findByText(/模板已被其他人修改/)).toBeInTheDocument();
  expect(screen.getByText("未配置默认共享组合")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /保\s*存/ })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "重新加载" }));
  fireEvent.click(await screen.findByRole("button", { name: /取\s*消/ }));
  expect(screen.getByText("未配置默认共享组合")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "重新加载" }));
  const reloadButtons = await screen.findAllByRole("button", {
    name: "重新加载"
  });
  fireEvent.click(reloadButtons.at(-1)!);
  expect(await screen.findByLabelText("共享组合 1")).toBeInTheDocument();
});

it("缓存重入的干净表单接受最新 GET，不永久停留在旧模板", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const first = setup(client);
  await screen.findByLabelText("共享组合 1");
  first.unmount();
  let finish!: (template: FormSharingTemplate) => void;
  mock.get.mockReturnValueOnce(
    new Promise<FormSharingTemplate>((resolve) => {
      finish = resolve;
    })
  );
  setup(client);
  expect(screen.getByLabelText("共享组合 1")).toBeInTheDocument();
  await waitFor(() => expect(mock.get).toHaveBeenCalledTimes(2));
  await act(async () => finish({ revision: 3, groups: [] }));
  expect(await screen.findByText("未配置默认共享组合")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
  await waitFor(() =>
    expect(mock.save).toHaveBeenCalledWith({ base_revision: 3, groups: [] })
  );
});
it("有未保存输入时，后台 GET 更新缓存仍保留本地草稿和编辑基线", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  setup(client);
  fireEvent.click(
    (await openDeleteConfirmation()).getByRole("button", { name: "删除组合" })
  );
  mock.get.mockResolvedValue({ revision: 4, groups: initial.groups });
  await act(async () => {
    await client.invalidateQueries();
  });
  expect(screen.getByText("未配置默认共享组合")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
  await waitFor(() =>
    expect(mock.save).toHaveBeenCalledWith({ base_revision: 2, groups: [] })
  );
});
it("409 显式重新加载更新缓存，离开重入立即使用已确认的新版本", async () => {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  mock.save.mockRejectedValueOnce(
    new HttpError(409, "stale", [], "revision_conflict")
  );
  const first = setup(client);
  fireEvent.click(
    (await openDeleteConfirmation()).getByRole("button", { name: "删除组合" })
  );
  fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
  await screen.findByText(/模板已被其他人修改/);
  let finishStale!: (template: FormSharingTemplate) => void;
  mock.get.mockReturnValueOnce(
    new Promise<FormSharingTemplate>((resolve) => {
      finishStale = resolve;
    })
  );
  mock.get.mockResolvedValueOnce({ revision: 3, groups: initial.groups });
  let refresh!: Promise<void>;
  act(() => {
    refresh = client.invalidateQueries();
  });
  await waitFor(() => expect(mock.get).toHaveBeenCalledTimes(2));
  fireEvent.click(screen.getByRole("button", { name: "重新加载" }));
  const buttons = await screen.findAllByRole("button", { name: "重新加载" });
  fireEvent.click(buttons.at(-1)!);
  await screen.findByLabelText("共享组合 1");
  await waitFor(() =>
    expect(screen.getByRole("button", { name: /保\s*存/ })).toBeEnabled()
  );
  // An earlier background response cannot replace the explicit reload result.
  await act(async () => {
    finishStale(initial);
    await refresh;
  });
  first.unmount();
  // During the re-entry GET, the last explicitly accepted revision must already be cached.
  mock.get.mockReturnValueOnce(new Promise(() => {}));
  setup(client);
  fireEvent.click(screen.getByRole("button", { name: /保\s*存/ }));
  await waitFor(() =>
    expect(mock.save).toHaveBeenLastCalledWith({
      base_revision: 3,
      groups: initial.groups
    })
  );
});
