import { VoiceDialog } from "../dialog";
import { OnlineVoiceDraftContext } from "../onlineVoiceDraft";
import { InterfaceI18nProvider } from "@tsz/shared/i18n/react";
import { LocalVoicePool } from "./LocalVoicePool";
import { App } from "@nyaapet/ui/admin/overlays";
import { useCallback, useState } from "react";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within
} from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type {
  AudioAsset,
  AudioUploadAdapter,
  VoiceOption,
  VoicePreviewAdapter,
  VoicePreviewResult,
  VoiceProfile,
  VoiceRecommendation,
  VoiceSetting,
  VoiceEditorProps
} from "@nyaapet/tsz-frontend-core/voice/types";
import { VoiceEditor } from "./VoiceEditor";

const options: VoiceOption[] = [
  {
    id: "a",
    provider: "azure",
    providerVoiceId: "en-GB-ANeural",
    displayName: "Alpha 阿尔法",
    label: "Alpha",
    locale: "en-GB",
    accent: "gb",
    gender: "female",
    styles: ["neutral", "cheerful"],
    supportsRate: true,
    supportsPitch: true,
    supportsVolume: true,
    supportsStyleDegree: true,
    roles: ["Girl"],
    isDefault: false,
    rateRange: { min: -50, max: 100 }
  },
  {
    id: "b",
    provider: "azure",
    providerVoiceId: "en-GB-BNeural",
    displayName: "Beta",
    label: "Beta",
    locale: "en-GB",
    accent: "gb",
    gender: "female",
    styles: [],
    supportsRate: true,
    supportsPitch: true,
    isDefault: false
  },
  {
    id: "us",
    provider: "azure",
    providerVoiceId: "en-US-USNeural",
    displayName: "American",
    label: "American",
    locale: "en-US",
    accent: "us",
    gender: "male",
    styles: [],
    supportsRate: true,
    supportsPitch: true,
    isDefault: false
  }
];
const flash: VoiceOption = {
  ...options[2]!,
  id: "flash",
  providerVoiceId: "en-US-Jimmie:DragonHDFlashLatestNeural",
  displayName: "Jimmie HD Flash",
  label: "Jimmie",
  supportsRate: false,
  supportsPitch: false,
  supportsVolume: false,
  supportsPause: false,
  supportsPhoneme: false,
  rateRange: { min: 0, max: 0 },
  pitchRange: { min: 0, max: 0 }
};
const version = (id: string, rate = 0): VoiceSetting => ({
  voice_id: id,
  version_id: `${id}-version`,
  version_name: id,
  enabled: true,
  rate_percent: rate,
  locale: id === "us" ? "en-US" : "en-GB"
});
const pool = (voices: VoiceSetting[]): VoiceProfile => ({
  voices,
  dubbing: { area: "meaning", uk: { mode: "local" }, us: { mode: "local" } }
});
const recommendation = (id: string, pair: string): VoiceRecommendation => ({
  id: `${pair}-${id}`,
  groupId: "group",

  name: pair,
  groupName: "释义组",
  locale: id === "us" ? "en-US" : "en-GB",
  setting: { voice_id: id, enabled: true, rate_percent: -10 }
});
class AudioMock extends EventTarget {
  static instances: AudioMock[] = [];
  constructor(readonly src = "") {
    super();
    AudioMock.instances.push(this);
  }
  currentTime = 0;
  duration = 2;
  paused = true;
  playbackRate = 1;
  play = vi.fn(async () => {
    this.paused = false;
    this.dispatchEvent(new Event("play"));
  });
  pause = vi.fn(() => {
    this.paused = true;
    this.dispatchEvent(new Event("pause"));
  });
}
beforeEach(() => {
  AudioMock.instances = [];
  vi.stubGlobal("Audio", AudioMock);
});
function adapter(
  synthesize = vi.fn().mockResolvedValue({
    audioUrl: "blob:audio",
    expiresAt: "2099-01-01",
    cached: false
  })
): VoicePreviewAdapter {
  return { listVoices: vi.fn().mockResolvedValue(options), synthesize };
}

function Harness({
  initial = pool([version("a"), version("us")]),
  preview = adapter(),
  recommendations = [],
  onProfile = vi.fn(),
  readOnly = false,
  target = "target-a",
  content = { version: 2 as const, text: "hello", annotations: [] },
  audioAssets,
  audioAdapter,
  onAssets,
  mode,
  locale,
  renderActions
}: {
  initial?: VoiceProfile;
  preview?: VoicePreviewAdapter;
  recommendations?: VoiceRecommendation[];
  onProfile?: (profile: VoiceProfile) => void;
  readOnly?: boolean;
  target?: string;
  content?: { version: 2; text: string; annotations: [] };
  audioAssets?: AudioAsset[];
  audioAdapter?: AudioUploadAdapter;
  onAssets?: (assets: AudioAsset[]) => void;
  mode?: VoiceEditorProps["mode"];
  locale?: `en-${string}`;
  renderActions?: VoiceEditorProps["renderActions"];
}) {
  const [profile, setProfile] = useState(initial);
  const loadRecommendations = useCallback(
    async () => recommendations,
    [recommendations]
  );
  return (
    <App>
      <VoiceEditor
        mode={mode}
        renderActions={renderActions}
        locale={locale}
        value={content}
        onChange={vi.fn()}
        voiceProfile={profile}
        onVoiceProfileChange={(next) => {
          setProfile(next);
          onProfile(next);
        }}
        previewAdapter={preview}
        audioAssets={audioAssets}
        onAudioAssetsChange={onAssets}
        audioUploadAdapter={audioAdapter}
        loadRecommendations={loadRecommendations}
        recommendationArea="meaning"
        readOnly={readOnly}
        contextLabel="释义编辑"
        inputDataAttributes={{
          "data-v3-node-id": target,
          "data-v3-field": "definition"
        }}
      />
    </App>
  );
}
async function detail(name = "a") {
  const button = await screen.findByLabelText(`修改 ${name}`);
  await waitFor(() => {
    expect(button).toBeEnabled();
    expect(button).toBeVisible();
    expect(button.closest('[aria-hidden="true"], [inert]')).toBeNull();
  });
  fireEvent.click(button);
  const dialog = await screen.findByRole("dialog");
  await waitFor(() => expect(dialog).toBeVisible());
  return dialog;
}

function dialogButton(dialog: HTMLElement, text: string | RegExp) {
  const button = within(dialog)
    .getByText(text)
    .closest<HTMLButtonElement>("button")!;
  expect(button).toBeVisible();
  return button;
}

function dialogField(dialog: HTMLElement, label: string) {
  const input = within(dialog).getByLabelText(label);
  expect(input).toBeVisible();
  return input;
}

function generatedAsset(id: string): AudioAsset {
  return {
    id,
    locale: "en-GB",
    gender: "female",
    content_type: "audio/mpeg",
    size_bytes: 128,
    original_name: `${id}.mp3`,
    created_at: "2026-11-03T00:00:00Z"
  };
}

