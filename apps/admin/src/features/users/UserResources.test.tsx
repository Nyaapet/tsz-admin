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
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserResources } from "./UserResources";
const state = vi.hoisted(() => ({
  keys: [] as string[],
  wallet: vi.fn(),
  entries: vi.fn(),
  identityDocuments: vi.fn(),
  identityFile: vi.fn()
}));
vi.mock("@/lib/auth", () => ({
  usePermission: (key: string) => state.keys.includes(key),
  api: { users: state }
}));
function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const view = () => (
    <QueryClientProvider client={client}>
      <UserResources userId="u1" userName="林老师" />
    </QueryClientProvider>
  );
  return { ...render(view()), view };
}
beforeEach(() => {
  vi.clearAllMocks();
  state.keys = [];
  state.wallet.mockResolvedValue({ balance: "9007199254740993" });
  state.entries.mockReset().mockResolvedValue({
    items: [
      {
        id: "1",
        delta: "100",
        balance_after: "123456",
        created_at: "2026-10-11T01:00:00Z"
      }
    ],
    pagination: { total: 1 },
    snapshot: "1"
  });
  state.identityDocuments.mockResolvedValue([]);
});
describe("用户资源独立授权", () => {
  it("未授权时不展示入口、不请求敏感资源", () => {
    mount();
    expect(screen.queryByText("查看天生币余额")).toBeNull();
    expect(screen.queryByText("查看天生币账单")).toBeNull();
    expect(screen.queryByText("查看身份证件")).toBeNull();
    expect(state.wallet).not.toHaveBeenCalled();
    expect(state.entries).not.toHaveBeenCalled();
    expect(state.identityDocuments).not.toHaveBeenCalled();
    expect(state.identityFile).not.toHaveBeenCalled();
  });
  it("首屏读取余额且保持大整数精度，撤权后立即隐藏", async () => {
    state.keys = ["users.read_coin_balance"];
    const result = mount();
    expect(
      await screen.findByText("9007199254740993 天生币")
    ).toBeInTheDocument();
    expect(state.entries).not.toHaveBeenCalled();
    state.keys = [];
    result.rerender(result.view());
    expect(screen.queryByText("9007199254740993 天生币")).toBeNull();
  });
  it("仅账单权限不显示缓存中的逐笔余额", async () => {
    state.keys = ["users.read_coin_entries"];
    mount();
    fireEvent.click(screen.getByRole("button", { name: "查看天生币账单" }));
    expect(await screen.findByText("100")).toBeInTheDocument();
    expect(screen.queryByText("123456")).toBeNull();
    expect(state.wallet).not.toHaveBeenCalled();
  });
  it("账单标明用户和收支方向，翻页保留快照与大整数原值", async () => {
    state.keys = ["users.read_coin_balance", "users.read_coin_entries"];
    const entry = {
      id: "txn1",
      source_type: "transfer",
      created_at: "2026-12-08T08:00:00Z",
      delta: "-7",
      balance_after: "9007199254740993"
    };
    let finishPage!: () => void;
    state.entries
      .mockResolvedValueOnce({
        items: [entry],
        pagination: { total: 11 },
        snapshot: "account-snapshot"
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finishPage = () =>
              resolve({
                items: [{ ...entry, id: "txn11", delta: "20" }],
                pagination: { total: 11 },
                snapshot: "account-snapshot"
              });
          })
      );
    mount();
    expect(state.entries).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "查看天生币账单" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "天生币账单" })
    );
    expect(dialog.getByText("林老师")).toBeVisible();
    expect(await dialog.findByRole("cell", { name: /支出\s*7/ })).toBeVisible();
    expect(
      dialog.getByRole("cell", { name: "9007199254740993" })
    ).toBeVisible();
    fireEvent.click(dialog.getByRole("button", { name: "第 2 页" }));
    expect(dialog.getByRole("button", { name: "第 2 页" })).toBeVisible();
    expect(dialog.getByRole("cell", { name: /支出\s*7/ })).toBeVisible();
    finishPage();
    expect(
      await dialog.findByRole("cell", { name: /收入\s*20/ })
    ).toBeVisible();
    expect(state.entries).toHaveBeenLastCalledWith("u1", {
      page: 2,
      page_size: 10,
      snapshot: "account-snapshot"
    });
  });
  it("账单加载失败只提示重试，不显示零条记录或空账单", async () => {
    state.keys = ["users.read_coin_entries"];
    state.entries.mockRejectedValueOnce(new Error("unavailable"));
    mount();
    fireEvent.click(screen.getByRole("button", { name: "查看天生币账单" }));
    const dialog = within(
      await screen.findByRole("dialog", { name: "天生币账单" })
    );
    expect(await dialog.findByText("账单加载失败")).toBeVisible();
    expect(dialog.queryByText(/共 0 条|暂无账单记录/)).toBeNull();
    fireEvent.click(dialog.getByRole("button", { name: "重试" }));
    expect(await dialog.findByText("100")).toBeVisible();
  });
  it("收回余额权限后，账单仍可打开但不显示先前读取的余额", async () => {
    state.keys = ["users.read_coin_balance", "users.read_coin_entries"];
    const result = mount();
    await screen.findByText("9007199254740993 天生币");
    state.keys = ["users.read_coin_entries"];
    result.rerender(result.view());
    fireEvent.click(screen.getByRole("button", { name: "查看天生币账单" }));
    expect(await screen.findByText("100")).toBeVisible();
    expect(screen.queryByText(/9007199254740993/)).toBeNull();
    expect(screen.queryByText("123456")).toBeNull();
    expect(state.wallet).toHaveBeenCalledOnce();
  });
  it("无认证材料显示空态，不请求原件", async () => {
    state.keys = ["users.read_identity"];
    mount();
    fireEvent.click(screen.getByRole("button", { name: "查看身份证件" }));
    await waitFor(() =>
      expect(screen.getByText("暂无已提交的身份证件")).toBeInTheDocument()
    );
    expect(state.identityDocuments).toHaveBeenCalledWith("u1");
    expect(state.identityFile).not.toHaveBeenCalled();
  });
});

