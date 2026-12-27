export const nextSentenceMessages = {
  lex_tags: ["标签", "標籤", "Tags"],
  lex_meaning_tags: ["词义标签", "詞義標籤", "Meaning tags"],
  lex_choose_tags: ["选择标签", "選擇標籤", "Select tags"],
  lex_all_tags: ["全选", "全選", "Select all"],
  next_sentence_reference_label: [
    "{{locale}}例句 {{index}}",
    "{{locale}}例句 {{index}}",
    "{{locale}} example {{index}}"
  ],
  next_sentence_translation_label: ["译文", "譯文", "Translation"],
  next_sentence_usage_label: ["用法", "用法", "Usage"],
  next_sentence_confirm_selection: ["确认", "確認", "Confirm"],
  next_sentence_all_general: [
    "通用（全选）",
    "通用（全選）",
    "General (select all)"
  ],
  next_sentence_general: ["通用", "通用", "General"],
  next_sentence_choose: ["选择{{label}}", "選擇{{label}}", "Select {{label}}"],
  next_sentence_partly_selected: ["部分选择", "部分選取", "Some selected"],
  next_sentence_missing_option: [
    "配置不存在",
    "找不到此設定",
    "Unavailable option"
  ],
  next_sentence_metadata_stale: [
    "所选配置不存在，请重新加载目录。",
    "找不到所選設定，請重新載入目錄。",
    "The selected option is unavailable. Reload the catalog."
  ],
  next_sentence_discard_unapplied: [
    "放弃尚未应用的例句修改？",
    "放棄尚未套用的例句修改？",
    "Discard unapplied changes to the example?"
  ],
  next_sentence_discard: [
    "放弃例句修改？",
    "放棄例句修改？",
    "Discard changes to the example?"
  ],
  next_sentence_discard_help: [
    "尚未完成的正文、译文和配音修改将被丢弃。",
    "尚未完成的正文、譯文和配音修改將被捨棄。",
    "Unsaved changes to text, translations and audio will be discarded."
  ],
  next_sentence_original_required: [
    "请填写例句原文，或移除空白例句。",
    "請填寫例句原文，或移除空白例句。",
    "Enter the example text or remove the empty example."
  ],
  next_sentence_original: ["英语原文", "英語原文", "English text"],
  next_sentence_unreference: ["移除引用", "移除引用", "Remove link"],
  next_sentence_pending_save: [
    "例句修改待保存",
    "例句修改尚未儲存",
    "Unsaved example changes"
  ],
  next_sentence_example: ["例句", "例句", "Example"],
  next_sentence_for_locale: [
    "{{locale}}例句",
    "{{locale}}例句",
    "{{locale}} example"
  ],
  next_sentence_original_for_locale: [
    "{{locale}}例句原文",
    "{{locale}}例句原文",
    "{{locale}} example text"
  ],
  next_sentence_edit_original: [
    "编辑{{locale}}例句原文",
    "編輯{{locale}}例句原文",
    "Edit {{locale}} example text"
  ],
  next_sentence_enter_example: [
    "输入{{locale}}例句",
    "輸入{{locale}}例句",
    "Enter a {{locale}} example"
  ],
  next_sentence_catalog_failed: [
    "语体与领域目录加载失败",
    "讀取語體與領域目錄失敗",
    "Could not load register and domain options"
  ],
  next_sentence_difficulty: ["难度级别", "難度級別", "Difficulty level"],
  next_sentence_level: ["例句等级", "例句等級", "Example level"],
  next_sentence_select_level: ["请选择等级", "請選擇等級", "Select a level"],
  next_sentence_register: ["语体色彩", "語體色彩", "Register"],
  next_sentence_domain: ["行业领域", "行業領域", "Domain"],
  next_sentence_chinese_translation: [
    "中文译文",
    "中文譯文",
    "Chinese translation"
  ],
  next_sentence_chinese_translation_index: [
    "中文译文 {{index}}",
    "中文譯文 {{index}}",
    "Chinese translation {{index}}"
  ],
  next_sentence_translation_index: [
    "译文 {{index}}",
    "譯文 {{index}}",
    "Translation {{index}}"
  ],
  next_sentence_translation_invalid_freedom: [
    "自由度无效",
    "自由度無效",
    "Invalid translation freedom"
  ],
  next_sentence_freedom: ["自由度", "自由度", "Translation freedom"],
  next_sentence_freedom_index: [
    "译文 {{index}} 自由度",
    "譯文 {{index}} 自由度",
    "Translation {{index}} freedom"
  ],
  next_sentence_freedom_slider: [
    "译文 {{index}} 自由度滑块",
    "譯文 {{index}} 自由度滑桿",
    "Translation {{index}} freedom slider"
  ],
  next_sentence_freedom_value: [
    "译文自由度：{{value}}%",
    "譯文自由度：{{value}}%",
    "Translation freedom: {{value}}%"
  ],
  next_sentence_remove_translation_index: [
    "移除译文 {{index}}",
    "移除譯文 {{index}}",
    "Remove translation {{index}}"
  ],
  next_sentence_remove_translation: [
    "移除译文",
    "移除譯文",
    "Remove translation"
  ],
  next_sentence_translation_body: [
    "译文 {{index}} {{locale}}正文",
    "譯文 {{index}} {{locale}}正文",
    "Translation {{index}} {{locale}} text"
  ],
  next_sentence_add_translation: ["添加译文", "新增譯文", "Add translation"],
  next_sentence_no_edit: [
    "没有此例句的编辑权限。",
    "沒有此例句的編輯權限。",
    "You do not have permission to edit this example."
  ],
  next_sentence_edit_for_locale: [
    "编辑{{locale}}例句",
    "編輯{{locale}}例句",
    "Edit {{locale}} example"
  ],
  next_sentence_edit_incomplete: [
    "例句编辑尚未完成，请检查标注后重试。",
    "例句編輯尚未完成，請檢查標註後再試。",
    "The example could not be updated. Check its annotations and try again."
  ],
  next_sentence_apply: ["应用修改", "套用修改", "Apply changes"],
  next_sentence_section_title: ["多维例句", "多維例句", "Examples"],
  next_sentence_no_read: [
    "没有例句查看权限",
    "沒有例句檢視權限",
    "You do not have permission to view examples"
  ],
  next_sentence_linked_not_loaded: [
    "关联例句未加载，请重新加载词条。",
    "尚未載入關聯例句，請重新載入詞條。",
    "The linked example was not loaded. Reload the entry."
  ],
  next_sentence_pick_existing: [
    "引用已有例句",
    "引用現有例句",
    "Link an existing example"
  ],
  next_sentence_pick_english: [
    "引用英文例句",
    "引用英文例句",
    "Link an English example"
  ],
  next_sentence_search: ["搜索例句", "搜尋例句", "Search examples"],
  next_sentence_search_action: ["搜索", "搜尋", "Search"],
  next_sentence_reference_count: ["引用数", "引用數", "References"],
  next_sentence_linked: ["已引用", "已引用", "Linked"],
  next_sentence_link: ["引用", "引用", "Link"],
  next_sentence_load_failed: [
    "无法读取例句，请重试",
    "無法讀取例句，請再試一次",
    "Could not load the example. Try again."
  ],
  next_sentence_loading_tags: ["正在读取标签", "正在讀取標籤", "Loading tags"],
  next_sentence_tags_unavailable: [
    "标签目录不可用",
    "標籤目錄無法使用",
    "Tag catalog unavailable"
  ],
  next_sentence_no_example_for_locale: [
    "尚未填写{{locale}}例句",
    "尚未填寫{{locale}}例句",
    "No {{locale}} example yet"
  ],
  next_sentence_edit: ["编辑例句", "編輯例句", "Edit example"],
  next_sentence_empty_value: [
    "未填写{{label}}",
    "尚未填寫{{label}}",
    "No {{label}} yet"
  ],
  next_sentence_finish_translation: [
    "完成译文",
    "完成譯文",
    "Done editing translation"
  ],
  next_sentence_translation_style: [
    "译文风格",
    "譯文風格",
    "Translation style"
  ],
  next_sentence_save_forbidden: [
    "当前没有保存权限，已保留修改。",
    "目前沒有儲存權限，修改已保留。",
    "You do not have permission to save. Your edits were kept."
  ],
  next_sentence_reload_title: [
    "重新加载例句？",
    "重新載入例句？",
    "Reload the example?"
  ],
  next_sentence_reload_help: [
    "将丢弃尚未保存的修改并读取服务器版本。",
    "將捨棄尚未儲存的修改，並讀取伺服器版本。",
    "Unsaved changes will be discarded and the server version will be loaded."
  ],
  next_sentence_reload: ["重新加载", "重新載入", "Reload"],
  next_sentence_level_required: [
    "请选择例句等级。",
    "請選擇例句等級。",
    "Select an example level."
  ],
  next_sentence_audio_incomplete: [
    "配音生成未完成，请重试或取消对应音色后完成。",
    "配音尚未產生完成，請重試或取消對應音色後再完成。",
    "Audio generation did not finish. Retry or remove the selected voice to continue."
  ],
  next_sentence_saved_without_voice: [
    "例句文字已保存，请重新选择可用音色。",
    "例句文字已儲存，請重新選擇可用音色。",
    "Example text saved. Choose an available voice."
  ],
  next_sentence_save_failed: [
    "无法保存例句，请重试",
    "無法儲存例句，請再試一次",
    "Could not save the example. Try again."
  ],
  next_sentence_generate_and_save: [
    "生成配音并保存",
    "產生配音並儲存",
    "Generate audio and save"
  ],
  next_sentence_style_literal: ["直译", "直譯", "Metaphrase"],
  next_sentence_style_fluent: ["意译", "意譯", "Paraphrase"],
  next_sentence_style_adapted: ["创译", "創譯", "Transcreation"],
  next_sentence_style_metaphrase: ["直译", "直譯", "Metaphrase"],
  next_sentence_style_paraphrase: ["意译", "意譯", "Paraphrase"],
  next_sentence_style_transcreation: ["创译", "創譯", "Transcreation"],
  next_sentence_style_transcreation_pro: [
    "创译 Pro",
    "創譯 Pro",
    "Transcreation Pro"
  ],
  next_sentence_style_transcreation_max: [
    "创译 Max",
    "創譯 Max",
    "Transcreation Max"
  ],
  next_sentence_translation_required: [
    "译文不能为空；不需要的译文请移除",
    "譯文不得留空。請移除不需要的譯文",
    "A translation cannot be blank. Remove translations you do not need."
  ],
  next_sentence_freedom_invalid: [
    "翻译自由度须为 0–100%，最多一位小数",
    "翻譯自由度須為 0–100%，最多一位小數",
    "Enter a translation freedom of 0–100% with at most one decimal place."
  ],
  next_sentence_source_details: ["原文信息", "原文資訊", "Source text details"],
  next_sentence_refresh_catalog: [
    "刷新目录",
    "重新整理目錄",
    "Refresh catalog"
  ],
  next_sentence_no_translation: [
    "当前媒介语译文待补充",
    "目前媒介語言尚無譯文",
    "No translation in the current medium language"
  ],
  next_sentence_switch_translation: [
    "切换译文",
    "切換譯文",
    "Switch translation"
  ],
  next_sentence_style_missing: [
    "{{style}}待补，暂显示已有译文。",
    "尚無{{style}}譯文，暫時顯示現有譯文。",
    "No {{style}} translation is available. Showing an available translation."
  ],
  next_sentence_preview_load_failed: [
    "例句加载失败",
    "載入例句失敗",
    "Could not load examples"
  ],
  next_sentence_preview: ["多维例句预览", "多維例句預覽", "Example preview"],
  next_sentence_reading_level: [
    "英语阅读水平",
    "英語閱讀程度",
    "English reading level"
  ],
  next_sentence_filter_label: [
    "筛选{{label}}",
    "篩選{{label}}",
    "Filter by {{label}}"
  ],
  next_sentence_all: ["全部", "全部", "All"],
  next_sentence_level_fallback: [
    "当前阅读水平暂无可用例句，显示最近等级。",
    "目前閱讀程度沒有可用例句，顯示最接近的等級。",
    "No examples at this reading level. Showing the nearest level."
  ],
  next_sentence_ungraded: [
    "有 {{count}} 条例句待设等级",
    "有 {{count}} 條例句尚未設定等級",
    "Examples without a level: {{count}}"
  ],
  next_sentence_set_level: [
    "设置例句等级",
    "設定例句等級",
    "Set example level"
  ],
  next_sentence_no_filter_results: [
    "当前筛选条件下暂无例句",
    "目前篩選條件下沒有例句",
    "No examples match these filters"
  ],
  next_sentence_no_target_examples: [
    "当前目标语言尚未填写例句",
    "目前目標語言尚未填寫例句",
    "No examples in the current target language"
  ],
  next_sentence_more: ["更多例句", "更多例句", "More examples"]
} as const;