describe("新版局部主页和唯一声音草稿", () => {
  it("音色目录加载状态留在标题内，就绪后保留已展开的搜索输入", async () => {
    let finish!: (voices: VoiceOption[]) => void;
    const preview = adapter();
    vi.mocked(preview.listVoices).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    render(<Harness initial={pool([])} preview={preview} />);
    const title = screen.getByText("完整音色目录").closest("summary")!;
    expect(
      await screen.findByLabelText("正在加载音色目录")
    ).toBeInTheDocument();
    expect(within(title).getByRole("status")).toBeInTheDocument();
    fireEvent.click(title);
    const search = screen.getByRole("searchbox", { name: "英式女声目录搜索" });
    fireEvent.change(search, { target: { value: "Alpha" } });
    await act(async () => finish(options));
    expect(screen.getByRole("searchbox", { name: "英式女声目录搜索" })).toBe(
      search
    );
    expect(search).toHaveValue("Alpha");
    expect(within(title).queryByRole("status")).not.toBeInTheDocument();
    expect(await screen.findByLabelText("选用 Alpha 阿尔法")).toBeVisible();
  });

  it("推荐可多选、逐项取消，序列化后重新打开仍保留勾选", async () => {
    const onProfile = vi.fn();
    const recommendations = [
      recommendation("a", "第一套"),
      recommendation("b", "第二套")
    ];
    const view = render(
      <Harness
        initial={pool([])}
        recommendations={recommendations}
        onProfile={onProfile}
        locale="en-GB"
      />
    );
    const recommendationTable = await screen.findByRole("table");
    expect(recommendationTable).toBeVisible();
    expect(recommendationTable.closest(".ui-table-wrapper")).toHaveClass(
      "ui-table-rounded-rows"
    );
    const first = await screen.findByRole("checkbox", { name: "第一套" });
    const second = screen.getByRole("checkbox", { name: "第二套" });
    fireEvent.click(first);
    fireEvent.click(second);
    expect(first).toBeChecked();
    expect(second).toBeChecked();
    const saved = JSON.parse(
      JSON.stringify(onProfile.mock.calls.at(-1)![0])
    ) as VoiceProfile;
    expect(
      saved.voices.filter((item) => item.enabled).map((item) => item.voice_id)
    ).toEqual(["a", "b"]);
    view.unmount();
    render(
      <Harness
        initial={saved}
        recommendations={recommendations}
        onProfile={onProfile}
        locale="en-GB"
      />
    );
    const reopened = await screen.findByRole("checkbox", { name: "第一套" });
    expect(reopened).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "第二套" })).toBeChecked();
    fireEvent.click(reopened);
    expect(screen.getByRole("checkbox", { name: "第二套" })).toBeChecked();
    expect(
      onProfile.mock.calls
        .at(-1)![0]
        .voices.filter((item: VoiceSetting) => item.enabled)
        .map((item: VoiceSetting) => item.voice_id)
    ).toEqual(["b"]);
  });

  it("已选音色使用共享表格展示参数和操作", async () => {
    render(<Harness initial={pool([version("a"), version("us")])} />);
    const table = await screen.findByRole("table", { name: "英式已获取音色" });
    expect(table.closest(".ui-table-wrapper")).toHaveClass(
      "ui-table-rounded-rows"
    );
    expect(
      within(table).getByRole("columnheader", { name: "音色" })
    ).toBeVisible();
    expect(within(table).getByRole("button", { name: "移除 a" })).toBeVisible();
    expect(
      within(table).getByRole("button", { name: "试听 Alpha 阿尔法" })
    ).toBeVisible();
  });

  it("目录每侧可多选，切换英式保留美式、推荐和缓存参数", async () => {
    const onProfile = vi.fn();
    render(
      <Harness
        initial={pool([{ ...version("b", -27), enabled: false }])}
        recommendations={[recommendation("a", "推荐")]}
        onProfile={onProfile}
      />
    );
    fireEvent.click(await screen.findByRole("checkbox", { name: "推荐" }));
    fireEvent.click(screen.getByText("完整音色目录"));
    const beta = screen.getByRole("checkbox", { name: "选用 Beta" });
    const american = screen.getByRole("checkbox", { name: "选用 American" });
    fireEvent.click(beta);
    fireEvent.click(american);
    expect(beta).toBeChecked();
    expect(american).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "推荐" })).toBeChecked();
    const saved = onProfile.mock.calls.at(-1)![0] as VoiceProfile;
    expect(
      saved.voices.filter((item) => item.enabled).map((item) => item.voice_id)
    ).toEqual(["b", "a", "us"]);
    expect(saved.voices.find((item) => item.voice_id === "b")).toMatchObject({
      rate_percent: -27,
      version_id: "b-version"
    });
    fireEvent.click(screen.getByRole("checkbox", { name: "推荐" }));
    fireEvent.click(
      screen.getByRole("checkbox", { name: "选用 Alpha 阿尔法" })
    );
    expect(beta).toBeChecked();
    expect(american).toBeChecked();
    fireEvent.click(beta);
    expect(american).toBeChecked();
    expect(
      (onProfile.mock.calls.at(-1)![0] as VoiceProfile).voices.find(
        (item) => item.voice_id === "b"
      )
    ).toMatchObject({
      enabled: false,
      rate_percent: -27,
      version_id: "b-version"
    });
  });

  it("逐条移除时取消关联的推荐勾选，重新勾选复用原版本和音频", async () => {
    const onProfile = vi.fn();
    const alpha = {
      ...version("a", -27),
      volume_percent: 64,
      audio_asset_id: "alpha-audio"
    };
    const recommendations = [
      recommendation("a", "第一套"),
      recommendation("a", "第二套"),
      recommendation("b", "第三套"),
      recommendation("us", "美式推荐")
    ];
    render(
      <Harness
        initial={pool([
          { ...alpha, enabled: false },
          version("b"),
          version("us")
        ])}
        recommendations={recommendations}
        onProfile={onProfile}
      />
    );
    const first = await screen.findByRole("checkbox", { name: "第一套" });
    const second = screen.getByRole("checkbox", { name: "第二套" });
    const third = screen.getByRole("checkbox", { name: "第三套" });
    const american = screen.getByRole("checkbox", { name: "美式推荐" });
    for (const checkbox of [first, second, third, american]) {
      fireEvent.click(checkbox);
      expect(checkbox).toBeChecked();
    }
    const beforeRemoval = onProfile.mock.calls.at(-1)![0] as VoiceProfile;

    const removeAlpha = await screen.findByRole("button", {
      name: "移除 a"
    });
    fireEvent.click(removeAlpha);

    await waitFor(() => {
      expect(screen.queryByLabelText("英式池 a")).toBeNull();
      expect(screen.getByLabelText("英式池 b")).toBeVisible();
      expect(screen.getByLabelText("美式池 us")).toBeVisible();
    });
    expect(first).not.toBeChecked();
    expect(second).not.toBeChecked();
    expect(third).toBeChecked();
    expect(american).toBeChecked();
    const saved = onProfile.mock.calls.at(-1)![0] as VoiceProfile;
    expect(saved.voices.find((item) => item.voice_id === "a")).toEqual({
      ...alpha,
      enabled: false
    });
    expect(
      saved.voices.filter((item) => item.enabled).map((item) => item.voice_id)
    ).toEqual(["b", "us"]);
    expect(
      saved.dubbing!.uk.recommendations?.map((item) => item.recommendation_id)
    ).toEqual([recommendations[2]!.id]);
    expect(saved.dubbing!.us).toEqual(beforeRemoval.dubbing!.us);

    fireEvent.click(first);
    expect(first).toBeChecked();
    expect(second).not.toBeChecked();
    const restored = onProfile.mock.calls.at(-1)![0] as VoiceProfile;
    expect(restored.voices.filter((item) => item.voice_id === "a")).toEqual([
      alpha
    ]);
  });

  it("旧草稿的停用音色不显示为已选，修改本侧时清除残留推荐", async () => {
    const stale = recommendation("a", "旧推荐");
    const onProfile = vi.fn();
    const initial = pool([{ ...version("a"), enabled: false }, version("b")]);
    initial.dubbing!.uk.recommendations = [
      {
        group_id: stale.groupId!,
        recommendation_id: stale.id,
        voice_id: "a",
        contribution_id: "a-version"
      }
    ];
    render(
      <Harness
        initial={initial}
        recommendations={[stale]}
        onProfile={onProfile}
      />
    );
    expect(
      await screen.findByRole("checkbox", { name: "旧推荐" })
    ).not.toBeChecked();
    expect(onProfile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("完整音色目录"));
    fireEvent.click(screen.getByRole("checkbox", { name: "选用 Beta" }));
    const saved = onProfile.mock.calls.at(-1)![0] as VoiceProfile;
    expect(saved.dubbing!.uk).toEqual({ mode: "local" });
    expect(saved.voices.find((item) => item.voice_id === "a")?.enabled).toBe(
      false
    );
  });

  it("旧草稿的音色还没有版本号时也能从本侧音色池移除", async () => {
    const onProfile = vi.fn();
    render(
      <Harness
        initial={{
          voices: [{ voice_id: "a", enabled: true, rate_percent: -27 }]
        }}
        onProfile={onProfile}
      />
    );
    fireEvent.click(await screen.findByRole("button", { name: "移除 a" }));
    expect(screen.queryByLabelText("英式池 a")).not.toBeInTheDocument();
    expect(onProfile).toHaveBeenLastCalledWith(
      expect.objectContaining({
        voices: [
          expect.objectContaining({
            voice_id: "a",
            enabled: false,
            rate_percent: -27
          })
        ]
      })
    );
  });

  it("目录音色被同声推荐采用后，取消推荐保留原目录参数且另一侧选择不受影响", async () => {
    const onProfile = vi.fn();
    render(
      <Harness
        initial={pool([])}
        recommendations={[recommendation("b", "同声推荐")]}
        onProfile={onProfile}
      />
    );
    fireEvent.click(screen.getByText("完整音色目录"));
    fireEvent.click(await screen.findByRole("checkbox", { name: "选用 Beta" }));
    const recommended = screen.getByRole("checkbox", { name: "同声推荐" });
    fireEvent.click(recommended);
    fireEvent.click(screen.getByRole("checkbox", { name: "选用 American" }));
    fireEvent.click(recommended);
    expect(
      onProfile.mock.calls
        .at(-1)![0]
        .voices.filter((item: VoiceSetting) => item.enabled)
        .map((item: VoiceSetting) => item.voice_id)
    ).toEqual(["b", "us"]);
    expect(
      screen.getByRole("checkbox", { name: "选用 American" })
    ).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "选用 Beta" })).toBeChecked();
  });

  it("恢复默认推荐后再选择目录，不恢复之前取消的推荐勾选", async () => {
    const onProfile = vi.fn();
    render(
      <Harness
        initial={pool([])}
        recommendations={[
          recommendation("a", "第一套"),
          recommendation("b", "第二套")
        ]}
        onProfile={onProfile}
      />
    );
    fireEvent.click(await screen.findByRole("checkbox", { name: "第一套" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "第二套" }));
    fireEvent.click(screen.getByRole("button", { name: "恢复默认推荐" }));
    await waitFor(() => {
      expect(screen.getByRole("checkbox", { name: "第一套" })).toBeChecked();
      expect(
        screen.getByRole("checkbox", { name: "第二套" })
      ).not.toBeChecked();
    });
    fireEvent.click(screen.getByText("完整音色目录"));
    fireEvent.click(screen.getByRole("checkbox", { name: "选用 American" }));
    expect(screen.getByRole("checkbox", { name: "第二套" })).not.toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "第一套" }));
    expect(
      onProfile.mock.calls
        .at(-1)![0]
        .voices.filter((item: VoiceSetting) => item.enabled)
        .map((item: VoiceSetting) => item.voice_id)
    ).toEqual(["us"]);
  });

  it.each(["spelling", "phoneme-settings"] as const)(
    "%s 中 Flash 只允许自然朗读，音素模式在选用前拦截",
    async (mode) => {
      const generateAudio = vi.fn().mockResolvedValue({
        ...generatedAsset("formal-us"),
        locale: "en-US",
        gender: "male"
      });
      const preview = {
        ...adapter(),
        listVoices: vi.fn().mockResolvedValue([flash, options[2]!]),
        generateAudio
      };
      render(
        <Harness
          mode={mode}
          locale="en-US"
          initial={pool([])}
          preview={preview}
        />
      );
      fireEvent.click(screen.getByText("完整音色目录"));
      const select = await screen.findByRole("checkbox", {
        name: "选用 Jimmie HD Flash"
      });
      const audition = screen.getByRole("button", {
        name: "试听目录音色 Jimmie HD Flash"
      });
      if (mode === "phoneme-settings") {
        expect(select).toBeDisabled();
        expect(audition).toBeDisabled();
        fireEvent.click(select);
        fireEvent.click(audition);
        expect(generateAudio).not.toHaveBeenCalled();
        expect(preview.synthesize).not.toHaveBeenCalled();
        fireEvent.click(
          screen.getByRole("checkbox", { name: "选用 American" })
        );
        await waitFor(() =>
          expect(generateAudio).toHaveBeenCalledWith(
            expect.objectContaining({
              setting: expect.objectContaining({ voice_id: "us" })
            }),
            expect.anything()
          )
        );
      } else {
        expect(select).toBeEnabled();
        expect(audition).toBeEnabled();
        fireEvent.click(select);
        await waitFor(() =>
          expect(generateAudio).toHaveBeenCalledWith(
            expect.objectContaining({
              setting: expect.objectContaining({
                voice_id: "flash",
                rate_percent: 0
              })
            }),
            expect.anything()
          )
        );
      }
    }
  );

  it("音素模式保留历史 Flash 配置，禁用详情合成和 SSML，并允许取消选用", async () => {
    const generateAudio = vi.fn();
    const renderSsml = vi.fn().mockResolvedValue("<speak>hello</speak>");
    const onProfile = vi.fn();
    const setting = { ...version("flash"), locale: "en-US" as const };
    const preview = {
      ...adapter(),
      listVoices: vi.fn().mockResolvedValue([flash, options[2]!]),
      generateAudio,
      renderSsml
    };
    render(
      <Harness
        mode="phoneme-settings"
        locale="en-US"
        initial={pool([setting])}
        preview={preview}
        onProfile={onProfile}
      />
    );
    const dialog = await detail("flash");
    expect(
      within(screen.getByLabelText("美式池 flash")).getByText("—")
    ).toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "试听当前音色" })
    ).toBeDisabled();
    expect(
      within(dialog).getByRole("button", { name: "生成正式音频" })
    ).toBeDisabled();
    expect(
      within(dialog).queryByRole("button", { name: "查看 SSML" })
    ).not.toBeInTheDocument();
    expect(renderSsml).not.toHaveBeenCalled();
    expect(generateAudio).not.toHaveBeenCalled();
    expect(preview.synthesize).not.toHaveBeenCalled();
    fireEvent.click(dialogButton(dialog, "取消"));
    expect(onProfile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("完整音色目录"));
    const select = screen.getByRole("checkbox", {
      name: "选用 Jimmie HD Flash"
    });
    expect(select).toBeChecked();
    expect(select).toBeEnabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "选用 American" }));
    expect(onProfile.mock.calls.at(-1)![0].voices).toContainEqual({
      ...setting,
      enabled: true
    });
    expect(select).toBeChecked();
    expect(
      onProfile.mock.calls
        .at(-1)![0]
        .voices.some(
          (item: VoiceSetting) => item.voice_id === "us" && item.enabled
        )
    ).toBe(true);
  });

  it.each(["en-GB", "en-US", undefined] as const)(
    "%s 的推荐和目录只展示适用侧，单选不改变另一侧",
    async (locale) => {
      const onProfile = vi.fn();
      render(
        <Harness
          locale={locale}
          initial={pool([])}
          recommendations={[
            recommendation("a", "英式推荐"),
            recommendation("us", "美式推荐")
          ]}
          onProfile={onProfile}
        />
      );
      const side = locale === "en-US" ? "美式" : "英式";
      const group = await screen.findByRole("group", {
        name: `${side} 局部推荐`
      });
      const first = within(group).getByRole("checkbox", {
        name: `${side}推荐`
      });
      await waitFor(() => expect(first).toBeEnabled());
      fireEvent.click(screen.getByText("完整音色目录"));
      for (const [sideLocale, label] of [
        ["en-GB", "英式"],
        ["en-US", "美式"]
      ]) {
        expect(
          screen.queryByRole("searchbox", { name: `${label}女声目录搜索` }) !==
            null
        ).toBe(!locale || locale === sideLocale);
        expect(
          screen.queryByRole("group", { name: `${label} 局部推荐` }) !== null
        ).toBe(!locale || locale === sideLocale);
      }
      expect(onProfile).not.toHaveBeenCalled();
      fireEvent.click(first);
      const next = onProfile.mock.calls.at(-1)![0] as VoiceProfile;
      const key = locale === "en-US" ? "us" : "uk";
      const voice = key === "us" ? "us" : "a";
      expect(
        next.voices.filter((item) => item.enabled).map((item) => item.voice_id)
      ).toEqual([voice]);
      expect(next.dubbing?.[key].recommendations?.[0]).toMatchObject({
        group_id: "group",
        recommendation_id: `${side}推荐-${voice}`,
        voice_id: voice
      });
      expect(next.dubbing?.[key === "uk" ? "us" : "uk"]).toEqual({
        mode: "local"
      });
    }
  );
  it("词形设置的音色详情用当前文本和参数在线试读，旧绑定仍可保存", async () => {
    const preview = {
      ...adapter(),
      resolveAudio: vi.fn().mockResolvedValue({
        audioUrl: "blob:previous",
        expiresAt: "2099-01-01",
        cached: false
      })
    };
    const saved = vi.fn();
    render(
      <OnlineVoiceDraftContext.Provider value>
        <Harness
          initial={pool([
            { ...version("a", -12), audio_asset_id: "previous" },
            version("us")
          ])}
          preview={preview}
          onProfile={saved}
        />
      </OnlineVoiceDraftContext.Provider>
    );
    const dialog = await detail();
    fireEvent.click(
      within(dialog).getByRole("button", { name: /试听当前音色|播放正式音频/ })
    );
    await waitFor(() =>
      expect(preview.synthesize).toHaveBeenCalledWith(
        expect.objectContaining({
          voiceId: "a",
          ratePercent: -12,
          content: { version: 2, text: "hello", annotations: [] }
        }),
        expect.anything()
      )
    );
    expect(preview.resolveAudio).not.toHaveBeenCalled();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "保存配音设置" })
    );
    expect(saved.mock.calls.at(-1)![0].voices[0].audio_asset_id).toBe(
      "previous"
    );
  });
  it("详情正式播放采用默认录音，取消默认后恢复原合成音频且不改写配音绑定", async () => {
    const recorded: AudioAsset = {
      id: "recording",
      is_default: true,
      locale: "en-GB",
      gender: "female",
      content_type: "audio/mpeg",
      size_bytes: 3,
      original_name: "recording.mp3",
      created_at: "2026-11-10T00:00:00Z"
    };
    const resolveAudio = vi.fn().mockResolvedValue({
      audioUrl: "blob:final",
      expiresAt: "2099-01-01",
      cached: false
    });
    const preview = { ...adapter(), resolveAudio };
    const onProfile = vi.fn();
    render(
      <Harness
        initial={pool([
          { ...version("a"), audio_asset_id: "generated" },
          version("us")
        ])}
        preview={preview}
        audioAssets={[recorded]}
        onAssets={vi.fn()}
        onProfile={onProfile}
      />
    );
    const dialog = await detail();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "播放正式音频" })
    );
    await waitFor(() =>
      expect(resolveAudio).toHaveBeenLastCalledWith(
        "recording",
        expect.anything()
      )
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "取消默认播放 recording.mp3" })
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "播放正式音频" })
    );
    await waitFor(() =>
      expect(resolveAudio).toHaveBeenLastCalledWith(
        "generated",
        expect.anything()
      )
    );
    fireEvent.click(
      within(dialog).getByRole("button", { name: "保存配音设置" })
    );
    expect(onProfile.mock.calls.at(-1)![0].voices[0].audio_asset_id).toBe(
      "generated"
    );
    expect(preview.synthesize).not.toHaveBeenCalled();
  });
  it.each([
    { label: "英美", second: "us", locale: undefined },
    { label: "同侧", second: "b", locale: "en-GB" as const }
  ])(
    "勾选$label推荐后串行生成正式音频，完成前禁止保存，保存结果保留资产",
    async ({ second, locale }) => {
      const preview = adapter();
      const pending: Array<(asset: AudioAsset) => void> = [];
      const generateAudio = vi.fn<
        NonNullable<VoicePreviewAdapter["generateAudio"]>
      >(() => new Promise((resolve) => pending.push(resolve)));
      const saved = vi.fn();
      function Reproduction() {
        const [profile, setProfile] = useState(pool([]));
        return (
          <App>
            <VoiceEditor
              mode="synthesis"
              locale={locale}
              value={{ version: 2, text: "hello", annotations: [] }}
              onChange={vi.fn()}
              voiceProfile={profile}
              onVoiceProfileChange={setProfile}
              previewAdapter={{ ...preview, generateAudio }}
              recommendationArea="meaning"
              loadRecommendations={async () => [
                recommendation("a", "英美推荐"),
                recommendation(second, "英美推荐")
              ]}
              renderActions={(canComplete, _prepare, capture) => (
                <button
                  disabled={!canComplete}
                  onClick={() => saved(capture?.(true))}
                >
                  保存复现草稿
                </button>
              )}
            />
          </App>
        );
      }
      render(<Reproduction />);
      for (const [index, side] of [
        "英式",
        second === "us" ? "美式" : "英式"
      ].entries()) {
        const group = await screen.findByRole("group", {
          name: `${side} 局部推荐`
        });
        await waitFor(() =>
          expect(
            within(group).getAllByRole("checkbox", { name: "英美推荐" })[
              second === "b" ? index : 0
            ]
          ).toBeEnabled()
        );
        fireEvent.click(
          within(group).getAllByRole("checkbox", { name: "英美推荐" })[
            second === "b" ? index : 0
          ]!
        );
      }
      await waitFor(() => expect(generateAudio).toHaveBeenCalledTimes(1));
      const save = screen.getByRole("button", { name: "保存复现草稿" });
      expect(save).toBeDisabled();
      expect(generateAudio).toHaveBeenCalledTimes(1);
      expect(generateAudio.mock.calls[0]![0].setting.voice_id).toBe("a");
      await act(async () => pending[0]!(generatedAsset("formal-uk")));
      await waitFor(() => expect(generateAudio).toHaveBeenCalledTimes(2));
      expect(save).toBeDisabled();
      expect(generateAudio.mock.calls[1]![0].setting.voice_id).toBe(second);
      await act(async () => pending[1]!(generatedAsset("formal-us")));
      await waitFor(() => expect(save).toBeEnabled());
      fireEvent.click(save);
      expect(saved).toHaveBeenCalledTimes(1);
      expect(saved.mock.calls[0]![0].voiceProfile.voices).toEqual([
        expect.objectContaining({
          voice_id: "a",
          enabled: true,
          audio_asset_id: "formal-uk"
        }),
        expect.objectContaining({
          voice_id: second,
          enabled: true,
          audio_asset_id: "formal-us"
        })
      ]);
      expect(preview.synthesize).not.toHaveBeenCalled();
    }
  );

  it("载入已勾选音色无需试听就补齐正式音频，已有资产和未勾选音色不重新生成", async () => {
    const preview = adapter();
    const generateAudio = vi
      .fn<NonNullable<VoicePreviewAdapter["generateAudio"]>>()
      .mockResolvedValue(generatedAsset("automatic-uk"));
    const onProfile = vi.fn();
    render(
      <Harness
        initial={pool([
          version("a"),
          { ...version("b"), enabled: false },
          { ...version("us"), audio_asset_id: "existing-us" }
        ])}
        preview={{ ...preview, generateAudio }}
        onProfile={onProfile}
      />
    );
    await waitFor(() => expect(generateAudio).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(onProfile).toHaveBeenLastCalledWith(
        expect.objectContaining({
          voices: [
            expect.objectContaining({ audio_asset_id: "automatic-uk" }),
            expect.objectContaining({ voice_id: "b", enabled: false }),
            expect.objectContaining({ audio_asset_id: "existing-us" })
          ]
        })
      )
    );
    expect(preview.synthesize).not.toHaveBeenCalled();
    expect(AudioMock.instances).toHaveLength(0);
  });

  it("自动生成失败保留选择并阻止保存，显式重试复用请求身份", async () => {
    const generateAudio = vi
      .fn<NonNullable<VoicePreviewAdapter["generateAudio"]>>()
      .mockRejectedValueOnce(new Error("存储暂不可用"))
      .mockResolvedValueOnce(generatedAsset("retried"));
    const onProfile = vi.fn();
    render(
      <Harness
        mode="synthesis"
        locale="en-GB"
        initial={pool([])}
        preview={{ ...adapter(), generateAudio }}
        onProfile={onProfile}
        renderActions={(ready) => (
          <button disabled={!ready}>保存自动配音</button>
        )}
      />
    );
    fireEvent.click(screen.getByText("完整音色目录"));
    const selected = await screen.findByRole("checkbox", { name: "选用 Beta" });
    fireEvent.click(selected);
    await screen.findByText("存储暂不可用");
    expect(selected).toBeChecked();
    expect(screen.getByRole("button", { name: "保存自动配音" })).toBeDisabled();
    expect(generateAudio).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "重试生成正式音频" }));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "保存自动配音" })).toBeEnabled()
    );
    expect(generateAudio).toHaveBeenCalledTimes(2);
    expect(generateAudio.mock.calls[1]![0].requestId).toBe(
      generateAudio.mock.calls[0]![0].requestId
    );
    expect(onProfile.mock.calls.at(-1)![0].voices[0].audio_asset_id).toBe(
      "retried"
    );
  });

  it("生成中新增音色会保留已有选择并分别生成", async () => {
    let finish!: (asset: AudioAsset) => void;
    const generateAudio = vi
      .fn<NonNullable<VoicePreviewAdapter["generateAudio"]>>()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          })
      )
      .mockResolvedValueOnce(generatedAsset("replacement"))
      .mockResolvedValueOnce(generatedAsset("reselected"));
    const onProfile = vi.fn();
    render(
      <Harness
        initial={pool([])}
        preview={{ ...adapter(), generateAudio }}
        onProfile={onProfile}
      />
    );
    fireEvent.click(screen.getByText("完整音色目录"));
    const selected = await screen.findByRole("checkbox", { name: "选用 Beta" });
    fireEvent.click(selected);
    await waitFor(() => expect(generateAudio).toHaveBeenCalledTimes(1));
    const signal = generateAudio.mock.calls[0]![1]!.signal!;
    fireEvent.click(
      screen.getByRole("checkbox", { name: "选用 Alpha 阿尔法" })
    );
    expect(signal.aborted).toBe(false);
    await act(async () => finish(generatedAsset("beta")));
    await waitFor(() => expect(generateAudio).toHaveBeenCalledTimes(2));
    await waitFor(() => {
      const latest = onProfile.mock.calls.at(-1)![0] as VoiceProfile;
      expect(
        latest.voices
          .filter((item) => item.enabled)
          .map((item) => item.voice_id)
      ).toEqual(["b", "a"]);
    });
    expect(screen.getByRole("checkbox", { name: "选用 Beta" })).toBeChecked();
    expect(
      screen.getByRole("checkbox", { name: "选用 Alpha 阿尔法" })
    ).toBeChecked();
  });

  it("生成期间改正文会重新生成，旧正文的迟到结果不会保存", async () => {
    const pending: Array<(asset: AudioAsset) => void> = [];
    const generateAudio = vi.fn<
      NonNullable<VoicePreviewAdapter["generateAudio"]>
    >(() => new Promise((resolve) => pending.push(resolve)));
    const preview = { ...adapter(), generateAudio };
    const onProfile = vi.fn();
    const view = render(
      <Harness
        mode="synthesis"
        initial={pool([])}
        preview={preview}
        onProfile={onProfile}
      />
    );
    fireEvent.click(screen.getByText("完整音色目录"));
    fireEvent.click(await screen.findByRole("checkbox", { name: "选用 Beta" }));
    await waitFor(() => expect(generateAudio).toHaveBeenCalledTimes(1));
    const signal = generateAudio.mock.calls[0]![1]!.signal!;
    view.rerender(
      <Harness
        mode="synthesis"
        initial={pool([])}
        preview={preview}
        onProfile={onProfile}
        content={{ version: 2, text: "changed", annotations: [] }}
      />
    );
    await waitFor(() => expect(generateAudio).toHaveBeenCalledTimes(2));
    expect(signal.aborted).toBe(true);
    expect(generateAudio.mock.calls[1]![0].content.text).toBe("changed");
    await act(async () => pending[0]!(generatedAsset("old-content")));
    expect(
      onProfile.mock.calls.at(-1)![0].voices[0].audio_asset_id
    ).toBeUndefined();
    await act(async () => pending[1]!(generatedAsset("new-content")));
    await waitFor(() =>
      expect(onProfile.mock.calls.at(-1)![0].voices[0].audio_asset_id).toBe(
        "new-content"
      )
    );
  });

  it.each(["spelling", "phoneme-settings"] as const)(
    "%s 目录试听遵循普通文本与音素的原生地区边界",
    async (mode) => {
      const australian: VoiceOption = {
        ...options[0]!,
        id: "au",
        label: "Australian",
        displayName: "Australian",
        locale: "en-AU",
        providerVoiceId: "en-AU-ANeural"
      };
      const synthesize = vi.fn().mockResolvedValue({
        audioUrl: "blob:audio",
        expiresAt: "2099-01-01",
        cached: false
      });
      render(
        <Harness
          mode={mode}
          locale="en-GB"
          initial={pool([])}
          preview={{
            ...adapter(synthesize),
            listVoices: vi.fn().mockResolvedValue([australian])
          }}
        />
      );
      fireEvent.click(screen.getByText("完整音色目录"));
      const preview = await screen.findByRole("button", {
        name: "试听目录音色 Australian"
      });
      if (mode === "phoneme-settings") {
        expect(preview).toBeDisabled();
        fireEvent.click(preview);
        expect(synthesize).not.toHaveBeenCalled();
      } else {
        expect(preview).toBeEnabled();
        fireEvent.click(preview);
        await waitFor(() =>
          expect(synthesize).toHaveBeenCalledWith(
            expect.objectContaining({ voiceId: "au" }),
            expect.anything()
          )
        );
      }
    }
  );
  it("未选音色时显示简短说明，隐藏空表头", () => {
    render(<Harness initial={pool([])} />);
    const side = screen.getByRole("region", { name: "英式已获取音色" });
    expect(within(side).getByText("暂无已选音色")).toBeVisible();
    expect(within(side).queryByText("排序")).toBeNull();
  });
  it("完整音色目录默认收起，展开后可选音色，收起再展开保留选择", async () => {
    render(<Harness initial={pool([])} />);
    const disclosure = screen.getByText("完整音色目录");
    const catalog = disclosure.closest("details")!;
    expect(catalog).not.toHaveAttribute("open");
    fireEvent.click(disclosure);
    expect(catalog).toHaveAttribute("open");
    const voice = await screen.findByRole("checkbox", { name: "选用 Beta" });
    fireEvent.click(voice);
    expect(voice).toBeChecked();
    fireEvent.click(disclosure);
    expect(catalog).not.toHaveAttribute("open");
    fireEvent.click(disclosure);
    expect(voice).toBeChecked();
  });
  it("目录试听使用该音色的默认参数，不改变已选音色", async () => {
    const synthesize = vi.fn().mockResolvedValue({
      audioUrl: "blob:audio",
      expiresAt: "2099-01-01",
      cached: false
    });
    const onProfile = vi.fn();
    render(
      <Harness
        initial={pool([])}
        preview={adapter(synthesize)}
        onProfile={onProfile}
      />
    );
    fireEvent.click(screen.getByText("完整音色目录"));
    const audition = await screen.findByRole("button", {
      name: "试听目录音色 Beta"
    });
    await waitFor(() => expect(audition).toBeEnabled());
    fireEvent.click(audition);
    await waitFor(() => expect(synthesize).toHaveBeenCalled());
    expect(
      screen.getByRole("checkbox", { name: "选用 Beta" })
    ).not.toBeChecked();
    expect(onProfile).not.toHaveBeenCalled();
  });
  it("目录试听失败会显示原因，重新试听成功后可以停止", async () => {
    const synthesize = vi
      .fn()
      .mockRejectedValueOnce(new Error("试听服务暂不可用"))
      .mockResolvedValue({
        audioUrl: "blob:audio",
        expiresAt: "2099-01-01",
        cached: false
      });
    render(<Harness initial={pool([])} preview={adapter(synthesize)} />);
    fireEvent.click(screen.getByText("完整音色目录"));
    const audition = await screen.findByRole("button", {
      name: "试听目录音色 Beta"
    });
    fireEvent.click(audition);
    expect(await screen.findByText("试听服务暂不可用")).toBeVisible();
    fireEvent.click(audition);
    const stop = await screen.findByRole("button", { name: "停止试听" });
    await waitFor(() =>
      expect(AudioMock.instances.at(-1)?.play).toHaveBeenCalled()
    );
    fireEvent.click(stop);
    expect(AudioMock.instances.at(-1)?.pause).toHaveBeenCalled();
    expect(screen.queryAllByText(/^播放中/)).toHaveLength(0);
  });
  it("目录搜索无结果时显示提示，清空后恢复音色", async () => {
    render(<Harness initial={pool([])} />);
    fireEvent.click(screen.getByText("完整音色目录"));
    await screen.findByRole("checkbox", { name: "选用 Beta" });
    const search = screen.getByRole("searchbox", { name: "英式女声目录搜索" });
    expect(screen.getAllByRole("searchbox")).toHaveLength(4);
    expect(screen.queryByRole("button", { name: /^搜索$/ })).toBeNull();
    fireEvent.change(search, { target: { value: "不存在的音色" } });
    expect(screen.getAllByText("没有匹配的音色")).toHaveLength(1);
    expect(
      screen.getByRole("checkbox", { name: "选用 American" }).closest("label")
    ).toBeVisible();
    fireEvent.click(
      within(search.closest(".ui-input-affix-wrapper")!).getByRole("button", {
        name: "清除"
      })
    );
    expect(search).toHaveValue("");
    expect(
      screen.getByRole("checkbox", { name: "选用 Beta" }).closest("label")
    ).toBeVisible();
  });
  it("正文为空时目录试听使用示例文本，不修改正文和音色配置", async () => {
    const synthesize = vi.fn().mockResolvedValue({
      audioUrl: "blob:audio",
      expiresAt: "2099-01-01",
      cached: false
    });
    const onProfile = vi.fn();
    render(
      <Harness
        initial={pool([])}
        content={{ version: 2, text: "", annotations: [] }}
        preview={adapter(synthesize)}
        onProfile={onProfile}
      />
    );
    fireEvent.click(screen.getByText("完整音色目录"));
    const audition = await screen.findByRole("button", {
      name: "试听目录音色 Beta"
    });
    await waitFor(() => expect(audition).toBeEnabled());
    fireEvent.click(audition);
    await waitFor(() =>
      expect(synthesize).toHaveBeenCalledWith(
        expect.objectContaining({
          voiceId: "b",
          content: {
            version: 2,
            text: "Hello, this is a voice preview.",
            annotations: []
          }
        }),
        expect.anything()
      )
    );
    expect(
      screen.getByRole("checkbox", { name: "选用 Beta" })
    ).not.toBeChecked();
    expect(onProfile).not.toHaveBeenCalled();
  });
  it.each([false, true])(
    "全局推荐仅在没有适用分组时展示（仅兜底：%s）",
    async (fallbackOnly) => {
      const global = ["a", "us"].map((id) => ({
        ...recommendation(id, "全局兜底"),
        groupId: "global",
        groupName: "全局常用",
        fallbackOnly
      }));
      render(
        <Harness
          recommendations={[
            ...(fallbackOnly
              ? [
                  recommendation("a", "板块推荐"),
                  recommendation("us", "板块推荐")
                ]
              : []),
            ...global,
            {
              ...global[0]!,
              id: "legacy-global",

              name: "历史全局兜底"
            }
          ]}
        />
      );
      fireEvent.click(screen.getByText("完整音色目录"));
      await screen.findByRole("checkbox", { name: "选用 Alpha 阿尔法" });
      if (fallbackOnly) {
        expect(
          (
            await within(
              screen.getByRole("group", { name: "英式 局部推荐" })
            ).findByRole("checkbox", { name: /板块推荐/ })
          ).closest("label")
        ).toBeVisible();
        expect(screen.queryByRole("checkbox", { name: /全局兜底/ })).toBeNull();
        expect(
          screen.queryByRole("region", { name: "历史未配对推荐" })
        ).toBeNull();
      } else {
        expect(
          (
            await within(
              screen.getByRole("group", { name: "美式 局部推荐" })
            ).findByRole("checkbox", { name: /全局兜底/ })
          ).closest("label")
        ).toBeVisible();
        expect(await screen.findByText("历史全局兜底")).toBeVisible();
      }
    }
  );
  it.each(["focus", "restore"] as const)(
    "继承分组时 %s 重新解析最近保存配置，不把旧参数继续作为默认",
    async (trigger) => {
      let latestRate = 0;
      const resolveVoices = vi.fn(async ({ accent }: { accent: string }) => ({
        voices: [
          {
            ...version(accent === "gb" ? "a" : "us"),
            rate_percent: accent === "gb" ? latestRate : 0
          }
        ],
        source: { kind: "catalog" as const }
      }));
      const onProfile = vi.fn();
      render(
        <Harness
          initial={{
            voices: [],
            dubbing: {
              area: "meaning",
              uk: { mode: "inherit" },
              us: { mode: "inherit" }
            }
          }}
          preview={{ ...adapter(), resolveVoices }}
          onProfile={onProfile}
        />
      );
      await waitFor(() => expect(resolveVoices).toHaveBeenCalledTimes(2));
      await screen.findByLabelText("英式池 a");
      latestRate = -27;
      if (trigger === "focus") fireEvent(window, new Event("focus"));
      else
        fireEvent.click(screen.getByRole("button", { name: "恢复默认推荐" }));
      await waitFor(() => expect(resolveVoices).toHaveBeenCalledTimes(4));
      expect(screen.getByLabelText("英式池 a").textContent).toContain("0.73");
      if (trigger === "focus") expect(onProfile).not.toHaveBeenCalled();
      else
        expect(onProfile).toHaveBeenLastCalledWith(
          expect.objectContaining({
            voices: [],
            dubbing: {
              area: "meaning",
              uk: { mode: "inherit" },
              us: { mode: "inherit" }
            }
          })
        );
    }
  );
  it("清空英式局部池时取消旧请求，让美式继承继续解析和显示实际来源", async () => {
    const british = {
      voices: [version("a")],
      source: { kind: "local" as const }
    };
    let finishBritish!: (result: typeof british) => void;
    const pendingBritish = new Promise<typeof british>((resolve) => {
      finishBritish = resolve;
    });
    const first = recommendation("us", "第一美式组");
    const actual = {
      ...recommendation("us", "实际推荐"),
      groupId: "actual-us",
      groupName: "实际美式组"
    };
    const resolveVoices = vi.fn<
      NonNullable<VoicePreviewAdapter["resolveVoices"]>
    >(async ({ accent }) => {
      if (accent === "gb") return pendingBritish;
      return {
        voices: [version("us")],
        source: {
          kind: "recommendation",
          group_id: actual.groupId,
          recommendation_id: actual.id,
          is_global: false
        }
      };
    });
    render(
      <Harness
        initial={{
          voices: [version("a")],
          dubbing: {
            area: "meaning",
            uk: { mode: "local" },
            us: { mode: "inherit" }
          }
        }}
        preview={{ ...adapter(), resolveVoices }}
        recommendations={[first, actual]}
      />
    );
    const remove = await screen.findByRole("button", { name: "移除 a" });
    const britishSignal = resolveVoices.mock.calls[0]![1]?.signal;
    fireEvent.click(remove);
    await act(async () => finishBritish(british));

    expect(resolveVoices.mock.calls.map(([{ accent }]) => accent)).toEqual([
      "gb",
      "us",
      "us"
    ]);
    expect(britishSignal?.aborted).toBe(true);
    expect(screen.getByText("暂无已选音色")).toBeVisible();
    expect(screen.queryByLabelText("英式池 a")).not.toBeInTheDocument();
    expect(screen.getByText("继承 · 实际美式组 / 实际推荐")).toBeVisible();
  });

  it("口音未知的旧版局部音色仍交给服务端解析，并显示服务端拒绝原因", async () => {
    const resolveVoices = vi
      .fn<NonNullable<VoicePreviewAdapter["resolveVoices"]>>()
      .mockRejectedValue(new Error("该音色不支持当前读法"));
    render(
      <Harness
        initial={pool([{ ...version("legacy"), locale: undefined }])}
        preview={{ ...adapter(), resolveVoices }}
        locale="en-US"
      />
    );
    expect(await screen.findByText("该音色不支持当前读法")).toBeVisible();
    expect(resolveVoices).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({ accent: "us" }),
      expect.anything()
    );
  });

  it("推荐多选及不选保留额外音色，取消再选恢复参数，四列不重挂且保留各自滚动", async () => {
    const onProfile = vi.fn();
    render(
      <Harness
        initial={pool([version("b", -27)])}
        recommendations={[
          recommendation("a", "第一套"),
          recommendation("us", "第一套"),
          recommendation("b", "第二套"),
          recommendation("us", "第二套")
        ]}
        onProfile={onProfile}
      />
    );
    const ukGroup = await screen.findByRole("group", {
      name: "英式 局部推荐"
    });
    const first = within(ukGroup).getByRole("checkbox", { name: /第一套/ });
    await waitFor(() => expect(first).toBeEnabled());
    fireEvent.click(screen.getByText("完整音色目录"));
    const columns = [
      ...document.querySelectorAll<HTMLElement>(".tsz-ve-pool-catalog-list")
    ];
    expect(columns).toHaveLength(4);
    columns.forEach((column, index) => {
      column.scrollTop = 20 + index;
      fireEvent.scroll(column);
    });
    fireEvent.click(first);
    expect(
      screen
        .getByRole("checkbox", { name: "选用 Alpha 阿尔法", hidden: true })
        .closest("[hidden]")
    ).not.toBeNull();
    fireEvent.click(within(ukGroup).getByRole("checkbox", { name: /第二套/ }));
    expect(screen.getByText(/已保留现有局部参数/)).toBeVisible();
    expect(
      onProfile.mock.calls
        .at(-1)![0]
        .voices.find((item: VoiceSetting) => item.voice_id === "b").rate_percent
    ).toBe(-27);
    expect(within(ukGroup.parentElement!).getByText("来源分组")).toBeVisible();
    expect(screen.getAllByText("释义组")[0]).toBeVisible();
    fireEvent.click(first);
    fireEvent.click(within(ukGroup).getByRole("checkbox", { name: /第二套/ }));
    expect(
      within(ukGroup).queryByRole("checkbox", { name: "不使用推荐配音" })
    ).toBeNull();
    expect(
      onProfile.mock.calls
        .at(-1)![0]
        .voices.filter((item: VoiceSetting) => item.enabled)
        .map((item: VoiceSetting) => item.voice_id)
    ).toEqual(["b"]);
    const b = screen.getByRole("checkbox", { name: "选用 Beta" });
    fireEvent.click(
      screen.getByRole("checkbox", { name: "选用 Alpha 阿尔法" })
    );
    fireEvent.click(b);
    expect(
      onProfile.mock.calls
        .at(-1)![0]
        .voices.find((item: VoiceSetting) => item.voice_id === "b")
    ).toMatchObject({
      enabled: false,
      rate_percent: -27,
      version_id: "b-version"
    });
    const search = screen.getByRole("searchbox", { name: "英式女声目录搜索" });
    fireEvent.change(search, { target: { value: "Alpha" } });
    fireEvent.change(search, { target: { value: "" } });
    expect([...document.querySelectorAll(".tsz-ve-pool-catalog-list")]).toEqual(
      columns
    );
    expect(columns.map((column) => column.scrollTop)).toEqual([20, 21, 22, 23]);
    expect(
      screen.queryByRole("button", { name: "应用到当前文本" })
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "查看 SSML" })
    ).not.toBeInTheDocument();
  });
  it("操作只物化英式；不使用推荐保留额外音色，美式继承及原样保存保持不变", async () => {
    const initial: VoiceProfile = {
      voices: [],
      dubbing: {
        area: "meaning",
        uk: { mode: "inherit" },
        us: { mode: "inherit" }
      }
    };
    const onProfile = vi.fn();
    const saved = vi.fn();
    render(
      <Harness
        initial={initial}
        recommendations={[
          recommendation("a", "首推"),
          recommendation("us", "首推")
        ]}
        onProfile={onProfile}
        renderActions={(canSave, _prepare, capture) => (
          <button
            disabled={!canSave}
            onClick={() => {
              try {
                saved(capture?.(true));
              } catch (error) {
                saved(String(error));
              }
            }}
          >
            保存整段
          </button>
        )}
      />
    );
    await screen.findByLabelText("美式池 首推");
    fireEvent.click(screen.getByText("完整音色目录"));
    fireEvent.click(
      within(
        screen.getByRole("group", { name: "美式 完整音色目录" })
      ).getByRole("checkbox", { name: "不使用目录音色" })
    );
    expect(onProfile).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: "选用 Beta" }));
    let next = onProfile.mock.calls.at(-1)![0] as VoiceProfile;
    expect(next.dubbing!.uk.mode).toBe("local");
    expect(next.dubbing!.us).toEqual({ mode: "inherit" });
    expect(next.voices.map((item) => item.voice_id)).toEqual(["a", "b"]);
    const uk = within(screen.getByRole("group", { name: "英式 局部推荐" }));
    fireEvent.click(uk.getByRole("checkbox", { name: "首推" }));
    expect(uk.getByRole("checkbox", { name: "首推" })).not.toBeChecked();
    next = onProfile.mock.calls.at(-1)![0] as VoiceProfile;
    expect(
      next.voices.filter((item) => item.enabled).map((item) => item.voice_id)
    ).toEqual(["b"]);
    expect(next.dubbing!.uk).toEqual({ mode: "local" });
    expect(next.dubbing!.us).toEqual({ mode: "inherit" });
    await waitFor(() => expect(screen.getByText("保存整段")).toBeEnabled());
    fireEvent.click(screen.getByText("保存整段"));
    expect(saved.mock.calls.at(-1)![0]).toMatchObject({ voiceProfile: next });
    expect(await screen.findByLabelText("美式池 首推")).toBeVisible();
    fireEvent.click(
      within(
        screen.getByRole("group", { name: "英式 完整音色目录" })
      ).getByRole("checkbox", { name: "不使用目录音色" })
    );
    await waitFor(() => expect(screen.getByText("保存整段")).toBeEnabled());
    fireEvent.click(screen.getByText("保存整段"));
    expect(saved.mock.calls.at(-1)![0]).toContain("英式没有实际可用的已选音色");
    fireEvent.click(screen.getByRole("button", { name: "恢复英式默认" }));
    next = onProfile.mock.calls.at(-1)![0] as VoiceProfile;
    expect(next).toEqual(initial);
    await waitFor(() => expect(screen.getByText("保存整段")).toBeEnabled());
    fireEvent.click(screen.getByText("保存整段"));
    expect(saved.mock.calls.at(-1)![0].voiceProfile).toEqual(initial);
  });
  it("铅笔只打开当前音色，取消丢草稿，保存0.73倍和格式仅替换当前声音", async () => {
    const onProfile = vi.fn();
    render(
      <Harness
        initial={pool([version("a"), version("b", 10), version("us", 20)])}
        onProfile={onProfile}
      />
    );
    let dialog = await detail();
    expect(within(dialog).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(
      within(dialog).queryByRole("combobox", { name: "SSML 配音版本" })
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByRole("region", { name: "声音参数" })
    ).toBeVisible();
    expect(within(dialog).getByText("其他参数")).toBeVisible();
    fireEvent.change(dialogField(dialog, "当前音色音量"), {
      target: { value: "65" }
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /^取\s*消$/ }));
    expect(onProfile).not.toHaveBeenCalled();
    dialog = await detail();
    expect(dialogField(dialog, "当前音色音量")).toHaveValue("100");
    fireEvent.change(dialogField(dialog, "当前音色语速"), {
      target: { value: "0.73" }
    });
    fireEvent.change(dialogField(dialog, "当前音色音量"), {
      target: { value: "65" }
    });
    fireEvent.mouseDown(dialogField(dialog, "当前音色输出格式"));
    fireEvent.click(
      await screen.findByText("WAV", {
        selector: ".ui-select-item-option-content"
      })
    );
    await waitFor(() =>
      expect(dialogButton(dialog, "保存配音设置")).toBeEnabled()
    );
    fireEvent.click(dialogButton(dialog, "保存配音设置"));
    expect(onProfile).toHaveBeenCalledTimes(1);
    expect(onProfile.mock.calls[0]![0].voices).toEqual([
      {
        ...version("a", -27),
        volume_percent: 65,
        output_format: "wav",
        audio_asset_id: undefined
      },
      version("b", 10),
      version("us", 20)
    ]);
    expect(document.querySelectorAll(".tsz-ve-pool-catalog-list")).toHaveLength(
      4
    );
  });
  it("共用参数表单清空必填值时禁止保存，修正后保留其他字段及原语速上限", async () => {
    const onProfile = vi.fn();
    const synthesize = vi.fn();
    const generateAudio = vi.fn();
    render(
      <Harness
        initial={pool([{ ...version("a"), audio_asset_id: "existing-a" }])}
        onProfile={onProfile}
        preview={{ ...adapter(synthesize), generateAudio }}
      />
    );
    const dialog = await detail();
    const rate = dialogField(dialog, "当前音色语速");
    const save = dialogButton(dialog, "保存配音设置");
    fireEvent.change(rate, { target: { value: "" } });
    await waitFor(() => expect(save).toBeDisabled());
    const preview = dialogButton(dialog, "播放正式音频");
    const generate = dialogButton(dialog, "生成正式音频");
    expect(preview).toBeDisabled();
    expect(generate).toBeDisabled();
    fireEvent.click(preview);
    fireEvent.click(generate);
    expect(synthesize).not.toHaveBeenCalled();
    expect(generateAudio).not.toHaveBeenCalled();
    fireEvent.change(dialogField(dialog, "当前音色音量"), {
      target: { value: "65" }
    });
    expect(rate).toHaveValue("");
    expect(save).toBeDisabled();
    fireEvent.change(rate, { target: { value: "2.00" } });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    expect(onProfile).toHaveBeenLastCalledWith(
      expect.objectContaining({
        voices: [
          expect.objectContaining({
            voice_id: "a",
            rate_percent: 100,
            volume_percent: 65
          })
        ]
      })
    );
  });

  it("相同正文换目标会卸载旧草稿并中止试听，迟到结果释放且不会串到新对象", async () => {
    let finish!: (result: VoicePreviewResult) => void;
    const synthesize = vi.fn<VoicePreviewAdapter["synthesize"]>(
      () =>
        new Promise<VoicePreviewResult>((resolve) => {
          finish = resolve;
        })
    );
    const preview = adapter(synthesize);
    const onProfile = vi.fn();
    const view = render(<Harness preview={preview} onProfile={onProfile} />);
    const dialog = await detail();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "试听当前音色" })
    );
    await waitFor(() => expect(synthesize).toHaveBeenCalled());
    const signal = synthesize.mock.calls[0]![1]!.signal!;
    view.rerender(
      <Harness preview={preview} onProfile={onProfile} target="target-b" />
    );
    expect(signal.aborted).toBe(true);
    const dispose = vi.fn();
    await act(async () =>
      finish({
        audioUrl: "blob:old",
        expiresAt: "2099-01-01",
        cached: false,
        dispose
      })
    );
    expect(dispose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onProfile).not.toHaveBeenCalled();
    const next = await detail();
    expect(within(next).queryByLabelText(/波形/)).not.toBeInTheDocument();
  });
  it("同官方ID冲突明确阻止局部改写，原始参数、资产及另一侧不变", async () => {
    const old: VoiceProfile = {
      voices: [
        { ...version("a", -27), version_name: "慢读" },
        {
          ...version("a", 10),
          version_id: "fast",
          version_name: "快读",
          audio_asset_id: "old-asset"
        },
        version("us")
      ],
      dubbing: { area: "meaning", uk: { mode: "local" }, us: { mode: "local" } }
    };
    const snapshot = structuredClone(old);
    const onProfile = vi.fn();
    render(
      <Harness
        initial={old}
        onProfile={onProfile}
        preview={{
          ...adapter(),
          resolveAudio: vi.fn().mockResolvedValue({
            audioUrl: "blob:old",
            expiresAt: "2099-01-01",
            cached: true
          })
        }}
      />
    );
    await screen.findByText("同一官方音色只能保留一个配置");
    fireEvent.click(screen.getByRole("button", { name: "修改 快读" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(onProfile).not.toHaveBeenCalled();
    expect(old).toEqual(snapshot);
  });
  it("正文资格过滤只计算有效已选池，服务端拒绝的声音不参与概率或重新生成", async () => {
    const preview = {
      ...adapter(),
      resolveVoices: vi.fn(async ({ accent }: { accent: string }) => ({
        voices: accent === "gb" ? [version("b")] : [version("us")],
        source: { kind: "local" as const }
      }))
    };
    render(
      <Harness
        initial={pool([version("a"), version("b"), version("us")])}
        preview={preview}
      />
    );
    const row = await screen.findByLabelText("英式池 a");
    await waitFor(() =>
      expect(
        within(screen.getByLabelText("英式池 b")).getByText("100.0%")
      ).toBeVisible()
    );
    expect(within(row).getByText("—")).toBeVisible();
    expect(within(row).getByText(/不参与概率/)).toBeVisible();
    const dialog = await detail();
    expect(
      within(dialog).getByRole("button", { name: "试听当前音色" })
    ).toBeDisabled();
  });
  it("权限变化中止当前生成，迟到资产不绑定，保存继续禁用", async () => {
    let finish!: (asset: { id: string }) => void;
    const generateAudio = vi.fn(
      () =>
        new Promise<never>((resolve) => {
          finish = resolve as never;
        })
    );
    const preview = { ...adapter(), generateAudio };
    const onProfile = vi.fn();
    const initial = pool([
      { ...version("a"), audio_asset_id: "existing-a" },
      { ...version("us"), audio_asset_id: "existing-us" }
    ]);
    const view = render(
      <Harness initial={initial} preview={preview} onProfile={onProfile} />
    );
    const dialog = await detail();
    fireEvent.click(
      within(dialog).getByRole("button", { name: "生成正式音频" })
    );
    await waitFor(() => expect(generateAudio).toHaveBeenCalled());
    view.rerender(
      <Harness
        initial={initial}
        preview={preview}
        onProfile={onProfile}
        readOnly
      />
    );
    await act(async () => finish({ id: "late-asset" }));
    expect(onProfile).not.toHaveBeenCalled();
    expect(
      within(dialog).getByRole("button", { name: "保存配音设置" })
    ).toBeDisabled();
  });
  it("正式生成按唯一草稿重试复用请求身份，保存前不改主池，保存只绑定该版本", async () => {
    const generateAudio = vi
      .fn()
      .mockRejectedValueOnce(new Error("存储暂不可用"))
      .mockResolvedValueOnce({ id: "asset-a" });
    const onProfile = vi.fn();
    render(
      <Harness
        initial={pool([
          { ...version("a"), audio_asset_id: "existing-a" },
          { ...version("us"), audio_asset_id: "existing-us" }
        ])}
        preview={{ ...adapter(), generateAudio }}
        onProfile={onProfile}
      />
    );
    const dialog = await detail();
    const generate = dialogButton(dialog, "生成正式音频");
    fireEvent.click(generate);
    await within(dialog).findByText("存储暂不可用");
    await waitFor(() => {
      expect(generate).toBeEnabled();
      expect(generate).not.toHaveClass("ui-btn-loading");
    });
    fireEvent.click(generate);
    await waitFor(() => expect(generateAudio).toHaveBeenCalledTimes(2));
    await within(dialog).findByText("播放正式音频");
    expect(generateAudio.mock.calls[0]![0].requestId).toBe(
      generateAudio.mock.calls[1]![0].requestId
    );
    expect(
      generateAudio.mock.calls[0]![0].profile.voices.map(
        (item: VoiceSetting) => item.version_id
      )
    ).toEqual(["a-version", "us-version"]);
    expect(onProfile).not.toHaveBeenCalled();
    fireEvent.click(dialogButton(dialog, "保存配音设置"));
    expect(onProfile.mock.calls.at(-1)![0].voices).toEqual([
      { ...version("a"), audio_asset_id: "asset-a" },
      { ...version("us"), audio_asset_id: "existing-us" }
    ]);
  });
  it("当前人工归属与单侧正文不符时保留旧配置并显示说明，不补声也不计概率", async () => {
    const onProfile = vi.fn();
    render(
      <VoiceEditor
        value={{ version: 2, text: "hello", annotations: [] }}
        onChange={vi.fn()}
        locale="en-GB"
        recommendationArea="meaning"
        voiceProfile={pool([version("a", -27)])}
        onVoiceProfileChange={onProfile}
        previewAdapter={{
          ...adapter(),
          listVoices: vi
            .fn()
            .mockResolvedValue([{ ...options[0]!, accent: "us" }])
        }}
      />
    );
    await screen.findByText(/音色归属与当前正文口音不符/);
    expect(screen.getByRole("button", { name: /^试听 Alpha/ })).toHaveAttribute(
      "data-accent",
      "us"
    );
    expect(onProfile).not.toHaveBeenCalled();
    expect(
      within(
        screen.getByRole("region", { name: "英式已获取音色" })
      ).queryByText(/100.0%/)
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "取消启用失效音色 a" }));
    expect(onProfile).toHaveBeenCalledWith(
      expect.objectContaining({
        voices: [{ ...version("a", -27), enabled: false }]
      })
    );
  });
  it.each(["tts", "ssml"] as const)(
    "真人录音接管详情%s时停止已播声音并中止在途请求，迟到结果不叠播",
    async (mode) => {
      const recorded: AudioAsset = {
        id: "recording",
        locale: "en-GB",
        gender: "female",
        content_type: "audio/mpeg",
        size_bytes: 3,
        original_name: "recording.mp3",
        created_at: "2026-10-31T00:00:00Z"
      };
      const sample = () =>
        Promise.resolve(new Blob([new Uint8Array(3)], { type: "audio/mpeg" }));
      const audioAdapter: AudioUploadAdapter = {
        upload: vi.fn(),
        resolveUrl: vi.fn().mockResolvedValue({
          url: "blob:recording",
          expiresAt: "2099-01-01"
        }),
        loadAudio: sample
      };
      const activeResult: VoicePreviewResult = {
        audioUrl: "blob:detail-active",
        expiresAt: "2099-01-01",
        cached: false,
        loadAudio: sample,
        dispose: vi.fn()
      };
      let finish!: (result: VoicePreviewResult) => void;
      const pending = new Promise<VoicePreviewResult>((resolve) => {
        finish = resolve;
      });
      const synthesize = vi
        .fn<VoicePreviewAdapter["synthesize"]>()
        .mockResolvedValueOnce(activeResult)
        .mockReturnValueOnce(pending);
      const synthesizeSsml = vi
        .fn<NonNullable<VoicePreviewAdapter["synthesizeSsml"]>>()
        .mockResolvedValueOnce(activeResult)
        .mockReturnValueOnce(pending);
      const preview = {
        ...adapter(synthesize),
        renderSsml: vi
          .fn()
          .mockResolvedValue(
            '<speak><voice name="Alpha">hello</voice></speak>'
          ),
        synthesizeSsml
      };
      render(
        <Harness
          preview={preview}
          audioAdapter={audioAdapter}
          audioAssets={[recorded]}
        />
      );
      const dialog = await detail();
      if (mode === "ssml")
        fireEvent.click(
          within(dialog).getByRole("button", { name: "查看 SSML" })
        );
      const play = await within(dialog).findByRole("button", {
        name: mode === "tts" ? "试听当前音色" : "试听 SSML"
      });
      await waitFor(() => expect(play).toBeEnabled());
      fireEvent.click(play);
      await waitFor(() =>
        expect(
          AudioMock.instances.some(
            (audio) => audio.src === activeResult.audioUrl && !audio.paused
          )
        ).toBe(true)
      );
      const activeAudio = AudioMock.instances.find(
        (audio) => audio.src === activeResult.audioUrl
      )!;
      fireEvent.click(within(dialog).getByLabelText("试听 recording.mp3"));
      await waitFor(() =>
        expect(
          AudioMock.instances.some(
            (audio) => audio.src === "blob:recording" && !audio.paused
          )
        ).toBe(true)
      );
      expect(activeAudio.paused).toBe(true);
      fireEvent.click(play);
      const calls =
        mode === "tts" ? synthesize.mock.calls : synthesizeSsml.mock.calls;
      await waitFor(() => expect(calls).toHaveLength(2));
      const signal = calls[1]![1]!.signal!;
      fireEvent.click(within(dialog).getByLabelText("试听 recording.mp3"));
      expect(signal.aborted).toBe(true);
      const dispose = vi.fn();
      await act(async () =>
        finish({
          audioUrl: "blob:detail-late",
          expiresAt: "2099-01-01",
          cached: false,
          dispose,
          loadAudio: sample
        })
      );
      expect(dispose).toHaveBeenCalledTimes(1);
      expect(
        AudioMock.instances.some((audio) => audio.src === "blob:detail-late")
      ).toBe(false);
    }
  );
});

