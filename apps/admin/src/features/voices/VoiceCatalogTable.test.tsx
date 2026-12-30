import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import type { InterfaceLocale } from "@tsz/shared/i18n";
import {
  fireEvent,
  isInaccessible,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";

import type { AdminSpeechVoice, AdminSpeechVoiceMetadata } from "@tsz/types";
import { describe, expect, it, vi } from "vitest";
import { VoiceCatalogTable } from "./VoiceCatalogTable";

const metadata: AdminSpeechVoiceMetadata = {
  provider_voice_id: "en-GB-SoniaNeural",
  model: "neural",
  age_group: "Adult",
  description: "A gentle and soft voice.",
  personalities: ["Gentle", "Soft"],
  scenarios: ["Narration", "News"],
  roles: [],
  source_url: "https://speech.microsoft.com/portal/voicegallery",
  checked_at: "2026-10-25T13:03:39Z"
};
const sonia: AdminSpeechVoice = {
  alias: "sonia",
  display_name: "Sonia",
  locale: "en-GB",
  gender: "female",
  is_common: true,
  metadata,
  capabilities: {
    styles: ["cheerful"],
    min_rate_percent: -50,
    max_rate_percent: 100,
    min_pitch_semitones: -12,
    max_pitch_semitones: 12
  }
};
const voices: AdminSpeechVoice[] = [
  sonia,
  {
    ...sonia,
    alias: "ana",
    display_name: "Ana",
    locale: "en-US",
    is_common: false,
    metadata: {
      ...metadata,
      provider_voice_id: "en-US-AnaNeural",
      age_group: "Child",
      scenarios: ["Audiobook", "Narration"],
      personalities: ["Curious"]
    }
  },
  {
    ...sonia,
    alias: "ava",
    display_name: "Ava",
    locale: "en-US",
    metadata: {
      ...metadata,
      provider_voice_id: "en-US-AvaMultilingualNeural",
      model: "multilingual",
      age_group: "YoungAdult",
      scenarios: ["News"],
      roles: ["YoungAdultFemale"]
    }
  },
  {
    ...sonia,
    alias: "unknown",
    display_name: "Unknown",
    gender: "",
    metadata: undefined
  }
];
function mount(items = voices) {
  return render(
    <VoiceCatalogTable
      voices={items}
      metadata={
        new Map([
          [
            "sonia",
            {
              voice_alias: "sonia",
              description_zh: "共享介绍",
              description_revision: 2,
              notes: "适合慢读",
              personal_revision: 3,
              parameters: null
            }
          ]
        ])
      }
      loading={false}
      settingsPending={false}
      canGenerate
      validText
      pendingVoice={null}
      onAudition={vi.fn()}
      onDetails={vi.fn()}
    />
  );
}
function names(container: HTMLElement) {
  return Array.from(
    container.querySelectorAll("tbody button[aria-label^='试听 ']")
  ).map((node) => node.getAttribute("aria-label")!.slice(3));
}
// AntD 为测量列宽复制了隐藏表头；只检查已命中的控件，避免全表计算角色名称。
function visibleControl(label: string) {
  const matches = screen
    .getAllByLabelText(label)
    .filter((node) => !isInaccessible(node));
  expect(matches).toHaveLength(1);
  return matches[0]!;
}
function resetFilters() {
  fireEvent.click(screen.getByRole("button", { name: "重置" }));
}
async function select(label: string, option: string) {
  if (!screen.queryByRole("combobox", { name: label }))
    fireEvent.click(screen.getByRole("button", { name: /更多筛选/ }));
  const input = await waitFor(() => visibleControl(label));
  fireEvent.mouseDown(input);
  const content = await waitFor(() => {
    const match = Array.from(
      document.querySelectorAll(
        ".ui-select-dropdown:not(.ui-select-dropdown-hidden) .ui-select-item-option-content"
      )
    ).find((node) => node.textContent === option)!;
    expect(match).toBeDefined();
    return match;
  });
  fireEvent.click(content);
  fireEvent.keyDown(input, { key: "Escape" });
}

describe("音色目录表格", () => {
  it("编辑期间固定分页结果，目录刷新仍更新单元格，结束编辑后恢复排序", () => {
    const items = Array.from({ length: 12 }, (_, index) => ({
      ...sonia,
      alias: `voice-${index + 1}`,
      display_name: `Voice ${index + 1}`
    }));
    const table = (current: AdminSpeechVoice[], editing: boolean) => (
      <VoiceCatalogTable
        voices={current}
        metadata={new Map()}
        metadataEditing={editing}
        loading={false}
        settingsPending={false}
        canGenerate
        validText
        pendingVoice={null}
        onAudition={vi.fn()}
        onDetails={vi.fn()}
      />
    );
    const { container, rerender } = render(table(items, false));
    fireEvent.click(screen.getByTitle("2"));
    expect(names(container)).toEqual(["Voice 11", "Voice 12"]);
    fireEvent.click(screen.getByRole("button", { name: "列设置" }));
    expect(screen.getByRole("region", { name: "表格列设置" })).toBeVisible();
    rerender(table(items, true));
    expect(screen.getByRole("button", { name: "列设置" })).toBeDisabled();
    expect(screen.queryByRole("region", { name: "表格列设置" })).toBeNull();
    const refreshed = [
      { ...sonia, alias: "new-voice", display_name: "Voice 0" },
      ...items.map((voice) =>
        voice.alias === "voice-12"
          ? { ...voice, display_name: "Aardvark" }
          : voice
      )
    ];
    rerender(table(refreshed, true));
    expect(names(container)).toEqual(["Voice 11", "Aardvark"]);
    expect(screen.getByRole("searchbox", { name: "搜索音色" })).toBeDisabled();
    expect(screen.getByText("共 12 个音色")).toBeVisible();
    expect(visibleControl("名称排序")).toBeDisabled();
    expect(visibleControl("年龄排序")).toBeDisabled();
    rerender(table(refreshed, false));
    expect(screen.getByRole("button", { name: "列设置" })).toBeEnabled();
    expect(screen.queryByRole("region", { name: "表格列设置" })).toBeNull();
    expect(names(container)).toEqual(["Voice 9", "Voice 10", "Voice 11"]);
    expect(screen.getByRole("searchbox", { name: "搜索音色" })).toBeEnabled();
    expect(screen.getByText("共 13 个音色")).toBeVisible();
  });

  it("一个搜索入口查找名称、官方特征、共享介绍和听感，清除后恢复", () => {
    const { container } = mount();
    const search = screen.getByRole("searchbox", { name: "搜索音色" });
    for (const value of ["sonia", "gentle", "慢读", "共享介绍"]) {
      fireEvent.change(search, { target: { value } });
      expect(names(container)).toContain("Sonia");
    }
    fireEvent.change(search, { target: { value: "missing" } });
    expect(screen.getByText("未找到符合条件的数据")).toBeVisible();
    resetFilters();
    expect(names(container)).toHaveLength(4);
  });

  it("语言中英原文搜索和官方地区、人工口音相互独立", async () => {
    const { container } = mount([
      {
        ...sonia,
        alias: "luna",
        display_name: "Luna",
        locale: "en-SG",
        accent: "gb"
      },
      {
        ...sonia,
        alias: "wayne",
        display_name: "Wayne",
        locale: "en-SG",
        accent: "none"
      }
    ]);
    for (const text of ["英语", "English", "en-SG"]) {
      fireEvent.change(screen.getByRole("searchbox", { name: "搜索音色" }), {
        target: { value: text }
      });
      expect(names(container)).toHaveLength(2);
    }
    await select("官方地区", "新加坡");
    fireEvent.click(screen.getByRole("button", { name: "英式" }));
    expect(names(container)).toEqual(["Luna"]);
  });

  it("展开模型筛选直接应用，清除时重置", async () => {
    const { container } = mount();
    fireEvent.click(screen.getByRole("button", { name: "更多筛选" }));
    expect(screen.getByRole("combobox", { name: "模型" })).toBeVisible();
    await select("模型", "Multilingual");
    expect(names(container)).toEqual(["Ava"]);
    resetFilters();
    expect(names(container)).toHaveLength(4);
  });

  it("场景多选取并集，与地区、模型及风格交叉筛选", async () => {
    const { container } = mount();
    await select("推荐场景", "新闻");
    await select("推荐场景", "有声书");
    expect(names(container)).toEqual(["Ava", "Sonia", "Ana"]);
    await select("官方地区", "美国");
    expect(names(container)).toEqual(["Ava", "Ana"]);
    await select("模型", "Multilingual");
    await select("可选风格", "愉快");
    expect(names(container)).toEqual(["Ava"]);
  });

  it("角色单选切换会替换旧条件，并区分无与未知", async () => {
    const { container } = mount();
    await select("可选角色", "无");
    expect(names(container)).toEqual(["Sonia", "Ana"]);
    await select("可选角色", "未提供");
    expect(names(container)).toEqual(["Unknown"]);
  });

  it("风格单选替换旧条件，与角色组合，分别清空恢复全部", async () => {
    const { container } = mount([
      sonia,
      { ...voices[1]!, capabilities: { ...sonia.capabilities, styles: [] } },
      {
        ...voices[2]!,
        capabilities: { ...sonia.capabilities, styles: ["sad"] }
      }
    ]);
    await select("可选风格", "愉快");
    expect(names(container)).toEqual(["Sonia"]);
    await select("可选风格", "悲伤");
    expect(names(container)).toEqual(["Ava"]);
    await select("可选角色", "无");
    expect(names(container)).toEqual([]);
    const clear = (label: string) => {
      const control = visibleControl(label).closest(".ui-select")!;
      fireEvent.click(control.querySelector(".ui-select-clear")!);
    };
    clear("可选风格");
    expect(names(container)).toEqual(["Sonia", "Ana"]);
    clear("可选角色");
    expect(names(container)).toEqual(["Ava", "Sonia", "Ana"]);
  });

  it("名称排序可切换方向，并与年龄筛选联动", async () => {
    const { container } = mount();
    fireEvent.click(visibleControl("名称排序"));
    expect(names(container)).toEqual(["Ana", "Ava", "Sonia", "Unknown"]);
    fireEvent.click(visibleControl("名称排序"));
    expect(names(container)).toEqual(["Unknown", "Sonia", "Ava", "Ana"]);
    fireEvent.click(visibleControl("名称排序"));
    expect(names(container)).toEqual(["Ava", "Sonia", "Unknown", "Ana"]);
    fireEvent.click(visibleControl("名称排序"));
    expect(names(container)).toEqual(["Ana", "Ava", "Sonia", "Unknown"]);
    await select("年龄组", "儿童");
    expect(names(container)).toEqual(["Ana"]);
  });

  it("年龄排序可切换方向，未知项都在末尾，切换名称排序后清除年龄排序状态", () => {
    const { container } = mount();
    fireEvent.click(visibleControl("年龄排序"));
    expect(names(container)).toEqual(["Ana", "Ava", "Sonia", "Unknown"]);
    fireEvent.click(visibleControl("年龄排序"));
    expect(names(container)).toEqual(["Sonia", "Ava", "Ana", "Unknown"]);
    expect(visibleControl("年龄排序").closest("th")).toHaveAttribute(
      "aria-sort",
      "descending"
    );
    fireEvent.click(visibleControl("名称排序"));
    expect(visibleControl("年龄排序").closest("th")).toHaveAttribute(
      "aria-sort",
      "none"
    );
    expect(names(container)).toEqual(["Ana", "Ava", "Sonia", "Unknown"]);
  });

  it("旧 API 缺资料时仍可试听，只展示真实模型选项，并区分官方原文和人工资料", async () => {
    const { container } = mount();
    const unknown = screen.getByLabelText("试听 Unknown").closest("tr")!;
    expect(within(unknown).getByText("年龄未提供")).toBeVisible();
    expect(screen.getByLabelText("试听 Unknown")).toBeEnabled();
    await select("模型", "Neural");
    expect(screen.queryByText("HD Omni")).toBeNull();
    expect(screen.queryByText("Neural HD")).toBeNull();
    expect(screen.queryByText("HD Flash · 普通高清")).toBeNull();
    expect(names(container)).toEqual(["Sonia", "Ana"]);
    expect(screen.getByText("共享介绍")).toBeVisible();
    expect(screen.getByText("我的听感：适合慢读")).toBeVisible();
  });
});

it("界面语言切换保留目录筛选、搜索与音色身份，不触发试听或编辑", async () => {
  const onAudition = vi.fn(),
    onDetails = vi.fn();
  const info = new Map([
    [
      "sonia",
      {
        voice_alias: "sonia",
        description_zh: "共享介绍",
        description_revision: 2,
        notes: "适合慢读",
        personal_revision: 3,
        parameters: null
      }
    ]
  ]);
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <VoiceCatalogTable
        voices={voices}
        metadata={info}
        loading={false}
        settingsPending={false}
        canGenerate
        validText
        pendingVoice={null}
        onAudition={onAudition}
        onDetails={onDetails}
      />
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  await select("推荐场景", "新闻");
  const search = visibleControl("搜索音色");
  fireEvent.change(search, { target: { value: "溫柔" } });
  expect(names(view.container)).toEqual(["Ava", "Sonia"]);
  for (const locale of ["en-GB", "zh-Hant", "en-US", "zh-Hans"] as const) {
    view.rerender(content(locale));
    expect(search).toHaveValue("溫柔");
    expect(
      [...view.container.querySelectorAll("tbody tr[data-row-key]")].map(
        (row) => row.getAttribute("data-row-key")
      )
    ).toEqual(["ava", "sonia"]);
    expect(screen.getByText("共享介绍")).toBeVisible();
    expect(onAudition).not.toHaveBeenCalled();
    expect(onDetails).not.toHaveBeenCalled();
  }
});

it("下拉检索词在切换语言后仍能匹配默认风格，不改变选择或触发操作", async () => {
  const onAudition = vi.fn(),
    onDetails = vi.fn();
  const data = new Map();
  const content = (locale: InterfaceLocale) => (
    <InterfaceI18nProvider locale={locale}>
      <VoiceCatalogTable
        voices={voices}
        metadata={data}
        loading={false}
        settingsPending={false}
        canGenerate
        validText
        pendingVoice={null}
        onAudition={onAudition}
        onDetails={onDetails}
      />
    </InterfaceI18nProvider>
  );
  const view = render(content("zh-Hans"));
  fireEvent.click(screen.getByRole("button", { name: "更多筛选" }));
  const input = visibleControl("可选风格");
  fireEvent.mouseDown(input);
  fireEvent.change(input, { target: { value: "默认" } });
  await waitFor(() =>
    expect(
      document.querySelector('.ui-select-item-option[title="默认"]')
    ).not.toBeNull()
  );
  view.rerender(content("en-GB"));
  expect(input).toBeInTheDocument();
  expect(input).toHaveValue("默认");
  await waitFor(() =>
    expect(
      document.querySelector('.ui-select-item-option[title="Default"]')
    ).not.toBeNull()
  );
  expect(onAudition).not.toHaveBeenCalled();
  expect(onDetails).not.toHaveBeenCalled();
});

it("独立筛选与单层表头，复选口音并同步命中统计", () => {
  const { container } = mount([
    ...voices,
    { ...sonia, locale: "ja-JP", alias: "other", display_name: "Other" }
  ]);
  expect(container.querySelector("thead .ui-select")).toBeNull();
  const totals = screen.getByLabelText("音色统计");
  expect(totals).toHaveTextContent("音色5英式2美式2不归类1");
  fireEvent.click(screen.getByRole("button", { name: "英式" }));
  expect(totals).toHaveTextContent("音色2英式2美式0不归类0");
  fireEvent.click(screen.getByRole("button", { name: "美式" }));
  expect(names(container)).toHaveLength(4);
  fireEvent.click(screen.getByRole("button", { name: "全部口音" }));
  expect(names(container)).toHaveLength(5);
});

it("收起更多筛选保留多值，逐项移除时不清空其他条件", async () => {
  const { container } = mount();
  await select("推荐场景", "新闻");
  await select("推荐场景", "有声书");
  fireEvent.click(screen.getByRole("button", { name: "收起筛选" }));
  expect(names(container)).toHaveLength(3);
  fireEvent.click(screen.getByRole("button", { name: /移除.*新闻/ }));
  expect(names(container)).toEqual(["Ana"]);
  expect(screen.getByRole("button", { name: /移除.*有声书/ })).toBeVisible();
});

function openColumnSettings() {
  const toolbar = screen.getByRole("group", { name: "表格操作" });
  fireEvent.click(within(toolbar).getByRole("button", { name: "列设置" }));
  return within(screen.getByRole("region", { name: "表格列设置" }));
}
function columnNames() {
  return screen.getAllByRole("columnheader").map((cell) => cell.textContent);
}
const storageKey = "tsz:admin:table-columns:v1:voice-library";

it("与词库复用即时列设置，保留固定首尾列、筛选和排序，重载后能恢复默认", () => {
  const view = mount();
  const initial = columnNames();
  fireEvent.click(visibleControl("名称排序"));
  fireEvent.change(screen.getByRole("searchbox"), {
    target: { value: "Sonia" }
  });
  const panel = openColumnSettings();
  expect(panel.queryByRole("checkbox", { name: "音色" })).toBeNull();
  expect(panel.queryByRole("checkbox", { name: "操作" })).toBeNull();
  expect(panel.getByText("6 / 10 列")).toBeVisible();
  fireEvent.click(panel.getByRole("checkbox", { name: "音色 ID" }));
  expect(columnNames().at(-2)).toBe("音色 ID");
  fireEvent.keyDown(panel.getByRole("button", { name: "拖动模型排序" }), {
    key: "ArrowUp"
  });
  expect(columnNames().slice(-4)).toEqual([
    "模型",
    "推荐场景",
    "音色 ID",
    "操作"
  ]);
  fireEvent.click(
    within(panel.getByRole("radiogroup", { name: "模型固定位置" })).getByRole(
      "radio",
      { name: "左侧" }
    )
  );
  fireEvent.click(
    within(
      panel.getByRole("radiogroup", { name: "口音归属固定位置" })
    ).getByRole("radio", { name: "右侧" })
  );
  const order = columnNames();
  expect(order.slice(0, 2)).toEqual(["音色", "模型"]);
  expect(order.slice(-2)).toEqual(["口音归属", "操作"]);
  expect(names(view.container)).toEqual(["Sonia"]);
  expect(visibleControl("名称排序").closest("th")).toHaveAttribute(
    "aria-sort",
    "ascending"
  );
  view.unmount();
  mount();
  expect(columnNames()).toEqual(order);
  expect(screen.getByRole("columnheader", { name: "模型" })).toHaveClass(
    "ui-table-cell-fix-start"
  );
  expect(screen.getByRole("columnheader", { name: "口音归属" })).toHaveClass(
    "ui-table-cell-fix-end"
  );
  fireEvent.click(
    openColumnSettings().getByRole("button", { name: "恢复默认" })
  );
  expect(columnNames()).toEqual(initial);
  expect(localStorage.getItem(storageKey)).toBeNull();
});

it("旧版显隐偏好继续有效，固定列超宽时只在当前窗口临时解除吸附", () => {
  const preferences = JSON.stringify([
    { key: "id", visible: true, fixed: "left" },
    { key: "age", visible: false, fixed: false },
    { key: "description", visible: true, fixed: "right" }
  ]);
  localStorage.setItem(storageKey, preferences);
  const width = vi
    .spyOn(HTMLElement.prototype, "clientWidth", "get")
    .mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("voice-catalog") ? 650 : 0;
    });
  try {
    const view = mount();
    expect(columnNames()).not.toContain("年龄组");
    expect(columnNames()).toContain("音色 ID");
    expect(openColumnSettings().getByText(/固定列超出可视宽度/)).toBeVisible();
    expect(
      screen.getByRole("columnheader", { name: "音色 ID" })
    ).not.toHaveClass("ui-table-cell-fix-start");
    expect(localStorage.getItem(storageKey)).toBe(preferences);
    view.unmount();
    width.mockRestore();
    mount();
    expect(screen.getByRole("columnheader", { name: "音色 ID" })).toHaveClass(
      "ui-table-cell-fix-start"
    );
  } finally {
    width.mockRestore();
    localStorage.removeItem(storageKey);
  }
});
