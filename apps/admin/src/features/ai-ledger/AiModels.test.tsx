import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { App } from "@nyaapet/ui/admin/overlays";
import { beforeEach, expect, it, vi } from "vitest";
import type { AiModelSelection, AiModelProbeReport } from "@tsz/types";
import { api } from "@/lib/auth";
import { AiModels } from "./AiModels";

vi.mock("@/lib/auth", () => ({
  api: {
    aiModels: {
      probeReport: vi.fn(),
      probeAll: vi.fn(),
      currentModel: vi.fn(),
      selectModel: vi.fn()
    }
  }
}));
const direct: AiModelSelection = {
  source: "direct",
  provider_id: "deepseek",
  model_id: "deepseek-flash"
};
const target: AiModelSelection = {
  source: "chatgpt",
  provider_id: "oaiapp_fixture",
  model_id: "fixture-model"
};
function report(): AiModelProbeReport {
  return {
    state: "completed",
    batch_id: "00000000-0000-0000-0000-000000000001",
    models: [
      {
        ...direct,
        name: "deepseek-flash（直连）",
        enabled: true,
        status: "available",
        cost: null
      },
      {
        ...target,
        name: "ChatGPT fixture（ChatGPT）",
        enabled: true,
        status: "available",
        cost: null
      },
      {
        source: "chatgpt",
        provider_id: "oaiapp_fixture",
        model_id: "disabled",
        name: "Disabled",
        enabled: false,
        status: "unavailable",
        error: "disabled",
        cost: null
      }
    ]
  };
}
beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(api.aiModels.currentModel).mockResolvedValue(direct);
  vi.mocked(api.aiModels.probeReport).mockResolvedValue(report());
  vi.mocked(api.aiModels.probeAll).mockResolvedValue(report());
  vi.mocked(api.aiModels.selectModel).mockResolvedValue(target);
});
function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } }
  });
  render(
    <App>
      <QueryClientProvider client={client}>
        <AiModels adminId="super-test" />
      </QueryClientProvider>
    </App>
  );
  return client;
}
async function ready(name = "deepseek-flash") {
  const region = await screen.findByRole("region", { name: "当前出题模型" });
  await within(region).findByText(name);
  await waitFor(() =>
    expect(screen.getByRole("combobox", { name: "出题模型" })).toBeEnabled()
  );
  return region;
}
async function chooseModel() {
  await ready();
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "出题模型" }));
  fireEvent.click(await screen.findByText("ChatGPT fixture（ChatGPT）"));
}
it("从 ChatGPT 切回 DeepSeek 直连时，只提交所选模型身份并独立重读", async () => {
  vi.mocked(api.aiModels.currentModel).mockResolvedValue(target);
  vi.mocked(api.aiModels.selectModel).mockResolvedValue(direct);
  mount();
  await ready("ChatGPT fixture");
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "出题模型" }));
  fireEvent.click(await screen.findByText("deepseek-flash（DeepSeek）"));
  expect(api.aiModels.selectModel).not.toHaveBeenCalled();
  vi.mocked(api.aiModels.currentModel).mockResolvedValue(direct);
  fireEvent.click(screen.getByRole("button", { name: "保存模型" }));
  await ready();
  expect(api.aiModels.selectModel).toHaveBeenCalledExactlyOnceWith(direct);
  expect(api.aiModels.currentModel).toHaveBeenCalledTimes(2);
  expect(
    screen.queryByRole("link", { name: "管理 ChatGPT 用量" })
  ).not.toBeInTheDocument();
});
it("切换到 ChatGPT 后重读并保留用量入口", async () => {
  mount();
  await chooseModel();
  vi.mocked(api.aiModels.currentModel).mockResolvedValue(target);
  fireEvent.click(screen.getByRole("button", { name: "保存模型" }));
  await ready("ChatGPT fixture");
  expect(api.aiModels.selectModel).toHaveBeenCalledExactlyOnceWith(target);
  expect(api.aiModels.currentModel).toHaveBeenCalledTimes(2);
  expect(
    screen.getByRole("link", { name: "管理 ChatGPT 用量" })
  ).toHaveAttribute("href", "https://chatgpt.com/settings/usage");
});
it("保存失败保留当前模型和选择，目录失败可刷新", async () => {
  vi.mocked(api.aiModels.selectModel).mockRejectedValue(
    new Error("unavailable")
  );
  mount();
  await chooseModel();
  fireEvent.click(screen.getByRole("button", { name: "保存模型" }));
  await screen.findByText("模型保存失败，请刷新后重试。");
  expect(within(await ready()).getByText("deepseek-flash")).toBeVisible();
  expect(screen.getByRole("button", { name: "保存模型" })).toBeEnabled();
  vi.mocked(api.aiModels.probeReport).mockRejectedValueOnce(
    new Error("unavailable")
  );
  fireEvent.click(screen.getByRole("button", { name: "刷新模型" }));
  await screen.findByText("模型列表读取失败，请刷新。");
});
it("当前模型未知时不能保存", async () => {
  vi.mocked(api.aiModels.currentModel).mockRejectedValue(
    new Error("unavailable")
  );
  mount();
  await screen.findByText("当前模型读取失败，请刷新。");
  expect(screen.getByRole("button", { name: "保存模型" })).toBeDisabled();
  expect(api.aiModels.selectModel).not.toHaveBeenCalled();
});
it("未经测试的模型不可选，测试仅由明确点击触发", async () => {
  const pending = report();
  pending.state = "idle";
  pending.batch_id = null;
  pending.models = pending.models.map((model) => ({
    ...model,
    status: "unverified"
  }));
  vi.mocked(api.aiModels.probeReport).mockResolvedValue(pending);
  mount();
  await ready();
  expect(api.aiModels.probeAll).not.toHaveBeenCalled();
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "出题模型" }));
  fireEvent.click(await screen.findByText("ChatGPT fixture（ChatGPT）"));
  expect(screen.getByRole("button", { name: "保存模型" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "测试模型" }));
  await waitFor(() => expect(api.aiModels.probeAll).toHaveBeenCalledTimes(1));
  expect(api.aiModels.selectModel).not.toHaveBeenCalled();
  expect(within(await ready()).getByText("deepseek-flash")).toBeVisible();
});
it("enabled 为 true 但测试失败的模型保持禁选", async () => {
  const failed = report();
  failed.models = failed.models.map((model) =>
    model.model_id === "fixture-model"
      ? {
          ...model,
          status: "unavailable",
          http_status: 503,
          error: "request_failed"
        }
      : model
  );
  vi.mocked(api.aiModels.probeReport).mockResolvedValue(failed);
  mount();
  await ready();
  fireEvent.mouseDown(screen.getByRole("combobox", { name: "出题模型" }));
  fireEvent.click(await screen.findByText("ChatGPT fixture（ChatGPT）"));
  expect(screen.getByRole("button", { name: "保存模型" })).toBeDisabled();
  expect(api.aiModels.selectModel).not.toHaveBeenCalled();
});
it("早发目录请求不能覆盖新测试批次，运行中继续轮询", async () => {
  let resolveOld!: (value: AiModelProbeReport) => void;
  const oldRequest = new Promise<AiModelProbeReport>((resolve) => {
    resolveOld = resolve;
  });
  const next = report();
  next.batch_id = "00000000-0000-0000-0000-000000000002";
  next.state = "running";
  next.models = next.models.map((model) => ({
    ...model,
    status: "unverified"
  }));
  vi.mocked(api.aiModels.probeReport)
    .mockResolvedValueOnce(report())
    .mockReturnValueOnce(oldRequest)
    .mockResolvedValue(next);
  vi.mocked(api.aiModels.probeAll).mockResolvedValue(next);
  const client = mount();
  await ready();
  fireEvent.click(screen.getByRole("button", { name: "刷新模型" }));
  await waitFor(() =>
    expect(api.aiModels.probeReport).toHaveBeenCalledTimes(2)
  );
  fireEvent.click(screen.getByRole("button", { name: "测试模型" }));
  await screen.findByRole("button", { name: /测试中/ });
  await act(async () => {
    resolveOld(report());
    await oldRequest;
  });
  await waitFor(() => expect(client.isFetching()).toBe(0));
  expect(
    client.getQueryData<AiModelProbeReport>([
      "ai-models",
      "super-test",
      "probes"
    ])?.batch_id
  ).toBe(next.batch_id);
  expect(screen.getByRole("button", { name: /测试中/ })).toBeVisible();
});