it("英文局部池说明、表头和目录可及名保留完整词界", async () => {
  const changed = vi.fn();
  const profile = pool([version("a")]);
  render(
    <InterfaceI18nProvider locale="en-US">
      <LocalVoicePool
        profile={profile}
        settings={profile.voices}
        voices={options}
        loading={false}
        recommendations={[]}
        area="meaning"
        locale="en-GB"
        nativeAuditionLocale="en-AU"
        content={{ version: 2, text: "original words", annotations: [] }}
        sourceKey="localised-pool"
        readOnly={false}
        canAudition={false}
        canAuditionCatalog={false}
        auditionActive={false}
        onStopAudition={vi.fn()}
        pendingUpload={false}
        audioPending={false}
        onRetryAudio={vi.fn()}
        onChange={changed}
        onAudition={vi.fn()}
        onRestore={vi.fn()}
        onOpenDetail={vi.fn()}
        onCloseDetail={vi.fn()}
        audioTools={() => null}
      />
    </InterfaceI18nProvider>
  );
  expect(
    screen.getByRole("heading", { name: "British Recommended voices" })
  ).toBeVisible();
  fireEvent.focus(
    screen.getByRole("button", { name: "Selection and audition guidance" })
  );
  expect(
    await screen.findByText(/This text only shows and edits British voices/)
  ).toHaveTextContent(
    "voices. Auditions must also match the current language region."
  );
  fireEvent.click(screen.getByText("Full voice catalogue").closest("summary")!);
  expect(
    screen.getByRole("region", { name: "British Female catalogue" })
  ).toBeVisible();
  expect(
    screen.getByRole("searchbox", { name: "Search British Female catalogue" })
  ).toBeVisible();
  expect(changed).not.toHaveBeenCalled();
});

