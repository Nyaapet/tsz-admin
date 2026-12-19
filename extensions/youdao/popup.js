import { collect, studios, request, transfer } from "./tasks.js";
const $ = (id) => document.getElementById(id);
const source = $("source"),
  backend = $("backend"),
  instruction = $("instruction");
const pages = await chrome.storage.local.get(null);
const sessions = new Map();
let targets = [],
  active,
  view = "original";
const page = () => pages[source.value];
const current = () => sessions.get(source.value);
const selected = () => targets.find((t) => String(t.id) === backend.value);
function say(message, error = false) {
  $("status").textContent = message;
  $("status").dataset.error = String(error);
}
function element(tag, text, cls) {
  const item = document.createElement(tag);
  item.textContent = text;
  if (cls) item.className = cls;
  return item;
}
function controls() {
  const busy = !!active;
  for (const el of document.querySelectorAll("button,input,select,textarea"))
    el.disabled = busy;
  $("stop").hidden = !busy;
  $("stop").disabled = false;
  $("workspace").hidden = document.querySelector("footer").hidden = !page();
  $("send").disabled = busy || !current()?.reviewed;
  $("generate").textContent = current()?.reviewed ? "修改教学稿" : "生成教学稿";
  $("hint").hidden = !!selected();
}
function show(next) {
  view = next;
  for (const el of document.querySelectorAll("[data-view]"))
    el.setAttribute("aria-pressed", String(el.dataset.view === view));
  for (const el of document.querySelectorAll("article"))
    el.hidden = el.id !== view;
  const data = page();
  controls();
  if (!data) return;
  const session = current();
  $("link").href = data.url;
  $("blocks").replaceChildren(
    ...data.blocks.map((value, i) => {
      const box = document.createElement("details");
      const [title, ...body] = value.split("\n");
      box.append(
        element("summary", i === 0 ? data.headword : title.slice(0, 36)),
        element(
          "p",
          i && title.length <= 36 && body.length ? body.join("\n") : value
        )
      );
      return box;
    })
  );
  $("chat").replaceChildren(
    ...session.messages.map(({ role, text }) => element("div", text, role))
  );
  if (!session.messages.length)
    $("chat").append(element("p", "可以问「哪些词义有双语例句支持？」"));
  const draft = $("draft");
  draft.replaceChildren();
  if (!session.reviewed)
    draft.append(element("p", "点击生成教学稿，按词义整理释义和例句。"));
  else
    for (const [index, sense] of session.reviewed.senses.entries()) {
      const card = element("section", "", "sense");
      card.append(
        element("h2", index + 1 + ". " + sense.label),
        element("small", sense.pos + " · " + sense.level),
        element("p", sense.en),
        element("p", sense.zh)
      );
      for (const e of sense.examples) {
        const quote = element("blockquote", e.text);
        quote.append(element("small", e.translation + " · " + e.level));
        card.append(quote);
      }
      draft.append(card);
    }
}
function choose() {
  if (!sessions.has(source.value))
    sessions.set(source.value, { messages: [], history: [] });
  instruction.value = "";
  show(current()?.reviewed ? "draft" : "original");
  say(
    page()
      ? page().headword +
          " · " +
          Array.from(page().blocks.join("\n")).length +
          " 字"
      : "输入单词自主整理，或打开有道页面手动采集。"
  );
}
function list(key) {
  source.replaceChildren();
  for (const [id, data] of Object.entries(pages).sort(
    (a, b) => b[1].capturedAt - a[1].capturedAt
  )) {
    source.add(
      new Option(
        data.headword + " · " + new Date(data.capturedAt).toLocaleString(),
        id
      )
    );
  }
  if (key) source.value = key;
  choose();
}
async function refresh() {
  const previous = backend.value;
  targets = await studios();
  backend.replaceChildren();
  if (targets.length !== 1)
    backend.add(
      new Option(targets.length ? "选择智能词库页面" : "未连接智能词库", "")
    );
  for (const t of targets)
    backend.add(
      new Option(
        (t.word || "智能词库") + " · " + t.origin + " · #" + t.index,
        t.id
      )
    );
  if (targets.some((t) => String(t.id) === previous)) backend.value = previous;
  controls();
}
function connection() {
  const tab = selected();
  if (!tab)
    throw Error("请在本窗口打开新版后台的智能词库，刷新连接并选择页面。");
  return tab;
}
async function run(action) {
  if (active) return;
  active = new AbortController();
  controls();
  try {
    await action(active.signal);
  } catch (e) {
    say(
      active.signal.aborted
        ? "已停止，未提交草稿。"
        : e.message || "操作失败，请重试。",
      !active.signal.aborted
    );
  } finally {
    active = undefined;
    controls();
  }
}
async function read(word, signal) {
  say(word ? "正在查询有道并采集各栏目…" : "正在读取当前页面…");
  const data = await collect(chrome, word, signal);
  const key = "entry:" + data.headword;
  await chrome.storage.local.set({ [key]: data });
  pages[key] = data;
  sessions.delete(key);
  list(key);
  signal.throwIfAborted();
}
async function ai(mode, signal, task = "") {
  const tab = connection();
  const data = page(),
    session = current();
  const revision = session.reviewed;
  if (mode === "ask" && !task) throw Error("请输入问题。");
  if (Array.from(data.blocks.join("\n")).length > 24000)
    throw Error("正文超过 24000 字，仅保留本机原文。");
  say(
    data.headword + " · AI 正在" + (mode === "ask" ? "回答…" : "整理教学稿…")
  );
  const result = await request(
    tab,
    {
      mode,
      instruction: task,
      history: session.history,
      page: { ...data, reviewed: revision }
    },
    signal
  );
  signal.throwIfAborted();
  if (task) session.messages.push({ role: "question", text: task });
  if (result.reviewed) session.reviewed = result.reviewed;
  const summary =
    result.answer || "已整理 " + result.reviewed.senses.length + " 个词义。";
  if (task)
    session.history = [
      ...session.history,
      { question: task, answer: summary.slice(0, 4000) }
    ].slice(-6);
  session.messages.push({ role: "answer", text: summary });
  instruction.value = "";
  show(result.answer ? "chat" : "draft");
  say(result.answer ? "已回答" : "请核对教学稿，确认后送到后台预览。");
  if (result.answer) $("chat").lastElementChild.scrollIntoView();
  else $("draft").scrollIntoView();
}
$("search").onsubmit = (event) => {
  event.preventDefault();
  const word = $("word").value.trim().replace(/\s+/g, " ");
  run(async (signal) => {
    connection();
    await read(word, signal);
    await ai("generate", signal);
  });
};
$("read").onclick = () => run((signal) => read(null, signal));
$("generate").onclick = () =>
  run((signal) => ai("generate", signal, instruction.value.trim()));
$("ask").onclick = () =>
  run((signal) => ai("ask", signal, instruction.value.trim()));
$("refresh").onclick = () =>
  run(async () => {
    await refresh();
    say(selected() ? "已连接智能词库。" : "请检查登录状态并选择后台页面。");
  });
$("stop").onclick = () => active?.abort();
$("send").onclick = () =>
  run(async (signal) => {
    const tab = connection();
    const data = page();
    if (tab.word !== data.headword)
      throw Error(
        "请在后台打开 " + data.headword + " 的 AI 工作台，再刷新连接。"
      );
    signal.throwIfAborted();
    await transfer(tab, { ...data, reviewed: current().reviewed });
    say("已发送，请在后台核对差异并确认保存。");
  });
$("remove").onclick = () =>
  run(async () => {
    const key = source.value;
    if (!confirm("删除 " + page().headword + " 的本机原文和本次教学稿？"))
      return;
    await chrome.storage.local.remove(key);
    delete pages[key];
    sessions.delete(key);
    list();
  });
source.onchange = choose;
backend.onchange = controls;
for (const el of document.querySelectorAll("[data-view]"))
  el.onclick = () => show(el.dataset.view);
window.addEventListener("pagehide", () => active?.abort());
list();
await refresh();
