export const statusMessages = {
  guideStatus: ["查词条状态", "查詞條狀態", "Check entry status"],
  entryNote: [
    "只查发布状态时，不会把摘录发送给模型。",
    "只查發布狀態時，不會把摘錄傳送給模型。",
    "Status checks do not send the excerpt to the model."
  ],
  statusLimit: [
    "每次最多查询 8 个词条，请分批提问。",
    "每次最多查詢 8 個詞條，請分批提問。",
    "Ask about up to 8 entries at a time."
  ],
  statusRefresh: ["刷新状态", "重新整理狀態", "Refresh status"],
  recheckStatus: ["刷新结果", "重新整理結果", "Refresh results"],
  entryMenu: ["词条操作", "詞條操作", "Entry actions"],
  entryRef: ["词条引用", "詞條引用", "Referenced entry"],
  excerpt: ["编辑摘录", "編輯摘錄", "Edit excerpt"],
  entryRevision: [
    "引用 v{{version}}",
    "引用 v{{version}}",
    "Cited v{{version}}"
  ],
  missingBindings: [
    "请先重新关联 {{words}}，再查询状态。",
    "請先重新關聯 {{words}}，再查詢狀態。",
    "Reconnect {{words}} before checking status."
  ],
  statusClearFocus: ["清除追问对象", "清除追問對象", "Clear follow-up target"],
  focusLabel: ["追问对象", "追問對象", "Follow-up"],
  statusGroup: ["发布状态", "發布狀態", "Publication status"],
  statusCurrent: ["生效版本", "生效版本", "Live version"],
  statusLast: ["上次发布", "上次發布", "Last published"],
  statusLatestDraft: ["最新草稿", "最新草稿", "Latest draft"],
  statusPublished: ["已发布", "已發布", "Published"],
  statusPending: ["未发布", "未發布", "Unpublished"],
  statusUnverified: ["待核实", "待核實", "Unverified"],
  statusUnavailable: ["未找到", "找不到", "Unavailable"],
  statusNoChanges: [
    "没有未发布修改",
    "沒有未發布修改",
    "No unpublished changes"
  ],
  statusHasChanges: ["有未发布修改", "有未發布修改", "Unpublished changes"],
  statusHistory: ["历史查询", "歷史查詢", "Past lookup"],
  statusOld: ["查看原查询记录", "檢視原查詢紀錄", "Show original result"],
  statusFrom: ["智能词库", "智慧詞庫", "Lexicon"],
  statusRecord: ["查询记录", "查詢紀錄", "Lookup record"],
  confirmScope: [
    "确认词条 {{current}} / {{total}}",
    "確認詞條 {{current}} / {{total}}",
    "Confirm entry {{current}} of {{total}}"
  ],
  alreadyLinked: ["已引用", "已引用", "Already attached"],
  noDuplicate: ["已选此词条", "已選此詞條", "Already selected"],
  selectEntry: ["选择词条", "選擇詞條", "Select entry"],
  reconnectEntry: ["重新关联", "重新關聯", "Reconnect"],
  viewEntry: ["查看词条", "查看詞條", "View entry"],
  entryWord: ["单词", "單字", "Word"],
  entryPhrase: ["短语", "片語", "Phrase"],
  prevPage: ["上一页", "上一頁", "Previous page"],
  nextPage: ["下一页", "下一頁", "Next page"],
  checkingEntry: [
    "正在查询发布状态…",
    "正在查詢發布狀態…",
    "Checking publication status…"
  ],
  statusFailed: [
    "无法读取发布状态，请重试。",
    "無法讀取發布狀態，請重試。",
    "Could not check publication status. Try again."
  ],
  statusDenied: [
    "无权查看词条状态，请联系管理员。",
    "無權查看詞條狀態，請聯絡管理員。",
    "You do not have permission to view this status. Contact an administrator."
  ],
  statusSession: [
    "登录已失效，请重新登录。",
    "登入已失效，請重新登入。",
    "Sign in again to check this entry."
  ],
  statusTime: ["查询于 {{time}}", "查詢於 {{time}}", "Checked {{time}}"],
  statusDraft: [
    "未发布，最新草稿为 v{{draft}}。",
    "未發布，最新草稿為 v{{draft}}。",
    "Unpublished. Latest draft v{{draft}}."
  ],
  statusLive: [
    "已发布，当前生效的是 v{{live}}，没有未发布修改。",
    "已發布，目前生效的是 v{{live}}，沒有未發布修改。",
    "Published. v{{live}} is live, with no unpublished changes."
  ],
  statusChanges: [
    "已发布 v{{live}}，仍有修改尚未生效。",
    "已發布 v{{live}}，仍有修改尚未生效。",
    "v{{live}} is published. Some changes are not live yet."
  ],
  statusNewDraft: [
    "已发布，当前生效的是 v{{live}}。最新草稿 v{{draft}} 尚未发布。",
    "已發布，目前生效的是 v{{live}}。最新草稿 v{{draft}} 尚未發布。",
    "v{{live}} is live. The latest draft v{{draft}} is unpublished."
  ],
  statusArchived: [
    "已归档，当前未生效。",
    "已歸檔，目前未生效。",
    "Archived. No version is live."
  ],
  statusPrevious: [
    "上次发布的是 v{{live}}。",
    "上次發布的是 v{{live}}。",
    "Last published version was v{{live}}."
  ],
  statusUnknown: [
    "发布状态待核实，请打开词条查看。",
    "發布狀態待核實，請開啟詞條查看。",
    "Status unclear. Open the entry to verify."
  ],
  statusMissing: [
    "未找到该词条，请重新选择。",
    "找不到該詞條，請重新選擇。",
    "Entry unavailable. Select another entry."
  ],
  statusReferenced: [
    "引用时为 v{{version}}。",
    "引用時為 v{{version}}。",
    "Referenced at v{{version}}."
  ],
  statusVersion: [
    "v{{version}} 当前未生效，无法据此判断是否曾发布。",
    "v{{version}} 目前未生效，無法據此判斷是否曾發布。",
    "v{{version}} is not live. Earlier publication history is unknown."
  ],
  statusDetails: [
    "如需核对发布条件或内容差异，请打开词条的「预览并发布」。",
    "如需核對發布條件或內容差異，請開啟詞條的「預覽並發布」。",
    "Open Preview and publish to review requirements or compare versions."
  ],
  statusSavedOnly: [
    "仅核对已保存的内容。",
    "僅核對已儲存的內容。",
    "Only saved changes are included."
  ],
  statusCompactDraft: [
    "草稿 v{{draft}} · 未发布",
    "草稿 v{{draft}} · 未發布",
    "Draft v{{draft}} · Unpublished"
  ],
  statusCompactLive: [
    "已发布 v{{live}}",
    "已發布 v{{live}}",
    "Published v{{live}}"
  ],
  statusCompactChanges: [
    "已发布 v{{live}} · 有改动",
    "已發布 v{{live}} · 有改動",
    "Live v{{live}} · Changes pending"
  ],
  statusCompactArchived: ["已归档", "已歸檔", "Archived"],
  statusNoMatch: [
    "当前范围内未找到匹配词条，请修改词头后重查。",
    "目前範圍內找不到符合的詞條，請修改詞頭後重查。",
    "No matching entries here. Try another headword."
  ],
  statusCancel: ["取消查询", "取消查詢", "Cancel lookup"]
} as const;