it("单侧编辑仍可取消保留的未归类音色，不把它当成另一侧隐藏", async () => {
  const onProfile = vi.fn();
  const unclassified = { ...version("a"), accent: "none" as const };
  render(
    <Harness
      initial={pool([unclassified])}
      locale="en-GB"
      onProfile={onProfile}
      preview={{
        ...adapter(),
        listVoices: vi
          .fn()
          .mockResolvedValue([{ ...options[0]!, accent: "none" }])
      }}
    />
  );
  const cancel = await screen.findByRole("button", {
    name: "取消启用失效音色 a"
  });
  fireEvent.click(cancel);
  expect(onProfile).toHaveBeenLastCalledWith(
    expect.objectContaining({
      voices: [{ ...unclassified, enabled: false }]
    })
  );
});

it("词形配音按音色搜索后继续勾选，保留筛选范围外的选择", async () => {
  const onProfile = vi.fn();
  const choices = [
    recommendation("a", "自然发音"),
    recommendation("b", "慢读")
  ];
  render(
    <VoiceDialog.Provider value={{ history: null, actions: null }}>
      <Harness
        initial={pool([])}
        recommendations={choices}
        mode="spelling-settings"
        locale="en-GB"
        onProfile={onProfile}
      />
    </VoiceDialog.Provider>
  );
  const first = await screen.findByRole("checkbox", { name: "自然发音" });
  fireEvent.click(first);
  const query = screen.getByRole("searchbox", { name: "搜索推荐配音" });
  fireEvent.change(query, { target: { value: "beta" } });
  expect(screen.queryByRole("checkbox", { name: "自然发音" })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: "慢读" }));
  fireEvent.change(query, { target: { value: "" } });
  expect(screen.getByRole("checkbox", { name: "自然发音" })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: "慢读" })).toBeChecked();
  expect(
    onProfile.mock.lastCall?.[0].voices
      .filter((v: VoiceSetting) => v.enabled)
      .map((v: VoiceSetting) => v.voice_id)
  ).toEqual(["a", "b"]);
});

