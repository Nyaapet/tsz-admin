import { capture } from "./capture.js";

export function wordUrl(value) {
  const word = value.trim().replace(/\s+/g, " ");
  if (!/^[a-zA-Z][a-zA-Z .’'-]{0,119}$/.test(word))
    throw Error("请输入英文单词或短语。");
  return (
    "https://dict.youdao.com/result?word=" +
    encodeURIComponent(word) +
    "&lang=en"
  );
}

function ready(word) {
  const root = document.querySelector(".modules");
  const title = root?.querySelector(".simple-explain .title")?.innerText.trim();
  return (
    location.origin === "https://dict.youdao.com" &&
    location.pathname === "/result" &&
    document.readyState === "complete" &&
    !!title &&
    (!word || word === title) &&
    !!root.querySelector('[id^="catalogue_"] .dict-book') &&
    !root.querySelector(".skeleton")
  );
}

export async function collect(api, word, signal) {
  signal.throwIfAborted();
  const tab =
    word === null
      ? (await api.tabs.query({ currentWindow: true, active: true }))[0]
      : await api.tabs.create({ url: wordUrl(word) });
  const target = { tabId: tab.id };
  for (let attempt = 0; attempt < 50; attempt++) {
    signal.throwIfAborted();
    const state = await api.scripting
      .executeScript({ target, func: ready, args: [word] })
      .catch(() => []);
    if (state[0]?.result) {
      signal.throwIfAborted();
      const [{ result }] = await api.scripting.executeScript({
        target,
        func: capture
      });
      signal.throwIfAborted();
      if (!result || (word !== null && result.headword !== word))
        throw Error("栏目读取不完整或词头已变化，请在有道页重新采集。");
      return result;
    }
    if (word === null) break;
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw Error("未找到匹配的有道英文词条。请检查拼写或等待页面加载后手动采集。");
}

export async function studios() {
  const urls = chrome.runtime
    .getManifest()
    .host_permissions.filter((pattern) => !pattern.includes("dict.youdao.com"));
  const tabs = await chrome.tabs.query({ url: urls, currentWindow: true });
  const found = [];
  for (const tab of tabs) {
    const url = new URL(tab.url);
    if (!/^\/lexicon-next(?:\/|$)/.test(url.pathname)) continue;
    const result = await chrome.scripting
      .executeScript({
        target: { tabId: tab.id },
        func: () => {
          if (document.querySelector('[data-youdao-studio="ready"]'))
            return {
              word:
                document.querySelector("input[data-youdao-entry]")?.dataset
                  .youdaoEntry || ""
            };
        }
      })
      .catch(() => []);
    if (result[0]?.result)
      found.push({
        id: tab.id,
        url: tab.url,
        origin: url.origin,
        word: result[0].result.word,
        index: tab.index + 1
      });
  }
  return found;
}

// Runs in the extension's isolated world on the selected Admin tab.
function exchange(url, id, task) {
  if (location.href !== url) return;
  const node = document.querySelector('[data-youdao-studio="ready"]');
  if (!node || node.dataset.running) return;
  return new Promise((resolve) => {
    const done = (result) => {
      clearTimeout(timer);
      node.removeEventListener("youdao-result", receive);
      node.removeEventListener("youdao-stop", cancel);
      delete node.dataset.running;
      resolve(result);
    };
    const receive = () => done(JSON.parse(node.value));
    const cancel = () => done(null);
    const timer = setTimeout(
      () => node.dispatchEvent(new Event("youdao-stop")),
      150000
    );
    node.dataset.running = id;
    node.addEventListener("youdao-result", receive);
    node.addEventListener("youdao-stop", cancel);
    node.value = JSON.stringify(task);
    node.dispatchEvent(new Event("youdao-run"));
  });
}

export async function request(tab, task, signal) {
  signal.throwIfAborted();
  const target = { tabId: tab.id },
    id = crypto.randomUUID();
  const stop = () =>
    chrome.scripting
      .executeScript({
        target,
        args: [id],
        func: (key) => {
          const node = document.querySelector("[data-youdao-studio]");
          if (node?.dataset.running === key)
            node.dispatchEvent(new Event("youdao-stop"));
        }
      })
      .catch(() => {});
  signal.addEventListener("abort", stop, { once: true });
  try {
    const [{ result }] = await chrome.scripting.executeScript({
      target,
      func: exchange,
      args: [tab.url, id, task]
    });
    signal.throwIfAborted();
    if (!result) throw Error("后台忙、页面已变化或请求超时，请刷新连接。");
    if (result.error === "limit")
      throw Error("资料与教学稿超出模型上下文限制，请精简资料后重试。");
    if (result.error)
      throw Error("AI 未返回有效结果，请核对后台模型权限或重试。");
    return result;
  } finally {
    signal.removeEventListener("abort", stop);
  }
}

export async function transfer(tab, page) {
  const [{ result }] = await chrome.scripting.executeScript({
    target: { tabId: tab.id },
    args: [tab.url, page],
    func: (url, data) => {
      const inputs = document.querySelectorAll("input[data-youdao-entry]");
      if (
        location.href !== url ||
        inputs.length !== 1 ||
        inputs[0].dataset.youdaoEntry !== data.headword
      )
        return false;
      inputs[0].value = JSON.stringify(data);
      inputs[0].dispatchEvent(new Event("input", { bubbles: true }));
      return true;
    }
  });
  if (!result) throw Error("请打开同名词条的 AI 工作台后刷新连接。");
  await chrome.tabs.update(tab.id, { active: true });
}
