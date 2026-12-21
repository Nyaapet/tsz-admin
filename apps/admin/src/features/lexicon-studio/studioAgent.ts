import { unquoteTerm } from "./text";
import { inspectionIntent, inspectionSkills } from "./entryInspection";
import { scopeOf, words, type Thread, type Turn } from "./model";
import { statusIntent, type StatusIntent } from "./entryStatus";

// Only these capabilities are exposed to the composer. Commands are user input,
// never interpreted from a reference, a template, or an unfinished stream.
export const skills = {
  status: {
    command: "/status",
    names: ["状态", "查状态", "查词条状态", "狀態"],
    label: "guideStatus",
    hint: "skillStatus"
  },
  template: {
    command: "/rules",
    names: ["规则", "提炼规则", "規則", "提煉規則"],
    label: "extractRules",
    hint: "skillRules"
  },
  preview: {
    command: "/preview",
    names: ["试生成", "试词", "預覽", "試生成"],
    label: "trialMode",
    hint: "skillPreview"
  },
  ...inspectionSkills,
  chat: {
    command: "/chat",
    names: ["问答", "对话", "問答", "對話"],
    label: "askMode",
    hint: "skillChat"
  }
} as const;
export type Skill = keyof typeof skills;
const names = Object.keys(skills) as Skill[];
export function matchCommands(text: string) {
  const term = text.trim().toLowerCase();
  return names.filter((key) => {
    const s = skills[key];
    return (
      s.command.startsWith(term) ||
      s.names.some((n) => ("/" + n).startsWith(term))
    );
  });
}
export function command(input: string) {
  const [name] = input.split(/\s/, 1);
  return names.find(
    (key) =>
      skills[key].command === name?.toLowerCase() ||
      skills[key].names.some((n) => "/" + n === name)
  );
}

export type PreviewPlan = {
  skill: "preview";
  targets: string[];
  source: "latest" | "current";
  note?: string;
};
export type Plan =
  | { skill: "chat"; text: string }
  | { skill: "template"; text: string; then?: string[] }
  | { skill: "status"; text: string; intent: StatusIntent }
  | PreviewPlan
  | {
      skill: "clarify";
      why:
        | "unknownCommand"
        | "missingWords"
        | "invalidTerms"
        | "readOnlySkill"
        | "missingSkillInput";
    };

const extract =
  /(?:提炼|提取|归纳|总结|整理|提煉|總結|生成|编写|写成|转成|转换成|制定|做成|抽取|改写|优化).{0,90}(?:规则|规律|规范|模板|要求|規則|範本)|(?:extract|summari[sz]e|create).{0,40}(?:rules|template)/i;
const trial =
  /(?:试生成|試生成|试着生成|试写|试一?下|试试|试词|跑一下|跑一遍|试做|测试一下|预览一下|try generating|preview\b)/i;
const write =
  /(?:直接|立即|帮我|请|替我|现在|把|将).{0,16}(?:发布|入库|删除|归档|保存到词库|写入词库)(?!了|吗|没|状态|条件|过|前)|^(?:发布|归档|删除|入库)\s*[a-z\p{Script=Han}]/iu;
const editorQuestion =
  /(?:怎么|如何|为什么|是啥|是什么|什么意思|解释|不要|不用|先别|无需|能否介绍|有什么用|有啥用|用来做什么|哪一?个更|哪一?句|比较|对比|试词结果|试生成的|区别|翻译成|教我|能不能讲|how (?:to|do)|what is)/i;