it.each(["sky", "blue sky"])("拼写配音 %s 按词间空隙提供停顿操作", (text) => {
  render(
    <VoiceDialog.Provider value={{ history: null, actions: null }}>
      <Harness
        mode="spelling-settings"
        locale="en-GB"
        content={{ version: 2, text, annotations: [] }}
      />
    </VoiceDialog.Provider>
  );
  const pause = screen.queryByRole("button", { name: "停顿" });
  if (text === "sky") {
    expect(pause).toBeNull();
    expect(screen.queryByText(/点击词间插入位/)).toBeNull();
  } else {
    expect(pause).toBeEnabled();
    fireEvent.click(pause!);
    expect(screen.getByLabelText("停顿 0.5 秒")).toBeEnabled();
  }
});

it("推荐失败后音色解析成功仍能重试，重试不改变当前配音", async () => {
  const load = vi
    .fn()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue([recommendation("b", "慢读")]);
  const onProfile = vi.fn();
  const resolveVoices = vi
    .fn()
    .mockResolvedValue({ voices: [version("a")], source: { kind: "local" } });
  render(
    <VoiceDialog.Provider value={{ history: null, actions: null }}>
      <VoiceEditor
        mode="spelling-settings"
        locale="en-GB"
        value={{ version: 2, text: "sky", annotations: [] }}
        onChange={vi.fn()}
        voiceProfile={pool([version("a")])}
        onVoiceProfileChange={onProfile}
        previewAdapter={{ ...adapter(), resolveVoices }}
        loadRecommendations={load}
        recommendationArea="meaning"
      />
    </VoiceDialog.Provider>
  );
  await waitFor(() => expect(resolveVoices).toHaveBeenCalled());
  fireEvent.click(await screen.findByRole("button", { name: "重试" }));
  expect(
    await screen.findByRole("checkbox", { name: "慢读" })
  ).not.toBeChecked();
  expect(load).toHaveBeenLastCalledWith(
    expect.objectContaining({ refresh: true })
  );
  expect(onProfile).not.toHaveBeenCalled();
});

