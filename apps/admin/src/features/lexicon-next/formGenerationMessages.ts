import { exampleMessages } from "./exampleMessages";
import { formReviewMessages } from "./formReviewMessages";
import { useAdminModuleTranslation } from "@/i18n";

const messages = {
  ...formReviewMessages,
  section_studio: ["AI 工作台", "AI 工作台", "AI studio"],
  section_apply: ["采纳并写入草稿", "採用並寫入草稿", "Apply to draft"],
  section_scope: ["仅修改{{label}}", "僅修改{{label}}", "Only edit {{label}}"],
  section_question: ["询问{{label}}", "詢問{{label}}", "Ask about {{label}}"],
  section_intro: [
    "想怎么改 {{word}} 的{{label}}？",
    "想怎麼改 {{word}} 的{{label}}？",
    "What would you like to change about {{word}} · {{label}}?"
  ],
  section_preview_changes: ["预览改动", "預覽變更", "Preview changes"],
  section_preview_pending: [
    "正在准备改动…",
    "正在準備變更…",
    "Preparing changes…"
  ],
  section_preview_limit: [
    "内容超过 4000 字。请让助手精简后再预览。",
    "內容超過 4000 字。請讓助手精簡後再預覽。",
    "Ask for a shorter reply to preview changes within 4,000 characters."
  ],
  section_skill_unavailable: [
    "这个技能只在独立工作台可用，请选择当前板块的技能。",
    "這個技能只在獨立工作台可用，請選擇目前區塊的技能。",
    "This skill is only available in the full studio. Choose a section skill."
  ],
  section_context_limit: [
    "加上当前板块后，引用资料超过 8 份或 24000 字。请精简或移除部分资料。",
    "加上目前區塊後，引用資料超過 8 份或 24000 字。請精簡或移除部分資料。",
    "The section and references exceed 8 excerpts or 24,000 characters. Shorten or remove an excerpt."
  ],
  section_preview: [
    "试写 {{word}} 的{{label}}",
    "試寫 {{word}} 的{{label}}",
    "Preview {{label}} for {{word}}"
  ],
  section_preview_hint: [
    "仅预览当前板块",
    "僅預覽目前區塊",
    "Preview this section only"
  ],
  section_estimate_hint: [
    "预估仅含现有资料。发送时新查到的词典内容会增加用量。",
    "預估僅含現有資料。傳送時新查到的詞典內容會增加用量。",
    "Estimates exclude dictionary results retrieved when sending."
  ],
  form_chat_context: [
    "当前词条的词形与发音",
    "目前詞條的詞形與發音",
    "Forms and pronunciation for this entry"
  ],
  form_chat_input: [
    "询问词形与发音",
    "詢問詞形與發音",
    "Ask about forms and pronunciation"
  ],
  form_chat_placeholder: [
    "询问 {{word}} 的词形、拼写或英美发音…",
    "詢問 {{word}} 的詞形、拼字或英美發音…",
    "Ask about forms, spelling or pronunciation of {{word}}…"
  ],
  form_chat_searching: ["正在查词典…", "正在查詞典…", "Checking dictionaries…"],
  form_chat_ipa: ["词典音标", "詞典音標", "Dictionary IPA"],
  form_chat_accept: ["采纳候选", "採用候選", "Apply candidates"],
  form_chat_search_failed: [
    "词典查询失败，请重试本次提问。",
    "詞典查詢失敗，請重試本次提問。",
    "Dictionary lookup failed. Try again."
  ],
  form_chat_unsent: [
    "候选中有未发送的提问，请先发送或清空。",
    "候選中有未傳送的提問，請先傳送或清空。",
    "Send or clear the pending question in the candidate row."
  ],
  ...exampleMessages,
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
  entry_ai_form_start: ["开始生成", "開始生成", "Start generation"],
  entry_ai_form_stop: ["停止生成", "停止生成", "Stop generation"],
  entry_ai_form_resume: ["继续生成", "繼續生成", "Resume generation"],
  entry_ai_form_retry: ["重试生成", "重試生成", "Retry generation"],
  entry_ai_form_generating: [
    "正在生成词形与发音…",
    "正在生成詞形與發音…",
    "Generating forms and pronunciation…"
  ],
  entry_ai_form_regenerating: [
    "正在重新生成词形与发音…",
    "正在重新生成詞形與發音…",
    "Regenerating forms and pronunciation…"
  ],
  entry_ai_form_failed: [
    "未能生成词形与发音",
    "未能生成詞形與發音",
    "Could not generate forms and pronunciation"
  ],
  entry_ai_definition_generating: [
    "正在生成{{section}}…",
    "正在生成{{section}}…",
    "Generating {{section}}…"
  ],
  entry_ai_definition_regenerating: [
    "正在重新生成{{section}}…",
    "正在重新生成{{section}}…",
    "Regenerating {{section}}…"
  ],
  entry_ai_definition_failed: [
    "未能生成{{section}}",
    "未能生成{{section}}",
    "Could not generate {{section}}"
  ],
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
  entry_ai_relation_generating: [
    "正在生成拓展词…",
    "正在生成拓展詞…",
    "Generating related words…"
  ],
  entry_ai_relation_regenerating: [
    "正在重新生成拓展词…",
    "正在重新生成拓展詞…",
    "Regenerating related words…"
  ],
  entry_ai_relation_failed: [
    "未能生成拓展词",
    "未能生成拓展詞",
    "Could not generate related words"
  ],
  entry_ai_relation_gloss_first: [
    "建议先补充当前词义",
    "建議先補充目前詞義",
    "Add context for this sense first"
  ],
  entry_ai_relation_gloss_steps: [
    "关闭抽屉，在当前词义下填写释义或添加常见译词，再回来生成拓展词。",
    "關閉抽屜，在目前詞義下填寫釋義或新增常見譯詞，再回來生成拓展詞。",
    "Close this panel, add a definition or a common translation to this sense, then return to generate related words."
  ],
  entry_ai_relation_empty: [
    "本次没有可用的拓展词",
    "本次沒有可用的拓展詞",
    "No related word candidates this time"
  ],
  entry_ai_relation_empty_needs_gloss: [
    "当前词义缺少释义或译词。补充后再重新生成。",
    "目前詞義缺少釋義或譯詞。補充後再重新生成。",
    "Add a definition or a translation for this sense, then regenerate."
  ],
  entry_ai_form_no_new_candidates: [
    "本次没有新候选，仍显示上次结果。",
    "本次沒有新候選，仍顯示上次結果。",
    "No new candidates. Showing the previous results."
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
    "Generated sense groups"
  ],
  entry_ai_no_group_proposals: [
    "没有语义区间候选",
    "沒有語義區間候選",
    "No sense group candidates"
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
