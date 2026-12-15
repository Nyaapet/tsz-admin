export const qualityMessages = {
  refine: ["整理模板", "整理範本", "Review template"],
  trimHint: [
    "保留原回答。请核对并精简到 4,000 字以内，再采用为规则。",
    "保留原回答。請核對並精簡到 4,000 字以內，再採用為規則。",
    "The original is kept. Review and shorten to 4,000 characters before applying."
  ],
  partialHint: [
    "这份草稿未完成，需自行补齐并核对。",
    "這份草稿未完成，需自行補齊並核對。",
    "This draft is incomplete. Finish and check it first."
  ],
  contextHead: ["DeepSeek 上下文", "DeepSeek 上下文", "DeepSeek context"],
  contextPolicy: [
    "1M token · 达到 90% 时自动压缩早期对话，保留原文。",
    "1M token · 達到 90% 時自動壓縮早期對話，保留原文。",
    "1M tokens · Earlier messages are compacted at 90%. Original text is retained."
  ],
  inputCount: [
    "上次请求约 {{sent}} / 1,048,576 token",
    "上次請求約 {{sent}} / 1,048,576 token",
    "Last request ≈ {{sent}} / 1,048,576 tokens"
  ],
  compacted: [
    "早期对话已压缩，约 {{before}} → {{after}} token。原文已保留。",
    "早期對話已壓縮，約 {{before}} → {{after}} token。原文已保留。",
    "Earlier context compacted from ≈ {{before}} to {{after}} tokens. Original messages retained."
  ],
  earlier: ["显示更早的消息", "顯示更早的訊息", "Show previous messages"],
  outputLimit: [
    "回答达到输出上限，已保留生成的部分。",
    "回答達到輸出上限，已保留已產生的部分。",
    "Output limit reached. The partial answer is preserved."
  ],
  answerTooLong: [
    "内容达到字符上限，请缩小范围后重新生成。",
    "內容達到字元上限，請縮小範圍後重新產生。",
    "Character limit reached. Try a narrower request."
  ],
  incomplete: [
    "模型提前结束，已保留收到的内容。",
    "模型提前結束，已保留收到的內容。",
    "The model stopped early. Received text is preserved."
  ],
  generationTimeout: [
    "生成超时，已保留收到的内容。",
    "產生逾時，已保留收到的內容。",
    "Generation timed out. Received text is preserved."
  ],
  contextLimit: [
    "上下文过长。请在本轮要求中取消部分内容，或精简资料后再发。",
    "上下文過長。請在本輪要求中取消部分內容，或精簡資料後再送出。",
    "Too much context. Deselect earlier requests or shorten references."
  ],
  restoreReferences: [
    "请先恢复这轮的原图片和文档摘录，或用当前资料重新生成。",
    "請先恢復這輪的原圖片和文件摘錄，或用目前資料重新產生。",
    "Restore the original images and excerpts, or regenerate with the current references."
  ],
  invalidOutput: [
    "模型返回的内容不符合要求，无法直接采纳。",
    "模型回傳的內容不符合要求，無法直接採用。",
    "The output is invalid and cannot be applied."
  ],
  providerFailed: [
    "模型服务暂不可用，请稍后再试。",
    "模型服務暫時無法使用，請稍後再試。",
    "Model service unavailable. Try again later."
  ],
  resultUnknown: [
    "生成未完成，服务没有确认最终结果。再次请求可能产生费用。",
    "產生未完成，服務未確認最終結果。再次請求可能產生費用。",
    "The final result is unknown. A new request may be billed."
  ],
  invalidPreview: [
    "分级词条未通过校验。",
    "分級詞條未通過檢查。",
    "The graded entry failed validation."
  ],
  resume: ["继续生成", "繼續產生", "Continue"],
  resumeHint: [
    "续写会发起一次新请求，可能产生费用。",
    "續寫會發出一次新請求，可能產生費用。",
    "Continuing makes a new, potentially billable request."
  ],
  unsentDraft: [
    "已保留你的要求，未完成的回答不会作为依据。",
    "已保留你的要求，未完成的回答不會作為依據。",
    "Your request is retained. The unfinished reply is not used as evidence."
  ],
  reviewMemory: ["查看本轮要求", "檢視本輪要求", "Review requests"],
  memoryCount: [
    "本轮要求 {{count}}",
    "本輪要求 {{count}}",
    "Requests ({{count}})"
  ],
  turnNumber: ["第 {{count}} 轮", "第 {{count}} 輪", "Turn {{count}}"],
  questionOnly: ["只保留提问", "只保留提問", "Question only"],
  memoryHint: [
    "勾选的要求会随新消息发送，后续明确修改优先。取消勾选也会排除该轮问答。最多 4,096 条，共 1,048,576 字。",
    "勾選的要求會隨新訊息傳送，後續明確修改優先。取消勾選也會排除該輪問答。最多 4,096 條，共 1,048,576 字。",
    "Selected requests are sent with new messages. Later revisions take priority. Deselecting also excludes that exchange. Up to 4,096 requests and 1,048,576 characters."
  ],
  graded: [
    "每义六档英文释义并校验",
    "每義六檔英文釋義並檢查",
    "Validate six CEFR definitions per sense"
  ],
  checking: [
    "正在生成分级词条，已接收 {{count}} 字",
    "正在產生分級詞條，已收到 {{count}} 字",
    "Generating graded definitions ({{count}} characters)"
  ],
  counts: [
    "{{groups}} 个区间 · {{senses}} 个义项 · {{definitions}} 条释义 · {{examples}} 组例句",
    "{{groups}} 個區間 · {{senses}} 個義項 · {{definitions}} 條釋義 · {{examples}} 組例句",
    "{{groups}} groups · {{senses}} senses · {{definitions}} definitions · {{examples}} examples"
  ],
  checked: [
    "结构与用词检查通过",
    "結構與用詞檢查通過",
    "Structure and word checks passed"
  ],
  manual: [
    "义项归属、六档语义一致性和实际难度仍需人工审核。",
    "義項歸屬、六檔語義一致性與實際難度仍需人工審核。",
    "Review sense alignment, meaning and difficulty manually."
  ],
  issues: ["程序检查发现问题", "程式檢查發現問題", "Validation issues"],
  badFormat: [
    "字段缺失或格式不符",
    "欄位缺失或格式不符",
    "Missing or invalid field"
  ],
  wordMismatch: ["目标词不一致", "目標詞不一致", "Target mismatch"],
  missingPos: [
    "缺少指定词性",
    "缺少指定詞性",
    "Missing requested part of speech"
  ],
  missingCore: ["缺少核心义", "缺少核心義", "Missing core sense"],
  missingRating: [
    "缺少独立的义项或例句等级",
    "缺少獨立的義項或例句等級",
    "Missing sense or example level"
  ],
  missingLevel: ["缺少分级释义", "缺少分級釋義", "Missing definition"],
  repeatLevel: ["跨级释义重复", "跨級釋義重複", "Duplicate level definition"],
  wordLeak: [
    "释义含目标词或其词形",
    "釋義含目標詞或其詞形",
    "Target or variant in definition"
  ],
  duplicateId: ["编号重复", "編號重複", "Duplicate ID"],
  missingExample: ["缺少例句", "缺少例句", "Missing example"],
  badRef: [
    "引用与所在义项不一致",
    "參照與所在義項不一致",
    "Incorrect sense reference"
  ],
  duplicateExample: ["英文例句重复", "英文例句重複", "Duplicate example"],
  duplicateSense: [
    "同词性下中文释义重复",
    "同詞性下中文釋義重複",
    "Duplicate sense for this part of speech"
  ],
  noTarget: [
    "例句未匹配目标词或已知词形",
    "例句未匹配目標詞或已知詞形",
    "No known target form in example"
  ],
  moreIssues: [
    "另有 {{count}} 项",
    "另有 {{count}} 項",
    "{{count}} more issues"
  ],
  core: ["核心义", "核心義", "Core"],
  derived: ["引申义", "引申義", "Derived"],
  needsReview: ["待人工审核", "待人工審核", "Needs review"],
  sourceData: ["查看原始数据", "檢視原始資料", "View raw data"]
} as const;