it("单口音弹窗恢复默认只重置当前口音", async () => {
  const onProfile = vi.fn();
  render(
    <VoiceDialog.Provider value={{ history: null, actions: null }}>
      <Harness mode="spelling-settings" locale="en-GB" onProfile={onProfile} />
    </VoiceDialog.Provider>
  );
  fireEvent.click(await screen.findByRole("button", { name: "恢复英式默认" }));
  expect(onProfile).toHaveBeenLastCalledWith(
    expect.objectContaining({
      voices: [version("us")],
      dubbing: expect.objectContaining({
        uk: { mode: "inherit" },
        us: { mode: "local" }
      })
    })
  );
});

it.each([
  ["spelling-settings", "sky", "compact"],
  ["spelling-settings", "under the clear blue sky", "compact"],
  ["spelling-settings", "I saw the evening sky turn red.", "wide"],
  ["phoneme-settings", "extraordinarily difficult pronunciation", "wide"],
  ["phoneme-settings", "blue\nsky", "wide"]
] as const)("配音弹窗 %s 根据 %s 的长度选择正文布局", (mode, text, layout) => {
  render(
    <VoiceDialog.Provider value={{ history: null, actions: null }}>
      <Harness
        mode={mode}
        locale="en-GB"
        content={{ version: 2, text, annotations: [] }}
      />
    </VoiceDialog.Provider>
  );
  expect(
    screen.getByRole("region", { name: "局部配音音色池" })
  ).toHaveAttribute("data-text-layout", layout);
});

