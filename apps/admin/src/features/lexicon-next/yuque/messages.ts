export const yuqueMessages = {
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
  y_tables: ["表格", "表格", "Tables"],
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
  y_review_help: [
    "未处理的项目将跳过，已有内容会保留。",
    "未處理的項目將略過，已有內容會保留。",
    "Unresolved items will be skipped. Existing content will be kept."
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
  y_source: ["文档值", "文件值", "Source"],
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
    "模型暂不可用，仍可粘贴公开语雀链接。",
    "模型暫不可用，仍可貼上公開語雀連結。",
    "The model is unavailable. Public Yuque links can still be imported."
  ]
} as const;
