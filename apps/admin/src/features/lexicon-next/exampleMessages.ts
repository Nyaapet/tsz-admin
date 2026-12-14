export const exampleMessages = {
  example_current: ["已配置例句", "已設定例句", "Configured examples"],
  example_none: [
    "当前词义暂无例句",
    "目前詞義暫無例句",
    "No examples for this sense yet"
  ],
  example_candidates: ["候选例句", "候選例句", "Suggested examples"],
  example_existing: ["已配置", "已設定", "Already configured"],
  example_batch: ["本批重复", "本批重複", "Duplicate in this batch"],
  example_invalid: [
    "例句或等级无效",
    "例句或等級無效",
    "Invalid example or level"
  ],
  example_all: ["全部", "全部", "All"],
  example_select: ["全选", "全選", "Select all"],
  example_selected: [
    "已选 {{count}} 条",
    "已選 {{count}} 條",
    "Selected: {{count}}"
  ],
  example_added: ["新增 {{count}} 条", "新增 {{count}} 條", "New: {{count}}"],
  example_added_draft: [
    "已新增 {{count}} 条，尚未保存",
    "已新增 {{count}} 條，尚未儲存",
    "Added to draft: {{count}}. Not saved yet."
  ],
  example_skipped: [
    "已存在 {{count}} 条",
    "已存在 {{count}} 條",
    "Existing: {{count}}"
  ],
  example_omitted: [
    "未选择 {{count}} 条",
    "未選擇 {{count}} 條",
    "Not selected: {{count}}"
  ],
  example_text: ["例句正文", "例句正文", "Example text"],
  example_level: ["难度等级", "難度等級", "Difficulty"],
  example_translation: ["译文", "譯文", "Translation"],
  example_recheck: [
    "原句已修改，请核对译文。",
    "原句已修改，請核對譯文。",
    "The sentence changed. Review the translation."
  ],
  example_checked: ["译文无误", "譯文無誤", "Keep translation"],
  example_undo: ["撤销修改", "復原修改", "Undo change"],
  example_close_title: [
    "放弃未配置的例句调整？",
    "放棄尚未套用的例句調整？",
    "Discard unapplied example changes?"
  ],
  example_refresh_title: [
    "重新生成全部例句？",
    "重新生成所有例句？",
    "Regenerate all examples?"
  ],
  example_generating: [
    "正在生成例句…",
    "正在生成例句…",
    "Generating examples…"
  ],
  example_regenerating: [
    "正在重新生成例句…",
    "正在重新生成例句…",
    "Regenerating examples…"
  ],
  example_failed: [
    "未能生成例句",
    "未能生成例句",
    "Could not generate examples"
  ],
  example_missing: [
    "有关联例句未加载，请返回编辑器重新加载后再配置。",
    "有關聯例句未載入，請返回編輯器重新載入後再設定。",
    "Reload linked examples in the editor before applying changes."
  ],
  example_preferences: ["生成偏好", "生成偏好", "Generation preferences"],
  example_auto: ["自动", "自動", "Automatic"],
  example_quantity: ["{{count}} 条", "{{count}} 條", "Examples: {{count}}"],
  example_count: ["生成数量", "產生數量", "Number of examples"],
  example_translate: ["同时生成译文", "同時產生譯文", "Include translations"],
  example_scene: ["场景要求", "情境要求", "Context"],
  example_scene_hint: [
    "例如：校园生活、日常交流",
    "例如：校園生活、日常交流",
    "For example, school or daily conversation"
  ],
  example_requirements: ["附加要求", "附加要求", "Instructions"],
  example_requirements_hint: [
    "例如：使用过去式，避免复杂从句",
    "例如：使用過去式，避免複雜從句",
    "For example, use the past tense and avoid complex clauses"
  ],
  example_prompt: [
    "询问用法，或说明想怎么改…",
    "詢問用法，或說明想怎麼改…",
    "Ask about usage or request a change…"
  ],
  example_before: ["修改前", "修改前", "Before"],
  example_after: ["修改后", "修改後", "After"],
  example_busy: ["正在核对例句…", "正在核對例句…", "Reviewing example…"],
  example_original: ["查看原始例句", "查看原始例句", "Show original example"],
  example_restore: ["恢复本句", "恢復本句", "Restore example"],
  example_gloss_hint: [
    "补充当前词义的释义或译词，有助于生成更贴合词义的例句。",
    "補充目前詞義的釋義或譯詞，有助於產生更貼合詞義的例句。",
    "Adding a definition or equivalent helps the examples match this sense."
  ]
} as const;
