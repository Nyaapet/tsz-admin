import { useAdminModuleTranslation } from "@/i18n";
const messages = {
  title: ["单选练习资料", "單選練習資料", "Choice practice materials"],
  view: ["练习资料", "練習資料", "Practice"],
  scan: ["扫描已发布词库", "掃描已發佈詞庫", "Index published vocabulary"],
  scanLeft: ["待扫描", "待掃描", "Unindexed"],
  scanComplete: ["已完成扫描", "已完成掃描", "Index up to date"],
  refresh: ["刷新", "刷新", "Refresh"],
  stageLimit: [
    "一次最多提交 50 项，请先提交或移除已暂存的项目。",
    "一次最多提交 50 項，請先提交或移除已暫存的項目。",
    "Submit or remove staged items before adding more. Maximum 50."
  ],
  batchTitle: ["批量补齐", "批量補齊", "Batch enrichment"],
  level: ["词义等级", "詞義等級", "Meaning level"],
  all: ["全部等级", "全部等級", "All levels"],
  total: ["词数", "詞數", "Words"],
  words: ["单词", "單詞", "Word"],
  meanings: ["义项", "義項", "Meanings"],
  independent: [
    "这条短义可独立使用，允许用作其他题目的干扰项",
    "這條短義可獨立使用，允許用作其他題目的干擾項",
    "This gloss works independently and can be a distractor in other items"
  ],
  adjust: [
    "请先修改有疑问的短义、例句或选项，再重新核对。",
    "請先修改有疑問的短義、例句或選項，再重新核對。",
    "Revise the flagged gloss, sentences or options before reviewing."
  ],
  missingWord: [
    "无法代入，请检查目标词形",
    "無法代入，請檢查目標詞形",
    "Cannot substitute the target form"
  ],
  equivalent: ["同义项译词", "同義項譯詞", "Equivalent translations"],
  contextOnly: [
    "原义受语境或语法结构限制，需结合例句核对。",
    "原義受語境或語法結構限制，需結合例句核對。",
    "Check the original meaning in its grammatical context."
  ],
  ready: ["可练词", "可練詞", "Ready words"],
  conflicts: ["有未发布编辑", "有未發佈編輯", "Edited since publication"],
  limit: ["本批义项上限", "本批義項上限", "Meaning limit"],
  staged: ["待提交", "待提交", "Staged"],
  stopped: [
    "出现生成失败，已暂停批次。请检查失败项或继续剩余内容。",
    "出現生成失敗，已暫停批次。請檢查失敗項或繼續剩餘內容。",
    "An item failed. Check the failed item or resume the batch."
  ],
  ai: ["使用 AI 建议", "使用 AI 建議", "Use AI suggestions"],
  preparing: [
    "准备短义和分类",
    "準備短義和分類",
    "Preparing glosses and topics"
  ],
  frozen: ["已建候选池", "已建候選池", "Candidate pool ready"],
  waiting: ["等待补齐后建池", "等待補齊後建池", "Waiting for all glosses"],
  assembled: ["组题阶段已处理", "組題階段已處理", "Processed"],
  onlyGaps: ["只补缺口", "只補缺口", "Fill gaps only"],
  functionWords: ["虚词专项", "虛詞專項", "Function words"],
  functionHint: [
    "仅补符合词库释义和语法位置的虚词。使用固定句式，AI 只负责核验，每个义项最多 10 次付费调用。",
    "僅補符合詞庫釋義和語法位置的虛詞。使用固定句式，AI 僅核驗，每個義項最多 10 次付費呼叫。",
    "Fill only gaps with attested function-word meanings. Fixed sentence frames use AI for verification only, up to 10 billed calls per meaning."
  ],
  gapHint: [
    "按起始等级每词选一个义项，跳过已有可用题、待确认题及人工编辑。AI 会按语义组共享句式，每组额外调用 1 次，仍有缺口时再补 1 次。",
    "按起始等級每詞選一個義項，略過已有可用題、待確認題與人工編輯。AI 會按語義組共用句式，每組額外呼叫 1 次，有缺口時再補 1 次。",
    "One starter meaning per missing word. Existing questions, protected drafts and manual edits are skipped. AI adds one call per group, plus one if members are missing."
  ],
  grouping: ["语义组规划", "語義組規劃", "Group planning"],
  groupError: ["组规划失败", "組規劃失敗", "Group errors"],
  aiNotice: [
    "先补短义和分类，再核对题干、选项词义和干扰性。仅处理未编辑的缺口和新义项，每个义项最多 13 次付费调用。单题审核不会自动发布其他题目的短义。",
    "先補短義和分類，再核對題幹、選項詞義和干擾性。僅處理未編輯的缺口和新義項，每個義項最多 13 次付費呼叫。單題審核不會自動發布其他題目的短義。",
    "Prepare glosses and topics before selecting distractors. Check the target sentence, option meanings and plausibility. Up to 13 billed calls per meaning. Approval only releases the reviewed question."
  ],
  ruleNotice: [
    "优先提取站内短义和同类场景。关闭页面后可从批次继续。",
    "優先提取站內短義和同類場景。關閉頁面後可從批次繼續。",
    "Reuse published definitions and practice frames. Reopen a batch to continue."
  ],
  start: ["创建并开始", "創建並開始", "Create and start"],
  pause: ["暂停", "暫停", "Pause"],
  resume: ["继续", "繼續", "Resume"],
  retry: ["重试失败项", "重試失敗項", "Retry failed items"],
  running: ["处理中", "處理中", "Processing"],
  queued: ["待补齐", "待補齊", "Queued"],
  review: ["待审核", "待審覈", "Pending"],
  approved: ["已批准", "已批准", "Approved"],
  rejected: ["已退回", "已退回", "Rejected"],
  withdrawn: ["已撤回", "已撤回", "Withdrawn"],
  replaced: ["已替换", "已替換", "Replaced"],
  failed: ["失败", "失敗", "Failed"],
  stale: ["来源变化", "來源變化", "Source changed"],
  paused: ["已暂停", "已暫停", "Paused"],
  rule: ["规则", "規則", "Rules"],
  batches: ["批次", "批次", "Batch"],
  allBatches: ["全部批次", "全部批次", "All batches"],
  onlyEntry: ["仅处理当前词条", "僅處理當前詞條", "Only this entry"],
  removeScope: ["查看全部词条", "查看全部詞條", "Show all words"],
  search: ["搜索英文单词", "搜索英文單詞", "Search English words"],
  find: ["查询", "查詢", "Search"],
  queue: ["审核队列", "審覈隊列", "Review queue"],
  allStatus: ["全部状态", "全部狀態", "All states"],
  status: ["状态", "狀態", "Status"],
  source: ["已发布义项", "已發佈義項", "Published meaning"],
  detail: ["核对资料", "覈對資料", "Review"],
  entry: ["查看词条", "查看詞條", "Open entry"],
  short: ["练习短释义", "練習短釋義", "Short definition"],
  cat: ["语义分类", "語義分類", "Semantic group"],
  example: ["原例句", "原例句", "Published examples"],
  useUs: ["用于美式", "用於美式", "Use for US"],
  useGb: ["用于英式", "用於英式", "Use for UK"],
  us: ["美式例句", "美式例句", "US example"],
  gb: ["英式例句", "英式例句", "UK example"],
  same: [
    "文字例句英美共用，录音仍按原地区",
    "文字例句英美共用，錄音仍按原地區",
    "Share text only. Keep audio regional."
  ],
  preview: [
    "选择对应的中文释义",
    "選擇對應的中文釋義",
    "Choose the matching meaning"
  ],
  swap: ["替换干扰项", "替換干擾項", "Replace distractor"],
  peers: ["干扰项", "干擾項", "Distractors"],
  query: ["搜索单词或中文释义", "搜索單詞或中文釋義", "Find a word or meaning"],
  pick: ["添加", "添加", "Add"],
  remove: ["移除", "移除", "Remove"],
  empty: ["没有符合条件的资料", "沒有符合條件的資料", "No matching materials"],
  usage: [
    "英美例句自然，目标词的词性、含义及难度正确",
    "英美例句自然，目標詞的詞性、含義及難度正確",
    "Both sentences express this meaning at the correct level"
  ],
  unique: [
    "已核实四项译义，只有一个正确答案，各选项没有近义或包含关系",
    "已核實四項譯義，只有一個正確答案，各選項沒有近義或包含關係",
    "All four translations verified, with one correct answer and no overlap"
  ],
  locale: [
    "已核对英美拼写及例句适用范围",
    "已覈對英美拼寫及例句適用範圍",
    "Regional spelling and usage checked"
  ],
  higherPeer: [
    "跨级来源，仅使用中文。请勾选确认该短义适合本级学生，或更换选项。",
    "跨級來源，僅使用中文。請勾選確認該短義適合本級學生，或更換選項。",
    "Higher-level source. Only the translation is shown. Confirm suitability for this level or replace this option."
  ],
  credible: [
    "勾选至少两个含义不同、能迷惑初学者的同类选项。英文能原样代入只作加分参考，不影响勾选。",
    "勾選至少兩個含義不同、能迷惑初學者的同類選項。英文能原樣代入只作加分參考，不影響勾選。",
    "Select at least two distinct, plausible alternatives in the same category. A natural English substitution is a bonus."
  ],
  note: [
    "处理意见，退回或撤回时必填",
    "處理意見，退回或撤回時必填",
    "Note, required for rejection or withdrawal"
  ],
  approve: ["批准并启用", "批准並啓用", "Approve and activate"],
  reject: ["退回", "退回", "Reject"],
  withdraw: ["撤回", "撤回", "Withdraw"],
  save: ["保存修改", "保存修改", "Save draft"],
  cancel: ["关闭", "關閉", "Close"],
  reset: [
    "已修改，请重新核对",
    "已修改，請重新覈對",
    "Changed. Check the revision again."
  ],
  invalid: [
    "已发布来源有变化，请核对原词条并重新补齐。",
    "已發佈來源有變化，請覈對原詞條並重新補齊。",
    "The source changed. Review the entry and prepare a new version."
  ],
  error: [
    "操作失败，请刷新后重试。",
    "操作失敗，請刷新後重試。",
    "Failed. Refresh and try again."
  ],
  done: ["处理完成", "處理完成", "Saved"],
  pending: ["加入待提交", "加入待提交", "Stage approval"],
  bulk: ["提交已核对的资料", "提交已覈對的資料", "Approve reviewed items"],
  clear: ["清空已选", "清空已選", "Clear selection"],
  confirm: [
    "确定启用已逐条核对的练习资料？",
    "確定啓用已逐條覈對的練習資料？",
    "Activate all individually reviewed items?"
  ],
  mode: ["生成方式", "生成方式", "Generation"],
  position: ["词性", "詞性", "Part of speech"],
  warn: ["需复核", "需複覈", "Needs review"],
  load: ["正在读取练习资料", "正在讀取練習資料", "Loading practice materials"],
  reviewNote: ["生成时的检查结果", "生成時的檢查結果", "Generation checks"],
  heading: ["单词与短义", "單詞與短義", "Word and short meaning"],
  suggest: ["待分类", "待分類", "Unclassified"],
  next: ["下一页", "下一頁", "Next"],
  prev: ["上一页", "上一頁", "Previous"],
  join: [
    "仅可批准已核实的内容，批准后学生即可练习。",
    "僅可批准已覈實的內容，批准後學生即可練習。",
    "Approval makes checked content available to learners."
  ],
  eligible: [
    "试代入（仅供参考）",
    "試代入（僅供參考）",
    "Optional substitution"
  ],
  peerLabel: ["请选择干扰项", "請選擇干擾項", "Choose an alternative"],
  cue: [
    "每个例句需包含对应词形一次，长度 3 至 18 词。",
    "每個例句需包含對應詞形一次，長度 3 至 18 詞。",
    "Each sentence must contain the word once and be 3–18 words long."
  ],
  countdown: ["上限为 1500", "上限爲 1500", "Up to 1500"],
  notice: ["当前暂无可操作的批次", "當前暫無可操作的批次", "No active batch"],
  caution: [
    "审核通过后，其他版本将被替换。",
    "審覈通過後，其他版本將被替換。",
    "Approval replaces earlier versions."
  ],
  sourceNotes: ["其他含义", "其他含義", "Other meanings"],
  refreshEntry: [
    "此词条已经有练习资料时，新建批次可编辑新版。",
    "此詞條已經有練習資料時，新建批次可編輯新版。",
    "Create a new batch to revise published material."
  ]
} as const;
type Key = keyof typeof messages;
const bundle = (index: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(messages).map(([key, value]) => [key, value[index]])
  ) as Record<Key, string>;
const resources = {
  "zh-Hans": { adminRecognition: bundle(0) },
  "zh-Hant": { adminRecognition: bundle(1) },
  en: { adminRecognition: bundle(2) }
};
declare module "@nyaapet/tsz-frontend-core/shared/i18n" {
  interface InterfaceNamespaces {
    adminRecognition: Record<Key, string>;
  }
}
export function usePracticeText() {
  return useAdminModuleTranslation("adminRecognition", resources);
}
