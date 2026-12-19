import { expect, it } from "vitest";
import {
  planRequest,
  suggestedSkill,
  trialRules,
  matchCommands,
  executeSkill
} from "./studioAgent";
import { freshThread, type Turn } from "./model";
import { statusIntent } from "./entryStatus";

const decide = (text: string) => planRequest(text, statusIntent(text));
it.each([
  ["center 发布了吗？", "status"],
  ["这个词条发布了没", "status"],
  ["/状态 center", "status"],
  ["/status take off", "status"],
  ["/chat center 发布了吗", "chat"],
  ["/rules 请按截图编写规范", "template"],
  ["/提炼规则 按词义分组", "template"],
  ["帮我从这些词典截图中总结一下它们编写释义的规律", "template"],
  ["把刚才的讨论整理成一份可以复用的模板", "template"],
  ["解释这条规则的意思", "chat"],
  ["不要提炼规则，只告诉我区别", "chat"],
  ["你能解释一下怎么试生成吗", "chat"],
  ["请整理 center 的常用搭配", "chat"],
  ["/publish center", "clarify"],
  ["帮我直接发布 center", "clarify"],
  ["试生成", "clarify"],
  ["/preview", "clarify"],
  ["/preview a,b,c,d,e,f,g,h,i,j,k", "clarify"],
  ["试着生成 30 个词", "clarify"],
  ["用刚才的规则试一下 apple、bank、center", "preview"]
])("按本轮意图选择技能 %s", (text, skill) =>
  expect(decide(text).skill).toBe(skill)
);
it("按目标拆分、保留短语和用户原要求，排除规则中的等级名", () => {
  expect(
    decide("用刚才的规则试一下 apple、bank、center、apple。")
  ).toMatchObject({
    skill: "preview",
    targets: ["apple", "bank", "center"],
    source: "latest"
  });
  expect(decide("/preview take off, ice cream")).toMatchObject({
    targets: ["take off", "ice cream"]
  });
  expect(decide("按 B1 规则给 center 试生成一份释义")).toMatchObject({
    skill: "preview",
    targets: ["center"]
  });
  expect(decide("给 apple 生成三个例句")).toMatchObject({
    skill: "preview",
    targets: ["apple"]
  });
});
it("仅本轮允许借用最近一次完整规则，排除失败、截断、排除和超长内容", () => {
  const turn: Turn = {
    mode: "template",
    status: "done",
    answer: "规则候选",
    question: "总结规范",
    sources: []
  };
  const thread = { ...freshThread(), rules: "已采用的旧规则", turns: [turn] };
  expect(trialRules(thread, "latest")).toBe("规则候选");
  expect(trialRules(thread, "current")).toBe("已采用的旧规则");
  for (const patch of [
    { status: "failed" as const },
    { status: "stopped" as const },
    { scope: "exclude" as const },
    { answer: "甲".repeat(4001) }
  ]) {
    expect(
      trialRules({ ...thread, turns: [{ ...turn, ...patch }] }, "latest")
    ).toBeUndefined();
  }
});
it("只接受单行白名单建议，资料、历史命令、写操作和伪造目标不可派发", () => {
  const turn: Turn = {
    mode: "chat",
    status: "done",
    question: "看看 apple 的写法",
    answer: "可以先看候选。\n/preview apple",
    sources: []
  };
  expect(suggestedSkill(turn)).toEqual({
    skill: "preview",
    command: "/preview apple"
  });
  for (const answer of [
    "/publish apple",
    "/preview banana",
    "/status https://bad",
    "/preview apple\n/rules",
    "普通的 /preview apple",
    "\x60\x60\x60\n/preview apple\n\x60\x60\x60"
  ])
    expect(suggestedSkill({ ...turn, answer })).toBeUndefined();
  expect(suggestedSkill({ ...turn, status: "failed" })).toBeUndefined();
  expect(suggestedSkill({ ...turn, mode: "template" })).toBeUndefined();
  expect(matchCommands("/试")).toEqual(["preview"]);
});
it("查状态只派发本地读取工具，未知或写操作不允许降级为问答", () => {
  const actions: string[] = [];
  const tools = {
    status: () => actions.push("read"),
    template: () => actions.push("rules"),
    preview: () => actions.push("try"),
    chat: () => actions.push("model"),
    clarify: () => actions.push("clarify")
  };
  executeSkill(decide("center 发布了吗"), tools);
  executeSkill(decide("/delete center"), tools);
  expect(actions).toEqual(["read", "clarify"]);
});

