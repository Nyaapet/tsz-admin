import { useRef, useState, useEffect } from "react";
import { AudioPlayButton } from "@nyaapet/ui/admin/controls";
import { Space } from "@nyaapet/ui/admin/display";

export default function Example() {
  const player = useRef<AudioContext | null>(null);
  const [status, set] = useState("播放本地提示音");
  useEffect(
    () => () => {
      void player.current?.close();
      player.current = null;
    },
    []
  );
  async function play() {
    try {
      const context = (player.current ??= new AudioContext());
      await context.resume();
      const tone = context.createOscillator(),
        volume = context.createGain();
      const now = context.currentTime;
      volume.gain.setValueAtTime(0.04, now);
      volume.gain.exponentialRampToValueAtTime(0.0001, now + 0.35);
      tone.connect(volume).connect(context.destination);
      tone.start(now);
      tone.stop(now + 0.35);
      set("播放中");
      tone.onended = () => set("播放完毕");
    } catch {
      set("无法播放，请检查浏览器声音权限");
    }
  }
  return (
    <Space>
      <AudioPlayButton
        label="播放本地提示音"
        hint={status}
        onPlay={play}
        disabled={status === "播放中" || undefined}
      />
      <span role="status">{status}</span>
    </Space>
  );
}