function mockImageUrls() {
  const revoke = vi.fn();
  let seq = 0;
  class TestURL extends URL {
    static override createObjectURL = () => "blob:sample-" + ++seq;
    static override revokeObjectURL = revoke;
  }
  vi.stubGlobal("URL", TestURL);
  return revoke;
}

it("单面证件解码失败时支持原位重试，并释放损坏图片的临时地址", async () => {
  state.keys = ["users.read_identity"];
  state.identityDocuments.mockResolvedValue([
    { id: "front", kind: "id_front", content_type: "image/png", size_bytes: 7 }
  ]);
  state.identityFile.mockResolvedValue(
    new Blob(["sample"], { type: "image/png" })
  );
  const revoke = mockImageUrls();
  const view = mount();
  try {
    fireEvent.click(screen.getByRole("button", { name: "查看身份证件" }));
    const image = await screen.findByAltText("身份证人像面");
    expect(screen.queryByRole("radiogroup")).toBeNull();
    fireEvent.error(image);
    fireEvent.click(await screen.findByRole("button", { name: "重新读取" }));
    expect(await screen.findByAltText("身份证人像面")).toHaveAttribute(
      "src",
      "blob:sample-2"
    );
    expect(revoke).toHaveBeenCalledWith("blob:sample-1");
    expect(state.identityFile).toHaveBeenCalledTimes(2);
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});

it("证件弹窗使用分段控件切换两面，关闭释放图片，重新打开从第一面开始", async () => {
  state.keys = ["users.read_identity"];
  state.identityDocuments.mockResolvedValue([
    { id: "front", kind: "id_front", content_type: "image/png", size_bytes: 7 },
    { id: "back", kind: "id_back", content_type: "image/png", size_bytes: 7 }
  ]);
  state.identityFile.mockResolvedValue(
    new Blob(["sample"], { type: "image/png" })
  );
  const revoke = mockImageUrls();
  const view = mount();
  try {
    const open = screen.getByRole("button", { name: "查看身份证件" });
    await screen.findByText(/已提交/);
    expect(state.identityFile).not.toHaveBeenCalled();
    fireEvent.click(open);
    const dialog = within(
      await screen.findByRole("dialog", { name: "身份证件" })
    );
    expect(dialog.getByText("林老师")).toBeVisible();
    expect(await dialog.findByAltText("身份证人像面")).toBeVisible();
    expect(dialog.getByRole("radio", { name: "身份证人像面" })).toBeChecked();
    const back = dialog.getByRole("radio", { name: "身份证国徽面" });
    fireEvent.click(back);
    expect(back).toBeChecked();
    expect(dialog.getByAltText("身份证国徽面")).toBeVisible();
    expect(state.identityFile).toHaveBeenCalledTimes(2);
    fireEvent.click(dialog.getByRole("button", { name: "关闭" }));
    await waitFor(() => expect(revoke).toHaveBeenCalledTimes(2));
    fireEvent.click(open);
    expect(await screen.findByAltText("身份证人像面")).toBeVisible();
  } finally {
    view.unmount();
    vi.unstubAllGlobals();
  }
});

it("切换四语保留完成态资源与大整数原文", async () => {
  state.keys = [
    "users.read_coin_balance",
    "users.read_coin_entries",
    "users.read_identity"
  ];
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <QueryClientProvider client={client}>
        <UserResources userId="u1" />
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  await screen.findByText("9007199254740993 天生币");
  for (const locale of ["zh-Hant", "en-GB", "en-US"] as const) {
    view.rerender(content(locale));
    expect(state.wallet).toHaveBeenCalledTimes(1);
    expect(state.entries).not.toHaveBeenCalled();
    expect(state.identityDocuments).toHaveBeenCalledTimes(1);
    expect(state.identityFile).not.toHaveBeenCalled();
  }
  expect(screen.getByText("9007199254740993 coins")).toBeVisible();
  fireEvent.click(
    screen.getByRole("button", { name: "View identity documents" })
  );
  await screen.findByText("No identity documents submitted");
  view.rerender(content("zh-Hant"));
  expect(screen.getByText("尚無已提交的身分證件")).toBeVisible();
  expect(state.identityDocuments).toHaveBeenCalledExactlyOnceWith("u1");
  expect(state.identityFile).not.toHaveBeenCalled();
});

it("余额为一时使用单数，金额字符串不转为 Number", async () => {
  state.keys = ["users.read_coin_balance"];
  state.wallet.mockResolvedValue({ balance: "1" });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  render(
    <InterfaceI18nProvider locale="en-US">
      <QueryClientProvider client={client}>
        <UserResources userId="u1" />
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
  expect(await screen.findByText("1 coin")).toBeVisible();
});

it("已读取证件图片跨语言保持 blob 与文件身份，不重新下载", async () => {
  state.keys = ["users.read_identity"];
  state.identityDocuments.mockResolvedValue([
    {
      id: "file-owned",
      kind: "id_front",
      content_type: "image/png",
      size_bytes: 7
    }
  ]);
  state.identityFile.mockResolvedValue(
    new Blob(["fixture"], { type: "image/png" })
  );
  const oldCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL"),
    oldRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
  const create = vi.fn(() => "blob:owned-fixture"),
    revoke = vi.fn();
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    value: create
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    value: revoke
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <QueryClientProvider client={client}>
        <UserResources userId="u1" />
      </QueryClientProvider>
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  try {
    fireEvent.click(screen.getByRole("button", { name: "查看身份证件" }));
    const image = await screen.findByAltText("身份证人像面");
    view.rerender(content("en-US"));
    expect(screen.getByAltText("Identity card front")).toBe(image);
    expect(image).toHaveAttribute("src", "blob:owned-fixture");
    expect(state.identityFile).toHaveBeenCalledExactlyOnceWith(
      "u1",
      "file-owned",
      { signal: expect.any(AbortSignal) }
    );
    expect(create).toHaveBeenCalledTimes(1);
    expect(revoke).not.toHaveBeenCalled();
  } finally {
    view.unmount();
    if (oldCreate) Object.defineProperty(URL, "createObjectURL", oldCreate);
    else Reflect.deleteProperty(URL, "createObjectURL");
    if (oldRevoke) Object.defineProperty(URL, "revokeObjectURL", oldRevoke);
    else Reflect.deleteProperty(URL, "revokeObjectURL");
  }
});
