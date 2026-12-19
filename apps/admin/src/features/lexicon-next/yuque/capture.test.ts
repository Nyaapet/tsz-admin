import { expect, it } from "vitest";
// @ts-expect-error Standalone Chrome extension module, outside the Admin TS build.
import { capture } from "../../../../../../extensions/youdao/capture.js";
it("分栏按顺序采集并还原选中项，排除页脚", async () => {
  document.body.innerHTML =
    '<div class="modules"><div class="simple-explain"><div class="title">we</div></div><div id="catalogue_author"><ul class="dict-tabs"><li class="tab-item active">简明</li><li class="tab-item">柯林斯</li></ul><div class="dict-book">我们</div></div></div><footer>广告</footer>';
  const tabs = document.querySelectorAll("li");
  tabs.forEach(
    (tab, i) =>
      (tab.onclick = () => {
        tabs.forEach((t) => t.classList.toggle("active", t === tab));
        document.querySelector(".dict-book")!.textContent = i
          ? "我们，咱们"
          : "我们";
      })
  );
  const url = "https://dict.youdao.com/result?word=we&lang=en";
  const data = await capture(url);
  expect(data.blocks).toEqual(["we", "简明\n我们", "柯林斯\n我们，咱们"]);
  expect(tabs[0]).toHaveClass("active");
  await expect(capture(url.replace("we", "us"))).rejects.toThrow();
});
it("排除栏目广告，不触发跨页例句搜索", async () => {
  document.body.innerHTML =
    '<div class="modules"><div class="simple-explain"><div class="title">we</div></div><div id="catalogue_sentence"><ul class="dict-tabs"><li class="tab-item active">双语例句</li></ul><div class="dict-book">We sing.<div class="promo-ad">广告</div><div class="more"><div class="unfold">查看更多</div></div></div></div></div>';
  let navigated = false;
  document.querySelector<HTMLElement>(".unfold")!.onclick = () => {
    navigated = true;
  };
  const data = await capture("https://dict.youdao.com/result?word=we&lang=en");
  expect(navigated).toBe(false);
  expect(data.blocks).toEqual(["we", "双语例句\nWe sing."]);
});