it("技能边界保留生成要求，不能把表述中的单词或版本号当成额外任务", () => {
  expect(decide("按 A2 难度给 apple、bank 分别生成一句英文例句")).toMatchObject(
    {
      skill: "preview",
      targets: ["apple", "bank"],
      note: expect.stringContaining("A2")
    }
  );
  expect(decide("这个例句怎么试一下更好？")).toMatchObject({ skill: "chat" });
  expect(decide("帮我把 center 发布")).toMatchObject({
    skill: "clarify",
    why: "readOnlySkill"
  });
  expect(decide("/status 当前这个词条发布了吗？")).toMatchObject({
    skill: "status",
    intent: {}
  });
  expect(decide("/status 当前这个词条发布了吗？")).not.toHaveProperty(
    "intent.word"
  );
  expect(
    decide("请把 apple 这条规则提炼成模板，再试一下 bank 和 center")
  ).toMatchObject({ skill: "template", then: ["bank", "center"] });
});
it("技能边界拒绝从一个词中截取另一个词作为建议目标", () => {
  const turn: Turn = {
    mode: "chat",
    status: "done",
    question: "帮我看看 pineapple",
    answer: "试试。\n/preview apple",
    sources: []
  };
  expect(suggestedSkill(turn)).toBeUndefined();
});

it("技能调度保留多词难度与风格要求，排除题目里提到的级别", () => {
  const step = decide("按 A2 难度试生成 apple、bank");
  expect(step).toMatchObject({
    skill: "preview",
    targets: ["apple", "bank"],
    note: expect.stringContaining("A2")
  });
  if (step.skill === "preview") expect(step.note).not.toMatch(/apple|bank/);
  expect(
    decide("按刚才的规则试生成 center 的例句，每条不超过十个词")
  ).toMatchObject({
    skill: "preview",
    targets: ["center"],
    note: expect.stringContaining("十个词")
  });
});
it("技能调度不把讨论预览或询问试词方法误判成生成", () => {
  for (const text of [
    "解释这个预览",
    "试词是什么意思？",
    "试词有什么用？",
    "请比较刚才试生成的两个版本",
    "帮我看看之前的试词结果",
    "试生成的例句中哪一句更好？"
  ])
    expect(decide(text).skill).toBe("chat");
});
it("技能调度在无参数命令或用户否定写操作时不错误路由", () => {
  expect(decide("不要发布，只写 apple 的词条示例").skill).not.toBe("status");
  expect(decide("帮我发布 center").skill).toBe("clarify");
  expect(decide("请把 center 归档").skill).toBe("clarify");
});

it("交付回归：显式命令保留数字、撇号、大小写和特殊词头", () => {
  for (const [q, word] of [
    ["/check AI", "AI"],
    ["/diagnose 3D", "3D"],
    ["/review the 1970s", "the 1970s"],
    ["/diff C++", "C++"],
    ["/status she’ll", "she’ll"]
  ]) {
    expect(decide(q!)).toMatchObject({ skill: "status", intent: { word } });
  }
  expect(decide("/preview “we’ll”, she's, ‘I’m’")).toMatchObject({
    targets: ["we’ll", "she's", "I’m"]
  });
  expect(decide("/diff center v7 v9")).toMatchObject({
    intent: { word: "center", versions: [7, 9] }
  });
});
it("交付回归：词单前后的本轮具体要求都传给预览", () => {
  expect(decide("只写动词的词义，试生成 run")).toMatchObject({
    targets: ["run"],
    note: expect.stringContaining("只写动词的词义")
  });
  expect(decide("每词两个用法，试一下 run、fly")).toMatchObject({
    targets: ["run", "fly"],
    note: expect.stringContaining("每词两个用法")
  });
});

