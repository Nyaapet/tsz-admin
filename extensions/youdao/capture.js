// Chrome serializes this function into the selected Youdao tab.
export async function capture(href = location.href) {
  const url = new URL(href);
  const headword = url.searchParams.get("word");
  const root = document.querySelector(".modules");
  const intro = root?.querySelector(".simple-explain");
  const read = (el) => (el.innerText ?? el.textContent).trim();
  if (
    url.origin !== "https://dict.youdao.com" ||
    url.pathname !== "/result" ||
    url.searchParams.get("lang") !== "en" ||
    !headword ||
    !intro ||
    read(intro.querySelector(".title")) !== headword
  )
    throw Error("headword");
  function content(el) {
    let body = read(el);
    // “查看更多” opens a separate search. Never click it during capture.
    for (const node of el.querySelectorAll(
      ".promo-ad,.more,.ai-definition-toggle"
    )) {
      const label = read(node);
      if (label) body = body.replace(label, "");
    }
    return body.trim();
  }
  const blocks = [content(intro)];
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  for (const section of root.querySelectorAll('[id^="catalogue_"]')) {
    const tabs = [...section.querySelectorAll(".dict-tabs .tab-item")];
    const original = tabs.find((t) => t.classList.contains("active"));
    if (!tabs.length) {
      const toggle = section.querySelector(
        ".ai-definition-toggle.is-collapsed"
      );
      toggle?.click();
      try {
        if (toggle) await wait(180);
        const body = content(section);
        if (body) blocks.push(body);
      } finally {
        if (toggle && !toggle.classList.contains("is-collapsed"))
          toggle.click();
      }
      continue;
    }
    if (!original) throw Error("tabs");
    try {
      for (const tab of tabs) {
        const book = () => section.querySelector(".dict-book");
        if (!tab.classList.contains("active")) {
          const before = read(book());
          tab.click();
          for (let i = 0; i < 30; i++) {
            await wait(100);
            if (
              tab.classList.contains("active") &&
              book() &&
              read(book()) &&
              read(book()) !== before
            )
              break;
            if (i === 29) throw Error("timeout");
          }
        }
        const body = content(book());
        if (!body || !tab.classList.contains("active")) throw Error("empty");
        blocks.push(read(tab) + "\n" + body);
      }
    } finally {
      if (!original.classList.contains("active")) original.click();
    }
  }
  if (
    blocks.length < 2 ||
    !root.isConnected ||
    read(intro.querySelector(".title")) !== headword
  )
    throw Error("changed");
  return {
    url:
      "https://dict.youdao.com/result?word=" +
      encodeURIComponent(headword) +
      "&lang=en",
    headword,
    blocks,
    capturedAt: Date.now()
  };
}
