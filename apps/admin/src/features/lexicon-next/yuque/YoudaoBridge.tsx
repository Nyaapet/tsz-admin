import { useEffect, useRef } from "react";
import { lexiconStudio } from "@/lib/auth";
import { work } from "./youdao";

export function YoudaoBridge() {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const node = ref.current!;
    let active: AbortController | undefined;
    function stop() {
      active?.abort();
      active = undefined;
    }
    async function run() {
      const payload = node.value;
      node.value = "";
      if (active || payload.length > 160000) return;
      const controller = new AbortController();
      active = controller;
      let reply;
      try {
        reply = await work(
          JSON.parse(payload),
          lexiconStudio.chat,
          controller.signal
        );
      } catch (error) {
        reply = { error: error instanceof RangeError ? "limit" : "failed" };
      }
      if (active !== controller) return;
      active = undefined;
      node.value = JSON.stringify(reply);
      node.dispatchEvent(new Event("youdao-result"));
      node.value = "";
    }
    node.addEventListener("youdao-run", run);
    node.addEventListener("youdao-stop", stop);
    node.dataset.youdaoStudio = "ready";
    return () => {
      stop();
      node.removeEventListener("youdao-run", run);
      node.removeEventListener("youdao-stop", stop);
      delete node.dataset.youdaoStudio;
    };
  }, []);
  return <textarea hidden ref={ref} readOnly />;
}
