export const formReviewMessages = {
  review_answering: ["回答中", "回答中", "Answering"],
  review_state_changed: [
    "草稿或编辑状态已变化，请重新生成。",
    "草稿或編輯狀態已變更，請重新生成。",
    "The draft or editing state changed. Regenerate the candidates."
  ],
  review_filled: [
    "已回填到草稿，请核对后保存。",
    "已填入草稿，請核對後儲存。",
    "Applied to the draft. Review it before saving."
  ],
  review_nothing_to_fill: [
    "已有内容已保留，本次没有可补全的字段。",
    "已保留現有內容，這次沒有可補全的欄位。",
    "Existing content was kept. No empty fields to fill."
  ],
  review_mismatch: [
    "返回结果与当前草稿不匹配。",
    "傳回的結果與目前草稿不符。",
    "The result does not match the current draft."
  ],
  review_generation_failed: [
    "生成失败，请重试。",
    "生成失敗，請重試。",
    "Generation failed. Try again."
  ],
  review_empty_result: [
    "本次没有可回填的候选。",
    "這次沒有可填入的候選。",
    "No candidates to apply."
  ],
  review_stopped: [
    "已停止后续板块，可继续本次生成。",
    "已停止後續區塊，可繼續這次生成。",
    "Generation stopped. You can resume it later."
  ],
  review_queued: ["待生成", "待生成", "Pending"],
  review_generating: ["生成中", "生成中", "Generating"],
  review_generation_error: ["失败", "失敗", "Failed"],
  review_completed: ["已完成", "已完成", "Complete"],
  review_last_unknown: [
    "上次调用结果未知",
    "上次呼叫結果未知",
    "Previous result unknown"
  ],
  review_incomplete: [
    "模型服务未完成请求",
    "模型服務未完成請求",
    "The model did not complete the request"
  ],
  review_invalid_result: [
    "候选内容未通过校验",
    "候選內容未通過驗證",
    "Candidate validation failed"
  ],
  review_missing_meanings: [
    "缺少可用词义",
    "缺少可用詞義",
    "No usable meanings"
  ],
  review_missing_examples: [
    "缺少可用例句",
    "缺少可用例句",
    "No usable examples"
  ],
  review_no_generation: ["未能生成", "未能生成", "Generation failed"]
} as const;