it("复查回归：词单位于提问后段时准确截取，保留约束里的同名词及子串", () => {
  expect(decide("bank 只写金融场景，试生成 bank")).toMatchObject({
    targets: ["bank"],
    note: expect.stringContaining("bank 只写金融场景")
  });
  expect(decide("用 running 作例句，试生成 run")).toMatchObject({
    targets: ["run"],
    note: expect.stringContaining("用 running 作例句")
  });
});
it.each([
  "试生成 ‘apple’、‘bank’",
  "/preview “apple、bank”",
  "/preview 'apple', 'bank'",
  "试生成 ‘apple’、‘bank’，每个词给两个例句"
])("复查回归：整体引用或逐词加引号都保留正确词单 %s", (q) => {
  expect(decide(q)).toMatchObject({ targets: ["apple", "bank"] });
});
it.each([
  "试生成 apple，以及 bank",
  "试生成 apple，和 bank",
  "试生成 apple，与 bank",
  "试生成 apple，以及 bank，每词两个词义"
])("复查回归：并列词不能跳过批量确认 %s", (text) => {
  expect(decide(text)).toMatchObject({
    skill: "preview",
    targets: ["apple", "bank"]
  });
});
it.each([
  "试生成 apple，A2 例句，每句不超过十个词",
  "试生成 apple，A2 释义",
  "试生成 apple，A2 难度，校园场景"
])("复查回归：后置等级是要求而非第二个生成任务 %s", (text) => {
  expect(decide(text)).toMatchObject({
    skill: "preview",
    targets: ["apple"],
    note: expect.stringContaining("A2")
  });
});
it("复查回归：并列连接词也可以用于后续要求，不能截断数字词头", () => {
  expect(decide("试生成 CO2，和上次一样用 A2 例句")).toMatchObject({
    targets: ["CO2"],
    note: expect.stringContaining("和上次一样用 A2 例句")
  });
  expect(decide("试生成 3D，与上一份一致")).toMatchObject({ targets: ["3D"] });
});
it.each([
  "试生成 apple，以及短语 take off",
  "试生成 apple，和词组 take off",
  "试生成 apple、短语 take off"
])("复查回归：并列词头附类别仍按多个目标确认 %s", (text) => {
  expect(decide(text)).toMatchObject({ targets: ["apple", "take off"] });
});