it("同名模型按 ID 区分并可按 ID 搜索和保存", async () => {
  const first = {
    ...report().models[1]!,
    name: "Shared name",
    model_id: "model-one"
  };
  const second = { ...first, model_id: "model-two" };
  vi.mocked(api.aiModels.probeReport).mockResolvedValue({
    ...report(),
    models: [report().models[0]!, first, second]
  });
  mount();
  await ready();
  const picker = screen.getByRole("combobox", { name: "出题模型" });
  fireEvent.mouseDown(picker);
  await screen.findByText("Shared name（ChatGPT） / model-one");
  fireEvent.change(picker, { target: { value: "model-two" } });
  const option = await screen.findByText("Shared name（ChatGPT） / model-two");
  expect(
    screen.queryByText("Shared name（ChatGPT） / model-one")
  ).not.toBeInTheDocument();
  fireEvent.click(option);
  vi.mocked(api.aiModels.currentModel).mockResolvedValue(second);
  fireEvent.click(screen.getByRole("button", { name: "保存模型" }));
  await ready("Shared name");
  expect(api.aiModels.selectModel).toHaveBeenCalledExactlyOnceWith({
    source: second.source,
    provider_id: second.provider_id,
    model_id: second.model_id
  });
});

it("模型从目录消失时不将其诊断为账号退出", async () => {
  vi.mocked(api.aiModels.currentModel).mockResolvedValue(target);
  vi.mocked(api.aiModels.probeReport).mockResolvedValue({
    ...report(),
    models: []
  });
  mount();
  await ready("fixture-model");
  expect(
    screen.queryByText("当前模型的账号未连接，请到模型账号检查。")
  ).not.toBeInTheDocument();
  expect(screen.getByText("当前模型不可用，请重新测试或选择。")).toBeVisible();
});
