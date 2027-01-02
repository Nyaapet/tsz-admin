import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import type { InterfaceLocale } from "@tsz/shared/i18n";
import { act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { App as FeedbackApp } from "@nyaapet/ui/admin/overlays";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HttpError } from "@tsz/api-client";
import type { AdminUser } from "@tsz/types";

vi.mock("@/lib/auth", () => ({
  usePermission: () => true,
  api: { users: { update: vi.fn() } }
}));

import { api } from "@/lib/auth";
import { EditUserModal } from "./EditUserModal";

vi.setConfig({ testTimeout: 15000 });

const mockUpdate = vi.mocked(api.users.update);

const user: AdminUser = {
  id: "u7",
  display_name: "Frank",
  avatar_url: "",
  roles: ["student"],
  teacher_verified: false,
  status: "active",
  created_at: "2026-06-01T08:00:00Z",
  updated_at: "2026-06-01T08:00:00Z"
};

beforeEach(() => {
  mockUpdate.mockReset();
  mockUpdate.mockImplementation(async (_id, input) => ({
    ...user,
    display_name: input.display_name
  }));
});

function renderModal(onClose = vi.fn(), target: AdminUser | null = user) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  render(
    <QueryClientProvider client={client}>
      <FeedbackApp>
        <EditUserModal user={target} onClose={onClose} />
      </FeedbackApp>
    </QueryClientProvider>
  );
  return onClose;
}

describe("EditUserModal", () => {
  it("预填当前昵称", async () => {
    renderModal();
    expect(await screen.findByDisplayValue("Frank")).toBeInTheDocument();
  });

  it("长用户 ID 沿用列表的首尾缩写，悬停仍可核对完整 ID", async () => {
    const id = "10fc8183-91cc-4d78-baf2-0e5ed77483c3";
    renderModal(vi.fn(), { ...user, id });
    expect(await screen.findByTitle(id)).toHaveTextContent("10fc8183…83c3");
  });

  it("保存成功：调用 update、提示已保存、关闭弹窗", async () => {
    const onClose = renderModal();
    const input = await screen.findByDisplayValue("Frank");
    fireEvent.change(input, { target: { value: "Franklin" } });
    fireEvent.click(screen.getByText(/保\s?存/));
    expect(await screen.findByText("已保存")).toBeInTheDocument();
    expect(mockUpdate).toHaveBeenCalledWith("u7", { display_name: "Franklin" });
    expect(onClose).toHaveBeenCalled();
  });

  it("昵称清空：校验拦截，不发请求、不关闭", async () => {
    const onClose = renderModal();
    const input = await screen.findByDisplayValue("Frank");
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.click(screen.getByText(/保\s?存/));
    expect(await screen.findByText("请输入用户昵称")).toBeInTheDocument();
    expect(input).toHaveFocus();
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("昵称含 < >：本地预检拦截，不发请求（挡掉后端 400 的往返）", async () => {
    const onClose = renderModal();
    const input = await screen.findByDisplayValue("Frank");
    fireEvent.change(input, { target: { value: "<script>" } });
    fireEvent.click(screen.getByText(/保\s?存/));
    expect(
      await screen.findByText("昵称不能包含 < > 或控制字符")
    ).toBeInTheDocument();
    expect(mockUpdate).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("保存失败（HttpError 400 invalid_display_name）：展示中文昵称规则", async () => {
    renderModal();
    mockUpdate.mockRejectedValueOnce(
      new HttpError(400, "invalid display name", [], "invalid_display_name")
    );
    const input = await screen.findByDisplayValue("Frank");
    fireEvent.change(input, { target: { value: "阿强" } });
    fireEvent.click(screen.getByText(/保\s?存/));
    expect(
      await screen.findByText("昵称需 1–50 字符，且不能包含 < > 或控制字符")
    ).toBeInTheDocument();
  });

  it("保存失败（Error）：透传后端消息，不关闭弹窗", async () => {
    const onClose = renderModal();
    mockUpdate.mockRejectedValueOnce(new Error("昵称已被占用"));
    const input = await screen.findByDisplayValue("Frank");
    fireEvent.change(input, { target: { value: "阿强" } });
    fireEvent.click(screen.getByText(/保\s?存/));
    expect(await screen.findByText("昵称已被占用")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  it("保存失败（非 Error）：回退到「保存失败」文案", async () => {
    renderModal();
    mockUpdate.mockRejectedValueOnce("weird");
    const input = await screen.findByDisplayValue("Frank");
    fireEvent.change(input, { target: { value: "阿强" } });
    fireEvent.click(screen.getByText(/保\s?存/));
    expect(await screen.findByText("保存失败")).toBeInTheDocument();
  });

  it("没有选中用户时不渲染弹窗，也不去预填昵称", () => {
    renderModal(vi.fn(), null);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue("Frank")).not.toBeInTheDocument();
  });
});

it("校验和已知失败随四语更新，保留输入与在途保存的原 ID/snake_case payload", async () => {
  let reject!: (error: unknown) => void;
  mockUpdate.mockImplementationOnce(
    () =>
      new Promise((_, fail) => {
        reject = fail;
      })
  );
  const client = new QueryClient({
      defaultOptions: { queries: { retry: false } }
    }),
    closed = vi.fn();
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <QueryClientProvider client={client}>
        <FeedbackApp>
          <EditUserModal user={user} onClose={closed} />
        </FeedbackApp>
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  const input = await screen.findByDisplayValue("Frank");
  fireEvent.change(input, { target: { value: "<bad>" } });
  fireEvent.click(screen.getByRole("button", { name: "保存" }));
  await screen.findByText("昵称不能包含 < > 或控制字符");
  for (const locale of ["zh-Hant", "en-GB", "en-US"] as const) {
    view.rerender(content(locale));
    expect(input).toHaveValue("<bad>");
    expect(mockUpdate).not.toHaveBeenCalled();
  }
  expect(
    screen.getByText("Display names cannot contain < > or control characters")
  ).toBeVisible();
  fireEvent.change(input, { target: { value: "  原始昵称 centre  " } });
  fireEvent.click(screen.getByRole("button", { name: "Save" }));
  await waitFor(() =>
    expect(mockUpdate).toHaveBeenCalledExactlyOnceWith("u7", {
      display_name: "原始昵称 centre"
    })
  );
  view.rerender(content("zh-Hant"));
  expect(input).toHaveValue("  原始昵称 centre  ");
  expect(closed).not.toHaveBeenCalled();
  await act(async () =>
    reject(new HttpError(400, "raw name issue", [], "invalid_display_name"))
  );
  expect(
    await screen.findByText("暱稱需為 1–50 個字元，且不能包含 < > 或控制字元")
  ).toBeVisible();
  view.rerender(content("en-US"));
  expect(
    screen.getByText(
      "Display names must contain 1–50 characters and cannot contain < > or control characters"
    )
  ).toBeVisible();
  expect(input).toHaveValue("  原始昵称 centre  ");
  expect(mockUpdate).toHaveBeenCalledTimes(1);
});
