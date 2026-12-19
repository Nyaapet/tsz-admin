export const yuqueMessages = {
  y_youdaoMismatch: [
    "请检查有道英文词头是否与当前词条一致。",
    "請檢查有道英文詞頭是否與當前詞條一致。",
    "Check the Youdao headword against this entry."
  ],
  y_youdaoLimit: [
    "有道正文超过 24000 字，未发送。",
    "有道正文超過 24000 字，未傳送。",
    "Youdao text exceeds 24,000 characters. Nothing sent."
  ],
  y_youdaoFailed: [
    "AI 整理失败，请核对模型权限和原文后重试。",
    "AI 整理失敗，請核對模型權限和原文後重試。",
    "Check model access and the source, then retry."
  ],
  y_youdaoReading: [
    "AI 正在整理有道资料…",
    "AI 正在整理有道資料…",
    "Processing Youdao with AI…"
  ],
  y_youdaoPreview: [
    "有道教学稿预览",
    "有道教學稿預覽",
    "Youdao teaching draft"
  ],
  y_youdaoAgain: ["重新生成", "重新產生", "Regenerate"],
  y_office: ["导入 Word / Pages", "匯入 Word / Pages", "Import Word / Pages"],
  y_officeHint: [
    "选择或拖入 .docx、.pages",
    "選擇或拖入 .docx、.pages",
    "Select or drop a .docx or .pages"
  ],
  y_officeInput: ["选择词条文档", "選取詞條文件", "Select entry document"],
  y_officeReading: [
    "正在本地解析文档…",
    "正在本機解析文件…",
    "Reading document locally…"
  ],
  y_officeBad: [
    "无法读取 Word 文档，请检查文件是否完整、未加密并保存为 .docx。",
    "無法讀取 Word 文件，請確認檔案完整、未加密並儲存為 .docx。",
    "Check that the document is complete, unencrypted and saved as .docx."
  ],
  y_pagesBad: [
    "无法读取 Pages 文档。请使用未加密的单文件 .pages，或在 Pages 中导出 Word 后重试。",
    "無法讀取 Pages 文件。請使用未加密的單一 .pages 檔案，或在 Pages 中輸出 Word 後重試。",
    "Choose an unencrypted single-file .pages document or export to Word and retry."
  ],
  y_officeLimit: [
    "请选择一份 10 MB 以内的 .docx 或 .pages 文档。",
    "請選取一份 10 MB 以內的 .docx 或 .pages 文件。",
    "Choose one .docx or .pages document up to 10 MB."
  ],
  y_officeResume: [
    "重新选择 {{name}} 核对版本，恢复审核进度",
    "重新選取 {{name}} 比對版本，還原核對進度",
    "Reselect {{name}} to verify the version and resume"
  ],
  y_officeWrong: [
    "文件与上次审核的版本不一致。请重新选择原文件，或使用文档导入开始新审核。",
    "檔案與上次版本不一致，請重新選取原檔或開始新匯入。",
    "The version differs. Choose the original file or start a new import."
  ],
  y_officePick: ["重新选择文件", "重新選取檔案", "Choose another file"],
  y_officePreview: ["文档导入预览", "文件匯入預覽", "Document import preview"],
  y_officeLocal: [
    "原文件仅在本机读取。AI 审核或追问时会发送相关内容。",
    "原檔僅在本機讀取。AI 核對或追問時將傳送相關內容。",
    "The file is read locally. AI review and questions send relevant excerpts."
  ],
  y_officeEmpty: [
    "未识别出可导入的词条，请检查词形、词义目录与表格标题。",
    "未辨識可匯入的詞條，請檢查詞形、詞義目錄與表格標題。",
    "No entry found. Check the headword, sense index and table headings."
  ],
  y_officeMissingHead: [
    "未识别词头，请在文档开头填写词条标题或补充原形表格。",
    "未辨識詞頭，請填寫詞條標題或補充原形表格。",
    "Add an entry title or a base form table."
  ],
  y_aiUndo: ["撤销批量采纳", "撤銷批次採用", "Undo bulk acceptance"],
  y_aiAdopted: [
    "已批量采纳 {{count}} 项",
    "已批次採用 {{count}} 項",
    "Accepted {{count}} suggestions"
  ],
  y_aiReady: [
    "已生成 {{count}} 项建议",
    "已產生 {{count}} 項建議",
    "{{count}} suggestions ready"
  ],
  y_aiRun: ["AI 辅助审核", "AI 輔助審核", "AI review"],
  y_aiCount: [
    "例句分级 {{examples}} 条 · 细分词性 {{subs}} 项",
    "例句分級 {{examples}} 條 · 細分詞性 {{subs}} 項",
    "{{examples}} example levels · {{subs}} subcategories"
  ],
  y_aiReviewing: [
    "AI 正在审核已勾选的待处理项…",
    "AI 正在審核已勾選的待處理項…",
    "Reviewing selected unresolved items…"
  ],
  y_aiAccept: ["采纳", "採用", "Accept"],
  y_aiSuggestion: ["AI 建议", "AI 建議", "AI suggestion"],
  y_aiAccepted: ["已采纳", "已採用", "Accepted"],
  y_aiManual: ["已手动设置", "已手動設定", "Manually set"],
  y_aiAll: [
    "一键采纳 {{count}} 项",
    "一鍵採用 {{count}} 項",
    "Accept {{count}} suggestions"
  ],
  y_aiMissing: [
    "补审 {{count}} 项",
    "補審 {{count}} 項",
    "Review {{count}} remaining"
  ],
  y_aiPartial: [
    "部分建议缺失或不符合当前目录，请补审或手动设置。",
    "部分建議缺失或不符合目前目錄，請補審或手動設定。",
    "Some suggestions were missing or invalid. Retry or set manually."
  ],
  y_aiLimit: [
    "单条资料过长，请精简后再审核。",
    "單筆資料過長，請精簡後再審核。",
    "Shorten the oversized item before reviewing."
  ],
  y_aiFailed: [
    "AI 审核未完成，请重试或手动设置。",
    "AI 審核未完成，請重試或手動設定。",
    "Review incomplete. Retry or set manually."
  ],
  y_aiOffline: [
    "模型暂不可用，可手动分级和匹配词性",
    "模型暫不可用，可手動分級和配對詞性",
    "Model unavailable. Review manually."
  ],
  y_aiScope: [
    "审核所有已选板块的待分级例句和待匹配词性。采纳仅更新预览，保留手动选择。",
    "審核所有已選區塊的待分級例句和待配對詞性。採用僅更新預覽，保留手動選擇。",
    "Review selected sections. Accepting updates the preview and preserves manual decisions."
  ],
  y_aiPreview: [
    "已更新预览，请核对后应用到草稿。",
    "已更新預覽，請核對後套用至草稿。",
    "Preview updated. Verify before applying."
  ],
  y_quick: ["导入语雀资料", "匯入語雀資料", "Import from Yuque"],
  y_quickHint: ["按词条板块整理", "按詞條區塊整理", "Organize by section"],
  y_pendingHint: [
    "定位分级与词性",
    "定位分級與詞性",
    "Levels and subcategories"
  ],
  y_evidenceHint: ["对照双语内容", "對照雙語內容", "Check bilingual content"],
  y_readingHint: [
    "正在读取公开文档，读取后将匹配词义并检查已有内容。",
    "正在讀取公開文件，隨後將比對詞義與現有內容。",
    "Reading public document, then matching senses and existing content."
  ],
  y_sideOff: ["收起原文", "收起原文", "Hide source"],
  y_discard: [
    "移除后会清除此文档的审核进度和撤销记录，已应用的草稿会保留。",
    "移除後會清除此文件的核對進度與復原記錄，保留已套用的草稿。",
    "Removing this document clears its review and undo history. Applied drafts are kept."
  ],
  y_unrated: ["未分级", "未分級", "Unrated"],
  y_updateGrades: [
    "设置 {{count}} 条",
    "設定 {{count}} 條",
    "Set {{count}} examples"
  ],
  y_saved: [
    "草稿已保存，可继续审核",
    "草稿已儲存，可繼續核對",
    "Draft saved. Continue reviewing."
  ],
  y_applied: [
    "已应用到草稿，请保存",
    "已套用至草稿，請儲存",
    "Applied to draft. Save to persist."
  ],
  y_undone: [
    "已撤销本次应用，预览修改已保留",
    "已撤銷本次套用，保留預覽修改",
    "Application undone. Preview edits retained."
  ],
  y_invalidUndo: [
    "草稿快照不兼容，请重新比对",
    "草稿快照不相容，請重新比對",
    "Incompatible snapshot. Compare again."
  ],
  y_rebased: [
    "草稿已变化，请重新确认匹配和冲突",
    "草稿已變更，請重新確認配對和衝突",
    "Draft changed. Review matches and conflicts again."
  ],
  y_changedSource: [
    "原文版本已变化，请重新审核",
    "原文版本已變更，請重新核對",
    "Document changed. Review again."
  ],
  y_storage: [
    "浏览器空间不足，续审或撤销记录可能不完整",
    "瀏覽器空間不足，續審或撤銷記錄可能不完整",
    "Storage unavailable. Review or undo history may be incomplete."
  ],
  y_resume: ["继续审核", "繼續核對", "Resume review"],
  y_panelView: ["按板块", "按區塊", "Sections"],
  y_senseView: ["按词义", "按詞義", "Senses"],
  y_senseApply: ["应用当前词义", "套用目前詞義", "Apply this sense"],
  y_allSenses: ["全部词义", "所有詞義", "All senses"],
  y_auto: ["自动下一项", "自動下一項", "Auto-advance"],
  y_jump: ["下一项待处理", "下一項待處理", "Next review"],
  y_readyOnly: ["可应用", "可套用", "Ready"],
  y_modified: ["已修改", "已修改", "Edited"],
  y_side: ["原文对照", "原文對照", "Compare source"],
  y_edit: ["编辑内容", "編輯內容", "Edit content"],
  y_previewChange: ["更新预览", "更新預覽", "Update preview"],
  y_restore: ["还原原文", "還原原文", "Restore source"],
  y_invalidEdit: [
    "请检查必填项和分值范围",
    "請檢查必填項和分數範圍",
    "Check required fields and score range"
  ],
  y_zh: ["中文名称", "中文名稱", "Chinese name"],
  y_en: ["英文名称", "英文名稱", "English name"],
  y_subZh: ["中文说明", "中文說明", "Chinese description"],
  y_subEn: ["英文说明", "英文說明", "English description"],
  y_translation: ["中文译文", "中文譯文", "Chinese translation"],
  y_text: ["正文", "正文", "Text"],
  y_usage: ["适用场景", "適用情境", "Usage"],
  y_word: ["词面", "詞面", "Word"],
  y_commonness: [
    "常见度（0.1–100，最多一位小数）",
    "常見度（0.1–100，最多一位小數）",
    "Commonness (0.1–100, one decimal place)"
  ],
  y_score: ["分值（0–100）", "分數（0–100）", "Score (0–100)"],
  y_gloss: ["释义", "釋義", "Gloss"],
  y_style: ["释义方式", "釋義方式", "Definition style"],
  y_groupBatch: ["本组分级", "本組分級", "Grade group"],
  y_history: ["应用记录", "套用記錄", "History"],
  y_undo: ["撤销应用", "撤銷套用", "Undo application"],
  y_undoHelp: [
    "恢复到上次应用前的草稿，保留审核修改。已保存过的内容需要再次保存才能同步撤销。",
    "還原到上次套用前的草稿，保留核對修改。已儲存的內容需再次儲存才能同步撤銷。",
    "Restore the previous draft and keep review edits. Save again to persist the undo."
  ],
  y_confirmUndo: ["确认撤销", "確認撤銷", "Confirm undo"],
  y_confirm: ["确认应用", "確認套用", "Confirm application"],
  y_save: ["保存草稿", "儲存草稿", "Save draft"],
  y_failedSave: [
    "保存未完成，请检查编辑器提示",
    "儲存未完成，請檢查編輯器提示",
    "Draft not saved. Check editor messages."
  ],
  y_applyHelp: [
    "只更新本地草稿，保存后同步到后台。",
    "僅更新本機草稿，儲存後同步到後台。",
    "Updates the local draft. Save to sync."
  ],
  y_resumeHelp: [
    "会重新读取原文并核对版本",
    "將重新讀取原文並核對版本",
    "Reloads the document and checks its version"
  ],
  y_unmatched: [
    "未匹配的细分词性留空，保留已有值",
    "未配對的細分詞性留空，保留既有值",
    "Unmatched subcategories keep existing values"
  ],
  y_batchHelp: [
    "仅设置当前范围已勾选的 {{count}} 条未分级例句",
    "只設定目前範圍已勾選的 {{count}} 條未分級例句",
    "Grade {{count}} selected, ungraded examples in this scope"
  ],
  y_clear: ["清除筛选", "清除篩選", "Clear filters"],
  y_matchSub: ["匹配细分词性", "配對細分詞性", "Match subcategory"],
  y_items: ["{{count}} 条", "{{count}} 條", "{{count}} items"],
  y_parse: ["解析语雀", "解析語雀", "Parse Yuque"],
  y_placeholder: [
    "输入 @yuque 和文档链接，或直接提问…",
    "輸入 @yuque 和文件連結，或直接提問…",
    "Type @yuque and a document URL, or ask a question…"
  ],
  y_ready: ["待处理", "待處理", "Needs review"],
  y_actual: ["实际发音", "實際發音", "Actual pronunciation"],
  y_dictionary: ["字典音标", "字典音標", "Dictionary IPA"],
  y_allSections: ["全部板块", "全部區塊", "All sections"],
  y_group: ["所属区间", "所屬區間", "Group"],
  y_show: ["来源", "來源", "Source"],

  y_single: ["应用当前板块", "套用目前區塊", "Apply current section"],
  y_choose: ["选择{{name}}", "選擇{{name}}", "Select {{name}}"],
  y_selected_apply: ["应用已选板块", "套用已選區塊", "Apply selected sections"],
  y_impact: ["拟写入 {{count}} 项", "擬寫入 {{count}} 項", "{{count}} changes"],
  y_extra: [
    "含 {{count}} 项关联内容",
    "含 {{count}} 項關聯內容",
    "Includes {{count}} prerequisites"
  ],
  y_skipReview: [
    "跳过 {{count}} 项待核对内容",
    "略過 {{count}} 項待核對內容",
    "Skipping {{count}} unresolved items"
  ],
  y_scope: [
    "已选 {{count}} 个板块",
    "已選 {{count}} 個區塊",
    "{{count}} sections selected"
  ],
  y_linked: [
    "应用当前板块将补入 {{count}} 项关联词义或语义区间",
    "套用目前區塊將補入 {{count}} 項關聯詞義或語義區間",
    "Applying this section adds {{count}} required senses or groups"
  ],
  y_done: ["已写入当前草稿", "已寫入目前草稿", "Applied to this draft"],
  y_sections: ["导入板块", "匯入區塊", "Import sections"],

  y_local: [
    "当前使用本地语雀预览。测试服暂不支持保存常见度为 100 的译词。",
    "本機調試正在讀取公開語雀文件。測試服尚不支援儲存常見度 100，請勿提交含滿分的草稿。",
    "Local preview. The test server cannot save a score of 100 yet. Do not submit a draft containing this score."
  ],
  y_missingLevels: [
    "{{count}} 条例句待分级",
    "{{count}} 條例句待分級",
    "{{count}} examples need levels"
  ],
  y_missingParts: [
    "{{count}} 个细分词性待匹配",
    "{{count}} 個細分詞性待配對",
    "{{count}} subcategories need matching"
  ],
  y_unchanged: [
    "仅供参考，保留现有内容",
    "僅供參考，保留現有內容",
    "For review only. Existing content will be kept."
  ],
  y_append: [
    "另加一条释义，保留原文",
    "另加一條釋義，保留原文",
    "Add another definition and keep the original"
  ],
  y_noGrade: ["不导入未分级例句", "不匯入未分級例句", "Skip unrated examples"],
  y_unassessed: ["暂不导入", "暫不匯入", "Skip"],
  y_preview: ["语雀整词预览", "語雀整詞預覽", "Yuque entry preview"],
  y_reading: [
    "正在读取语雀文档…",
    "正在讀取語雀文件…",
    "Reading Yuque document…"
  ],
  y_remove: ["移除文档", "移除文件", "Remove document"],
  y_reopen: ["查看导入预览", "查看匯入預覽", "View import"],
  y_refresh: ["重新读取", "重新讀取", "Refresh document"],
  y_retry: ["重试读取", "重試讀取", "Retry reading"],
  y_invalid: [
    "请粘贴公开语雀文档的 HTTPS 链接。",
    "請貼上公開語雀文件的 HTTPS 連結。",
    "Paste an HTTPS link to a public Yuque document."
  ],
  y_multiple: [
    "请一次只导入一篇语雀文档。",
    "請一次只匯入一篇語雀文件。",
    "Import one Yuque document at a time."
  ],
  y_failed: [
    "未能读取语雀文档，请检查链接与网络后重试。",
    "未能讀取語雀文件，請檢查連結與網路後重試。",
    "Could not read the document. Check the link and connection."
  ],
  y_unavailable: [
    "当前后端尚未提供语雀读取接口。",
    "目前後端尚未提供語雀讀取介面。",
    "This server does not support Yuque imports yet."
  ],
  y_private: [
    "未发布或非公开文档，请核对语雀分享权限。",
    "未發布或非公開文件，請核對語雀分享權限。",
    "Check that the document is published and public."
  ],
  y_notfound: [
    "文档已失效，请检查语雀链接。",
    "文件已失效，請檢查語雀連結。",
    "Document not found. Check the Yuque link."
  ],
  y_format: [
    "未能识别语雀正文，请检查文档格式。",
    "未能識別語雀正文，請檢查文件格式。",
    "Could not identify the published document body."
  ],
  y_large: [
    "文档过大，请按词条拆分后重试。",
    "文件過大，請依詞條拆分後重試。",
    "Document too large. Split it by entry."
  ],
  y_forbidden: [
    "当前账号没有读取权限。",
    "目前帳號沒有讀取權限。",
    "You do not have permission to import."
  ],
  y_rate: [
    "读取过于频繁，请稍后重试。",
    "讀取過於頻繁，請稍後重試。",
    "Too many requests. Try again later."
  ],
  y_open: ["查看原文", "查看原文", "View source"],
  y_anchor: ["链接位置", "連結位置", "Linked section"],
  y_missing: [
    "未找到链接指向的小节，已显示整篇文档。",
    "未找到連結指向的小節，已顯示整篇文件。",
    "Section not found. Showing the full document."
  ],
  y_outline: ["文档目录与原文", "文件目錄與原文", "Outline and source"],
  y_tables: ["{{count}} 张表", "{{count}} 張表", "{{count}} tables"],
  y_content: ["已识别", "已識別", "Recognized"],
  y_excluded: ["排除项", "排除項", "Excluded"],
  y_reference: ["仅供参考", "僅供參考", "Reference"],
  y_unknown: ["未识别", "未識別", "Unrecognized"],
  y_image: ["图片位置", "圖片位置", "Image location"],
  y_headword: [
    "未能确认文档词头与当前词条一致，无法写入。",
    "未能確認文件詞頭與目前詞條一致，無法寫入。",
    "The document headword must match this entry."
  ],
  y_language: [
    "当前支持英语词条与简体中文译文，请核对语言。",
    "目前支援英語詞條與簡體中文譯文，請核對語言。",
    "Select an English entry with Simplified Chinese translations."
  ],
  y_structure: [
    "未识别到词形或词义目录，当前文档仅供对话参考。",
    "未識別到詞形或詞義目錄，目前文件僅供對話參考。",
    "No form or sense index found. Available for discussion only."
  ],
  y_limit: [
    "草稿超过限制，请减少内容。",
    "草稿超過限制，請減少內容。",
    "The resulting draft exceeds the limit."
  ],
  y_stale: [
    "草稿或权限发生变化，请重新比对。",
    "草稿或權限變更，請重新比對。",
    "Draft or permissions changed. Compare again."
  ],
  y_compare: ["重新比对", "重新比對", "Compare again"],
  y_add: ["拟写入", "擬寫入", "To apply"],
  y_same: ["已有", "已有", "Existing"],
  y_skip: ["已跳过", "已略過", "Skipped"],
  y_review: ["待核对", "待核對", "Review"],
  y_conflict: ["保留原值", "保留原值", "Keep current"],
  y_use: ["采用文档值", "採用文件值", "Use source"],
  y_new: ["新增词义", "新增詞義", "Add sense"],
  y_nochange: [
    "没有可直接写入的变更。",
    "沒有可直接寫入的變更。",
    "No changes to apply."
  ],
  y_scores: [
    "含满分译词 {{count}} 条",
    "含滿分譯詞 {{count}} 條",
    "{{count}} equivalents scored 100"
  ],
  y_sub: ["细分词性", "細分詞性", "Subcategory"],
  y_level: ["词义等级", "詞義等級", "Sense level"],
  y_context: ["依赖语境", "依賴語境", "Context dependent"],
  y_warning: ["请核对原文", "請核對原文", "Check source"],
  y_all: ["所有变更", "所有變更", "All changes"],
  y_pending: ["只看待核对项", "只看待核對項", "Items to review"],
  y_exampleLevel: ["选择例句等级", "選擇例句等級", "Choose example level"],
  y_batch: ["批量设置未分级例句", "批次設定未分級例句", "Set unrated examples"],
  y_line: ["第 {{n}} 行", "第 {{n}} 列", "Row {{n}}"],
  y_before: ["当前值", "目前值", "Current"],

  y_tags: [
    "标签目录暂不可用，适用场景仅供参考。",
    "標籤目錄暫不可用，適用情境僅供參考。",
    "Tag catalog unavailable. Usage notes are for reference only."
  ],
  y_noExamples: [
    "当前没有例句创建权限或例句功能未开启。例句仅供参考。",
    "目前沒有例句建立權限或例句功能未開啟。例句僅供參考。",
    "Example creation is unavailable. Examples will be shown for reference."
  ],
  y_noSpace: [
    "引用已满，请移除部分附件后再询问语雀内容。",
    "引用已滿，請移除部分附件後再詢問語雀內容。",
    "Remove some attachments before asking about Yuque."
  ],
  y_noModel: [
    "模型暂不可用，仍可导入语雀、Word 和 Pages 文档。",
    "模型暫不可用，仍可匯入語雀、Word 和 Pages 文件。",
    "The model is unavailable. You can still import Yuque, Word or Pages documents."
  ]
} as const;
