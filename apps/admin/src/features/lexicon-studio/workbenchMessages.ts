export const workbenchMessages = {
  ruleBackup: [
    "另有一份未同步的本机规则",
    "另有一份未同步的本機規則",
    "Unsynced rules on this device"
  ],
  restoreRule: ["恢复本机规则", "還原本機規則", "Restore local rules"],
  keepRemote: ["保留云端规则", "保留雲端規則", "Keep synced rules"],
  trialStatus: [
    "批次完成 {{count}} / {{total}}",
    "批次完成 {{count}} / {{total}}",
    "Batch {{count}} / {{total}}"
  ],
  newResult: ["本次结果", "本次結果", "Current result"],
  templatesTab: ["模板", "範本", "Templates"],
  materialsTab: ["资料", "資料", "Files"],
  trialImagesCount: [
    "每词 {{count}} 张，共发送 {{total}} 张原图",
    "每詞 {{count}} 張，共傳送 {{total}} 張原圖",
    "{{count}} images per word, {{total}} images in total"
  ],
  activeTerms: [
    "待试词单与上次不同，将按新词单生成。",
    "待試詞單與上次不同，將按新詞單產生。",
    "The word list changed. The next run will use the new list."
  ],
  sourceImage: ["截图 {{count}}", "截圖 {{count}}", "Screenshot {{count}}"],
  noMaterials: ["还没有保存的摘录", "還沒有儲存的摘錄", "No saved excerpts"],
  confirmRetry: [
    "上次结果未知，再次发送可能重复计费。仍要发送？",
    "上次結果未知，再次傳送可能重複計費。仍要傳送？",
    "The previous request may have been billed. Send again?"
  ],
  marked: ["已标记", "已標記", "Flagged"],
  intent: ["工作模式", "工作模式", "Mode"],
  extractRules: ["提炼规则", "提煉規則", "Extract rules"],
  trialMode: ["试词", "試詞", "Try words"],
  askMode: ["追问", "追問", "Ask"],
  extractHint: [
    "说明要从资料中提炼哪些规则",
    "說明要從資料中提煉哪些規則",
    "Describe the rules to extract"
  ],
  adoptTrial: ["采用并试词", "採用並試詞", "Apply and try words"],
  trialAction: [
    "试 {{count}} 个词",
    "試 {{count}} 個詞",
    "Try {{count}} words"
  ],
  rerun: [
    "复测所选 {{count}} 个词",
    "複測所選 {{count}} 個詞",
    "Retest {{count}} selected"
  ],
  resumeWaiting: [
    "仅生成未开始的 {{count}} 个词",
    "僅產生未開始的 {{count}} 個詞",
    "Run {{count}} unstarted"
  ],
  trials: ["试词结果", "試詞結果", "Trial results"],
  previousResult: ["上次结果", "上次結果", "Previous result"],
  previousRules: ["生成时的规则", "產生時的規則", "Rules used"],
  currentRules: ["当前规则", "目前規則", "Current rules"],
  outdated: ["旧稿结果", "舊稿結果", "Earlier draft"],
  noTrialRules: [
    "批量试词需要先采用或填写规则。",
    "批次試詞需要先採用或填寫規則。",
    "Apply or enter rules before trying multiple words."
  ],
  covered: [
    "当前规则已试 {{count}} / {{total}} 个词",
    "目前規則已試 {{count}} / {{total}} 個詞",
    "Batch {{count}} / {{total}} with current rules"
  ],
  markWord: [
    "标记 {{word}} 需要改进",
    "標記 {{word}} 需要改進",
    "Flag {{word}} for improvement"
  ],
  selectWord: [
    "选择复测 {{word}}",
    "選擇複測 {{word}}",
    "Select {{word}} for retest"
  ],
  reason: ["问题记录", "問題記錄", "Review note"],
  waiting: ["未开始", "未開始", "Not started"],
  unknown: ["结果未知", "結果未知", "Unknown outcome"],
  done: ["已完成", "已完成", "Complete"],
  failedTrial: ["生成失败", "產生失敗", "Failed"],
  retryUnknown: [
    "所选词有未确认结果，原请求可能已计费。仍要重新生成？",
    "所選詞有未確認結果，原請求可能已計費。仍要重新產生？",
    "An earlier request may have been billed. Generate again?"
  ],
  isolated: [
    "逐词独立生成，不带历史回答",
    "逐詞獨立產生，不帶歷史回答",
    "Independent trials without past replies"
  ],
  noImages: ["不带原图", "不帶原圖", "No images"],
  includePhotos: [
    "每个词附上 {{count}} 张原图",
    "每個詞附上 {{count}} 張原圖",
    "Include {{count}} images with each word"
  ],
  includeText: [
    "每个词附上 {{count}} 份摘录",
    "每個詞附上 {{count}} 份摘錄",
    "Include {{count}} excerpts with each word"
  ],
  photoOnce: ["仅本次发送原图", "僅本次傳送原圖", "Send originals once"],
  photoPinned: [
    "追问和提炼时继续带图",
    "追問和提煉時繼續帶圖",
    "Keep images for follow-ups and rules"
  ],
  scope: ["本次上下文", "本次上下文", "Context for this request"],
  lean: [
    "只带当前规则和显式固定的要求",
    "只帶目前規則和明確固定的要求",
    "Only current rules and pinned instructions"
  ],
  fixedInfo: [
    "独立试词只带手动固定的要求。",
    "獨立試詞只帶手動固定的要求。",
    "Only pinned instructions apply to trials."
  ],
  pinnedCount: [
    "固定要求 {{count}} 条",
    "固定要求 {{count}} 條",
    "{{count}} pinned instructions"
  ],
  pinRequirement: [
    "固定第 {{count}} 轮要求",
    "固定第 {{count}} 輪要求",
    "Pin request {{count}}"
  ],
  fixed: ["固定", "固定", "Pin"],
  cloudSaved: ["对话已同步", "對話已同步", "Conversation synced"],
  cloudSaving: ["对话待同步", "對話待同步", "Sync pending"],
  localSaved: ["草稿在本机", "草稿在本機", "Draft on this device"],
  localSaving: ["正在保存到本机", "正在儲存到本機", "Saving locally"],
  localOnly: [
    "仅本页有效。本机存储不可用，请在离开前复制输入并保留原图。",
    "僅本頁有效。本機儲存無法使用，離開前請複製輸入並保留原圖。",
    "Page only. Local storage is unavailable. Copy your input and keep your originals."
  ],
  localRecovery: ["本机未同步记录", "本機未同步記錄", "Unsynced local results"],
  interrupted: [
    "上次请求结果未知，未自动重发。再次发送可能产生费用。",
    "上次請求結果未知，未自動重發。再次傳送可能產生費用。",
    "The previous outcome is unknown. Nothing was resent. A new request may be billed."
  ],
  dropMissing: [
    "取消缺失的图片引用",
    "取消缺失的圖片引用",
    "Remove missing images"
  ],
  activeRun: [
    "返回生成中的会话",
    "返回產生中的會話",
    "Return to active conversation"
  ],
  trialAsk: ["追问 {{word}}", "追問 {{word}}", "Ask about {{word}}"],
  cancelFocus: ["取消指定试词", "取消指定試詞", "Clear trial focus"],
  trialTitle: ["试词 · {{word}}", "試詞 · {{word}}", "Trial · {{word}}"],
  invalidTerms: [
    "最多 10 个词或短语，每项限 200 字。",
    "最多 10 個詞或短語，每項限 200 字。",
    "Enter up to 10 terms, 200 characters each."
  ],
  materialTitle: [
    "从资料提炼规则",
    "從資料提煉規則",
    "Extract rules from sources"
  ],
  emptyTrial: [
    "输入要试的词或短语",
    "輸入要試的詞或短語",
    "Enter words or phrases"
  ],
  activeDraft: ["本机草稿", "本機草稿", "Local draft"],
  rulesUpdated: ["已修改规则", "已修改規則", "Rules changed"],
  runAgain: [
    "重新试 {{count}} 个词",
    "重新試 {{count}} 個詞",
    "Run {{count}} again"
  ]
} as const;
