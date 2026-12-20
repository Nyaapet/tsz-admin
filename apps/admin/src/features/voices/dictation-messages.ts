export const dictationMessages = {
  dictation_bulk_title: ["批量审批", "批次審批", "Approve multiple batches"],
  dictation_bulk_retry: [
    "重试批量审批清单",
    "重試批次審批清單",
    "Retry the batch approval list"
  ],
  dictation_bulk_approved: [
    "批量审批已提交",
    "批次審批已提交",
    "Batch approval submitted"
  ],
  dictation_bulk_scope: [
    "{{batches}} 个原批次 · {{items}} 条材料",
    "{{batches}} 個原批次 · {{items}} 筆材料",
    "{{batches}} existing batches · {{items}} items"
  ],
  dictation_bulk_quote: [
    "预估 {{characters}} 字符 · US${{usd}}",
    "預估 {{characters}} 字元 · US${{usd}}",
    "Estimate {{characters}} characters · US${{usd}}"
  ],
  dictation_bulk_limit: [
    "合成总上限 {{characters}} 字符 · 约 US${{usd}}",
    "合成總上限 {{characters}} 字元 · 約 US${{usd}}",
    "Synthesis limit {{characters}} characters · about US${{usd}}"
  ],
  dictation_bulk_effect: [
    "授权有效期为 24 小时。系统合成缺少的录音，自动核验通过后按词条登记，异常留待人工复核。",
    "授權有效期為 24 小時。系統合成缺少的錄音，自動核驗通過後依詞條登記，異常留待人工複核。",
    "Approval lasts 24 hours. Missing recordings are generated. Passing recordings are registered by entry, and exceptions remain for manual review."
  ],
  dictation_bulk_details: [
    "查看各批次上限",
    "查看各批次上限",
    "View limits by batch"
  ],
  dictation_bulk_row: [
    "{{id}} · {{items}} 条 · 上限 {{cap}} 字符",
    "{{id}} · {{items}} 筆 · 上限 {{cap}} 字元",
    "{{id}} · {{items}} items · {{cap}} character limit"
  ],
  dictation_bulk_recheck: [
    "提交未确认或清单已变更。刷新后核对当前审批状态。",
    "提交未確認或清單已變更。重新整理後核對目前審批狀態。",
    "Submission is unconfirmed or the list changed. Refresh to verify the approval status."
  ],
  dictation_title: ["听写补音", "聽寫補音", "Dictation audio"],
  dictation_denied: [
    "仅超级管理员可访问",
    "僅超級管理員可存取",
    "Super administrators only"
  ],
  dictation_import: ["导入候选 CSV", "匯入候選 CSV", "Import candidate CSV"],
  dictation_oversize: [
    "候选清单的请求体超过 1 MiB，请拆分 CSV 后重试。",
    "候選清單的請求內容超過 1 MiB，請拆分 CSV 後重試。",
    "The candidate request exceeds 1 MiB. Split the CSV and retry."
  ],
  dictation_invalid: [
    "请检查 CSV 的表头和第 {{row}} 条记录。",
    "請檢查 CSV 的標頭和第 {{row}} 筆記錄。",
    "Check the CSV header and record {{row}}."
  ],
  dictation_missing: [
    "当前后端尚未提供听写补音。",
    "目前後端尚未提供聽寫補音。",
    "This server does not support dictation audio batches yet."
  ],
  dictation_not_found: [
    "批次不存在或无权访问。",
    "批次不存在或無權存取。",
    "This batch does not exist or you do not have access to it."
  ],
  dictation_read_error: [
    "无法读取补音批次",
    "無法讀取補音批次",
    "Could not load dictation batches"
  ],
  dictation_write_error: [
    "操作失败，请刷新批次核对进度。",
    "操作失敗，請重新整理批次核對進度。",
    "Action failed. Refresh the batch to verify progress."
  ],
  dictation_empty: ["暂无补音批次", "暫無補音批次", "No batches yet"],
  dictation_empty_items: ["暂无材料", "暫無材料", "No items"],
  dictation_back: ["返回批次列表", "返回批次清單", "Back to batches"],
  dictation_open: ["查看批次", "檢視批次", "View batch"],
  dictation_refresh: ["刷新", "重新整理", "Refresh"],
  dictation_created: ["创建时间", "建立時間", "Created"],
  dictation_id: ["批次", "批次", "Batch"],
  dictation_status: ["状态", "狀態", "Status"],
  dictation_scope: [
    "{{total}} 条材料 · {{sentences}} 个例句 · {{entries}} 个词条",
    "{{total}} 筆材料 · {{sentences}} 個例句 · {{entries}} 個詞條",
    "{{total}} items · {{sentences}} sentences · {{entries}} entries"
  ],
  dictation_quote: [
    "预估 {{count}} 字符 · US${{usd}}",
    "預估 {{count}} 字元 · US${{usd}}",
    "Estimate · {{count}} characters · US${{usd}}"
  ],
  dictation_rate: [
    "按每百万字符 US$15 估算，实际费用以服务商账单为准。",
    "按每百萬字元 US$15 估算，實際費用以服務商帳單為準。",
    "Estimated at US$15 per million characters. Actual charges depend on provider billing."
  ],
  dictation_spent: [
    "已用 {{used}} / {{cap}} 字符",
    "已用 {{used}} / {{cap}} 字元",
    "Used {{used}} / {{cap}} characters"
  ],
  dictation_expires: [
    "授权到期 {{time}}",
    "授權到期 {{time}}",
    "Approval expires {{time}}"
  ],
  dictation_checked: [
    "已预检 {{checked}} / {{total}} 条材料",
    "已預檢 {{checked}} / {{total}} 筆材料",
    "Checked {{checked}} / {{total}} items"
  ],
  dictation_progress: [
    "合成 {{generated}} / {{total}} · 通过 {{accepted}} / {{total}} · 发布 {{published}} / {{entries}} 个词条 · 登记 {{imported}} / {{total}}",
    "合成 {{generated}} / {{total}} · 通過 {{accepted}} / {{total}} · 發布 {{published}} / {{entries}} 個詞條 · 登記 {{imported}} / {{total}}",
    "Generated {{generated}} / {{total}} · Accepted {{accepted}} / {{total}} · Published {{published}} / {{entries}} entries · Registered {{imported}} / {{total}}"
  ],
  dictation_preflight: ["开始预检", "開始預檢", "Run preflight"],
  dictation_approve: ["审批批次", "審批批次", "Approve batch"],
  dictation_reapprove: ["重新审批", "重新審批", "Renew approval"],
  dictation_confirm: [
    "批准并开始合成",
    "批准並開始合成",
    "Approve and generate"
  ],
  dictation_renew: ["批准并继续", "批准並繼續", "Approve and continue"],
  dictation_cap: ["计费字符上限", "計費字元上限", "Billable character limit"],
  dictation_cap_cost: [
    "上限对应约 US${{usd}}",
    "上限對應約 US${{usd}}",
    "Estimated limit · US${{usd}}"
  ],
  dictation_min: [
    "请输入 {{count}} 到 100000000 之间的整数。",
    "請輸入 {{count}} 到 100000000 之間的整數。",
    "Enter a whole number from {{count}} to 100000000."
  ],
  dictation_effect: [
    "本次授权有效期为 24 小时，允许付费合成和存储新音频。全部试听通过后，系统自动绑定例句、重新发布词条、更新引用并登记听写材料。",
    "本次授權有效期為 24 小時，允許付費合成和儲存新音訊。全部試聽通過後，系統自動綁定例句、重新發布詞條、更新參照並登記聽寫材料。",
    "Approval covers paid generation and storage for 24 hours. Once every clip is accepted, the system automatically binds the audio to sentences, republishes entries, updates references and registers dictation items."
  ],
  dictation_review_note: [
    "听完原录音后可逐条提交，也可按材料编号批量通过。有疑点的材料可继续留待复核。",
    "聽完原錄音後可逐筆提交，也可按材料編號批量通過。有疑點的材料可繼續留待複核。",
    "After listening, submit each result or approve selected materials together. Leave uncertain recordings for further review."
  ],
  dictation_pause: ["暂停", "暫停", "Pause"],
  dictation_resume: ["恢复", "恢復", "Resume"],
  dictation_revoke: ["撤销批次", "撤銷批次", "Revoke batch"],
  dictation_revoke_effect: [
    "撤销后无法恢复。已产生的费用不退，已提交的绑定、发布和登记不会撤回。未绑定的录音可能被回收，正在处理的请求仍可能产生费用。",
    "撤銷後無法恢復。已產生的費用不退，已提交的綁定、發布和登記不會撤回。未綁定的錄音可能被回收，處理中的請求仍可能產生費用。",
    "Revocation is permanent. Existing charges, bindings, publications and registrations remain. Unbound recordings may be removed. Requests in progress may still incur charges."
  ],
  dictation_download: ["下载结果", "下載結果", "Download results"],
  dictation_details: ["材料明细", "材料明細", "Items"],
  dictation_number: ["编号", "編號", "No."],
  dictation_sentence: ["朗读正文", "朗讀正文", "Sentence"],
  dictation_answer: ["答案", "答案", "Answer"],
  dictation_chars: ["计费字符", "計費字元", "Billable characters"],
  dictation_errors: ["仅看异常", "僅看異常", "Errors only"],
  dictation_review_numbers: ["材料编号", "材料編號", "Material numbers"],
  dictation_review_paste: [
    "粘贴待通过的编号，建议每行一个",
    "貼上待通過的編號，建議每行一個",
    "Paste material numbers, preferably one per line"
  ],
  dictation_review_unavailable: [
    "有编号不存在或已不能审核，请检查后重试",
    "有編號不存在或已不能審核，請檢查後重試",
    "Some materials are missing or cannot be reviewed. Check the numbers."
  ],
  dictation_review_play_queue: ["连续试听", "連續試聽", "Play in sequence"],
  dictation_review_stop_queue: ["停止试听", "停止試聽", "Stop playback"],
  dictation_review_accept_queue: [
    "批量通过 {{count}} 条",
    "批量通過 {{count}} 條",
    "Approve {{count}} recordings"
  ],
  dictation_review_heard: [
    "已听完 {{done}} / {{total}} 条",
    "已聽完 {{done}} / {{total}} 條",
    "Listened to {{done}} / {{total}} recordings"
  ],
  dictation_unreviewed: ["仅看未通过", "僅看未通過", "Unaccepted only"],
  dictation_accept: ["通过", "通過", "Accept"],
  dictation_reject: ["驳回", "駁回", "Reject"],
  dictation_accepted: ["已通过", "已通過", "Accepted"],
  dictation_rejected: ["已驳回", "已駁回", "Rejected"],
  dictation_stop: ["停止", "停止", "Stop"],
  dictation_bad_digest: [
    "录音摘要不匹配，请刷新后重试。",
    "錄音摘要不符，請重新整理後重試。",
    "Audio digest mismatch. Refresh and retry."
  ],
  dictation_play_error: [
    "无法播放录音，请重新试听。",
    "無法播放錄音，請重新試聽。",
    "Unable to play this clip. Try again."
  ],
  dictation_draft: ["待预检", "待預檢", "Draft"],
  dictation_checking: ["预检中", "預檢中", "Checking"],
  dictation_ready: ["待审批", "待審批", "Awaiting approval"],
  dictation_generating: ["合成中", "合成中", "Generating"],
  dictation_review: ["待试听", "待試聽", "Awaiting review"],
  dictation_publishing: ["发布中", "發布中", "Publishing"],
  dictation_importing: ["登记中", "登記中", "Registering"],
  dictation_completed: ["已完成", "已完成", "Completed"],
  dictation_paused: ["已暂停", "已暫停", "Paused"],
  dictation_revoked: ["已撤销", "已撤銷", "Revoked"],
  dictation_expired: ["授权过期", "授權過期", "Approval expired"],
  dictation_blocked: ["预检未通过", "預檢未通過", "Preflight failed"]
} as const;