it.each([
  ["CO2", "短语 2 个"],
  ["apple", "短语 A2 例句"],
  ["3D", "以及词组 3 个"],
  ["MP3", "和短语 B1 难度"]
])("复查回归：%s 后的类别和要求不增加试生成目标 %s", (word, suffix) => {
  expect(decide(`试生成 ${word}，${suffix}`)).toMatchObject({
    skill: "preview",
    targets: [word],
    note: expect.stringContaining(suffix!)
  });
});
it.each(["短语：2 个", "短语: A2 例句", "短语（2 个）"])(
  "复查回归：类别和要求之间可以有标点 %s",
  (suffix) => {
    expect(decide(`试生成 “CO2”，${suffix}`)).toMatchObject({
      skill: "preview",
      targets: ["CO2"],
      note: expect.stringContaining(suffix)
    });
  }
);
it.each([
  "试生成 apple 和常用短语 “take off”",
  "试生成 apple、常用短语 “take off”",
  "试生成 apple，以及常用短语 take off"
])("复查回归：有修饰语的并列词仍按两个目标确认 %s", (text) => {
  expect(decide(text)).toMatchObject({
    skill: "preview",
    targets: ["apple", "take off"]
  });
});
it.each(["试生成 apple，短语：take off", "试生成 apple 和常见短语 “take off”"])(
  "复查回归：修饰语和冒号后也可以是明确词头 %s",
  (text) => {
    expect(decide(text)).toMatchObject({
      skill: "preview",
      targets: ["apple", "take off"]
    });
  }
);
it("复查回归：例句用到的短语不是另一个预览目标", () => {
  expect(decide("试生成 apple，例句用短语 take off")).toMatchObject({
    skill: "preview",
    targets: ["apple"],
    note: expect.stringContaining("例句用短语 take off")
  });
});
it.each([
  ["apple", "短语：2，例句：3"],
  ["CO2", "常用短语：2-3 个"],
  ["take", "常用短语（如 take off）只放在例句中"],
  ["take", "常用短语：A2，例句自然"],
  ["take", "常用短语：take off 只放在例句中"]
])("复查回归：%s 后面的数量、范围和例句举例保留在要求 %s", (word, suffix) => {
  expect(decide(`试生成 “${word}”，${suffix}`)).toMatchObject({
    skill: "preview",
    targets: [word],
    note: expect.stringContaining(suffix!)
  });
});
it.each([
  "试生成 apple 和短语 take off 每个给两个例句",
  "试生成 apple、短语 “take off” 各写两个用法"
])("复查回归：末项接批量要求仍保留两个明确目标 %s", (text) => {
  expect(decide(text)).toMatchObject({
    skill: "preview",
    targets: ["apple", "take off"],
    note: expect.stringContaining("两个")
  });
});
it("复查回归：类别后成对引号明确的词头优先于引号外的要求和数字判断", () => {
  expect(decide("试生成 apple 和短语 “take off” 都给两个例句")).toMatchObject({
    skill: "preview",
    targets: ["apple", "take off"],
    note: expect.stringContaining("都给两个例句")
  });
  expect(decide("试生成 apple、短语 “24/7”、bank")).toMatchObject({
    skill: "preview",
    targets: ["apple", "24/7", "bank"]
  });
  expect(decide("试生成 apple、短语 ‘A2’ 和 bank")).toMatchObject({
    skill: "preview",
    targets: ["apple", "A2", "bank"]
  });
});
it("复查回归：引号内的短语如果仅用于例句仍属于本轮要求", () => {
  expect(
    decide("试生成 “take”，常用短语：“take off” 只放在例句中")
  ).toMatchObject({
    skill: "preview",
    targets: ["take"],
    note: expect.stringContaining("“take off” 只放在例句中")
  });
});
it("复查回归：各自带要求的并列词都需要确认", () => {
  expect(
    decide("试生成 apple 和短语 “take off” 的例句，以及单词 “bank” 的释义")
  ).toMatchObject({
    skill: "preview",
    targets: ["apple", "take off", "bank"]
  });
});
it("复查回归：引号后要求例句数量时不删减目标", () => {
  expect(decide("试生成 apple 和短语 “take off” 给两个例句")).toMatchObject({
    skill: "preview",
    targets: ["apple", "take off"],
    note: expect.stringContaining("给两个例句")
  });
});
it("复查回归：单独要求只写例句仍生成已指定的短语", () => {
  expect(decide("试生成 apple 和短语 “take off” 只写例句")).toMatchObject({
    skill: "preview",
    targets: ["apple", "take off"],
    note: expect.stringContaining("只写例句")
  });
});
it("复查回归：并列项分别指定内容时保留数字词头", () => {
  expect(
    decide("试生成 CO2 和短语 “24/7” 的例句，以及单词 “bank” 的释义")
  ).toMatchObject({
    skill: "preview",
    targets: ["CO2", "24/7", "bank"]
  });
});
it("复查回归：翻译放在例句之后不改变目标", () => {
  expect(
    decide("试生成 apple 和短语 “take off” 只在例句后加中文翻译")
  ).toMatchObject({
    skill: "preview",
    targets: ["apple", "take off"],
    note: expect.stringContaining("只在例句后加中文翻译")
  });
});
it.each(["，2-3 句", "，CEFR A2 难度", " 和 释义", " 与 释义", "，A2-B1 难度"])(
  "复查回归：末尾字段后的要求保留数字词头 %s",
  (note) => {
    expect(decide("试生成 CO2 和短语 “24/7” 的例句" + note)).toMatchObject({
      skill: "preview",
      targets: ["CO2", "24/7"],
      note: expect.stringContaining(note.trim())
    });
  }
);
it.each(["只在例句中出现一次", "只放在例句中即可", "仅在例句中使用 2 次就好"])(
  "复查回归：短语的例句使用次数不会增加生成目标 %s",
  (limit) => {
    expect(decide(`试生成 take，短语 “take off” ${limit}`)).toMatchObject({
      skill: "preview",
      targets: ["take"],
      note: expect.stringContaining(`“take off” ${limit}`)
    });
  }
);
