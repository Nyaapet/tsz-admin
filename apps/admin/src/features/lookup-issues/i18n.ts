import { useAdminModuleTranslation } from "@/i18n";

const messages = {
  title: ["查词问题", "查詞問題", "Dictionary issues"],
  list: ["问题队列", "問題佇列", "Issue queue"],
  category: ["问题类型", "問題類型", "Category"],
  status: ["状态", "狀態", "Status"],
  assignee: ["负责人 ID", "負責人 ID", "Assignee ID"],
  assignMe: ["由我处理", "由我處理", "Assign to me"],
  assignedMe: ["已选择由我处理", "已選擇由我處理", "Assigned to me"],
  myIssues: ["只看我的", "只看我的", "Assigned to me"],
  lookupHeadword: ["回查词头", "回查詞頭", "Headword to verify"],
  findPublication: [
    "查找已发布词条",
    "尋找已發布詞條",
    "Find published entries"
  ],
  selectPublication: ["选择回查词条", "選擇回查詞條", "Choose verified entry"],
  noPublications: [
    "没有找到已发布词条",
    "沒有找到已發布詞條",
    "No published entries found"
  ],
  publicationError: [
    "查找发布词条失败，请重试",
    "尋找發布詞條失敗，請重試",
    "Could not find published entries. Retry."
  ],
  verifyFirst: [
    "结案前请重新查词，并选择核查的发布词条",
    "結案前請重新查詞，並選擇核查的發布詞條",
    "Look up the term again and choose the verified published entry before resolving."
  ],
  all: ["全部", "全部", "All"],
  filter: ["筛选", "篩選", "Filter"],
  term: ["词面或词条", "詞面或詞條", "Term or entry"],
  target: ["反馈词义", "回報詞義", "Reported meaning"],
  targetExample: ["反馈例句", "回報例句", "Reported example"],
  targetAudio: ["反馈音频目标", "回報音訊目標", "Reported audio target"],
  targetOther: ["反馈目标", "回報目標", "Reported target"],
  exampleUnavailable: [
    "反馈时的例句版本不可用，请查看词条后核对",
    "回報時的例句版本不可用，請檢視詞條後核對",
    "The reported example version is unavailable. Check the entry."
  ],
  me: ["我", "我", "Me"],
  reportedPublication: [
    "反馈时的发布版本",
    "回報時的發布版本",
    "Reported publication"
  ],
  verifiedAt: ["回查时间", "回查時間", "Verified at"],
  count: ["反馈次数", "回報次數", "Reports"],
  created: ["提交时间", "提交時間", "Submitted"],
  actions: ["操作", "操作", "Actions"],
  search: ["查重", "查重", "Find duplicates"],
  view: ["查看词条", "檢視詞條", "View entry"],
  process: ["处理", "處理", "Process"],
  reason: ["处理理由", "處理理由", "Reason"],
  save: ["保存处理", "儲存處理", "Save"],
  cancel: ["取消", "取消", "Cancel"],
  retry: ["重试", "重試", "Retry"],
  refreshIssue: ["重新读取问题", "重新讀取問題", "Reload issue"],
  refreshed: [
    "已重新读取，请核对状态后保存",
    "已重新讀取，請核對狀態後儲存",
    "Reloaded. Check the status before saving."
  ],
  missingIssue: [
    "当前列表没有此问题，请调整筛选后重新读取",
    "目前列表沒有此問題，請調整篩選後重新讀取",
    "Issue is no longer in this list. Adjust filters and reload."
  ],
  loadError: ["加载失败，请重试", "載入失敗，請重試", "Loading failed. Retry."],
  saveError: ["保存失败，请重试", "儲存失敗，請重試", "Saving failed. Retry."],
  empty: ["暂无查词问题", "暫無查詞問題", "No dictionary issues"],
  missing_word: ["缺词", "缺詞", "Missing word"],
  missing_meaning: ["缺义", "缺義", "Missing meaning"],
  definition: ["释义有误", "釋義有誤", "Definition"],
  example: ["例句有误", "例句有誤", "Example"],
  audio: ["发音有误", "發音有誤", "Audio"],
  pending: ["待分流", "待分流", "Pending"],
  in_progress: ["处理中", "處理中", "In progress"],
  verification: ["待回查", "待回查", "Awaiting verification"],
  resolved: ["已解决", "已解決", "Resolved"],
  rejected: ["不收录", "不收錄", "Rejected"]
} as const;
type Key = keyof typeof messages;
const bundle = (index: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(messages).map(([key, value]) => [key, value[index]])
  ) as Record<Key, string>;
const resources = {
  "zh-Hans": { adminLookupIssues: bundle(0) },
  "zh-Hant": { adminLookupIssues: bundle(1) },
  en: { adminLookupIssues: bundle(2) }
};
declare module "@nyaapet/tsz-frontend-core/shared/i18n" {
  interface InterfaceNamespaces {
    adminLookupIssues: Record<Key, string>;
  }
}
export function useLookupIssueText() {
  return useAdminModuleTranslation("adminLookupIssues", resources);
}
