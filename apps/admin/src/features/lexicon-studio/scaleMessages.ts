export const scaleMessages = {
  searchFailed: [
    "搜索失败，已保留当前会话。",
    "搜尋失敗，已保留目前會話。",
    "Search failed. Your conversation is unchanged."
  ],
  roundCount: ["{{count}} 轮对话", "{{count}} 輪對話", "{{count}} turns"],
  loadingBackup: [
    "正在读取完整文档…",
    "正在讀取完整文件…",
    "Loading the full document…"
  ],
  exportPartial: [
    "导出本页已加载的内容",
    "匯出本頁已載入的內容",
    "Export loaded data"
  ],
  estimate: ["当前上下文", "目前上下文", "Current context"],
  studioModel: ["当前模型", "目前模型", "Current model"],
  effort: ["推理强度", "推理強度", "Reasoning effort"],
  contextShort: ["上下文", "上下文", "Context"],
  lastEstimate: ["上次发送", "上次傳送", "Last sent"],
  compressedInput: ["已压缩", "已壓縮", "Compacted"],
  effortNone: ["关闭", "關閉", "Off"],
  effortLow: ["低", "低", "Low"],
  effortHigh: ["高", "高", "High"],
  effortMax: ["最高", "最高", "Max"],
  flashRequired: [
    "V4 Pro 不支持图片，请切换到 Flash 或取消本轮图片。",
    "V4 Pro 不支援圖片，請切換到 Flash 或取消本輪圖片。",
    "V4 Pro does not support images. Switch to Flash or remove the images."
  ],
  proHint: [
    "V4 Pro 仅支持文字，单价高于 Flash。",
    "V4 Pro 僅支援文字，單價高於 Flash。",
    "V4 Pro is text-only and costs more than Flash."
  ],
  contextPrompt: ["本次提问", "本次提問", "Current prompt"],
  contextHistory: [
    "压缩前的对话",
    "壓縮前的對話",
    "Conversation before compression"
  ],
  contextUser: ["我", "我", "You"],
  contextImages: ["图片", "圖片", "Images"],
  contextSources: ["引用资料", "引用資料", "References"],
  contextEmpty: [
    "填写本轮内容后可预估 token 用量。",
    "填寫本輪內容後可預估 token 用量。",
    "Enter a prompt to estimate token usage."
  ],
  tokenTotal: ["合计", "合計", "Total"],
  averageSpeed: ["平均输出速度", "平均輸出速度", "Average output speed"],
  speedHint: [
    "输出 token ÷ 模型总耗时，含推理和首字等待。",
    "輸出 token ÷ 模型總耗時，含推理和首字等待。",
    "Output tokens divided by total model time, including reasoning and time to first token."
  ],
  estimateHint: [
    "按所选内容估算，不调用模型。图片按上限预留，实际用量以回执为准。",
    "依所選內容估算，不呼叫模型。圖片按上限預留，實際用量以回執為準。",
    "No model call. Images use an upper bound. Receipts show actual usage."
  ],
  estimateFailed: [
    "预估不可用，未发送生成请求。",
    "預估無法使用，未傳送產生請求。",
    "Estimate unavailable. No generation request was sent."
  ],
  estimateWord: ["预估词条", "預估詞條", "Word to estimate"],
  budget: ["预计输入", "預計輸入", "Estimated input"],
  beforeCompression: ["压缩前", "壓縮前", "Before compression"],
  compression: ["压缩明细", "壓縮明細", "Compression details"],
  fixedBudget: [
    "固定内容（含图片）",
    "固定內容（含圖片）",
    "Fixed content incl. images"
  ],
  imageBudget: ["其中图片预留", "其中圖片預留", "Image allowance"],
  outputBudget: ["预留输出", "預留輸出", "Output allowance"],
  messageBreakdown: [
    "原始 {{total}} 条 · 近期原文 {{recent}} 条 · 早期摘录 {{excerpts}} 条",
    "原始 {{total}} 條 · 近期原文 {{recent}} 條 · 早期摘錄 {{excerpts}} 條",
    "{{total}} messages · {{recent}} verbatim · {{excerpts}} excerpts"
  ],
  bytes: ["请求体", "請求內容", "Request body"],
  receipt: ["用量回执", "用量回執", "Usage receipt"],
  batchReceipt: ["批次用量", "批次用量", "Batch usage"],
  receiptHelp: [
    "只统计所列请求。续写单独计量，未返回的数据不计入命中率。",
    "僅統計所列請求。續寫單獨計量，未回傳的資料不計入命中率。",
    "Only listed requests count. Continuations are separate. Unreported values are excluded."
  ],
  unknownUsage: ["未知", "未知", "Unknown"],
  usageMissing: [
    "未取得完整回执，不会重新生成。",
    "未取得完整回執，不會重新產生。",
    "Incomplete receipt. Generation will not be repeated."
  ],
  hitRate: ["缓存命中率", "快取命中率", "Cache hit rate"],
  receiptCount: [
    "已知缓存用量 {{count}} / {{total}} 次",
    "已知快取用量 {{count}} / {{total}} 次",
    "Cache usage reported for {{count}} / {{total}} calls"
  ],
  cacheCounts: ["命中 / 未命中", "命中 / 未命中", "Hit / miss"],
  usageCounts: ["输入 / 输出", "輸入 / 輸出", "Input / output"],
  firstToken: ["首字等待", "首字等待", "First token"],
  duration: ["模型耗时", "模型耗時", "Model duration"],
  callId: ["账本调用编号", "帳本呼叫編號", "Ledger call ID"],
  requestId: ["请求编号", "請求編號", "Request ID"],
  later: ["之后的消息", "之後的訊息", "Later messages"],
  readPending: ["正在打开会话…", "正在開啟會話…", "Opening conversation…"]
} as const;
