import { yuqueMessages } from "./yuque/messages";
import { formReviewMessages } from "./formReviewMessages";
import { useAdminModuleTranslation } from "@/i18n";

const messages = {
  ...formReviewMessages,
  ...yuqueMessages,
  section_studio: ["AI 工作台", "AI 工作台", "AI studio"],
  section_apply: ["采纳并写入草稿", "採用並寫入草稿", "Apply to draft"],
  entry_context: ["当前词条草稿", "目前詞條草稿", "Current entry draft"],
  entry_question: ["询问当前词条", "詢問目前詞條", "Ask about this entry"],
  entry_placeholder: [
    "粘贴语雀链接，或询问 {{word}} 的用法…",
    "貼上語雀連結，或詢問 {{word}} 的用法…",
    "Paste a Yuque link or ask about {{word}}…"
  ],
  entry_use_reply: [
    "参考最近一轮问答",
    "參考最近一輪問答",
    "Use the latest exchange"
  ],
  entry_unsent: [
    "请先发送或清空输入框中的问题。",
    "請先傳送或清空輸入框中的問題。",
    "Send or clear your question before generating."
  ],
  entry_back: ["返回对话", "返回對話", "Back to chat"],
  entry_no_candidates: ["无候选", "無候選", "No candidates"],
  entry_show_preview: ["查看整词预览", "查看整詞預覽", "View entry preview"],
  entry_preview: ["整词预览", "整詞預覽", "Entry preview"],
  entry_meaning_limit: [
    "整词生成最多支持 80 个词义。",
    "整詞產生最多支援 80 個詞義。",
    "An entry can have up to 80 meanings for generation."
  ],
  section_intro: [
    "想怎么完善 {{word}}？",
    "想怎麼完善 {{word}}？",
    "How would you improve {{word}}?"
  ],
  section_preview_limit: [
    "整词生成要求超过 4000 字，请精简模板、固定要求或最近一轮问答。",
    "整詞產生要求超過 4000 字，請精簡範本、固定要求或最近一輪問答。",
    "Shorten the template, pinned instructions or latest exchange to fit 4,000 characters."
  ],
  section_skill_unavailable: [
    "这个技能仅在独立工作台可用。",
    "這個技能僅在獨立工作台可用。",
    "This skill is only available in the full studio."
  ],
  section_context_limit: [
    "加上当前词条后，引用资料超过 8 份或 24000 字。请精简或移除部分资料。",
    "加上目前詞條後，引用資料超過 8 份或 24000 字。請精簡或移除部分資料。",
    "The entry and references exceed 8 excerpts or 24,000 characters. Shorten or remove an excerpt."
  ],
  section_preview: [
    "试写完整词条 {{word}}",
    "試寫完整詞條 {{word}}",
    "Draft the full entry for {{word}}"
  ],
  section_preview_hint: [
    "试写整词，不写入草稿",
    "試寫整詞，不寫入草稿",
    "Preview the whole entry without changing the draft"
  ],
  section_estimate_hint: [
    "预估仅含现有资料。发送时新查到的词典内容会增加用量。",
    "預估僅含現有資料。傳送時新查到的詞典內容會增加用量。",
    "Estimates exclude dictionary results retrieved when sending."
  ],
  form_chat_searching: ["正在查词典…", "正在查詞典…", "Checking dictionaries…"],
  form_chat_search_failed: [
    "词典查询失败，请重试本次提问。",
    "詞典查詢失敗，請重試本次提問。",
    "Dictionary lookup failed. Try again."
  ],
  entry_ai_dictionary_references: [
    "词典参考",
    "詞典參考",
    "Dictionary references"
  ],
  entry_ai_source_builtin: ["内置词典", "內建詞典", "Built-in dictionary"],
  entry_ai_source_youdao: ["有道", "有道", "Youdao"],
  entry_ai_source_oxford: ["牛津", "牛津", "Oxford"],
  entry_ai_source_merriam: ["韦氏", "韋氏", "Merriam-Webster"],
  entry_ai_source_cambridge: ["剑桥", "劍橋", "Cambridge"],
  entry_ai_reference_previous: [
    "上一个词典",
    "上一個詞典",
    "Previous dictionary"
  ],
  entry_ai_reference_next: ["下一个词典", "下一個詞典", "Next dictionary"],
  entry_ai_reference_refresh: [
    "刷新{{dictionary}}资料",
    "重新整理{{dictionary}}資料",
    "Refresh {{dictionary}} reference"
  ],
  entry_ai_reference_refresh_failed: [
    "词典刷新失败，请重试。",
    "詞典重新整理失敗，請重試。",
    "Could not refresh the dictionary. Try again."
  ],
  entry_ai_reference_open: ["打开原词条", "開啟原詞條", "Open original entry"],
  entry_ai_source_found: ["已取得参考", "已取得參考", "Reference found"],
  entry_ai_source_unavailable: [
    "未能取得资料",
    "未能取得資料",
    "Source unavailable"
  ],
  entry_ai_source_no_match: ["无匹配", "無符合項目", "No match"],
  entry_ai_source_not_configured: ["未配置", "未設定", "Not configured"],
  entry_ai_source_missing: [
    "未返回资料",
    "未回傳資料",
    "No reference returned"
  ],
  entry_ai_source_no_inflections: [
    "本次未返回变形",
    "本次未回傳變形",
    "No inflections returned"
  ],
  entry_ai_source_index_inflection: ["韦氏索引", "韋氏索引", "Webster index"],
  entry_ai_form_stop: ["停止生成", "停止生成", "Stop generation"],
  entry_ai_form_resume: ["继续生成", "繼續生成", "Resume generation"],
  entry_ai_definition_body: ["释义正文", "釋義正文", "Definition text"],
  entry_ai_definition_level_suggestion: [
    "建议等级 {{level}}",
    "建議等級 {{level}}",
    "Suggested level {{level}}"
  ],
  entry_ai_definition_style_suggestion: [
    "建议方式 {{style}}",
    "建議方式 {{style}}",
    "Suggested style: {{style}}"
  ],
  entry_ai_definition_style_definition: ["分析", "分析", "Definition"],
  entry_ai_definition_style_sentence: ["整句", "整句", "Full sentence"],
  entry_ai_definition_grammar_suggestion: [
    "建议绑定语法结构",
    "建議綁定文法結構",
    "Suggested grammar structure"
  ],
  entry_ai_definition_text_only: [
    "本次只生成释义正文，释义等级和方式可在回填后设置。",
    "本次只生成釋義正文，釋義等級和方式可在回填後設定。",
    "Only the definition text was generated. You can set the level and style after applying it."
  ],
  entry_ai_relation_empty: [
    "本次没有可用的拓展词",
    "本次沒有可用的拓展詞",
    "No related word candidates this time"
  ],
  entry_ai_relation_empty_needs_gloss: [
    "当前词义缺少释义或译词。补充后再重新生成。",
    "目前詞義缺少釋義或譯詞。補充後再重新生成。",
    "Add a definition or a translation for this meaning, then regenerate."
  ],
  entry_ai_generated_forms: ["生成词形", "生成詞形", "Generated forms"],
  entry_ai_form_column: ["词形", "詞形", "Form"],
  entry_ai_no_form_proposals: [
    "没有词形候选",
    "沒有詞形候選",
    "No form candidates"
  ],
  entry_ai_generated_grammar: [
    "生成语法结构",
    "生成文法結構",
    "Generated grammar patterns"
  ],
  entry_ai_no_grammar_proposals: [
    "没有语法结构候选",
    "沒有文法結構候選",
    "No grammar pattern candidates"
  ],
  entry_ai_generated_groups: [
    "生成语义区间",
    "生成語義區間",
    "Generated meaning groups"
  ],
  entry_ai_no_group_proposals: [
    "没有语义区间候选",
    "沒有語義區間候選",
    "No meaning group candidates"
  ],
  entry_ai_generated_content: [
    "{{section}}候选",
    "{{section}}候選",
    "{{section}} candidates"
  ],
  entry_ai_content_column: ["候选", "候選", "Candidate"],
  entry_ai_no_content_proposals: [
    "没有可用候选",
    "沒有可用候選",
    "No candidates available"
  ]
} as const;

type FormGenerationMessages = Record<keyof typeof messages, string>;

declare module "@nyaapet/tsz-frontend-core/shared/i18n" {
  interface InterfaceNamespaces {
    adminLexiconFormGeneration: FormGenerationMessages;
  }
}

function bundle(index: 0 | 1 | 2) {
  return {
    adminLexiconFormGeneration: Object.fromEntries(
      Object.entries(messages).map(([key, values]) => [key, values[index]])
    ) as FormGenerationMessages
  };
}

const resources = { "zh-Hans": bundle(0), "zh-Hant": bundle(1), en: bundle(2) };

export function useFormGenerationTranslation() {
  return useAdminModuleTranslation("adminLexiconFormGeneration", resources);
}