function terms(raw: string) {
  const normalized = raw
    .replace(/[、；;]/g, ",")
    .replace(/\s*(?:以及|和|与)\s*/g, ",")
    .replace(/[。！？?!]+$/u, "");
  const separator = /[,，\n]/;
  const parts = normalized.split(separator);
  // A pair enclosing the list differs from one pair around each term.
  const first = parts[0]!.trim();
  const last = parts.at(-1)!.trim();
  const list =
    parts.length > 1 &&
    first === unquoteTerm(first) &&
    last === unquoteTerm(last)
      ? unquoteTerm(normalized).split(separator)
      : parts;
  return words(list.map(unquoteTerm).join("\n"));
}
function previewPlan(
  raw: string,
  source: PreviewPlan["source"],
  note?: string
): Plan {
  try {
    const targets = terms(raw);
    return targets.length
      ? { skill: "preview", targets, source, ...(note ? { note } : {}) }
      : { skill: "clarify", why: "missingWords" };
  } catch {
    return { skill: "clarify", why: "invalidTerms" };
  }
}
function naturalPreview(text: string): Plan {
  const source =
    /刚才|上面|方才|刚(?:刚)?(?:总结|提炼|整理|生成)|上(?:一|个)轮|上一版|刚刚/.test(
      text
    )
      ? "latest"
      : "current";
  const trigger = Array.from(text.matchAll(new RegExp(trial.source, "gi"))).at(
    -1
  );
  const start = trigger ? trigger.index + trigger[0].length : 0;
  const tail = text.slice(start);
  const after = tail.replace(
    /^\s*(?:一下子|一下|这些词|这几个词|单词|词条|[：:])?\s*/,
    ""
  );
  // Keep original offsets for the note. Classify the part after each
  // separator before stripping optional conjunctions and word categories.
  const category =
    /(?:常用|常见|固定|高频|常考|动词|名词|英文|英语)?(?:短语|词组|单词|词条)\s*[：:]?\s*/u;
  const leadingCategory = new RegExp("^" + category.source, "u");
  const trailing =
    /(?:[的各]?(?:释义|例句|词形|词条|内容|数据|含义)|的数据|的例句|的释义|这几个词|这三个词|这两个词|吧|看看|试试|[。！？?!])+$/u;
  let end = after.length;
  for (const separator of after.matchAll(/[,，；;、\n]|以及|和|与/gu)) {
    const clause = after
      .slice(separator.index + separator[0].length)
      .replace(/^\s*(?:(?:以及|和|与)\s*)?/u, "");
    const next = clause.replace(leadingCategory, "");
    const quantityOrLevel =
      /^[\p{P}\s]*(?:(?:Pre-A1|[A-C][12])|\d+)\s*\p{Script=Han}/iu.test(next);
    // A category may introduce either a term or a requirement. Only a
    // standalone spelling counts as another target, never counts or examples.
    const part = next.split(/[,，；;、\n]|以及|和|与/u, 1)[0]!;
    // Explicit quotes disambiguate spellings such as “24/7” or “A2”.
    // Requirements following the closing quote are outside the target.
    const quoted =
      next !== clause &&
      part.match(
        /^(?:「[^」]+」|“[^”]+”|《[^》]+》|"[^"]+"|‘[^’]+’|'[^']+(?:'[a-z]+)*')(?=\s*(?:\p{Script=Han}|[。！？?!]|$))/iu
      )?.[0];
    if (quoted) {
      const suffix = part.slice(quoted.length).trim();
      // A phrase restricted to examples belongs to the note. A local
      // field request such as “的例句” can precede further list members.
      if (
        /^(?:只|仅)(?:放在|用在|用于|出现在|作为|在|展示在|保留在|写在)例句(?:中|里|内)?(?:(?:出现|使用)(?:\s*(?:[一二两三四五六七八九十]+|\d+)\s*次)?)?(?:即可|就好|就行)?[。！？?!]*$/u.test(
          suffix
        )
      ) {
        end = separator.index;
        break;
      }
      const nextIsConstraint =
        /^(?:[,，；;、\n]|以及|和|与)\s*(?:(?:CEFR\s*)?(?:Pre-A1|[A-C][12])|\d+)(?:\s*[-–—~至到]\s*(?:(?:Pre-A1|[A-C][12])|\d+))?\s*(?:\p{Script=Han}|$)/iu.test(
          next.slice(part.length)
        );
      if (
        suffix &&
        (nextIsConstraint ||
          !/^的?(?:例句|释义|词形|词条|内容|数据|含义)$/u.test(suffix))
      ) {
        end = after.length - next.length + quoted.length;
        break;
      }
      continue;
    }
    const requirement = part.search(/每|各|分别/u);
    const candidate = (requirement < 0 ? part : part.slice(0, requirement))
      .trim()
      .replace(trailing, "")
      .trim();
    const categoryNote =
      next !== clause &&
      (!/^[「“‘《"'a-z0-9]/iu.test(candidate) ||
        !/\p{Script=Latin}/u.test(candidate) ||
        /\p{Script=Han}/u.test(candidate) ||
        /^(?:Pre-A1|[a-c][12])$/i.test(candidate));
    if (
      !next ||
      quantityOrLevel ||
      categoryNote ||
      /^\p{Script=Han}/u.test(next)
    ) {
      end = separator.index;
      break;
    }
    if (next !== clause && requirement > 0) {
      end = after.length - next.length + requirement;
      break;
    }
  }
  const list = after.slice(0, end).trimEnd().replace(trailing, "").trim();
  // Keep field assignments in the instruction while parsing the original
  // quoted spellings instead of falling back to a letters-only search.
  const spellings = list.replace(
    /([」”》"’'])\s*的?(?:例句|释义|词形|词条|内容|数据|含义)(?=\s*(?:[、，,；;\n]|以及|和|与))/gu,
    "$1"
  );
  const headwords = spellings.replace(
    new RegExp(
      /([、，,；;\n]|以及|和|与)\s*/.source +
        category.source +
        /(?=[「“‘《"'a-zA-Z0-9])/.source,
      "gu"
    ),
    "$1"
  );
  if (
    trigger &&
    /^[「“‘《"'a-zA-Z0-9]/u.test(headwords) &&
    !/\p{Script=Han}/u.test(headwords.replace(/和|与|以及/g, ""))
  ) {
    const at = text.length - after.length;
    const prefix = text
      .slice(0, trigger.index)
      .replace(/^[，,、。\s]+|[，,、。\s]+$/g, "");
    const suffix = text.slice(at + list.length);
    return previewPlan(
      headwords,
      source,
      spellings !== list
        ? text
        : prefix || suffix.replace(/[。！？?!\s]+$/u, "")
          ? text.slice(0, at) + "本词" + suffix
          : undefined
    );
  }
  const matches = text
    .replace(/\b(?:Pre-A1|[A-C][12])\b/gi, "")
    .match(
      /[\p{Script=Latin}][\p{Script=Latin}\p{M}'’-]*(?: +[\p{Script=Latin}][\p{Script=Latin}\p{M}'’-]*)*/gu
    );
  if (!matches?.length) return { skill: "clarify", why: "missingWords" };
  if (matches.length > 1 && !/[、,，;；\n和与]/.test(text))
    return { skill: "clarify", why: "missingWords" };
  return previewPlan(
    matches.join(","),
    source,
    matches.length === 1
      ? text
      : text
          .replace(matches.join("、"), "本词")
          .replace(
            /(?:[a-zA-Z][a-zA-Z'’-]*\s*[,，、;；和与]\s*)+[a-zA-Z][a-zA-Z'’-]*/g,
            "本词"
          )
  );
}

export function planRequest(input: string, status?: StatusIntent): Plan {
  const text = input.trim();
  if (text.startsWith("/")) {
    const name = command(text);
    const rest = text.replace(/^\/\S+\s*/, "").trim();
    switch (name) {
      case "diagnose":
      case "review":
      case "check":
      case "diff":
        return { skill: "status", text, intent: inspectionIntent(rest, name)! };

      case "status": {
        if (!rest) return { skill: "status", text, intent: {} };
        const intent = statusIntent(rest);
        if (intent) return { skill: "status", text, intent };
        try {
          const targets = terms(rest);
          if (targets.length > 8)
            return { skill: "clarify", why: "invalidTerms" };
          return {
            skill: "status",
            text,
            intent:
              targets.length === 1 ? { word: targets[0] } : { words: targets }
          };
        } catch {
          return { skill: "clarify", why: "invalidTerms" };
        }
      }
      case "template":
        return { skill: "template", text: rest };
      case "preview":
        return previewPlan(rest, "current");
      case "chat":
        return rest
          ? { skill: "chat", text: rest }
          : { skill: "clarify", why: "missingSkillInput" };
      default:
        return { skill: "clarify", why: "unknownCommand" };
    }
  }
  const inspection = inspectionIntent(text);
  if (inspection) return { skill: "status", text, intent: inspection };
  if (status) return { skill: "status", text, intent: status };
  if (!editorQuestion.test(text) && write.test(text))
    return { skill: "clarify", why: "readOnlySkill" };
  if (text.length <= 1000 && !editorQuestion.test(text)) {
    if (extract.test(text)) {
      const parts = text.split(/(?:然后|再用|接着|并用|再试)/);
      const next =
        parts.length > 1 && trial.test(text)
          ? naturalPreview("试一下 " + (text.split(trial).at(-1) ?? ""))
          : undefined;
      return {
        skill: "template",
        text: next?.skill === "preview" ? parts[0]! : text,
        ...(next?.skill === "preview" ? { then: next.targets } : {})
      };
    }
    if (
      trial.test(text) ||
      (/(?:写|编写|生成|提供|拟).{0,35}(?:例句|释义|词条|词形|译词|英文定义)/u.test(
        text
      ) &&
        /[a-zA-Z]{2,}/.test(text))
    )
      return naturalPreview(text);
  }
  return { skill: "chat", text };
}

export function trialRules(thread: Thread, source: PreviewPlan["source"]) {
  if (source === "current") return thread.rules;
  const last = [...thread.turns].reverse().find((t) => t.mode === "template");
  if (!last) return thread.rules.trim() ? thread.rules : undefined;
  return last.status === "done" &&
    scopeOf(last) !== "exclude" &&
    last.answer.trim() &&
    last.answer.length <= 4000
    ? last.answer
    : undefined;
}

type Tools = {
  [K in Plan["skill"]]: (step: Extract<Plan, { skill: K }>) => void;
};
export function executeSkill(step: Plan, tools: Tools) {
  switch (step.skill) {
    case "status":
      return tools.status(step);
    case "template":
      return tools.template(step);
    case "preview":
      return tools.preview(step);
    case "chat":
      return tools.chat(step);
    case "clarify":
      return tools.clarify(step);
  }
}

// A model suggestion can only prepare another user-editable request. It is
// never a source of an entry ID or of autonomous/paid follow-up calls.
export function suggestedSkill(turn: Turn) {
  if (turn.mode !== "chat" || turn.status !== "done" || turn.graded) return;
  const lines = turn.answer.trimEnd().split("\n");
  const last = lines.pop()?.trim();
  if (
    !last ||
    !last.startsWith("/") ||
    last.length > 240 ||
    lines.some((line) => /^\s*(?:\/|\x60\x60\x60|~~~)/.test(line))
  )
    return;
  const skill = command(last);
  if (!skill || skill === "chat" || !last.startsWith(skills[skill].command))
    return;
  const args = last.slice(skills[skill].command.length).trim();
  if (args) {
    if (skill === "template" || !/^[\p{L}\p{M}0-9'’ ,、-]+$/u.test(args))
      return;
    const targets = args.split(/[,、]/).map((v) => v.trim());
    if (
      targets.length >
        (skill === "status" ? 8 : skill === "preview" ? 10 : 1) ||
      targets.some(
        (word) =>
          !word ||
          !new RegExp("(?<![a-zA-Z0-9])" + word + "(?![a-zA-Z0-9])", "u").test(
            turn.question
          )
      )
    )
      return;
  }
  return { skill, command: last };
}

// Preview prompts are implementation details. Keep them intact for validation,
// retry and continuation, but label the result with the actual headword.
export function previewName(question: string) {
  return /^(?:按照当前规则生成词条数据，词头为「|按照目前規則產生詞條資料，詞頭為「|Generate entry data using the current rules for “)(.+?)[」”][。.](?:\n|$)/.exec(
    question
  )?.[1];
}
