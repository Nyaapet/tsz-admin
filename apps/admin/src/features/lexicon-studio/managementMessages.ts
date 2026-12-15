export const managementMessages = {
  requiredInstruction: [
    "请填写固定要求，或改为排除。",
    "請填寫固定要求，或改為排除。",
    "Enter the pinned text or exclude the turn."
  ],
  chatTitle: ["会话标题", "會話標題", "Conversation title"],
  forkLabel: ["分支", "分支", "Branch"],
  ruleCopy: ["规则副本", "規則副本", "Rules copy"],
  refreshTemplates: ["刷新模板", "重新整理範本", "Refresh templates"],
  more: ["更多操作", "更多操作", "More actions"],
  pinChat: ["置顶会话", "置頂會話", "Pin conversation"],
  unpinChat: ["取消置顶", "取消置頂", "Unpin"],
  archive: ["归档会话", "封存會話", "Archive"],
  unarchive: ["恢复会话", "恢復會話", "Unarchive"],
  archived: ["已归档", "已封存", "Archived"],
  showActive: ["返回会话", "返回會話", "Active chats"],
  deleteChat: ["删除会话", "刪除會話", "Delete conversation"],
  deleteImpact: [
    "删除会话会清除对话、该会话的本机草稿和原图。已保存模板和其他分支会保留。",
    "刪除會話會清除對話、該會話的本機草稿和原圖。已儲存範本及其他分支會保留。",
    "Deletes this conversation and its local drafts and images. Saved templates and other branches are kept."
  ],
  branch: ["创建分支", "建立分支", "Branch conversation"],
  fromHere: ["从此处继续", "從此處繼續", "Branch here"],
  rulesOnly: ["仅用规则新开", "僅用規則新開", "New chat with rules only"],
  branchTitle: ["分支名称", "分支名稱", "Branch title"],
  parentChat: ["来源会话", "來源會話", "Source conversation"],
  cutoff: ["保留到第几轮", "保留到第幾輪", "Keep through turn"],
  withFixed: ["复制固定要求", "複製固定要求", "Copy pinned instructions"],
  withRefs: ["复制当前文档摘录", "複製目前文件摘錄", "Copy current excerpts"],
  withImages: [
    "复制所选历史中的本机原图",
    "複製所選歷史中的本機原圖",
    "Copy local images from the included turns"
  ],
  branchHint: [
    "沿用当前规则和板块，不复制未发送的输入。原图需要本机可用。",
    "沿用目前規則和板塊，不複製未傳送的輸入。原圖需要本機可用。",
    "Keeps current rules and section. Unsent drafts stay here. Copies require locally available originals."
  ],
  branchError: [
    "原图缺失或本机复制失败。可取消复制原图再试。",
    "原圖缺失或本機複製失敗。可取消複製原圖再試。",
    "Some originals are unavailable. Retry without images."
  ],
  resultsMore: ["显示更多结果", "顯示更多結果", "Show more matches"],
  matchAt: ["第 {{count}} 轮", "第 {{count}} 輪", "Turn {{count}}"],
  noArchive: ["还没有归档会话", "還沒有封存會話", "No archived chats"],
  instructions: ["固定要求", "固定要求", "Pinned instructions"],
  excerptLabel: [
    "第 {{count}} 轮固定内容",
    "第 {{count}} 輪固定內容",
    "Pinned text from turn {{count}}"
  ],
  asHistory: ["用于追问", "用於追問", "Include in chat"],
  exclude: ["排除", "排除", "Exclude"],
  pinSelection: ["固定选中内容", "固定選取內容", "Pin selection"],
  memoryHelp: [
    "用于追问的轮次保留完整问答。固定后只发送可编辑的要求，试词也会带上。排除不会删除原文。",
    "用於追問的輪次保留完整問答。固定後只傳送可編輯的要求，試詞也會帶上。排除不會刪除原文。",
    "History includes the full exchange. Pinning sends only the edited instruction, including for trials. Excluding keeps the original."
  ],
  sourceVersion: ["来源版本", "來源版本", "Source version"],
  versions: ["版本记录", "版本記錄", "Versions"],
  compare: ["对比规则", "比較規則", "Compare rules"],
  compareWith: ["对比版本", "比較版本", "Compare with"],
  noDiff: ["规则相同", "規則相同", "Identical rules"],
  acceptChange: [
    "采用修改 {{count}}",
    "採用修改 {{count}}",
    "Accept change {{count}}"
  ],
  acceptAll: ["全部采用", "全部採用", "Accept all"],
  resetDiff: ["全部撤销", "全部復原", "Undo all"],
  useDiff: ["应用到草稿", "套用至草稿", "Apply to draft"],
  candidateRules: ["候选规则", "候選規則", "Proposed rules"],
  undoDraft: ["撤销本次替换", "復原本次替換", "Undo replacement"],
  copies: ["保留本页为副本", "保留本頁為副本", "Keep local changes as copies"],
  copySuffix: ["冲突副本", "衝突副本", "Conflict copy"],
  compareCloud: ["查看两份修改", "查看兩份修改", "Compare changes"],
  latestCloud: ["云端最新版本", "雲端最新版本", "Latest synced version"],
  thisTab: ["本页修改", "本頁修改", "Local changes"],
  missingRemote: ["云端没有此会话", "雲端沒有此會話", "No remote conversation"],
  conflictHint: [
    "保留云端内容，另存本页修改过的会话和新增模板、摘录。不会重放删除操作。原图只在本机复制。",
    "保留雲端內容，另存本頁修改過的會話及新增範本、摘錄。不會重放刪除操作。原圖只在本機複製。",
    "Keep remote data and copy edited conversations, new templates and excerpts. Deletions are not replayed. Originals stay local."
  ],
  changesCount: [
    "{{count}} 个会话、{{versions}} 个新增版本、{{items}} 份新增摘录",
    "{{count}} 個會話、{{versions}} 個新增版本、{{items}} 份新增摘錄",
    "{{count}} chats, {{versions}} new versions, {{items}} new excerpts"
  ],
  repairedLabels: [
    "旧文档中有字符被截断，已用替代符号标出。下次保存前会在本机备份原文。",
    "舊文件中有字元被截斷，已用替代符號標出。下次儲存前會在本機備份原文。",
    "Truncated characters are marked with a replacement symbol. A local copy of the original will be kept before saving."
  ],
  downloadOriginal: [
    "下载修复前的原文",
    "下載修復前的原文",
    "Download original before repair"
  ],
  backupFailed: [
    "未能备份原文档，已暂停写入。请检查本机存储后重试。",
    "未能備份原文件，已暫停寫入。請檢查本機儲存後重試。",
    "Backup failed. Saving is paused. Check browser storage and retry."
  ],
  compatibility: ["文档与备份", "文件與備份", "Document and backup"],
  downloadBackup: ["下载上次备份", "下載上次備份", "Download previous backup"],
  downgrade: ["转换为旧版格式", "轉換為舊版格式", "Convert to legacy format"],
  downgradeHint: [
    "转换会保留对话、模板和摘录，移除置顶、归档、分支关系、固定摘录和版本关联。转换前自动在本机备份，后续编辑将重新升级。",
    "轉換會保留對話、範本和摘錄，移除置頂、封存、分支關係、固定摘錄及版本關聯。轉換前自動在本機備份，後續編輯將重新升級。",
    "Converts chats, templates and excerpts. Pins, archive status, branches, edited instructions and links to versions are removed. A local backup is saved first. New edits upgrade the document again."
  ],
  oldFormat: [
    "旧版文档。首次编辑时升级，已保存的旧文档会先在本机备份。旧客户端无法读取新版。",
    "舊版文件。首次編輯時升級，已儲存的舊文件會先在本機備份。舊客戶端無法讀取新版。",
    "Legacy document. First edit upgrades it after locally backing up saved data. Older clients cannot read the new format."
  ],
  formatInfo: [
    "文档格式 {{format}} · 修订 {{revision}}",
    "文件格式 {{format}} · 修訂 {{revision}}",
    "Format {{format}} · Revision {{revision}}"
  ],
  restoreV2: [
    "恢复转换前的新版文档",
    "還原轉換前的新版文件",
    "Restore previous format 2 data"
  ],
  disabledRestore: [
    "转换后文档已有变化，请下载备份核对。",
    "轉換後文件已有變化，請下載備份核對。",
    "The document has changed since conversion. Download the backup for review."
  ],
  noBackup: [
    "本机暂无上次备份",
    "本機暫無上次備份",
    "No backup on this device"
  ],
  revisionInfo: [
    "{{count}} 轮 · {{items}} 份摘录",
    "{{count}} 輪 · {{items}} 份摘錄",
    "{{count}} turns · {{items}} excerpts"
  ]
} as const;