it.each(["association", "grammar"] as const)(
  "可编辑例句 %s 保留通栏正文、翻译和配音筛选",
  async (mode) => {
    const load = vi.fn().mockResolvedValue([recommendation("a", "自然发音")]);
    render(
      <VoiceDialog.Provider value={{ history: null, actions: null }}>
        <VoiceEditor
          mode={mode}
          textRole="example"
          contextLabel="英文例句"
          locale="en-GB"
          value={{ version: 2, text: "Look up.", annotations: [] }}
          onChange={vi.fn()}
          voiceProfile={pool([version("a")])}
          onVoiceProfileChange={vi.fn()}
          previewAdapter={adapter()}
          loadRecommendations={load}
          recommendationArea="example"
          afterText={<div>向上看。</div>}
        />
      </VoiceDialog.Provider>
    );
    const region = screen.getByRole("region", { name: "局部配音音色池" });
    expect(region).toHaveAttribute("data-text-layout", "wide");
    const query = await screen.findByRole("searchbox", {
      name: "搜索推荐配音"
    });
    fireEvent.change(query, { target: { value: "alpha" } });
    expect(screen.getByRole("checkbox", { name: "自然发音" })).toBeVisible();
    expect(screen.getByDisplayValue("Look up.")).toBeVisible();
    expect(screen.getByText("向上看。")).toBeVisible();
  }
);

it("语法结构切换音色来源保留搜索条件，恢复默认只影响当前口音", async () => {
  const onProfile = vi.fn();
  render(
    <VoiceDialog.Provider value={{ history: null, actions: null }}>
      <VoiceEditor
        mode="grammar"
        locale="en-US"
        value={{ version: 2, text: "hello", annotations: [] }}
        onChange={vi.fn()}
        voiceProfile={{
          voices: [version("a"), version("us")],
          dubbing: {
            area: "grammar",
            uk: { mode: "local" },
            us: { mode: "local" }
          }
        }}
        onVoiceProfileChange={onProfile}
        previewAdapter={adapter()}
        loadRecommendations={async () => [recommendation("us", "自然语速")]}
        recommendationArea="grammar"
      />
    </VoiceDialog.Provider>
  );
  const query = await screen.findByRole("searchbox", { name: "搜索推荐配音" });
  fireEvent.change(query, { target: { value: "自然" } });
  fireEvent.click(screen.getByRole("radio", { name: "完整音色目录" }));
  expect(
    screen.getByRole("group", { name: "美式 完整音色目录" })
  ).toBeVisible();
  fireEvent.click(screen.getByRole("radio", { name: "推荐配音" }));
  expect(query).toBeVisible();
  expect(query).toHaveValue("自然");
  expect(screen.getByRole("checkbox", { name: "自然语速" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "恢复美式默认" }));
  expect(onProfile).toHaveBeenLastCalledWith({
    voices: [version("a")],
    dubbing: { area: "grammar", uk: { mode: "local" }, us: { mode: "inherit" } }
  });
});

it("通用释义按当前口音打开，切换口音保留完整目录和各自的搜索", async () => {
  const changed = vi.fn();
  render(
    <VoiceDialog.Provider value={{ history: null, actions: null }}>
      <VoiceEditor
        mode="grammar"
        textRole="definition"
        initialVoiceLocale="en-US"
        value={{ version: 2, text: "centre", annotations: [] }}
        onChange={vi.fn()}
        voiceProfile={pool([])}
        onVoiceProfileChange={changed}
        previewAdapter={adapter()}
        loadRecommendations={async () => [
          recommendation("a", "英式发音"),
          recommendation("us", "美式发音")
        ]}
        recommendationArea="meaning"
      />
    </VoiceDialog.Provider>
  );
  const us = screen.getByRole("radio", { name: /美式/ });
  expect(us).toBeChecked();
  const search = await screen.findByRole("searchbox", { name: "搜索推荐配音" });
  fireEvent.change(search, { target: { value: "美式" } });
  const catalog = screen.getByRole("radio", { name: "完整音色目录" });
  fireEvent.click(catalog);
  fireEvent.click(screen.getByRole("radio", { name: /英式/ }));
  expect(catalog).toBeChecked();
  expect(
    screen.getByRole("group", { name: "英式 完整音色目录" })
  ).toBeVisible();
  fireEvent.click(screen.getByRole("radio", { name: "推荐配音" }));
  expect(screen.getByRole("searchbox", { name: "搜索推荐配音" })).toHaveValue(
    ""
  );
  fireEvent.click(us);
  expect(screen.getByRole("searchbox", { name: "搜索推荐配音" })).toHaveValue(
    "美式"
  );
  expect(changed).not.toHaveBeenCalled();
});

it("新版词形的目录按名称或 ID 搜索，筛选和重置搜索保留当前选择", async () => {
  const changed = vi.fn();
  render(
    <VoiceDialog.Provider
      value={{ history: null, actions: null, formSettings: true }}
    >
      <Harness
        initial={pool([])}
        mode="spelling-settings"
        locale="en-GB"
        onProfile={changed}
      />
    </VoiceDialog.Provider>
  );
  fireEvent.click(await screen.findByRole("radio", { name: "完整音色目录" }));
  const search = await screen.findByRole("searchbox", {
    name: "搜索音色名称或 ID"
  });
  const table = screen.getByRole("table");
  expect(table).toBeVisible();
  expect(table.closest(".ui-table-wrapper")).toHaveClass(
    "ui-table-rounded-rows"
  );
  expect(screen.getByRole("columnheader", { name: "音色" })).toBeVisible();
  fireEvent.change(search, { target: { value: "en-GB-BNeural" } });
  const beta = await screen.findByRole("checkbox", { name: "选用 Beta" });
  expect(
    screen.queryByRole("checkbox", { name: "选用 Alpha 阿尔法" })
  ).toBeNull();
  fireEvent.click(beta);
  expect(beta).toBeChecked();
  fireEvent.click(screen.getByRole("radio", { name: "男声" }));
  expect(screen.queryByRole("checkbox", { name: "选用 Beta" })).toBeNull();
  fireEvent.click(await screen.findByRole("button", { name: "清除筛选" }));
  expect(screen.getByRole("checkbox", { name: "选用 Beta" })).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "清除目录选择" }));
  expect(screen.getByRole("checkbox", { name: "选用 Beta" })).not.toBeChecked();
});

