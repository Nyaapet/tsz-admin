export const agentMessages = {
  useDraft: [
    "用建议替换当前输入？",
    "用建議取代目前輸入？",
    "Replace current input with this suggestion?"
  ],
  skillMenu: ["技能", "技能", "Skills"],
  skillStatus: [
    "查发布版本和未发布修改",
    "查發布版本和未發布修改",
    "Read publication status and revisions"
  ],
  skillRules: [
    "从对话、截图或文档归纳写作要求",
    "從對話、截圖或文件歸納寫作要求",
    "Extract reusable rules from your materials"
  ],
  skillPreview: [
    "按规则试写一个或多个词条",
    "按規則試寫一個或多個詞條",
    "Preview one or more entries"
  ],
  skillChat: [
    "讨论内容或解释资料",
    "討論內容或解釋資料",
    "Discuss your materials"
  ],
  closeSkill: ["返回对话", "返回對話", "Back to chat"],
  nextSuggestion: [
    "使用建议 {{command}}",
    "使用建議 {{command}}",
    "Use suggestion {{command}}"
  ],
  tryCandidate: [
    "用这版规则试生成 {{count}} 个词",
    "用這版規則試生成 {{count}} 個詞",
    "Try these rules on {{count}} entries"
  ],
  confirmPreview: ["确认试生成", "確認試生成", "Confirm preview"],
  beginPreview: ["开始试生成", "開始試生成", "Start preview"],
  temporaryRules: [
    "仅本次使用刚提炼的规则，不修改已采用的模板。",
    "僅本次使用剛提煉的規則，不修改已採用的範本。",
    "Use the suggested rules once without changing your template."
  ],
  previewSources: [
    "每个词独立生成，只带规则和固定要求。",
    "每個詞獨立產生，只帶規則和固定要求。",
    "Each entry runs independently using only rules and pinned requirements."
  ],
  missingLatest: [
    "没有可用的完整规则。请先提炼规则或采用模板。",
    "沒有可用的完整規則。請先提煉規則或採用範本。",
    "Extract a complete rule set or apply a template first."
  ],
  missingWords: [
    "请告诉我想试生成的词，例如“试生成 apple、bank”。",
    "請告訴我想試產生的詞，例如「試生成 apple、bank」。",
    "Name the entries, for example /preview apple, bank."
  ],
  unknownCommand: [
    "没有这个技能。输入 / 查看可用技能。",
    "沒有這個技能。輸入 / 查看可用技能。",
    "Unknown skill. Type / to see available skills."
  ],
  readOnlySkill: [
    "工作台只提供查询和预览。请在词条编辑器中核对并执行此操作。",
    "工作台只提供查詢和預覽。請在詞條編輯器中核對並執行此操作。",
    "Review and make changes in the entry editor. The studio only reads and previews."
  ],
  missingSkillInput: [
    "请补充问题或添加参考资料。",
    "請補充問題或加入參考資料。",
    "Add a question or reference materials."
  ],
  trialNote: [
    "本次要求：{{note}}",
    "本次要求：{{note}}",
    "This request: {{note}}"
  ],
  trialBusy: ["正在试生成", "正在試生成", "Generating preview"],
  templateBusy: ["正在提炼规则", "正在提煉規則", "Extracting rules"],
  agentPreviewHint: [
    "试生成 {{count}} 个词 · 仅预览",
    "試生成 {{count}} 個詞 · 僅預覽",
    "Preview {{count}} entries"
  ],
  agentTemplateHint: [
    "将提炼可复用规则",
    "將提煉可重用規則",
    "Extract reusable rules"
  ],
  agentStatusHint: [
    "查询智能词库 · 不调用模型",
    "查詢智慧詞庫 · 不呼叫模型",
    "Lexicon lookup · No model call"
  ]
} as const;
