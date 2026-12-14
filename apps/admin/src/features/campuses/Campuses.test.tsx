import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "@tsz/ui/admin/overlays";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import {
  fireEvent,
  render,
  screen,
  within,
  waitFor
} from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CampusesPage } from "./Campuses";

const { list, create, update } = vi.hoisted(() => ({
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn()
}));
vi.mock("@/lib/auth", () => ({
  useAuthStore: (select: (state: unknown) => unknown) =>
    select({ profile: { id: "root", role: "super_admin" } }),
  campusApi: { list, create, update }
}));
const show = () =>
  render(
    <InterfaceI18nProvider locale="zh-Hans">
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <App>
          <CampusesPage />
        </App>
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
const north = { id: "n", name: "北校区", enabled: true };
it("加载失败时可重试，停用只提交状态，刷新后显示新状态", async () => {
  list
    .mockRejectedValueOnce(new Error("network"))
    .mockResolvedValueOnce({ items: [north], total: 1 })
    .mockResolvedValue({ items: [{ ...north, enabled: false }], total: 1 });
  update.mockResolvedValue({ ...north, enabled: false });
  show();
  fireEvent.click(await screen.findByRole("button", { name: "重试" }));
  fireEvent.click(await screen.findByRole("button", { name: "停用" }));
  fireEvent.click(
    within(screen.getByRole("dialog")).getByRole("button", { name: "停用" })
  );
  expect(await screen.findByText("已停用")).toBeInTheDocument();
  expect(update).toHaveBeenCalledWith("n", { enabled: false });
});
it("连续新增校区时不把新名称自动填成过滤条件", async () => {
  list.mockResolvedValue({ items: [north], total: 1 });
  create.mockResolvedValue({ id: "s", name: "南校区", enabled: true });
  show();
  await screen.findByText("北校区");
  fireEvent.click(screen.getByRole("button", { name: "新增校区" }));
  const dialog = within(screen.getByRole("dialog"));
  fireEvent.change(dialog.getByRole("textbox"), {
    target: { value: "南校区" }
  });
  fireEvent.click(dialog.getByRole("button", { name: "保存" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  expect(screen.getByRole("textbox", { name: "校区名称" })).toHaveValue("");
  expect(list).toHaveBeenLastCalledWith("", 1, 20, expect.any(AbortSignal));
});