it("词形没有推荐时直接打开目录，历史不兼容项可移除，未选项集中列出", async () => {
  const unavailable = { ...options[1]!, supportsPhoneme: false };
  const legacy = { ...options[0]!, supportsPhoneme: false };
  const preview = {
    ...adapter(),
    listVoices: vi.fn().mockResolvedValue([legacy, unavailable])
  };
  const change = vi.fn();
  render(
    <VoiceDialog.Provider
      value={{ history: null, actions: null, formSettings: true }}
    >
      <Harness
        initial={pool([version("a")])}
        onProfile={change}
        mode="phoneme-settings"
        locale="en-GB"
        preview={preview}
      />
    </VoiceDialog.Provider>
  );
  const search = await screen.findByRole("searchbox", {
    name: "搜索音色名称或 ID"
  });
  const prior = screen.getByRole("checkbox", { name: /选用 Alpha/ });
  expect(prior).toBeEnabled();
  expect(screen.queryByRole("checkbox", { name: "选用 Beta" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /不兼容.*1/ }));
  expect(screen.getByRole("checkbox", { name: "选用 Beta" })).toBeDisabled();
  fireEvent.change(search, { target: { value: "Beta" } });
  expect(screen.getByRole("checkbox", { name: "选用 Beta" })).toBeDisabled();
  expect(change).not.toHaveBeenCalled();
  fireEvent.change(search, { target: { value: "" } });
  fireEvent.click(screen.getByRole("checkbox", { name: /选用 Alpha/ }));
  expect(change).toHaveBeenCalled();
});

it("切回窗口刷新继承配音时保留音色卡片和推荐搜索焦点", async () => {
  const initial = {
    voices: [version("a")],
    source: { kind: "catalog" as const }
  };
  let finish!: (value: typeof initial) => void;
  const pending = new Promise<typeof initial>((resolve) => {
    finish = resolve;
  });
  const resolveVoices = vi
    .fn()
    .mockResolvedValueOnce(initial)
    .mockReturnValueOnce(pending);
  const load = vi
    .fn()
    .mockResolvedValueOnce([recommendation("a", "自然朗读")])
    .mockReturnValueOnce(new Promise(() => {}));
  const onProfile = vi.fn();
  render(
    <VoiceDialog.Provider
      value={{ history: null, actions: null, formSettings: true }}
    >
      <VoiceEditor
        mode="spelling-settings"
        locale="en-GB"
        value={{ version: 2, text: "come to terms with", annotations: [] }}
        onChange={vi.fn()}
        voiceProfile={{
          voices: [],
          dubbing: {
            area: "word",
            uk: { mode: "inherit" },
            us: { mode: "inherit" }
          }
        }}
        onVoiceProfileChange={onProfile}
        previewAdapter={{ ...adapter(), resolveVoices }}
        recommendationArea="word"
        loadRecommendations={load}
      />
    </VoiceDialog.Provider>
  );
  const poolRow = await screen.findByLabelText("英式池 a");
  const search = await screen.findByRole("searchbox", { name: "搜索推荐配音" });
  search.focus();
  fireEvent.change(search, { target: { value: "自然" } });
  fireEvent(window, new Event("focus"));
  await waitFor(() => expect(resolveVoices).toHaveBeenCalledTimes(2));
  expect(load).toHaveBeenCalledTimes(2);
  expect(poolRow).toBeVisible();
  expect(search).toHaveFocus();
  expect(search).toHaveValue("自然");
  await act(async () => finish({ ...initial, voices: [version("a", -27)] }));
  expect(await screen.findByLabelText("英式池 a")).toHaveTextContent("0.73");
  expect(onProfile).not.toHaveBeenCalled();
});

it("词形拼写配音按显示的字母拖选，跨词选区与特殊读法使用的原文一致", async () => {
  const text = "come to terms with";
  const { container } = render(
    <VoiceDialog.Provider
      value={{ history: null, actions: null, formSettings: true }}
    >
      <Harness
        mode="spelling-settings"
        locale="en-GB"
        content={{ version: 2, text, annotations: [] }}
      />
    </VoiceDialog.Provider>
  );
  const letter = (i: number) =>
    container.querySelector(
      `.tsz-ve-letter[data-codepoint="${i}"] .tsz-ve-letter-text`
    )!;
  const from = letter(5),
    to = letter(12);
  const input = container.querySelector<HTMLTextAreaElement>(
    ".tsz-ve-canvas-input"
  )!;
  const selection = window.getSelection()!;
  try {
    fireEvent.mouseDown(from, { button: 0 });
    selection.setBaseAndExtent(from.firstChild!, 0, to.firstChild!, 1);
    fireEvent.mouseUp(to, { button: 0 });
    expect(input.value.slice(input.selectionStart, input.selectionEnd)).toBe(
      "to terms"
    );
    expect(
      Array.from(
        container.querySelectorAll(".is-text-selected"),
        (el) => el.textContent
      ).join("")
    ).toBe("to terms");
    expect(screen.queryByText(/已选中.*个字符/)).toBeNull();
    expect(
      await screen.findByRole("button", { name: "特殊读法" })
    ).toBeEnabled();
  } finally {
    selection.removeAllRanges();
  }
});

it("勾选目录音色时先按当前选择显示概率，解析完成后只提示被拒绝的音色", async () => {
  const first = {
    voices: [version("b")],
    source: { kind: "catalog" as const }
  };
  let finish!: (value: {
    voices: VoiceSetting[];
    source: { kind: "local" };
  }) => void;
  const pending = new Promise<{
    voices: VoiceSetting[];
    source: { kind: "local" };
  }>((r) => {
    finish = r;
  });
  const resolveVoices = vi
    .fn()
    .mockResolvedValueOnce(first)
    .mockReturnValue(pending);
  const change = vi.fn();
  render(
    <VoiceDialog.Provider
      value={{ history: null, actions: null, formSettings: true }}
    >
      <Harness
        mode="spelling-settings"
        locale="en-GB"
        initial={{
          voices: [],
          dubbing: {
            area: "word",
            uk: { mode: "inherit" },
            us: { mode: "inherit" }
          }
        }}
        preview={{ ...adapter(), resolveVoices }}
        onProfile={change}
      />
    </VoiceDialog.Provider>
  );
  const beta = await screen.findByRole("checkbox", { name: "选用 Beta" });
  await screen.findByText("当前继承");
  const alpha = screen.getByRole("checkbox", { name: "选用 Alpha 阿尔法" });
  const order = () =>
    screen.getAllByRole("checkbox").map((x) => x.getAttribute("aria-label"));
  const before = order();
  fireEvent.click(alpha);
  await waitFor(() => expect(resolveVoices).toHaveBeenCalledTimes(2));
  expect(screen.queryAllByText(/不参与概率/)).toHaveLength(0);
  expect(order()).toEqual(before);
  expect(alpha).toBeChecked();
  expect(beta).toBeChecked();
  expect(screen.getByText("66.7%")).toBeVisible();
  expect(screen.getByText("33.3%")).toBeVisible();
  const saved = change.mock.calls.at(-1)![0] as VoiceProfile;
  await act(async () =>
    finish({
      voices: saved.voices.filter((v) => v.voice_id === "b"),
      source: { kind: "local" }
    })
  );
  expect(await screen.findByText("100.0%")).toBeVisible();
  expect(screen.getAllByText(/不参与概率/)).toHaveLength(1);
  expect(change).toHaveBeenCalledTimes(1);
});

it("词形恢复继承期间不闪现空音色提示，结果返回后显示当前默认", async () => {
  let finish!: (data: {
    voices: VoiceSetting[];
    source: { kind: "catalog" };
  }) => void;
  const deferred = new Promise<{
    voices: VoiceSetting[];
    source: { kind: "catalog" };
  }>((resolve) => {
    finish = resolve;
  });
  const resolveVoices = vi
    .fn()
    .mockResolvedValueOnce({
      voices: [version("a")],
      source: { kind: "local" }
    })
    .mockReturnValue(deferred);
  render(
    <VoiceDialog.Provider
      value={{ history: null, actions: null, formSettings: true }}
    >
      <Harness
        mode="spelling-settings"
        locale="en-GB"
        initial={pool([version("a")])}
        preview={{ ...adapter(), resolveVoices }}
      />
    </VoiceDialog.Provider>
  );
  await screen.findByText("100.0%");
  fireEvent.click(screen.getByRole("button", { name: "恢复英式默认" }));
  await waitFor(() => expect(resolveVoices).toHaveBeenCalledTimes(2));
  expect(screen.queryByText("暂无已选音色")).toBeNull();
  await act(async () =>
    finish({ voices: [version("b")], source: { kind: "catalog" } })
  );
  expect(await screen.findByLabelText("英式池 b")).toBeVisible();
});

it.each([
  ["grammar", "example", "example"],
  ["association", "definition", "meaning"]
] as const)(
  "%s 正文工具栏与停顿共用历史，时长和目录互不清空",
  async (mode, textRole, area) => {
    const onChange = vi.fn();
    render(
      <VoiceDialog.Provider
        value={{ history: null, actions: null, formSettings: true }}
      >
        <VoiceEditor
          mode={mode}
          textRole={textRole}
          recommendationArea={area}
          contextLabel="英文正文"
          locale="en-GB"
          voiceProfile={pool([])}
          onVoiceProfileChange={vi.fn()}
          previewAdapter={adapter()}
          onChange={onChange}
          loadRecommendations={async () => [recommendation("a", "自然朗读")]}
          value={{ version: 2, text: "blue sky", annotations: [] }}
        />
      </VoiceDialog.Provider>
    );
    const tools = within(screen.getByRole("group", { name: "正文编辑工具" }));
    const pause = screen.getByRole("button", { name: "停顿" });
    if (textRole === "definition")
      expect(screen.getByLabelText("停顿 0.5 秒")).toBeEnabled();
    fireEvent.click(pause);
    expect(tools.getByRole("button", { name: "编辑文本" })).toHaveAttribute(
      "aria-pressed",
      "false"
    );
    expect(pause).toHaveAttribute("aria-pressed", "true");
    const seconds = screen.getByLabelText("自定义停顿秒");
    fireEvent.change(seconds, { target: { value: "0.65" } });
    fireEvent.keyDown(seconds, { key: "Enter" });
    fireEvent.mouseDown(screen.getByLabelText("第 1 处词缝"), { button: 0 });
    const annotations = [{ type: "pause", at: 4, duration_ms: 650 }];
    await waitFor(() =>
      expect(onChange.mock.lastCall?.[0].annotations).toEqual(annotations)
    );
    fireEvent.click(await screen.findByRole("radio", { name: "完整音色目录" }));
    expect(
      await screen.findByRole("searchbox", { name: "搜索音色名称或 ID" })
    ).toBeVisible();
    fireEvent.click(tools.getByRole("button", { name: "上一步" }));
    await waitFor(() =>
      expect(onChange.mock.lastCall?.[0].annotations).toEqual([])
    );
    fireEvent.click(tools.getByRole("button", { name: "下一步" }));
    await waitFor(() =>
      expect(onChange.mock.lastCall?.[0].annotations).toEqual(annotations)
    );
  }
);
