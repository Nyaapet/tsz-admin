import { useAdminModuleTranslation } from "@/i18n";

const messages = {
  recommend: ["推荐制题", "推薦製題", "Suggestions"],
  scan: ["题源扫描", "題源掃描", "Source scan"],
  word_count: ["词条", "詞條", "Entries"],
  unit_count: ["学习单元", "學習單元", "Learning units"],
  available: ["可练词义", "可練詞義", "Eligible meanings"],
  automatic: ["自动组题", "自動組題", "Automatic questions"],
  reused: ["已审复用", "已審重用", "Reused questions"],
  in_progress: ["已有版本", "已有版本", "Existing versions"],
  elapsed: [
    "已记录编辑与复核 {{n}} 分钟",
    "已記錄編輯與複核 {{n}} 分鐘",
    "{{n}} min recorded for editing and review"
  ],
  gaps: ["材料缺口", "材料缺口", "Missing material"],
  missing_structure: ["缺少适用结构", "缺少適用結構", "No suitable structure"],
  insufficient_correct_options: [
    "独立词义不足",
    "獨立詞義不足",
    "Too few distinct meanings"
  ],
  overlapping_correct_options: [
    "正确项重叠",
    "正確項重疊",
    "Overlapping meanings"
  ],
  target_ineligible: ["目标不符合要求", "目標不符合要求", "Ineligible target"],
  feedback: ["已标记的候选", "已標記的候選", "Flagged candidates"],
  ineligible: [
    "词性、等级或词形不符",
    "詞性、等級或詞形不符",
    "Ineligible part of speech, level or form"
  ],
  source_missing: ["缺少原文出处", "缺少原文出處", "Missing source"],
  todo_recommend: ["待检查结构", "待檢查結構", "Structures to check"],
  empty_scan: [
    "没有需要新制题的结构",
    "沒有需要新製題的結構",
    "No new questions needed"
  ],
  hide_suggestions: ["收起推荐", "收起推薦", "Hide suggestions"],
  view: ["查看推荐", "檢視推薦", "Show suggestions"],
  defer: ["暂缓", "暫緩", "Defer"],
  deferred: ["已暂缓", "已暫緩", "Deferred"],
  resume: ["恢复推荐", "恢復推薦", "Resume"],
  adopt: ["采用这组", "採用這組", "Use this pair"],
  first: ["首选组合", "首選組合", "Top pair"],
  alternative: ["备选组合", "備選組合", "Alternative"],
  no_pair: [
    "没有可用的干扰项组合。可查看排除原因或手动制题。",
    "沒有可用的干擾項組合。可查看排除原因或手動製題。",
    "No suitable pair. Review exclusions or choose manually."
  ],
  no_replacement: [
    "没有可用的替换项，已保留原稿。",
    "沒有可用的替換項，已保留原稿。",
    "No replacement available. Your draft is intact."
  ],
  topic_unknown: [
    "主题待核，请确认与题干的具体联系。",
    "主題待核，請確認與題幹的具體關聯。",
    "Verify the connection to the prompt."
  ],
  replace: ["替换 {{name}}", "替換 {{name}}", "Replace {{name}}"],
  exclude: ["候选筛选结果", "候選篩選結果", "Candidate exclusions"],
  edit_pair: ["调整干扰项", "調整干擾項", "Adjust distractors"],
  unrelated: ["主题不符", "主題不符", "Unrelated"],
  dispute: ["可能也是正确答案", "也可能是正確答案", "Possibly correct"],
  concern: [
    "标记后，将暂停本批次中该结构与这条干扰词义组合的新发题。",
    "標記後，將暫停此批次中該結構與此干擾詞義組合的新題。",
    "Flagging pauses new questions combining this structure and distractor in this batch."
  ],
  dispute_notice: [
    "该干扰项存疑，相关组合已暂停新发题。",
    "此干擾項存疑，相關組合已暫停發題。",
    "A disputed distractor prevents new use."
  ],
  resolve: [
    "已独立复核纠错版本，投放时解除对应争议",
    "已獨立複核更正版本，投放時解除對應爭議",
    "Resolve matching disputes when publishing this independently reviewed correction"
  ],
  flagged: [
    "已标记，请替换该项或返回推荐列表。",
    "已標記，請替換此項或返回推薦清單。",
    "Flagged. Replace this option or return to suggestions."
  ],
  changed: ["已变化，需重核", "已變更，需重核", "Changed · verify again"],
  purpose: ["用途不同", "用途不同", "Different purposes"],
  referent: ["指称对象不同", "指稱對象不同", "Different referents"],
  reasoning: [
    "“{{left}}”与“{{right}}”{{why}}。",
    "「{{left}}」與「{{right}}」{{why}}。",
    "“{{left}}” and “{{right}}” differ. {{why}}."
  ],
  next: ["通过并复核下一题", "通過並複核下一題", "Approve and review next"],
  reuse_reviewer: [
    "本批默认使用这位复核人",
    "本批預設使用此複核人",
    "Use this reviewer by default for this batch"
  ],
  replaced: [
    "已换项，请核对主题并补齐变化的理由。",
    "已換項，請核對主題並補齊變更理由。",
    "Check the topic and the changed exclusions."
  ],
  manual: ["手动制题", "手動製題", "Create manually"],
  review_dispute: [
    "退回时标记存疑的干扰项",
    "退回時標記存疑的干擾項",
    "Flag a disputed distractor on return"
  ],
  choose_reason: [
    "核对后可选用理由，也可以自行填写。",
    "核對後可選用理由，也可以自行填寫。",
    "Choose a reason after checking the source, or write your own."
  ],
  title: ["多选题审核", "多選題審核", "Multi-select review"],
  no_batch: [
    "请从专用批次进入多选题审核。",
    "請從專用批次進入多選題審核。",
    "Open this page from a private practice batch."
  ],
  batch: ["批次 {{run}}", "批次 {{run}}", "Batch {{run}}"],
  profile: ["B1 · 美式英语", "B1 · 美式英語", "B1 · American English"],
  refresh: ["刷新", "重新整理", "Refresh"],
  retry: ["重试", "重試", "Retry"],
  back: ["返回列表", "返回清單", "Back to list"],
  create: ["新建题目", "新增題目", "New question"],
  new_version: ["修改并另存新版", "修改並另存新版", "Edit as new version"],
  list: ["本批题目", "本批題目", "Batch questions"],
  todo: ["待我复核", "待我複核", "Assigned to me"],
  empty: [
    "本批次还没有多选题",
    "本批次還沒有多選題",
    "No questions in this batch"
  ],
  no_pending: [
    "暂无待复核题目",
    "暫無待複核題目",
    "No questions awaiting review"
  ],
  prompt: ["题干", "題幹", "Prompt"],
  status: ["状态", "狀態", "Status"],
  reviewer: ["复核人", "複核人", "Reviewer"],
  created: ["创建时间", "建立時間", "Created"],
  action: ["操作", "操作", "Action"],
  open: ["查看", "檢視", "View"],
  review: ["复核", "複核", "Review"],
  draft: ["草稿", "草稿", "Draft"],
  submitted: ["待复核", "待複核", "In review"],
  approved: ["已通过", "已通過", "Approved"],
  published: ["已投放", "已投放", "Published"],
  returned: ["已退回", "已退回", "Returned"],
  withdrawn: ["已撤下", "已撤下", "Withdrawn"],
  superseded: ["已被新版替代", "已被新版取代", "Superseded"],
  unavailable: [
    "该题已处理或当前账号无权查看。",
    "該題已處理或目前帳號無權檢視。",
    "This question is no longer available."
  ],
  materials: ["选择题源", "選擇題源", "Select material"],
  target: ["目标词与结构", "目標詞與結構", "Target and structure"],
  pick: ["请选择", "請選擇", "Select"],
  no_target: [
    "本批次暂无同一结构下具备两个合格词义的名词。",
    "本批次暫無同一結構下具備兩個合格詞義的名詞。",
    "No noun has two eligible meanings for the same structure."
  ],
  no_match: [
    "该词条缺少可用的双义结构，请选择其他词条。",
    "此詞條缺少可用的雙義結構，請選擇其他詞條。",
    "This entry has no eligible two-meaning structure. Select another entry."
  ],
  distractor_n: ["干扰项 {{n}}", "干擾項 {{n}}", "Distractor {{n}}"],
  inspect: ["检查题源", "檢查題源", "Check sources"],
  change: ["重选题源", "重選題源", "Change sources"],
  save: ["保存草稿", "儲存草稿", "Save draft"],
  saved: ["已保存草稿", "已儲存草稿", "Draft saved"],
  send: ["提交复核", "提交複核", "Submit for review"],
  no_reviewer: [
    "本批次没有可选的独立复核人，请核对测试管理员白名单及词库访问权限。",
    "本批次沒有可選的獨立複核人，請核對測試管理員白名單及詞庫權限。",
    "No eligible reviewer. Check the test administrator allowlist and lexicon access."
  ],
  approve: ["通过复核", "通過複核", "Approve"],
  return: ["退回修改", "退回修改", "Return for changes"],
  publish: ["投放题目", "投放題目", "Publish question"],
  withdraw: ["撤下题目", "撤下題目", "Withdraw question"],
  preview: ["学生题面预览", "學生題面預覽", "Student preview"],
  task: [
    "选择高亮词在这个结构中的所有正确释义。",
    "選擇醒目詞在此結構中的所有正確釋義。",
    "Select all meanings of the highlighted word in this structure."
  ],
  correct: ["正确项", "正確項", "Correct"],
  wrong: ["干扰项", "干擾項", "Distractor"],
  evidence: ["词典依据", "詞典依據", "Dictionary evidence"],
  source: ["查看来源", "檢視來源", "View source"],
  reading: ["第 {{n}} 个读法", "第 {{n}} 個讀法", "Reading {{n}}"],
  version: ["发布版本", "發布版本", "Publication"],
  reasons: ["制题依据", "製題依據", "Question rationale"],
  coverage: [
    "正项独立性与词义覆盖",
    "正項獨立性與詞義涵蓋",
    "Independence and coverage of correct meanings"
  ],
  topic: [
    "干扰项与题干的主题联系",
    "干擾項與題幹的主題關聯",
    "Topic shared by the prompt and distractors"
  ],
  pairs: ["逐项排除", "逐項排除", "Pairwise exclusions"],
  pair_reason: [
    "排斥理由 {{n}}",
    "排斥理由 {{n}}",
    "Exclusion rationale {{n}}"
  ],
  explain: [
    "说明该干扰项为什么不能解释此词义",
    "說明該干擾項為何不能解釋此詞義",
    "Explain why this distractor cannot express the target meaning"
  ],
  checked: [
    "已核实这组释义互不重叠",
    "已核實這組釋義互不重疊",
    "I verified these meanings do not overlap"
  ],
  progress: ["已核对 {{n}} / 4", "已核對 {{n}} / 4", "{{n}} / 4 verified"],
  comment: ["复核意见", "複核意見", "Review comment"],
  comment_hint: [
    "通过前须核实全部四组依据。存疑时可直接填写意见并退回。",
    "通過前須核實全部四組依據。存疑時可直接填寫意見並退回。",
    "Verify all four pairs to approve. You can return the question with a comment at any time."
  ],
  confirm_publish: [
    "投放后，本批学生可在新的严格多选练习中使用这道题。",
    "投放後，本批學生可在新的嚴格多選練習中使用這道題。",
    "Students in this batch can receive this question in new strict multi-select practice."
  ],
  scope: ["撤题范围", "撤題範圍", "Withdrawal scope"],
  ordinary: [
    "普通下架，已发题可继续作答",
    "普通下架，已發題可繼續作答",
    "Stop new use, keep issued questions answerable"
  ],
  combination: [
    "紧急撤销这组选项，停止未答题",
    "緊急撤銷這組選項，停止未答題",
    "Block this option set, including unanswered questions"
  ],
  structure: [
    "紧急撤销整个结构，停止未答题",
    "緊急撤銷整個結構，停止未答題",
    "Block the entire structure, including unanswered questions"
  ],
  reason: ["撤题原因", "撤題原因", "Reason for withdrawal"],
  stopped: [
    "该版本已被紧急撤销。重新投放须另存新版并重新复核。",
    "該版本已被緊急撤銷。重新投放須另存新版並重新複核。",
    "This version was blocked. Save and review a new version before republishing."
  ],
  unblock: [
    "投放新版并解除 {{date}} 版本的紧急撤销（{{scope}}）",
    "投放新版並解除 {{date}} 版本的緊急撤銷（{{scope}}）",
    "Publish the new version and lift the block on the {{date}} version ({{scope}})"
  ],
  cancel: ["取消", "取消", "Cancel"],
  discard: ["放弃修改", "放棄修改", "Discard changes"],
  discard_text: [
    "离开后会丢失未保存的内容。",
    "離開後會遺失未儲存的內容。",
    "Unsaved changes will be lost."
  ],
  fail: [
    "操作失败，请重试。",
    "操作失敗，請重試。",
    "Action failed. Try again."
  ],
  conflict: [
    "版本或来源已变化，请刷新后核对。",
    "版本或來源已變更，請重新整理後核對。",
    "Source or version changed. Refresh and check again."
  ],
  need_notes: [
    "请填写词义覆盖、主题联系和四条不同的排斥理由。",
    "請填寫詞義涵蓋、主題關聯和四條不同的排斥理由。",
    "Enter coverage, a shared topic and four distinct exclusion reasons."
  ],
  select_two: [
    "选择两个来自不同词条的干扰项。",
    "選擇兩個來自不同詞條的干擾項。",
    "Choose two distractors from different entries."
  ],
  withdraw_unsent: [
    "撤下后，该版本将停止送审和投放。",
    "撤下後，此版本將停止送審和投放。",
    "This version will no longer be available for review or publication."
  ],
  withdrawn_label: ["撤下此版本", "撤下此版本", "Withdraw this version"],
  release_conflict: [
    "该结构已有投放版本，请先撤下原题。",
    "該結構已有投放版本，請先撤下原題。",
    "Withdraw the active version of this structure first."
  ],

  decided: ["复核结果已保存", "複核結果已儲存", "Review recorded"]
} as const;
export type ReviewKey = keyof typeof messages;
const bundle = (index: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(messages).map(([k, v]) => [k, v[index]])
  ) as Record<ReviewKey, string>;
const resources = {
  "zh-Hans": { adminMultiReview: bundle(0) },
  "zh-Hant": { adminMultiReview: bundle(1) },
  en: { adminMultiReview: bundle(2) }
};
declare module "@nyaapet/tsz-frontend-core/shared/i18n" {
  interface InterfaceNamespaces {
    adminMultiReview: Record<ReviewKey, string>;
  }
}
export function useReviewText() {
  return useAdminModuleTranslation("adminMultiReview", resources);
}
