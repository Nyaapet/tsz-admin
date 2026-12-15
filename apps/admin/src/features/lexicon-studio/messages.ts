import { qualityMessages } from "./qualityMessages";
import { useAdminModuleTranslation } from "@/i18n";
const messages = {
  ...qualityMessages,
  editRules: ["编辑规则", "編輯規則", "Edit rules"],
  previewRules: ["预览规则", "預覽規則", "Preview rules"],
  backToChat: ["返回对话", "返回對話", "Back to chat"],
  inUse: ["正在使用", "正在使用", "In use"],
  createTemplate: ["新建模板", "新增範本", "Create template"],
  workspace: ["对话与模板", "對話與範本", "Chats and templates"],
  close: ["关闭", "關閉", "Close"],
  assistant: ["词库助手", "詞庫助手", "Lexicon assistant"],
  latest: ["回到最新消息", "回到最新訊息", "Jump to latest"],
  ruleLabel: ["生成规则", "產生規則", "Generation rules"],
  nameHint: [
    "例如，初中英语例句",
    "例如，國中英語例句",
    "e.g. A2 example sentences"
  ],
  ruleHint: [
    "从对话中采纳规则，或在这里编写。",
    "從對話中採用規則，或在這裡編寫。",
    "Use rules from a reply or write them here."
  ],
  needsRules: ["先填写生成规则。", "請先填寫產生規則。", "Add rules first."],
  draftState: ["草稿", "草稿", "Draft"],
  previewOnly: [
    "试生成不会修改词库。",
    "試產生不會修改詞庫。",
    "Preview only. Entries stay unchanged."
  ],
  attachmentDetail: ["原图随消息发送", "原圖隨訊息傳送", "Originals included"],
  attachmentHint: [
    "拖放图片或文档",
    "拖放圖片或文件",
    "Drop images or documents"
  ],
  emptyChats: ["还没有对话", "還沒有對話", "No chats yet"],
  currentTemplate: ["当前模板", "目前範本", "Active template"],
  applyReview: [
    "替换当前规则？",
    "取代目前規則？",
    "Replace the current rules?"
  ],
  replace: ["替换规则", "取代規則", "Replace rules"],
  generatePreview: ["词条预览", "詞條預覽", "Entry preview"],
  templateAnswer: ["模板草稿", "範本草稿", "Template draft"],
  editSend: ["发送修改", "傳送變更", "Send edit"],
  title: ["AI 词库工作台", "AI 詞庫工作台", "AI lexicon studio"],
  toggles: ["切换侧栏", "切換側欄", "Toggle sidebar"],
  newChat: ["新对话", "新對話", "New chat"],
  history: ["历史对话", "歷史對話", "Chats"],
  search: ["搜索对话和模板", "搜尋對話與範本", "Find chats and templates"],
  rename: ["重命名", "重新命名", "Rename"],
  deleteItem: ["删除", "刪除", "Delete"],
  confirmDelete: [
    "删除后无法恢复，继续删除？",
    "刪除後無法復原，繼續刪除？",
    "Delete permanently?"
  ],
  cancel: ["取消", "取消", "Cancel"],
  confirm: ["确认", "確認", "Confirm"],
  saved: ["已保存", "已儲存", "Saved"],
  saving: ["未保存", "未儲存", "Unsaved"],
  retry: ["重试", "重試", "Retry"],
  loadFailed: [
    "无法读取工作台，请重试。",
    "無法讀取工作台，請重試。",
    "Couldn't load the studio. Try again."
  ],
  conflict: [
    "其他页面已保存新版本。请先导出本页内容，再重新加载。",
    "其他頁面已儲存新版本。請先匯出本頁內容，再重新載入。",
    "Another tab saved a newer version. Export your work before reloading."
  ],
  reload: [
    "放弃本页改动并重新加载",
    "放棄本頁變更並重新載入",
    "Discard my changes and reload"
  ],
  download: ["导出本页内容", "匯出本頁內容", "Export work"],
  tooLarge: [
    "工作台超过 32 MiB，请删除不再需要的对话或资料后保存。",
    "工作台超過 32 MiB，請刪除不再需要的對話或資料後儲存。",
    "Over 32 MiB. Remove unused chats or materials to save."
  ],
  saveFailed: [
    "未能保存。请检查网络后重试。",
    "無法儲存。請檢查網路後重試。",
    "Couldn't save. Check your connection and retry."
  ],
  leave: [
    "有未保存的内容或任务正在进行，仍要离开？",
    "有未儲存的內容或任務正在進行，仍要離開？",
    "Leave with unsaved changes or work in progress?"
  ],
  chat: ["对话", "對話", "Chat"],
  template: ["生成模板", "產生範本", "Draft template"],
  preview: ["试生成", "試產生", "Preview"],
  templates: ["我的模板", "我的範本", "My templates"],
  panel: ["模板编辑", "範本編輯", "Template editor"],
  select: ["选择模板", "選擇範本", "Choose template"],
  name: ["模板名称", "範本名稱", "Template name"],
  section: ["适用板块", "適用區塊", "Section"],
  rules: ["当前对话的生成规则", "目前對話的產生規則", "Rules for this chat"],
  save: ["保存为新版本", "儲存為新版本", "Save version"],
  apply: ["用作生成规则", "用作產生規則", "Use as rules"],
  use: ["新对话使用此版", "新對話使用此版", "Use in new chat"],
  copy: ["复制", "複製", "Copy"],
  copied: ["已复制", "已複製", "Copied"],
  copyFailed: [
    "复制失败，请选择文字复制。",
    "複製失敗，請選取文字複製。",
    "Select the text to copy it manually."
  ],
  edit: ["编辑并再次发送", "編輯並再次傳送", "Edit and resend"],
  quote: ["引用选中内容", "引用選取內容", "Quote selection"],
  regenerate: ["重新生成", "重新產生", "Regenerate"],
  placeholder: [
    "输入要求，或粘贴截图",
    "輸入要求，或貼上截圖",
    "Ask a question or paste a screenshot"
  ],
  intro: [
    "想为哪些词条生成数据？",
    "想為哪些詞條產生資料？",
    "What would you like to generate?"
  ],
  example1: [
    "按资料整理释义规则",
    "依資料整理釋義規則",
    "Extract definition rules"
  ],
  example2: ["试写分级例句", "試寫分級例句", "Try graded examples"],
  guide1: [
    "参考所附资料，整理英文释义的分级标准，注明依据。",
    "參考所附資料，整理英文釋義的分級標準，註明依據。",
    "Use the attached references to draft graded definition rules and cite the evidence."
  ],
  guide2: [
    "为 receive 的「收到」义项写 3 条 A2 校园例句，附中文翻译。",
    "為 receive 的「收到」義項寫 3 條 A2 校園例句，附中文翻譯。",
    "Write three A2 school examples for receive (get something) with Chinese translations."
  ],
  draft: [
    "根据当前对话和资料，整理可复用的生成规则。",
    "根據目前對話與資料，整理可重用的產生規則。",
    "Turn this conversation and its references into reusable rules."
  ],
  send: ["发送", "傳送", "Send"],
  stop: ["停止生成", "停止產生", "Stop generating"],
  stopped: ["已停止", "已停止", "Stopped"],
  failed: [
    "生成未完成。请检查服务后再试，重复请求可能产生费用。",
    "產生未完成。請檢查服務後再試，重複請求可能產生費用。",
    "Incomplete. Check service availability. Retrying may incur charges."
  ],
  busy: ["生成中", "產生中", "Generating"],
  attach: [
    "添加截图或文档",
    "新增截圖或文件",
    "Attach screenshots or documents"
  ],
  reading: ["正在添加附件…", "正在新增附件…", "Adding attachments…"],
  imagePreview: ["预览图片", "預覽圖片", "Preview image"],
  missingImage: [
    "本机无原图",
    "本機無原圖",
    "Image unavailable on this device"
  ],
  imageLimit: [
    "支持 PNG、JPEG 和 WebP。最多 8 张，单张限 10 MiB，合计限 16 MiB。",
    "支援 PNG、JPEG 與 WebP。最多 8 張，單張上限 10 MiB，合計上限 16 MiB。",
    "PNG, JPEG or WebP. Up to 8 images, 10 MiB each and 16 MiB combined."
  ],
  localError: [
    "本机图片存储不可用，请保留原文件。",
    "本機圖片儲存無法使用，請保留原檔。",
    "Local image storage unavailable. Keep the originals."
  ],
  imageQuestion: [
    "请分析所附图片中的词库内容。",
    "請分析所附圖片中的詞庫內容。",
    "Analyze the lexicon content in the attached images."
  ],
  imageNotice: [
    "发送时模型会收到上方原图，移除后不再随消息发送。",
    "傳送時模型會收到上方原圖，移除後不再隨訊息傳送。",
    "Selected originals are sent with each message until removed."
  ],
  review: ["核对引用文字", "核對引用文字", "Review reference text"],
  limit: [
    "每个文件不超过 10 MiB。每段最多 12000 字，每次最多 8 份、共 24000 字。",
    "每個檔案不超過 10 MiB。每段最多 12000 字，每次最多 8 份、共 24000 字。",
    "10 MiB per file. Up to 8 excerpts of 12,000 characters each, 24,000 total."
  ],
  badFile: [
    "无法读取附件，请检查图片或换用文本 PDF、DOCX、XLSX 或 UTF-8 文本。",
    "無法讀取附件，請檢查圖片或改用文字 PDF、DOCX、XLSX 或 UTF-8 文字。",
    "Check your images, or use a text PDF, DOCX, XLSX or UTF-8 text."
  ],
  source: ["本对话引用", "本對話引用", "Chat references"],
  sourceNote: [
    "文档只保存提取的文字。发送时，所选文字将一并提供给模型。",
    "文件只儲存擷取的文字。傳送時，所選文字將一併提供給模型。",
    "Only extracted document text is saved. Selected text is sent to the model with your message."
  ],
  remove: ["移除引用", "移除引用", "Remove reference"],
  entry: ["引用词条", "引用詞條", "Reference entry"],
  find: ["查找", "尋找", "Search"],
  entryFailed: [
    "未能读取词条，请重试。",
    "未能讀取詞條，請重試。",
    "Couldn't read entries. Try again."
  ],
  headword: ["搜索词头", "搜尋詞頭", "Search headwords"],
  rateLimited: [
    "已达到生成频率上限，请稍后再试。",
    "已達到產生頻率上限，請稍後再試。",
    "Too many requests. Try again later."
  ],
  invalidRequest: [
    "内容过长或格式有误，请精简资料或新建对话。",
    "內容過長或格式有誤，請精簡資料或新增對話。",
    "Shorten your references or start a new chat."
  ],
  library: ["我的资料", "我的資料", "My references"],
  pin: ["保存到资料库", "儲存至資料庫", "Save to library"],
  cite: ["引用到当前对话", "引用到目前對話", "Use in chat"],
  noMatches: ["没有匹配结果", "沒有符合結果", "No results"],
  over: [
    "生成规则合计最多 4000 字",
    "產生規則合計最多 4000 字",
    "Rules are limited to 4,000 characters in total"
  ],
  note: ["本次补充要求", "本次補充要求", "Extra instructions for this run"],
  batch: ["批量试生成", "批次試產生", "Batch preview"],
  terms: [
    "每行一个词或短语，最多 10 个",
    "每行一個詞或片語，最多 10 個",
    "One word or phrase per line, up to 10"
  ],
  cost: [
    "预计调用 {{count}} 次，仅生成预览，不写入词库。",
    "預計呼叫 {{count}} 次，僅產生預覽，不寫入詞庫。",
    "Up to {{count}} calls. Preview only, no entry changes."
  ],
  previewWord: [
    "按照当前规则生成词条数据，词头为「{{word}}」。",
    "按照目前規則產生詞條資料，詞頭為「{{word}}」。",
    "Generate entry data using the current rules for “{{word}}”."
  ],
  good: ["符合预期", "符合預期", "Useful"],
  bad: ["需要改进", "需要改進", "Needs work"],
  all: ["整词", "整詞", "Entire entry"],
  forms: ["词形与发音", "詞形與發音", "Forms and pronunciation"],
  senses: ["词义", "詞義", "Senses"],
  groups: ["语义区间", "語義區間", "Sense groups"],
  grammar: ["语法结构", "語法結構", "Grammar"],
  definitions: ["释义", "釋義", "Definitions"],
  equivalents: ["译词", "譯詞", "Equivalents"],
  relations: ["拓展词", "拓展詞", "Related words"],
  dialect: ["方言差异", "方言差異", "Dialect"],
  examples: ["例句", "例句", "Examples"],
  translations: ["翻译", "翻譯", "Translations"],
  open: ["打开工作台", "開啟工作台", "Open studio"]
} as const;
type Messages = Record<keyof typeof messages, string>;
declare module "@nyaapet/tsz-frontend-core/shared/i18n" {
  interface InterfaceNamespaces {
    adminLexiconStudio: Messages;
  }
}
function bundle(i: 0 | 1 | 2) {
  return {
    adminLexiconStudio: Object.fromEntries(
      Object.entries(messages).map(([k, m]) => [k, m[i]])
    ) as Messages
  };
}
const resources = { "zh-Hans": bundle(0), "zh-Hant": bundle(1), en: bundle(2) };
export function useStudioT() {
  return useAdminModuleTranslation("adminLexiconStudio", resources).t;
}
