import { nextSentenceMessages } from "./next-sentence-messages";
import { nextEditorMessages } from "./next-editor-messages";
import { equivalentMessages } from "./equivalent-messages";
import { ClientResponseError } from "@tsz/api-client";
import { localLexiconErrorMessages } from "./local-error-messages";
import { creationResidualMessages } from "./creation-residual-messages";
import { batchPublicationMessages } from "./batch-publication-messages";
import { publishingWorkspaceMessages } from "./publishing-workspace-messages";
import { useState } from "react";
import { lexiconEditorPanelMessages } from "./editor-panel-messages";
import { useAdminModuleTranslation } from "@/i18n";

import { reviewMessages } from "./review-messages";
export const lexiconEditorMessages = {
  ...reviewMessages,
  meaning_remove_definition_title: [
    "删除第 {{index}} 条{{label}}？",
    "刪除第 {{index}} 條{{label}}？",
    "Delete {{label}} {{index}}?"
  ],
  meaning_remove_definition: ["删除释义", "刪除釋義", "Delete definition"],
  meaning_remove_definition_help: [
    "这条释义和相关设置将从草稿中删除。",
    "這條釋義和相關設定將從草稿中刪除。",
    "This removes the definition and its settings from the current draft."
  ],
  meaning_remove_bound_definition: [
    "释义和相关设置将被删除，语法结构会保留。",
    "釋義和相關設定將被刪除，文法結構會保留。",
    "The definition and its settings will be removed. The linked grammar pattern will remain."
  ],
  meaning_remove_example_title: [
    "移除第 {{index}} 条例句？",
    "移除第 {{index}} 條例句？",
    "Remove example {{index}} from this meaning?"
  ],
  meaning_remove_example: ["移除例句", "移除例句", "Remove example"],
  meaning_unlink_example: [
    "仅移除当前词义的引用，例句库中的原文和译文会保留。",
    "僅移除目前詞義的引用，例句庫中的原文和譯文會保留。",
    "Only this link will be removed. The example and its translations will stay in the library."
  ],
  meaning_unlink_shared: [
    "其他词义仍会引用这条例句，本次编辑也会保留。",
    "其他詞義仍會引用這條例句，本次編輯也會保留。",
    "Other meanings will keep this example and any edits you made."
  ],
  meaning_unlink_edited: [
    "本次对例句的修改不会随草稿保存。例句库中的原有内容会保留。",
    "本次對例句的修改不會隨草稿儲存。例句庫中的原有內容會保留。",
    "Your changes to this example won’t be saved with the draft. The original will stay in the library."
  ],
  meaning_remove_new_example: [
    "这条例句尚未保存，移除后会丢失已填写的内容和设置。",
    "這條例句尚未儲存，移除後會遺失已填寫的內容和設定。",
    "This example hasn’t been saved. Removing it will discard its content and settings."
  ],
  meaning_remove_translation_title: [
    "移除第 {{index}} 条译文？",
    "移除第 {{index}} 條譯文？",
    "Remove translation {{index}}?"
  ],
  meaning_remove_translation_help: [
    "将移除这条译文及其设置，例句原文会保留。",
    "將移除這條譯文及其設定，例句原文會保留。",
    "This translation and its settings will be removed. The original sentence will remain."
  ],
  meaning_content_one: ["条", "條", "item"],
  meaning_link_one: ["项", "項", "link"],
  meaning_sentence_options: ["例句设置", "例句設定", "Example settings"],
  meaning_sentence_less: ["收起设置", "收合設定", "Hide settings"],
  meaning_grammar_links: [
    "关联释义 {{count}} 条",
    "關聯釋義 {{count}} 筆",
    "Linked definitions · {{count}}"
  ],
  meaning_relations_failed: [
    "关联词读取失败",
    "關聯詞讀取失敗",
    "Could not load related entries"
  ],
  meaning_search: ["搜索词义", "搜尋詞義", "Search meanings"],
  meaning_no_match: [
    "未找到匹配词义",
    "找不到符合的詞義",
    "No matching meanings"
  ],
  meaning_empty: ["暂无词义", "尚無詞義", "No meanings yet"],
  meaning_example_count: [
    "{{count}} 条例句",
    "{{count}} 條例句",
    "Examples: {{count}}"
  ],
  meaning_missing_en: ["缺英文释义", "缺英文釋義", "No English definition"],
  meaning_undo: ["撤销排序", "復原排序", "Undo reorder"],
  meaning_redo: ["重做排序", "重做排序", "Redo reorder"],
  meaning_grip_help: [
    "空格抓取和放下，方向键选择位置，Esc 取消",
    "空白鍵抓取和放下，方向鍵選擇位置，Esc 取消",
    "Space to pick up or drop, arrow keys to position, Esc to cancel"
  ],
  meaning_drag_title: ["按住拖动排序", "按住拖曳排序", "Drag to reorder"],
  meaning_destination: [
    "移至第 {{index}} 位",
    "移至第 {{index}} 位",
    "Move to {{index}}"
  ],
  meaning_moved: [
    "已将「{{label}}」移至第 {{index}} 位",
    "已將「{{label}}」移至第 {{index}} 位",
    "Moved {{label}} to position {{index}}"
  ],
  meaning_cancel_drop: ["松开取消", "放開取消", "Release to cancel"],
  meaning_filter_order: [
    "清除搜索后排序",
    "清除搜尋後排序",
    "Clear search to reorder"
  ],
  meaning_properties: ["更多属性", "更多屬性", "More properties"],
  meaning_hide_properties: ["收起属性", "收合屬性", "Hide properties"],
  meaning_discard_group: [
    "放弃未应用的语义区间修改？",
    "放棄尚未套用的語義區間修改？",
    "Discard unapplied changes to this meaning group?"
  ],
  meaning_apply_group: ["应用到草稿", "套用至草稿", "Apply to draft"],
  meaning_group_details: ["详情", "詳情", "Details"],
  meaning_edit_group: ["编辑语义区间", "編輯語意區間", "Edit meaning group"],
  meaning_shared: ["全部词性共用", "所有詞性共用", "All parts of speech"],
  meaning_links: ["关联词义", "關聯詞義", "Linked meanings"],
  meaning_preview: ["草稿预览", "草稿預覽", "Draft preview"],
  meaning_draft_limit: [
    "已达 500 个节点，移除部分内容后可继续添加。",
    "已達 500 個節點，移除部分內容後可繼續新增。",
    "Limit of 500 nodes reached. Remove content to add more."
  ],
  forms_copy_pick: [
    "选择目标词形 · ↑ ↓ 选择，Enter 确认",
    "選擇目標詞形 · ↑ ↓ 選擇，Enter 確認",
    "Choose a target · ↑ ↓ to select, Enter to confirm"
  ],
  forms_copy_target: [
    "复制到「{{label}}」",
    "複製到「{{label}}」",
    "Copy to “{{label}}”"
  ],
  forms_delete_title: [
    "删除第 {{group}} 组？",
    "刪除第 {{group}} 組？",
    "Delete group {{group}}?"
  ],
  forms_delete_impact: [
    "以下词形仅用于本组，将一并删除。",
    "以下詞形僅用於本組，將一併刪除。",
    "These forms are only used in this group and will also be deleted."
  ],
  forms_assign_title: [
    "{{spelling}} · 关联词形标签",
    "{{spelling}} · 關聯詞形標籤",
    "{{spelling}} · Link form labels"
  ],
  forms_assign_replace: [
    "确认后替换拼写与发音，保存时检查关联",
    "確認後取代拼寫與發音，儲存時檢查關聯",
    "Replace spelling and pronunciation on confirmation. Links are checked on save."
  ],
  forms_assign_help: [
    "选中的词形将共用拼写和发音。",
    "所選詞形將共用拼寫與發音。",
    "Selected forms will share spelling and pronunciation."
  ],
  forms_marks: ["实际发音标注", "實際發音標註", "Pronunciation annotations"],
  forms_default_recording: ["默认录音", "預設錄音", "Default recording"],
  forms_pitch: ["音调", "音調", "Pitch"],
  forms_compare: ["保留修改并比较", "保留修改並比較", "Keep edits and compare"],
  forms_differences: [
    "词形与发音差异",
    "詞形與發音差異",
    "Form and pronunciation differences"
  ],
  forms_server: ["服务器", "伺服器", "Server"],
  forms_local: ["本地草稿", "本機草稿", "Local draft"],
  forms_reading_number: [
    "第 {{index}} 条",
    "第 {{index}} 條",
    "Reading {{index}}"
  ],
  forms_recording: ["真人录音", "真人錄音", "Recording"],
  forms_default: ["默认配音", "預設配音", "Default voice"],
  forms_ups_check: [
    "请检查 UPS 片段「{{value}}」，可从 IPA 重新转换。",
    "請檢查 UPS 片段「{{value}}」，可從 IPA 重新轉換。",
    "Check the UPS fragment “{{value}}” or convert from IPA again."
  ],
  forms_uk_short: ["英", "英", "UK"],
  forms_us_short: ["美", "美", "US"],
  forms_linked: ["随拼写联动", "隨拼寫連動", "Linked to spelling"],
  forms_dialect: ["编辑口音", "編輯口音", "Accent to edit"],
  forms_common: [
    "英美共用拼写和音标",
    "英美共用拼寫和音標",
    "Shared spelling and transcription"
  ],
  forms_apply: ["应用到词形", "套用至詞形", "Apply to form"],
  forms_switch_hint: [
    "应用或取消后可切换口音",
    "套用或取消後可切換口音",
    "Apply or cancel to switch accents"
  ],
  forms_shared: [
    "修改将同步到以下词形",
    "修改將同步至以下詞形",
    "Changes apply to these forms"
  ],
  forms_convert: ["转换本条", "轉換本條", "Convert reading"],
  forms_edit_title: [
    "{{word}} · {{type}}内容设置",
    "{{word}} · {{type}}內容設定",
    "{{word}} · {{type}} settings"
  ],
  forms_spelling: ["区分英美拼写", "區分英美拼寫", "Separate spellings"],
  forms_phonetic: ["区分英美音标", "區分英美音標", "Separate transcriptions"],
  forms_irregular: ["不规则变化", "不規則變化", "Irregular"],
  forms_source: ["配音来源", "配音來源", "Voice source"],
  forms_voice: ["配音设置", "配音設定", "Voice settings"],
  forms_group: ["添加变化组", "新增變化組", "Add form group"],
  forms_save_leave: ["保存并离开", "儲存並離開", "Save and leave"],
  forms_unsaved: [
    "词形内容尚未保存",
    "詞形內容尚未儲存",
    "Unsaved form changes"
  ],
  forms_leave: [
    "离开前保存本次修改吗？",
    "離開前儲存本次修改嗎？",
    "Save changes before leaving?"
  ],
  forms_locate: [
    "定位配音 · {{label}}",
    "定位配音 · {{label}}",
    "Locate voice · {{label}}"
  ],

  ...nextEditorMessages,
  ...nextSentenceMessages,
  draft_save_connection_failure: [
    "草稿保存结果未确认，修改已保留。请检查网络后重试。",
    "草稿儲存結果未確認，修改已保留。請檢查網路後重試。",
    "Draft save could not be confirmed. Your changes are still here. Check your connection and try again."
  ],
  retry_draft_save: ["重试保存", "重試儲存", "Retry save"],
  next_component_searching: ["正在读取词条", "正在讀取詞條", "Loading entries"],
  next_component_previous_page: ["上一页", "上一頁", "Previous page"],
  next_component_next_page: ["下一页", "下一頁", "Next page"],
  next_component_legacy_link: [
    "发布前请清除 V1 关联或改选新版词条",
    "發布前請清除 V1 關聯或改選新版詞條",
    "Before publishing, clear the V1 link or choose an entry from the new lexicon"
  ],
  next_component_add_limit: [
    "已达容量上限，可改选或清除已有成分关联",
    "已達容量上限，可改選或清除已有成分關聯",
    "Limit reached. You can still change or clear existing component links."
  ],
  next_component_count_unit: ["项", "項", "links"],
  next_component_missing_literal: [
    "当前拼写中没有该用词",
    "目前拼寫中沒有該用詞",
    "This word is absent from the current spelling"
  ],
  target_entry_no_choices: [
    "该词条没有可选的关联目标",
    "該詞條沒有可選的關聯目標",
    "This entry has no linkable targets"
  ],
  target_no_matches: [
    "没有匹配的新版词条",
    "沒有符合的新版詞條",
    "No matching entries"
  ],
  definition_share_permission_required: [
    "已有地区释义关联了单词或短语，需由有对应关联权限的编辑添加共用释义。",
    "已有地區釋義關聯了單字或片語，需由有對應關聯權限的編輯新增共用釋義。",
    "An existing regional definition has links. An editor with linking permission can add shared definitions."
  ],
  definition_link_permission_required: [
    "含已关联的英文释义，需要单词与短语关联权限才能删除。",
    "含已關聯的英文釋義，需要單詞與短語關聯權限才能刪除。",
    "This includes linked definitions. Deletion requires permission to link words and phrases."
  ],
  no_matching_pos: [
    "暂无适用的词性，请检查词性配置。",
    "暫無適用的詞性，請檢查詞性設定。",
    "No matching parts of speech. Check the configuration."
  ],
  definition_add_limit: [
    "词条内容已达上限，暂不能添加释义",
    "詞條內容已達上限，暫不能新增釋義",
    "The entry is at its content limit; no more definitions can be added"
  ],
  review_meaning_index: ["词义目录", "詞義目錄", "Meaning index"],
  review_title: ["预览并发布", "預覽並發布", "Preview and publish"],
  review_sentence_publish_permission: [
    "发布需要所有关联例句的发布权限。",
    "發布需要所有關聯例句的發布權限。",
    "You need permission to publish every linked example."
  ],
  review_pending_examples: [
    "待逐条确认的例句",
    "待逐項確認的例句",
    "Examples requiring confirmation"
  ],
  review_confirm_item: ["确认此项", "確認此項", "Confirm this item"],
  review_locate_example: ["定位例句", "定位例句", "Locate example"],
  review_example_original: ["例句原文", "例句原文", "Example"],
  review_example_translation: ["例句译文", "例句譯文", "Translation"],
  review_example_definition: ["词义释义", "詞義釋義", "Definition"],
  review_example_unavailable: [
    "无法读取待确认的当前例句，请重新加载草稿并检查发布。",
    "無法讀取待確認的目前例句，請重新載入草稿並檢查發布。",
    "Reload the draft and check publication to see the example that needs confirmation."
  ],
  review_confirmation_failed: [
    "例句确认未完成，请重试。",
    "例句確認未完成，請重試。",
    "Could not confirm the example. Try again."
  ],
  review_confirmation_read_failed: [
    "确认已保存，请重新检查发布。",
    "確認已儲存，請重新檢查發布。",
    "Confirmation was saved. Check publication again."
  ],
  review_related_content_changed: [
    "草稿或关联例句已变化，请比较服务器版本后重新检查发布。",
    "草稿或關聯例句已變化，請比較伺服器版本後重新檢查發布。",
    "The draft or its examples changed. Compare versions before checking publication again."
  ],
  review_version: ["预览版本", "預覽版本", "Preview version"],
  review_draft: ["草稿预览", "草稿預覽", "Draft preview"],
  review_current: ["当前草稿", "目前草稿", "Current draft"],
  review_no_publication: [
    "暂无已发布版本",
    "暫無已發布版本",
    "No published version"
  ],
  review_published: ["已发布版本", "已發布版本", "Published version"],
  review_meaning: ["词义 {{index}}", "詞義 {{index}}", "Meaning {{index}}"],
  dialect_pair_gb: ["英式专用", "英式專用", "British-specific"],
  dialect_pair_us: ["美式专用", "美式專用", "American-specific"],
  dialect_pair_open: [
    "打开对应词义",
    "開啟對應詞義",
    "Open equivalent meaning"
  ],
  dialect_pair_inactive: [
    "配对尚未生效",
    "配對尚未生效",
    "Pair not yet active"
  ],
  dialect_pair_none: [
    "已确认无对应词义",
    "已確認無對應詞義",
    "No equivalent identified"
  ],
  dialect_pair_pending: ["待配对", "待配對", "Not yet paired"],
  entry_overview_pending_content: ["待填写", "待填寫", "Needs content"],
  entry_overview_examples_loading: [
    "正在读取例句",
    "正在讀取例句",
    "Loading examples"
  ],
  entry_overview_examples_unavailable: [
    "例句暂不可查看",
    "例句暫不可檢視",
    "Examples unavailable"
  ],
  dialect_pair_missing: ["未填写释义", "未填寫釋義", "No definition"],
  dialect_pair_occupied: ["已被配对", "已被配對", "Already paired"],
  dialect_pair_search: [
    "搜索配对词条",
    "搜尋配對詞條",
    "Search for an entry to pair"
  ],
  dialect_pair_spelling: ["输入词条拼写", "輸入詞條拼寫", "Enter a spelling"],
  dialect_pair_entry: ["配对词条", "配對詞條", "Entry to pair"],
  dialect_pair_choose_entry: ["选择词条", "選擇詞條", "Select entry"],
  dialect_pair_previous: ["上一页", "上一頁", "Previous page"],
  dialect_pair_next: ["下一页", "下一頁", "Next page"],
  dialect_pair_meaning: ["配对词义", "配對詞義", "Meaning to pair"],
  dialect_pair_opposite: [
    "选择相反方言的词义",
    "選擇另一方言的詞義",
    "Select a meaning in the other dialect"
  ],
  dialect_pair_mark: [
    "请先在目标词条标注相反方言的词义。",
    "請先在目標詞條標註另一方言的詞義。",
    "Mark a meaning in the other dialect on the target entry first."
  ],
  dialect_pair_load_error: [
    "无法读取配对候选",
    "無法讀取配對候選",
    "Could not load pairing candidates"
  ],
  dialect_pair_use: ["选用此词义", "選用此詞義", "Use this meaning"],
  dialect_pair_usage: ["方言用法", "方言用法", "Dialect usage"],
  dialect_pair_us_equivalent: [
    "对应的美式词义",
    "對應的美式詞義",
    "American equivalent"
  ],
  dialect_pair_gb_equivalent: [
    "对应的英式词义",
    "對應的英式詞義",
    "British equivalent"
  ],
  dialect_pair_confirm_none: [
    "确认无对应词义",
    "確認無對應詞義",
    "Confirm no equivalent"
  ],
  dialect_pair_replace: ["更换配对", "更換配對", "Change pair"],
  dialect_pair_choose: [
    "选择对应词义",
    "選擇對應詞義",
    "Select equivalent meaning"
  ],
  dialect_pair_unlink: ["解除配对", "解除配對", "Unlink pair"],
  dialect_pair_reason: [
    "无对应词义的说明",
    "無對應詞義的說明",
    "Reason for no equivalent"
  ],
  dialect_pair_optional: ["说明（选填）", "說明（選填）", "Optional note"],
  ...equivalentMessages,
  entry_ai_restore_first: [
    "请先关闭工作台，在编辑器中处理未提交的本地草稿。",
    "請先關閉工作台，在編輯器中處理未提交的本機草稿。",
    "Close the studio and resolve the local draft in the editor first."
  ],
  entry_ai_conflict_first: [
    "请先关闭工作台，在编辑器中处理版本冲突。",
    "請先關閉工作台，在編輯器中處理版本衝突。",
    "Close the studio and resolve the version conflict in the editor first."
  ],
  entry_ai_assistant: ["AI 工作台", "AI 工作台", "AI studio"],
  entry_ai_start_task: [
    "启动词条助手",
    "啟動詞條助手",
    "Start entry assistant"
  ],
  entry_ai_task_started: [
    "词条助手任务已提交",
    "詞條助手任務已提交",
    "Entry assistant task submitted"
  ],
  entry_ai_task_progress: [
    "词条助手进度",
    "詞條助手進度",
    "Entry assistant progress"
  ],
  entry_ai_task_queued: ["等待处理", "等待處理", "Queued"],
  entry_ai_task_running: ["正在处理", "正在處理", "Running"],
  entry_ai_task_needs_review: ["待逐条确认", "待逐項確認", "Review required"],
  entry_ai_task_needs_attention: ["待处理", "待處理", "Needs attention"],
  entry_ai_task_ready: [
    "已通过发布检查",
    "已通過發佈檢查",
    "Publication checks passed"
  ],
  entry_ai_task_failed: ["任务失败", "任務失敗", "Task failed"],
  entry_ai_task_conflict: ["草稿已变化", "草稿已變化", "Draft changed"],
  entry_ai_task_stage_generate: ["生成词条", "產生詞條", "Generate entry"],
  entry_ai_task_stage_semantic_review: [
    "复核例句和译文",
    "複核例句和譯文",
    "Review examples and translations"
  ],
  entry_ai_task_stage_audio: ["准备配音", "準備配音", "Prepare audio"],
  entry_ai_task_stage_save: ["保存草稿", "儲存草稿", "Save draft"],
  entry_ai_task_stage_publication_check: [
    "发布检查",
    "發佈檢查",
    "Check publication requirements"
  ],
  entry_ai_task_audio: [
    "例句配音 {{ready}}/{{total}}",
    "例句配音 {{ready}}/{{total}}",
    "Example audio {{ready}}/{{total}}"
  ],
  entry_ai_task_loading: [
    "正在读取词条助手任务",
    "正在讀取詞條助手任務",
    "Loading the entry assistant task"
  ],
  entry_ai_task_refresh: ["刷新任务", "重新整理任務", "Refresh task"],
  entry_ai_task_read_error: [
    "无法读取词条助手任务",
    "無法讀取詞條助手任務",
    "Could not load the entry assistant task"
  ],
  entry_ai_task_retry: [
    "重试词条助手",
    "重試詞條助手",
    "Retry entry assistant"
  ],
  entry_ai_task_retry_busy: [
    "另一个标签页正在重试词条助手。",
    "另一個分頁正在重試詞條助手。",
    "Another tab is retrying this task."
  ],
  entry_ai_task_retry_after_reload: [
    "服务器草稿已更新，请核对后再重试。",
    "伺服器草稿已更新，請核對後再重試。",
    "The draft changed on the server. Check it before retrying."
  ],
  entry_ai_task_preview: [
    "查看发布预览",
    "查看發佈預覽",
    "Open publication preview"
  ],
  entry_ai_task_locate: ["查看例句", "查看例句", "View example"],
  entry_ai_task_syncing: [
    "正在读取最新草稿",
    "正在讀取最新草稿",
    "Loading the latest draft"
  ],
  entry_ai_task_sync_error: [
    "无法读取最新草稿",
    "無法讀取最新草稿",
    "Could not load the latest draft"
  ],
  entry_ai_task_sync_retry: ["重新读取草稿", "重新讀取草稿", "Reload draft"],
  entry_ai_task_outdated: [
    "当前草稿有变化，请重新检查发布条件。",
    "目前草稿有變化，請重新檢查發佈條件。",
    "The draft has changed. Recheck the publication requirements."
  ],
  entry_ai_task_updated_draft: [
    "词条助手或其他编辑已更新草稿。本地修改已保留，请先比较版本。",
    "詞條助手或其他編輯已更新草稿。本機修改已保留，請先比較版本。",
    "The draft changed on the server. Your edits are preserved. Compare the versions before saving."
  ],
  entry_ai_choose_entry: [
    "请选择要启动助手的词条",
    "請選擇要啟動助手的詞條",
    "Choose an entry for the assistant"
  ],
  entry_ai_start_for_entry: [
    "对此词条启动助手",
    "對此詞條啟動助手",
    "Start assistant for this entry"
  ],
  entry_ai_generate_entry: [
    "生成整个词条",
    "生成整個詞條",
    "Generate entire entry"
  ],
  entry_ai_refresh: ["重新生成", "重新生成", "Regenerate"],
  entry_ai_retry_fill: ["重试回填", "重試回填", "Retry applying results"],
  entry_ai_fill_failed: [
    "无法回填候选，请重试。",
    "無法回填候選，請重試。",
    "Could not use the candidates. Try again."
  ],
  entry_ai_unavailable: [
    "词条生成服务暂不可用",
    "詞條生成服務暫不可用",
    "Entry generation is currently unavailable"
  ],
  entry_ai_forms: ["词形与发音", "詞形與發音", "Forms and pronunciation"],
  entry_ai_meanings: ["词义目录", "詞義目錄", "Meaning index"],
  entry_ai_groups: ["语义区间", "語義區間", "Meaning groups"],
  entry_ai_grammar: ["语法结构", "語法結構", "Grammar patterns"],
  entry_ai_definitions: ["释义与解释", "釋義與解釋", "Definitions"],
  entry_ai_equivalents: ["常见译词", "常見譯詞", "Equivalents"],
  entry_ai_relations: ["拓展词", "拓展詞", "Related words"],
  entry_ai_dialect: ["方言用法", "方言用法", "Regional usage"],
  entry_ai_examples: ["例句", "例句", "Examples"],
  entry_ai_translations: ["例句译文", "例句譯文", "Example translations"],
  ...lexiconEditorPanelMessages,
  ...publishingWorkspaceMessages,
  ...batchPublicationMessages,
  ...creationResidualMessages,
  surface_source_form: [
    "词形 · {{spelling}} · {{type}} · {{dialect}}",
    "詞形 · {{spelling}} · {{type}} · {{dialect}}",
    "Form · {{spelling}} · {{type}} · {{dialect}}"
  ],
  reference_edit_hint: [
    "存在 {{count}} 处关联，可以修改并保存草稿；发布前请检查并处理受影响的关联内容",
    "有 {{count}} 處關聯，可以修改並儲存草稿；發布前請檢查並處理受影響的關聯內容",
    "There are {{count}} links. You can edit and save the draft; check and resolve affected links before publishing."
  ],
  client_response_invalid: [
    "无法读取服务响应，请刷新并核对操作结果后再重试",
    "無法讀取服務回應，請重新整理並核對操作結果後再重試",
    "Could not read the service response. Refresh and check the result before trying again."
  ],
  assistant_client_interrupted: [
    "助手回答中断，请重试",
    "助手回答中斷，請重試",
    "The assistant answer was interrupted. Try again."
  ],
  ...localLexiconErrorMessages,
  assistant_client_contract: [
    "助手响应不符合接口契约，请更新服务后重试",
    "助手回應不符合介面契約，請更新服務後重試",
    "The assistant response does not match the API contract. Update the service and try again."
  ],
  assistant_client_candidates_mismatch: [
    "候选与当前词条或版本不匹配，请重新生成",
    "候選與目前詞條或版本不符，請重新產生",
    "The candidates do not match this entry or version. Generate them again."
  ],
  assistant_client_stream_format: [
    "助手流式响应格式异常",
    "助手串流回應格式異常",
    "The assistant stream format is invalid."
  ],
  assistant_client_ended: [
    "助手连接提前结束，请重试",
    "助手連線提前結束，請重試",
    "The assistant connection ended early. Try again."
  ],
  assistant_client_too_long: [
    "助手响应过长",
    "助手回應過長",
    "The assistant response is too long."
  ],
  assistant_client_mismatch: [
    "助手响应与当前问题不匹配",
    "助手回應與目前問題不符",
    "The assistant response does not match the current question."
  ],
  assistant_client_format: [
    "助手响应格式异常",
    "助手回應格式異常",
    "The assistant response format is invalid."
  ],
  assistant_client_ask_mismatch: [
    "助手响应与当前问题不匹配，请重新提问",
    "助手回應與目前問題不符，請重新提問",
    "The assistant response does not match this question. Ask again."
  ],

  phrase_spelling_first: [
    "请先在词形步填写短语拼写",
    "請先在詞形步填寫短語拼寫",
    "Enter the phrase spelling in the forms step first"
  ],
  phrase_components_unsupported: [
    "当前后端尚不支持释义级成分用词，暂只读；升级后端后即可编辑。",
    "目前後端尚不支援釋義級成分用詞，暫時唯讀；升級後端後即可編輯。",
    "This backend does not support definition-level phrase components. Update it to edit them."
  ],
  phrase_discovery_unsupported: [
    "当前后端未开启词义查询能力，成分用词暂不可编辑；已有关联仍会随词义一起保存。",
    "目前後端未開啟詞義查詢，暫時無法編輯成分用詞；現有關聯仍會隨詞義儲存。",
    "Meaning lookup is unavailable, so phrase components cannot be edited. Existing links are still saved with the meanings."
  ],
  phrase_words: ["短语单词选择区", "短語單字選擇區", "Phrase word selection"],
  phrase_link_word: [
    "关联第 {{index}} 个词 {{token}}",
    "關聯第 {{index}} 個詞 {{token}}",
    "Link word {{index}}: {{token}}"
  ],
  add_pos_group: [
    "新增{{pos}}变化组",
    "新增{{pos}}變化組",
    "Add {{pos}} form group"
  ],
  add_form_group: ["增加一组词性变化", "新增一組詞性變化", "Add form group"],
  actions: ["操作", "操作", "Actions"],
  form_question_settings: [
    "词形出题设置",
    "詞形出題設定",
    "Question settings by form"
  ],
  question_eligible: ["参与出题", "參與出題", "Use in questions"],
  question_excluded: ["不参与出题", "不參與出題", "Excluded from questions"],
  question_eligible_for: [
    "{{form}}参与出题",
    "{{form}}參與出題",
    "Use {{form}} in questions"
  ],
  form_name: ["词形名称", "詞形名稱", "Form name"],
  voice: ["音色", "音色", "Voice"],
  voice_source: ["配音", "配音", "Speech"],
  rate: ["语速", "語速", "Rate"],
  volume: ["音量", "音量", "Volume"],
  dialect_uk: ["英式", "英式", "British"],
  dialect_us: ["美式", "美式", "American"],
  audio_missing: [
    "尚未保存正式音频，请返回编辑补齐",
    "尚未儲存正式音訊，請返回編輯補齊",
    "Final audio has not been saved. Return to the editor to add it."
  ],
  synthesis_source_required: [
    "请先填写当前口音的 Azure IPA/UPS 或选择拼写来源",
    "請先填寫目前口音的 Azure IPA/UPS 或選擇拼寫來源",
    "Enter Azure IPA/UPS for this accent or select a spelling source first"
  ],
  edit_content: ["编辑词形内容", "編輯詞形內容", "Edit form content"],
  adjust_form_type: ["调整词形类型", "調整詞形類型", "Change form type"],
  spelling_speech_settings: [
    "{{side}}词形拼写配音设置",
    "{{side}}詞形拼寫配音設定",
    "{{side}} spelling speech settings"
  ],
  spelling_settings_target_changed: [
    "拼写内容已变化，请关闭设置后重新打开。",
    "拼寫內容已變更，請關閉設定後重新開啟。",
    "The spelling has changed. Close and reopen these settings."
  ],
  spelling_settings_shared_readings: [
    "此拼写的配音设置由 {{count}} 个读法共用。",
    "此拼寫的配音設定由 {{count}} 個讀法共用。",
    "Speech settings for this spelling are shared by {{count}} readings."
  ],
  shared_label_count: [
    "共用于 {{count}} 个标签",
    "共用於 {{count}} 個標籤",
    "Shared by {{count}} labels"
  ],
  pending_fields: ["有待填写项", "有待填寫項目", "Incomplete fields"],
  common_spelling: ["英美通用拼写", "英美通用拼寫", "Common spelling"],
  british_spelling: ["英式拼写", "英式拼寫", "British spelling"],
  american_spelling: ["美式拼写", "美式拼寫", "American spelling"],
  blank_label: [
    "{{label}}未填写",
    "{{label}}尚未填寫",
    "{{label}} not entered"
  ],
  reading_index: [
    "读法 {{index}}{{details}}",
    "讀法 {{index}}{{details}}",
    "Reading {{index}} {{details}}"
  ],
  edit_content_label: [
    "编辑{{label}}内容",
    "編輯{{label}}內容",
    "Edit {{label}} content"
  ],
  adjust_type_label: [
    "调整{{label}}词形类型",
    "調整{{label}}詞形類型",
    "Change {{label}} form type"
  ],
  references_unavailable_title: [
    "暂时无法查看关联信息",
    "暫時無法檢視關聯資訊",
    "Link information is unavailable"
  ],
  references_retry_help: [
    "请刷新页面后重试。你可以继续编辑和保存草稿，发布时系统会再次检查关联内容是否正确。",
    "請重新整理頁面後重試。你可以繼續編輯和儲存草稿，發布時系統會再次檢查關聯內容是否正確。",
    "Refresh the page and try again. You can continue editing and saving drafts; links will be checked again when publishing."
  ],
  stale_references_help: [
    "以下内容关联的词形或词义已发生变化，请打开对应内容，重新选择或解除关联。你可以继续保存草稿，已发布的内容不受影响；处理完这些关联后才能发布。",
    "以下內容關聯的詞形或詞義已變更，請開啟對應內容，重新選擇或解除關聯。你仍可儲存草稿，已發布內容不受影響；處理完關聯後才能發布。",
    "Linked forms or meanings have changed. Open the affected content to select or remove its links. You can still save drafts, and published content is unaffected. Resolve these links before publishing."
  ],
  stale_in_draft: ["草稿内不成立", "在草稿內無效", "Invalid in draft"],
  affected_references_help: [
    "可以先保存草稿，再打开以下关联内容，重新选择或解除关联；处理完成后才能发布。",
    "可先儲存草稿，再開啟以下關聯內容，重新選擇或解除關聯；處理完畢後才能發布。",
    "Save the draft if needed, then open the linked content to update or remove its links before publishing."
  ],
  will_invalidate: ["将失效", "將失效", "Will become invalid"],
  spelling_conflict_title: [
    "修改后的拼写与关联内容不一致，处理后才能发布",
    "修改後的拼寫與關聯內容不符，處理後才能發布",
    "The new spelling does not match linked content. Resolve this before publishing."
  ],
  spelling_conflict_help: [
    "可以先保存草稿，再打开以下关联内容，调整文字或重新选择关联词形。处理完成后才能发布，已发布的内容不受草稿修改影响。",
    "可先儲存草稿，再開啟以下關聯內容，調整文字或重新選擇關聯詞形。處理完畢後才能發布，已發布內容不受草稿修改影響。",
    "Save the draft if needed, then update the linked text or select a different linked form. Resolve the links before publishing. Published content is unaffected by draft edits."
  ],
  unsaved_draft_status: [
    "词条草稿有未保存修改",
    "詞條草稿有未儲存的修改",
    "This entry draft has unsaved changes"
  ],
  next_meanings: [
    "进入词义与例句",
    "進入詞義與例句",
    "Continue to meanings and examples"
  ],
  association_only_help: [
    "仅可编辑单词与短语关联，文本、音频及其他内容只读",
    "只能編輯單字與片語的關聯，文字、音訊及其他內容為唯讀",
    "Only word and phrase links can be edited. Text, audio and other content are read-only."
  ],
  save_forms_first: [
    "请先保存词形变更",
    "請先儲存詞形變更",
    "Save form changes first"
  ],
  homograph_check_required: [
    "本次词形改动触发了同形匹配核对，请回到「词形与发音」保存一次，再回来完成词义。",
    "本次詞形變更需要核對同形比對，請回到「詞形與發音」儲存後，再回來完成詞義。",
    "These form changes require a homograph check. Save them in Forms and pronunciation, then return to complete the meanings."
  ],
  understood: ["知道了", "知道了", "Understood"],
  go_forms: ["去词形与发音", "前往詞形與發音", "Go to forms and pronunciation"],
  confirm_impact_title: [
    "保存前请确认词形影响",
    "儲存前請確認詞形影響",
    "Confirm form impact before saving"
  ],
  confirm_impact_complete: [
    "确认影响并完成",
    "確認影響並完成",
    "Confirm impact and complete"
  ],
  association_permission: [
    "当前仅有单词与短语关联权限",
    "目前只有單字與片語關聯權限",
    "You currently only have permission to edit word and phrase links"
  ],
  unsaved_before_preview: [
    "请先保存未保存的草稿",
    "請先儲存尚未儲存的草稿",
    "Save the draft first"
  ],
  preview_saved_only: [
    "当前预览只显示最近一次已保存内容。请先返回对应步骤保存草稿，再重新检查发布条件。",
    "目前預覽只顯示最近一次儲存的內容。請先返回對應步驟儲存草稿，再重新檢查發布條件。",
    "The preview only shows the latest saved content. Return to the relevant step, save the draft, then check publication requirements again."
  ],
  next_associations: [
    "进入词义与例句关联",
    "進入詞義與例句關聯",
    "Continue to meaning and example links"
  ],
  loading_entry: ["正在加载词条", "正在載入詞條", "Loading entry"],
  retry: ["重试", "重試", "Try again"],
  forms_unavailable: [
    "词形编辑暂不可用",
    "詞形編輯暫時無法使用",
    "Form editing is unavailable"
  ],
  shared_forms_required: [
    "当前服务尚未提供共享词形内容，请在服务更新后刷新页面。现有内容仍可查看。",
    "目前服務尚未提供共用詞形內容，請在服務更新後重新整理頁面。仍可檢視現有內容。",
    "This service does not provide shared form content yet. Refresh after it is updated. Existing content can still be viewed."
  ],
  reference_source_missing: [
    "未找到关联来源内容",
    "找不到關聯來源內容",
    "Linked source content not found"
  ],
  reference_source_missing_help: [
    "来源内容可能已被删除或修改，但关联不一定已解除。请检查来源词条的草稿和已发布内容，重新选择或解除关联后，返回本词条刷新页面。",
    "來源內容可能已刪除或修改，但關聯不一定已解除。請檢查來源詞條的草稿及已發布內容，重新選擇或解除關聯後，返回本詞條重新整理頁面。",
    "The source may have been deleted or changed without removing the link. Check its draft and published content, update or remove the link, then return and refresh this entry."
  ],
  restore_shared_forms_required: [
    "当前服务尚未支持共享词形，暂不能恢复历史内容",
    "目前服務尚未支援共用詞形，暫時無法恢復歷史內容",
    "This service does not support shared forms yet, so historical content cannot be restored"
  ],
  stale_references_count: [
    "存在 {{count}} 处关联失效，处理后才能发布",
    "有 {{count}} 處關聯失效，處理後才能發布",
    "Invalid links to resolve before publishing: {{count}}"
  ],
  affected_references_count: [
    "本次词形修改会影响 {{count}} 处关联，处理后才能发布",
    "本次詞形修改會影響 {{count}} 處關聯，處理後才能發布",
    "Links affected by these form changes must be resolved before publishing: {{count}}"
  ],
  draft_revision: [
    "草稿已保存 · 第 {{revision}} 版",
    "草稿已儲存 · 第 {{revision}} 版",
    "Draft saved · revision {{revision}}"
  ],
  confirm_impact_count: [
    "本次词形修改会影响 {{count}} 项关联内容。",
    "本次詞形修改會影響 {{count}} 項關聯內容。",
    "Linked content affected by these form changes: {{count}}."
  ],
  reading_normal: ["语流连读", "語流連讀", "Connected speech"],
  reading_citation: ["逐字正音", "逐字正音", "Citation form"],
  reading_strong: ["强读", "強讀", "Strong form"],
  reading_weak: ["弱读", "弱讀", "Weak form"],
  replacement_summary: [
    "{{pos}}第 {{group}} 组{{type}}{{index}}：{{spelling}}",
    "{{pos}}第 {{group}} 組{{type}}{{index}}：{{spelling}}",
    "{{pos}}, group {{group}}, {{type}}{{index}}: {{spelling}}"
  ],
  voice_unavailable_help: [
    "音标与实际发音仍可正常填写和保存；试听语音需要平台先配置对应方言的发音人。",
    "音標與實際發音仍可正常填寫和儲存；語音試聽需要平台先設定對應方言的發音人。",
    "You can still enter and save phonetic transcriptions and actual pronunciation. Audio previews require a configured speaker for the dialect."
  ],
  pos: ["词性", "詞性", "Part of speech"],
  no_pos: ["暂无词性", "尚無詞性", "No parts of speech yet"],
  draft_no_pos: [
    "草稿可暂时不添加词性",
    "草稿可暫時不新增詞性",
    "A draft can temporarily have no part of speech"
  ],
  add_pos_help: [
    "请从上方“添加词性”入口添加。",
    "請從上方「新增詞性」入口新增。",
    "Use the add-part-of-speech control above."
  ],
  two_pos_required: [
    "至少需要两个基本词性",
    "至少需要兩個基本詞性",
    "At least two parts of speech are needed"
  ],
  pos_issues: [
    "该词性未填项",
    "該詞性的未填項目",
    "Incomplete fields for this part of speech"
  ],
  remove_pos_impact: [
    "保存时会同时预览该词性下游词义、例句和关系的影响。",
    "儲存時會一併預覽對該詞性下游詞義、例句及關係的影響。",
    "Saving will preview the impact on downstream meanings, examples and relations."
  ],
  remove_pos_help: [
    "会移除该词性下的词形、词义、例句和关联词；保存草稿时会继续预览下游影响。",
    "將移除該詞性下的詞形、詞義、例句及關聯詞；儲存草稿時會繼續預覽下游影響。",
    "This removes the forms, meanings, examples and related entries for this part of speech. Saving the draft will preview downstream impact."
  ],
  delete: ["删除", "刪除", "Delete"],
  delete_confirm: ["确认删除", "確認刪除", "Confirm deletion"],
  cancel: ["取消", "取消", "Cancel"],
  forms_title: ["词形与发音", "詞形與發音", "Forms and pronunciation"],
  pronunciation_help_title: [
    "发音录入说明",
    "發音輸入說明",
    "Pronunciation entry guidance"
  ],
  pronunciation_help: [
    "字典音标用于展示与转换。合成时选择 Azure IPA 或 UPS，实际发音按“天生之®通用英语音标字母表”录入。",
    "字典音標用於顯示與轉換。合成時選擇 Azure IPA 或 UPS，實際發音依「天生之®通用英語音標字母表」輸入。",
    "Dictionary transcriptions are used for display and conversion. Select Azure IPA or UPS for synthesis, and enter actual pronunciation using the 天生之® General English Phonetic Alphabet."
  ],
  validation_help: [
    "已按最近一次校验结果标出对应字段；修改后重新完成本步或重新检查发布条件以更新状态。",
    "已依最近一次驗證結果標示對應欄位；修改後請重新完成本步驟或檢查發布條件以更新狀態。",
    "Fields are marked using the latest validation result. After editing, complete this step or check publication requirements again to update the status."
  ],
  forms_incomplete: [
    "词形与发音尚未完成",
    "詞形與發音尚未完成",
    "Forms and pronunciation are incomplete"
  ],
  catalog_unavailable: [
    "词性目录不可用，已停止新增结构",
    "詞性目錄無法使用，已停止新增結構",
    "The part-of-speech catalog is unavailable. New structure cannot be added."
  ],
  drag_item: ["拖动{{label}}", "拖曳{{label}}", "Drag {{label}}"],
  delete_item: ["删除{{label}}", "刪除{{label}}", "Delete {{label}}"],
  delete_pos_title: [
    "删除词性“{{label}}”？",
    "刪除詞性「{{label}}」？",
    "Delete the part of speech ‘{{label}}’?"
  ],
  two_meanings_required: [
    "至少需要两个词义",
    "至少需要兩個詞義",
    "At least two meanings are needed"
  ],
  meaning: ["词义", "詞義", "Meaning"],
  collapse: ["收起", "收起", "Collapse"],
  expand: ["展开", "展開", "Expand"],
  close_content_settings: [
    "关闭词形内容设置",
    "關閉詞形內容設定",
    "Close form content settings"
  ],
  one_meaning_required: [
    "至少保留一条词义",
    "至少保留一個詞義",
    "Keep at least one meaning"
  ],
  delete_meaning_title: [
    "确定删除该词义吗？",
    "確定刪除該詞義嗎？",
    "Delete this meaning?"
  ],
  grammar_placeholder_common: [
    "例如 a centre / the centre",
    "例如 a centre / the centre",
    "e.g. a centre / the centre"
  ],
  grammar_placeholder_us: [
    "例如 a center / the center",
    "例如 a center / the center",
    "e.g. a center / the center"
  ],
  grammar: ["语法结构", "文法結構", "Grammar structures"],
  no_grammar: ["暂无语法结构", "尚無文法結構", "No grammar structures yet"],
  two_grammar_required: [
    "至少需要两条语法结构",
    "至少需要兩個文法結構",
    "At least two grammar structures are needed"
  ],
  one_grammar_required: [
    "至少保留一条语法结构",
    "至少保留一個文法結構",
    "Keep at least one grammar structure"
  ],
  delete_grammar_title: [
    "删除语法结构？",
    "刪除文法結構？",
    "Delete this grammar structure?"
  ],
  delete_grammar_help: [
    "删除后，词形关联会被清除，相关释义不再引用此结构。",
    "刪除後，詞形關聯將被清除，相關釋義也不再引用此結構。",
    "Deleting clears form links and removes this structure from the related definitions."
  ],
  add_grammar: ["添加语法结构", "新增文法結構", "Add grammar structure"],
  meaning_groups: ["语义区间", "語義區間", "Meaning groups"],
  chinese: ["中文", "中文", "Chinese"],
  english: ["英文", "英文", "English"],
  two_groups_required: [
    "至少需要两个语义区间",
    "至少需要兩個語義區間",
    "At least two meaning groups are needed"
  ],
  group_placeholder_zh: [
    "例如 几何与物理空间核心",
    "例如 幾何與物理空間核心",
    "e.g. the core concept of geometric and physical space"
  ],
  group_placeholder_en: [
    "例如 Core geometric and physical space",
    "例如 Core geometric and physical space",
    "e.g. Core geometric and physical space"
  ],
  add_meaning_group: ["添加语义区间", "新增語義區間", "Add meaning group"],
  definition_mode: ["分析释义", "分析釋義", "Definition"],
  sentence_mode: ["整句释义", "整句釋義", "Full-sentence definition"],
  switch_chinese: [
    "切换为中文释义",
    "切換為中文釋義",
    "Switch to a Chinese definition"
  ],
  switch_chinese_help: [
    "切换后将移除这条释义的英文关联和发音设置。",
    "切換後將移除此釋義的英文關聯和發音設定。",
    "Switching removes the English links and pronunciation settings for this definition."
  ],
  switch: ["切换", "切換", "Switch"],
  meanings_title: ["词义与例句", "詞義與例句", "Meanings and examples"],
  meanings_help: [
    "每个词义都需填写本语言释义，每条例句都需关联单词。",
    "每個詞義都須填寫本語言釋義，每個例句都須關聯單字。",
    "Every meaning needs a definition in its own language, and every example must link to words."
  ],
  meanings_incomplete: [
    "词义与例句尚未完成",
    "詞義與例句尚未完成",
    "Meanings and examples are incomplete"
  ],
  add_pos_empty: [
    "当前还没有词性，请从上方“添加词性”入口添加。",
    "目前還沒有詞性，請從上方「新增詞性」入口新增。",
    "No parts of speech yet. Use the add-part-of-speech control above."
  ],
  meaning_level: ["词义等级", "詞義等級", "Meaning level"],
  no_meaning_group: ["不归入语义区间", "不歸入語義區間", "No meaning group"],
  select_group: ["请选择语义区间", "請選擇語義區間", "Select a meaning group"],
  sub_pos: ["细分词性", "細分詞性", "Subcategory"],
  no_sub_pos: ["不指定子词性", "不指定子詞性", "No subcategory"],
  sub_pos_unconfigured: [
    "未配置子词性",
    "尚未設定子詞性",
    "No subcategories configured"
  ],
  select_sub_pos: ["请选择细分词性", "請選擇細分詞性", "Select a subcategory"],
  frequency: ["词频", "詞頻", "Frequency"],
  context_dependent: ["是否依赖语境", "是否依賴語境", "Context-dependent"],
  dedicated_meaning_help: [
    "请在第 2 步「词形与发音」调整专用词义设置。",
    "請在第 2 步「詞形與發音」調整專用詞義設定。",
    "Adjust dedicated-meaning settings in step 2, Forms and pronunciation."
  ],
  bind: ["绑定", "綁定", "Bind"],
  definitions: ["多维释义", "多維釋義", "Definitions"],
  definition_sentence: ["释义语句", "釋義語句", "Definition sentence"],
  two_definitions_required: [
    "至少需要两条释义",
    "至少需要兩個釋義",
    "At least two definitions are needed"
  ],
  chinese_sentence_placeholder: [
    "请输入中文释义句",
    "請輸入中文釋義句",
    "Enter a Chinese definition sentence"
  ],
  chinese_definition_placeholder: [
    "请输入中文释义",
    "請輸入中文釋義",
    "Enter a Chinese definition"
  ],
  content: ["内容", "內容", "Content"],
  english_sentence_placeholder: [
    "请输入英文释义句",
    "請輸入英文釋義句",
    "Enter an English definition sentence"
  ],
  english_definition_placeholder: [
    "请输入英文释义",
    "請輸入英文釋義",
    "Enter an English definition"
  ],
  grammar_missing: [
    "未找到的语法结构",
    "找不到的文法結構",
    "Grammar structure not found"
  ],
  apply_following: [
    "填到本条及后面每条释义",
    "填入本條及後續每個釋義",
    "Apply to this and following definitions"
  ],
  grammar_first: [
    "请先在上方填写语法结构",
    "請先在上方填寫文法結構",
    "Enter a grammar structure above first"
  ],
  select_grammar: [
    "请选择语法结构",
    "請選擇文法結構",
    "Select a grammar structure"
  ],
  add_definition: ["添加释义", "新增釋義", "Add definition"],
  component_words: ["成分用词", "成分用詞", "Component words"],
  related_words: ["拓展词", "拓展詞", "Related entries"],
  add_meaning: ["添加词义", "新增詞義", "Add meaning"],
  previous: ["上一步", "上一步", "Previous step"],
  save_draft: ["保存草稿", "儲存草稿", "Save draft"],
  complete_preview: [
    "完成并进入预览",
    "完成並進入預覽",
    "Complete and preview"
  ],
  drag_meaning: [
    "拖动词义 {{index}}",
    "拖曳詞義 {{index}}",
    "Drag meaning {{index}}"
  ],
  delete_meaning: [
    "删除词义 {{index}}",
    "刪除詞義 {{index}}",
    "Delete meaning {{index}}"
  ],
  drag_grammar: [
    "拖动语法结构 {{index}}",
    "拖曳文法結構 {{index}}",
    "Drag grammar structure {{index}}"
  ],
  grammar_index: [
    "第 {{index}} 条语法结构",
    "第 {{index}} 條文法結構",
    "Grammar structure {{index}}"
  ],
  grammar_content: [
    "语法结构 {{index}} {{dialect}}内容",
    "文法結構 {{index}} {{dialect}}內容",
    "Grammar structure {{index}}: {{dialect}} content"
  ],
  delete_grammar: [
    "删除语法结构 {{index}}",
    "刪除文法結構 {{index}}",
    "Delete grammar structure {{index}}"
  ],
  drag_group: [
    "拖动语义区间 {{index}}",
    "拖曳語義區間 {{index}}",
    "Drag meaning group {{index}}"
  ],
  group_index: [
    "第 {{index}} 个语义区间",
    "第 {{index}} 個語義區間",
    "Meaning group {{index}}"
  ],
  group_chinese: [
    "语义区间 {{index}} 中文",
    "語義區間 {{index}} 中文",
    "Meaning group {{index}} Chinese"
  ],
  group_english: [
    "语义区间 {{index}} 英文",
    "語義區間 {{index}} 英文",
    "Meaning group {{index}} English"
  ],
  group_subtitle_chinese: [
    "语义区间 {{index}} 中文副标题",
    "語義區間 {{index}} 中文副標題",
    "Meaning group {{index}} Chinese subtitle"
  ],
  group_subtitle_english: [
    "语义区间 {{index}} 英文副标题",
    "語義區間 {{index}} 英文副標題",
    "Meaning group {{index}} English subtitle"
  ],
  group_short_index: ["区间 {{index}}", "區間 {{index}}", "Group {{index}}"],
  group_name_label: ["名称", "名稱", "Name"],
  group_subtitle_label: ["副标题", "副標題", "Subtitle"],
  add_group_subtitle: ["添加副标题", "新增副標題", "Add subtitle"],
  group_subtitle_placeholder: [
    "副标题（选填）",
    "副標題（選填）",
    "Subtitle (optional)"
  ],
  delete_group: [
    "删除语义区间 {{index}}",
    "刪除語義區間 {{index}}",
    "Delete meaning group {{index}}"
  ],
  pos_index: ["词性 {{index}}", "詞性 {{index}}", "Part of speech {{index}}"],
  legacy_meaning_level_label: [
    "释义 {{index}} 等级",
    "釋義 {{index}} 等級",
    "Meaning {{index}} level"
  ],
  meaning_level_label: [
    "词义 {{index}} 等级",
    "詞義 {{index}} 等級",
    "Meaning {{index}} level"
  ],
  legacy_meaning_group_label: [
    "释义 {{index}} 所属语义区间",
    "釋義 {{index}} 所屬語義區間",
    "Group for meaning {{index}}"
  ],
  meaning_group_label: [
    "词义 {{index}} 所属语义区间",
    "詞義 {{index}} 所屬語義區間",
    "Group for meaning {{index}}"
  ],
  legacy_meaning_sub_pos_label: [
    "释义 {{index}} 子词性",
    "釋義 {{index}} 子詞性",
    "Meaning {{index}} subcategory"
  ],
  meaning_sub_pos_label: [
    "词义 {{index}} 子词性",
    "詞義 {{index}} 子詞性",
    "Meaning {{index}} subcategory"
  ],
  legacy_meaning_frequency_label: [
    "释义 {{index}} 频率",
    "釋義 {{index}} 頻率",
    "Meaning {{index}} frequency"
  ],
  meaning_frequency_label: [
    "词义 {{index}} 频率",
    "詞義 {{index}} 頻率",
    "Meaning {{index}} frequency"
  ],
  legacy_meaning_context_label: [
    "释义 {{index}} 是否依赖语境",
    "釋義 {{index}} 是否依賴語境",
    "Meaning {{index}} context dependence"
  ],
  meaning_context_label: [
    "词义 {{index}} 是否依赖语境",
    "詞義 {{index}} 是否依賴語境",
    "Meaning {{index}} context dependence"
  ],
  drag_definition: [
    "拖动定义 {{index}}",
    "拖曳定義 {{index}}",
    "Drag definition {{index}}"
  ],
  definition_level_label: [
    "定义 {{index}} 等级",
    "定義 {{index}} 等級",
    "Definition {{index}} level"
  ],
  definition_language_label: [
    "定义 {{index}} 语言",
    "定義 {{index}} 語言",
    "Definition {{index}} language"
  ],
  definition_mode_label: [
    "定义 {{index}} 释义方式",
    "定義 {{index}} 釋義方式",
    "Definition {{index}} mode"
  ],
  definition_content_label: [
    "定义 {{index}} 内容",
    "定義 {{index}} 內容",
    "Definition {{index}} content"
  ],
  definition_index: [
    "定义 {{index}}",
    "定義 {{index}}",
    "Definition {{index}}"
  ],
  definition_grammar_label: [
    "定义 {{index}} 语法结构",
    "定義 {{index}} 文法結構",
    "Definition {{index}} grammar structure"
  ],
  apply_grammar_following: [
    "把「{{label}}」套用到定义 {{index}} 及后面每条释义",
    "將「{{label}}」套用到定義 {{index}} 及後續每個釋義",
    "Apply ‘{{label}}’ to definition {{index}} and all following definitions"
  ],
  delete_definition: [
    "删除定义 {{index}}",
    "刪除定義 {{index}}",
    "Delete definition {{index}}"
  ],
  first_base_required: [
    "第 1 组词形变化至少保留一个原形",
    "第 1 組詞形變化至少保留一個原形",
    "The first form group must keep at least one base form"
  ],
  references_loading: [
    "正在加载关联信息，暂不能删除词形",
    "正在載入關聯資訊，暫時無法刪除詞形",
    "Links are loading. Forms cannot be deleted yet."
  ],
  references_unavailable: [
    "关联信息暂不可用，请刷新后再删除词形",
    "關聯資訊暫時無法使用，請重新整理後再刪除詞形",
    "Links are unavailable. Refresh before deleting forms."
  ],
  one_form_required: [
    "每个词性至少保留一个词形",
    "每個詞性至少保留一個詞形",
    "Each part of speech must keep at least one form"
  ],
  cancel_delete_form: [
    "取消删除词形并保留",
    "取消刪除並保留詞形",
    "Cancel deletion and keep the form"
  ],
  remove_shared_label: [
    "只移除这个标签，其他标签继续使用同一份拼写与发音。",
    "只移除此標籤，其他標籤仍使用同一份拼寫與發音。",
    "Only this label is removed. Other labels keep using the same spelling and pronunciation."
  ],
  remove_last_label: [
    "这是最后一个标签，词形内容会一并删除。",
    "這是最後一個標籤，詞形內容也將一併刪除。",
    "This is the last label. The form content will be deleted too."
  ],
  delete_form_audio: [
    "删除词形及相关发音",
    "刪除詞形與相關發音",
    "Delete the form and its pronunciation"
  ],
  delete_form: ["删除词形", "刪除詞形", "Delete form"],
  delete_form_title: [
    "确认删除此词形？",
    "確認刪除此詞形？",
    "Delete this form?"
  ],
  add_form: ["增加词形", "新增詞形", "Add form"],
  forms_assign_meanings: ["关联词义", "關聯詞義", "Link meanings"],
  dedicated_forms: ["设置专用词形", "設定專用詞形", "Set dedicated forms"],
  column_settings: ["列设置", "欄位設定", "Columns"],
  move_group_up: ["上移本组", "將本組上移", "Move group up"],
  move_group_down: ["下移本组", "將本組下移", "Move group down"],
  delete_draft_group: [
    "删除草稿词形组（发布前需处理受影响的关联）",
    "刪除草稿詞形組（發布前須處理受影響的關聯）",
    "Delete draft form group; affected links must be resolved before publication"
  ],
  keep_form: ["至少保留一个词形", "至少保留一個詞形", "Keep at least one form"],
  delete_form_group: ["删除本组", "刪除本組", "Delete group"],
  empty_form_group: [
    "草稿可暂时保留空变化组",
    "草稿可暫時保留空變化組",
    "A draft can temporarily keep an empty form group"
  ],
  missing_group_form: [
    "该变化组关联的词形已不存在，请刷新页面后重试。",
    "該變化組關聯的詞形已不存在，請重新整理頁面後重試。",
    "A form linked to this group no longer exists. Refresh the page and try again."
  ],
  form_links_delete: [
    "存在 {{count}} 处关联，解除所有关联才能删除词形",
    "有 {{count}} 處關聯，須解除所有關聯才能刪除詞形",
    "Remove all {{count}} links before deleting this form"
  ],
  form_links_change: [
    "存在 {{count}} 处关联，修改词形类型后，请检查关联内容是否正确",
    "有 {{count}} 處關聯，修改詞形類型後請檢查關聯內容是否正確",
    "This form has {{count}} links. After changing its type, check the linked content."
  ],
  form_type_label: [
    "变化组 {{group}} 词形 {{index}} 类型",
    "變化組 {{group}} 詞形 {{index}} 類型",
    "Group {{group}}, form {{index}} type"
  ],
  delete_group_form_label: [
    "删除变化组 {{group}} 的词形 {{index}}",
    "刪除變化組 {{group}} 的詞形 {{index}}",
    "Delete form {{index}} from group {{group}}"
  ],
  form_group_heading: [
    "第 {{group}} 组 词形变化",
    "第 {{group}} 組 詞形變化",
    "Form group {{group}}"
  ],
  empty_form_group_count: ["0 个词形", "0 個詞形", "0 forms"],
  add_group_form_label: [
    "为第 {{group}} 组增加词形",
    "為第 {{group}} 組新增詞形",
    "Add a form to group {{group}}"
  ],
  dedicated_group_label: [
    "第 {{group}} 组专用词义",
    "第 {{group}} 組專用詞義",
    "Dedicated meanings for group {{group}}"
  ],
  dedicated_count: [
    "专用词义 · {{count}}",
    "專用詞義 · {{count}}",
    "Dedicated meanings · {{count}}"
  ],
  toggle_form_group: [
    "{{action}}第 {{group}} 组词形变化",
    "{{action}}第 {{group}} 組詞形變化",
    "{{action}} form group {{group}}"
  ],
  manage_form_group: [
    "管理第 {{group}} 组词形变化",
    "管理第 {{group}} 組詞形變化",
    "Manage form group {{group}}"
  ],
  spelling_mismatch: [
    "与关联内容中的文字“{{spelling}}”不一致，请改回相同拼写，或先解除关联",
    "與關聯內容中的文字「{{spelling}}」不一致，請改回相同拼寫，或先解除關聯",
    "The linked text uses ‘{{spelling}}’. Restore that spelling or remove the link first."
  ],
  shared_form_count: [
    "已在 {{count}} 个变化组中使用",
    "已在 {{count}} 個變化組中使用",
    "Used in {{count}} form groups"
  ],
  regular_question: [
    "是否规则变化？",
    "是否為規則變化？",
    "Regular inflection?"
  ],
  yes: ["是", "是", "Yes"],
  no: ["否", "否", "No"],
  spelling_unmergeable: [
    "词形拼写无法统一，请修复后保存",
    "詞形拼寫無法統一，請修正後儲存",
    "Form spellings cannot be unified. Fix them before saving."
  ],
  one_spelling_per_side: [
    "每侧至少保留一条拼写",
    "每側至少保留一個拼寫",
    "Keep at least one spelling on each side"
  ],
  spelling: ["词形拼写", "詞形拼寫", "Form spelling"],
  drag_help: [
    "拖动排序，也可使用上下方向键",
    "拖曳排序，也可使用上下方向鍵",
    "Drag to reorder, or use the up and down arrow keys"
  ],
  one_spelling: ["仅一条拼写", "只有一個拼寫", "Only one spelling"],
  add_spelling_after: [
    "在此条后新增拼写",
    "在此項之後新增拼寫",
    "Add a spelling after this one"
  ],
  multiple_spellings_unavailable: [
    "当前服务暂不支持多条拼写，请更新后重试",
    "目前服務暫不支援多個拼寫，請更新後重試",
    "This service does not support multiple spellings yet. Update it and try again."
  ],
  delete_spelling_audio: [
    "删除拼写及其发音",
    "刪除拼寫與其發音",
    "Delete spelling and pronunciation"
  ],
  form: ["词形", "詞形", "Form"],
  form_type: ["词形类型", "詞形類型", "Form type"],
  british_short: ["BrE 英式", "BrE 英式", "BrE British"],
  american_short: ["AmE 美式", "AmE 美式", "AmE American"],
  common: ["英美通用", "英美通用", "British and American"],
  british: ["英式英语", "英式英語", "British English"],
  american: ["美式英语", "美式英語", "American English"],
  british_form: ["英式英语词形", "英式英語詞形", "British English form"],
  american_form: ["美式英语词形", "美式英語詞形", "American English form"],
  regular_label: [
    "{{label}}是否规则变化",
    "{{label}}是否為規則變化",
    "{{label}} regular inflection"
  ],
  spelling_label: ["{{label}}拼写", "{{label}}拼寫", "{{label}} spelling"],
  dialect_spelling_label: [
    "{{label}}{{dialect}}拼写",
    "{{label}}{{dialect}}拼寫",
    "{{label}} {{dialect}} spelling"
  ],
  spelling_index_label: [
    "{{label}}第 {{index}} 条拼写",
    "{{label}}第 {{index}} 個拼寫",
    "{{label}} spelling {{index}}"
  ],
  spelling_index: [
    "{{label}}第 {{index}} 条",
    "{{label}}第 {{index}} 項",
    "{{label}} {{index}}"
  ],
  move_item: ["移动{{label}}", "移動{{label}}", "Move {{label}}"],
  insert_spelling: [
    "在{{label}}后新增拼写",
    "在{{label}}後新增拼寫",
    "Add a spelling after {{label}}"
  ],
  type_label: ["{{label}}类型", "{{label}}類型", "{{label}} type"],
  common_spelling_label: [
    "{{label}}英美通用拼写",
    "{{label}}英美通用拼寫",
    "{{label}} common spelling"
  ],
  toggle_section: ["切换{{label}}", "切換{{label}}", "Toggle {{label}}"],
  toggle_label: [
    "{{action}}{{label}}",
    "{{action}}{{label}}",
    "{{action}} {{label}}"
  ],
  choose_reading: ["请选择读法", "請選擇讀法", "Select a reading"],
  dictionary_phonetic_required: [
    "请填写字典音标",
    "請填寫字典音標",
    "Enter a dictionary transcription"
  ],
  actual_pronunciation_required: [
    "请填写实际发音",
    "請填寫實際發音",
    "Enter the actual pronunciation"
  ],
  one_pronunciation: ["仅一条发音", "只有一個發音", "Only one pronunciation"],
  reading: ["读法", "讀法", "Reading"],
  style: ["风格", "風格", "Style"],
  dictionary_phonetic: ["字典音标", "字典音標", "Dictionary transcription"],
  actual_pronunciation: ["实际发音", "實際發音", "Actual pronunciation"],
  no_pronunciation: ["暂无发音", "尚無發音", "No pronunciations yet"],
  add_pronunciation: ["新增发音", "新增發音", "Add pronunciation"],
  drag_pronunciation: [
    "拖动第 {{index}} 条发音",
    "拖曳第 {{index}} 個發音",
    "Drag pronunciation {{index}}"
  ],
  insert_pronunciation: [
    "在第 {{index}} 条后新增发音",
    "在第 {{index}} 項之後新增發音",
    "Add a pronunciation after {{index}}"
  ],
  delete_pronunciation: [
    "删除第 {{index}} 条发音",
    "刪除第 {{index}} 個發音",
    "Delete pronunciation {{index}}"
  ],
  reading_label: [
    "第 {{index}} 条发音的读法",
    "第 {{index}} 個發音的讀法",
    "Pronunciation {{index}} reading"
  ],
  dictionary_phonetic_label: [
    "第 {{index}} 条发音的字典音标",
    "第 {{index}} 個發音的字典音標",
    "Pronunciation {{index}} dictionary transcription"
  ],
  ipa_input_placeholder: [
    "输入实际发音",
    "輸入實際發音",
    "Enter the actual pronunciation"
  ],
  ipa_tab_error: [
    "第 {{index}} 个字符是制表符，请删除后再应用。",
    "第 {{index}} 個字元是定位字元，請刪除後再套用。",
    "Remove the tab at position {{index}} before continuing."
  ],
  ipa_control_error: [
    "第 {{index}} 个字符是控制字符，请删除后再应用。",
    "第 {{index}} 個字元是控制字元，請刪除後再套用。",
    "Remove the control character at position {{index}} before continuing."
  ],
  ipa_not_applied: ["尚未应用", "尚未套用", "Not applied"],
  ipa_ordinal: [
    "第 {{index}} 条发音",
    "第 {{index}} 個發音",
    "Pronunciation {{index}}"
  ],
  actual_pronunciation_label: [
    "第 {{index}} 条发音的实际发音",
    "第 {{index}} 個發音的實際發音",
    "Pronunciation {{index}} actual pronunciation"
  ],
  add_pos: ["添加基本词性", "新增基本詞性", "Add part of speech"],
  first_pos_title: [
    "添加第一个词性",
    "新增第一個詞性",
    "Add the first part of speech"
  ],
  first_pos_forms: [
    "选择词性后，即可编辑对应的词形和发音。",
    "選擇詞性後，即可編輯對應的詞形和發音。",
    "Choose a part of speech to edit its forms and pronunciation."
  ],
  first_pos_meanings: [
    "选择词性后，即可编辑对应的词义和例句。",
    "選擇詞性後，即可編輯對應的詞義和例句。",
    "Choose a part of speech to edit its meanings and examples."
  ],
  add_pos_button: ["添加词性", "新增詞性", "Add part of speech"],
  replace_unavailable: [
    "当前服务暂不支持替换词形内容，请更新后重试",
    "目前服務暫不支援替換詞形內容，請更新後重試",
    "This service does not support replacing form content yet. Update it and try again."
  ],
  confirm_before_assign: [
    "请先确认当前内容并保存草稿，再指派其他词形",
    "請先確認目前內容並儲存草稿，再指派其他詞形",
    "Confirm the current content and save the draft before assigning other forms"
  ],
  blank: ["未填写", "尚未填寫", "Not entered"],
  content_incomplete: ["内容尚未完成", "內容尚未完成", "Content is incomplete"],
  save_reduced_spellings: [
    "请先确认并保存删减后的拼写，再合并英美内容。",
    "請先確認並儲存刪減後的拼寫，再合併英美內容。",
    "Confirm and save the reduced spellings before merging British and American content."
  ],
  reduce_to_one_spelling: [
    "请先将英式和美式各整理为一条拼写，再合并。",
    "請先將英式與美式各整理為一個拼寫，再合併。",
    "Keep one British and one American spelling before merging."
  ],
  unify_content_first: [
    "英美内容或配置不同，请先统一要保留的拼写、发音及设置，再合并。",
    "英美內容或設定不同，請先統一要保留的拼寫、發音與設定，再合併。",
    "British and American content or settings differ. Unify the spelling, pronunciation and settings before merging."
  ],
  labels_unmergeable: [
    "标签配置不能合并",
    "標籤設定無法合併",
    "Label settings cannot be merged"
  ],
  load_links_before_remove: [
    "请先加载关联信息，再移除标签",
    "請先載入關聯資訊，再移除標籤",
    "Load link information before removing a label"
  ],
  unlink_before_remove: [
    "请先解除这个标签的关联，再移除标签",
    "請先解除此標籤的關聯，再移除標籤",
    "Remove this label's links before removing the label"
  ],
  delete_content_title: [
    "删除这份词形内容？",
    "刪除此詞形內容？",
    "Delete this form content?"
  ],
  remove_label_title: ["移除这个标签？", "移除此標籤？", "Remove this label?"],
  delete_last_content_help: [
    "这是最后一个标签。确认后标记删除；点击抽屉的确认按钮才应用到页面草稿，页面保存时会检查关联影响。",
    "這是最後一個標籤。確認後標記刪除；按下抽屜的確認按鈕才會套用至頁面草稿，儲存頁面時會檢查關聯影響。",
    "This is the last label. Confirming marks it for deletion; the drawer's confirm button applies it to the page draft. Saving the page checks link impact."
  ],
  remove_label_help: [
    "其余标签继续使用同一份内容。这个标签会保留为空模板，页面保存时会检查关联影响。",
    "其他標籤繼續使用同一份內容。此標籤會保留為空白範本，儲存頁面時會檢查關聯影響。",
    "Other labels keep using the same content. This label remains as an empty template, and saving the page checks link impact."
  ],
  delete_content: ["删除内容", "刪除內容", "Delete content"],
  remove_label: ["移除标签", "移除標籤", "Remove label"],
  assignment_failed: ["无法指派标签", "無法指派標籤", "Cannot assign label"],
  apply_to_draft: [
    "确认，应用到草稿",
    "確認，套用至草稿",
    "Confirm and apply to draft"
  ],
  distinguish_spelling: [
    "拼写有英美区别",
    "拼寫有英美區別",
    "Different British and American spellings"
  ],
  adopt_this_side: ["采用此侧", "採用此側", "Accept this side"],
  selected_for_merge: ["已选用", "已選用", "Selected"],
  adopt_british_side: [
    "采用英式内容",
    "採用英式內容",
    "Accept British content"
  ],
  adopt_american_side: [
    "采用美式内容",
    "採用美式內容",
    "Accept American content"
  ],
  cancel_unification: ["取消统一", "取消統一", "Cancel merge"],
  merge_grammar_content: [
    "统一英美内容",
    "統一英美內容",
    "Merge British and American content"
  ],
  merge_grammar: [
    "统一语法结构 {{index}} 的英美内容",
    "統一語法結構 {{index}} 的英美內容",
    "Merge British and American grammar structure {{index}}"
  ],
  cancel_grammar_merge: [
    "取消统一语法结构 {{index}}",
    "取消統一語法結構 {{index}}",
    "Cancel merging grammar structure {{index}}"
  ],
  merge_grammar_help: [
    "选择要保留的正文、配音及词形关联。确认前两侧内容保持不变。",
    "選擇要保留的正文、配音及詞形關聯。確認前兩側內容保持不變。",
    "Choose the text, voice settings and form links to keep. Both sides stay unchanged until confirmed."
  ],
  use_british_grammar: [
    "使用英式语法内容",
    "使用英式語法內容",
    "Use British grammar content"
  ],
  use_american_grammar: [
    "使用美式语法内容",
    "使用美式語法內容",
    "Use American grammar content"
  ],
  conversion_current_value: ["当前内容", "目前內容", "Current content"],
  conversion_proposed_value: ["转换结果", "轉換結果", "Conversion result"],
  choose_primary_spelling: [
    "选择主拼写",
    "選擇主拼寫",
    "Choose the primary spelling"
  ],
  use_british_spelling: [
    "使用英式拼写",
    "使用英式拼寫",
    "Use British spelling"
  ],
  use_american_spelling: [
    "使用美式拼写",
    "使用美式拼寫",
    "Use American spelling"
  ],
  primary_spelling_help: [
    "统一使用所选拼写及其拼写标记、试听设置，英美音标和发音分别保留。",
    "統一使用所選拼寫及其拼寫標記、試聽設定，英美音標和發音分別保留。",
    "Use the selected spelling, its annotations and playback settings for both regions. Keep British and American transcriptions and pronunciations separate."
  ],
  choose_common_pronunciation: [
    "选择统一发音",
    "選擇統一發音",
    "Choose the shared pronunciation"
  ],
  common_pronunciation_help: [
    "保留所选侧的全部读法、音标及配音设置，替换另一侧内容。拼写保持不变。",
    "保留所選側的全部讀法、音標及配音設定，取代另一側內容。拼寫保持不變。",
    "Keep all readings, transcriptions and voice settings from the selected side, replacing the other side. The spelling stays the same."
  ],
  use_british_pronunciation: [
    "使用英式发音",
    "使用英式發音",
    "Use British pronunciations"
  ],
  use_american_pronunciation: [
    "使用美式发音",
    "使用美式發音",
    "Use American pronunciations"
  ],
  form_pronunciation: ["词形发音", "詞形發音", "Form pronunciation"],
  distinguish_phonetic: [
    "音标有英美区别",
    "音標有英美區別",
    "Different British and American transcriptions"
  ],
  different_label_settings: [
    "各标签设置不同",
    "各標籤設定不同",
    "Label settings differ"
  ],
  irregular: ["词形不规则变化", "詞形是不規則變化", "Irregular form"],
  not_unified: ["未统一", "尚未統一", "Not unified"],
  form_labels: ["词形标签", "詞形標籤", "Form labels"],
  add_label: ["新增标签", "新增標籤", "Add label"],
  content_marked_deleted: [
    "这份内容已标记删除，确认后应用到页面草稿。",
    "此內容已標記刪除，確認後套用至頁面草稿。",
    "This content is marked for deletion. Confirm to apply it to the page draft."
  ],
  load_links_before_spelling: [
    "请先加载关联信息，再删除拼写",
    "請先載入關聯資訊，再刪除拼寫",
    "Load link information before deleting a spelling"
  ],
  unlink_before_spelling: [
    "请先解除这条拼写及发音的关联，再删除",
    "請先解除此拼寫與發音的關聯，再刪除",
    "Remove links to this spelling and pronunciation before deleting"
  ],
  unapplied_content: [
    "词形内容尚未应用",
    "詞形內容尚未套用",
    "Form content has not been applied"
  ],
  discard: ["放弃修改", "放棄修改", "Discard changes"],
  keep_editing: ["继续编辑", "繼續編輯", "Keep editing"],
  apply_leave: ["应用并离开", "套用並離開", "Apply and leave"],
  drawer_leave_help: [
    "确认后应用到页面草稿；放弃会丢弃本次修改。",
    "確認後套用至頁面草稿；放棄則會捨棄本次修改。",
    "Confirm to apply changes to the page draft, or discard these changes."
  ],
  replace_forms_title: [
    "以下词形的拼写与发音将被替换",
    "以下詞形的拼寫與發音將被替換",
    "Spelling and pronunciation will be replaced for these forms"
  ],
  confirm_replace: ["确认替换", "確認替換", "Confirm replacement"],
  done: ["完成", "完成", "Done"],
  keep_label: [
    "请至少保留一个词形标签；删除内容请在抽屉中操作。",
    "請至少保留一個詞形標籤；如需刪除內容，請在抽屜中操作。",
    "Keep at least one form label. Delete content from the drawer."
  ],
  assign_label_help: [
    "选择要共用当前拼写与发音的已有词形，词形数量不变。同组有多个同类型词形时，请按序号和拼写选择。",
    "選擇要共用目前拼寫與發音的現有詞形，詞形數量不變。同組有多個相同類型的詞形時，請依序號與拼寫選擇。",
    "Select existing forms to share this spelling and pronunciation; the form count stays the same. Use the index and spelling to distinguish forms of the same type in a group."
  ],
  assign_label_confirm: [
    "确认后共用当前内容，后续修改将同步。已有关联会在保存草稿时检查。",
    "確認後共用目前內容，後續修改將同步。儲存草稿時會檢查現有關聯。",
    "Confirm to share this content and keep future edits in sync. Existing links are checked when saving the draft."
  ],
  group_number: ["第 {{group}} 组", "第 {{group}} 組", "Group {{group}}"],
  dedicated_suffix: ["（专用）", "（專用）", " (dedicated)"],
  shared_content_hint: [
    "已共用当前内容；移除请使用外层标签的移除按钮",
    "已共用目前內容；如需移除，請使用外層標籤的移除按鈕",
    "Already sharing this content. Use the outer label's remove button to unlink it."
  ],
  duplicate_label_hint: [
    "同组已有同类型词形共用这份内容，不能重复指派",
    "同組已有相同類型的詞形共用此內容，無法重複指派",
    "A form of this type in the same group already shares this content and cannot be assigned again"
  ],
  form_settings_title: ["词形与发音", "詞形與發音", "Form and pronunciation"],
  convert_from_dict: ["从字典转换", "從詞典轉換", "From dictionary"],
  convert_from_ipa: ["从 IPA 转换", "從 IPA 轉換", "From IPA"],
  accent_voice_settings: [
    "英美配音",
    "英美配音",
    "British and American voices"
  ],
  form_rules_title: ["词形规则", "詞形規則", "Form rules"],
  content_settings: [
    "词形 {{index}} 内容设置",
    "詞形 {{index}} 內容設定",
    "Form {{index}} content settings"
  ],
  remove_form_label: [
    "移除{{group}}{{type}}{{scope}}标签",
    "移除{{group}}{{type}}{{scope}}標籤",
    "Remove {{group}} {{type}}{{scope}} label"
  ],
  assign_form_title: [
    "为 {{spelling}} 这种拼写形式 指派词形标签",
    "為 {{spelling}} 此拼寫形式指派詞形標籤",
    "Assign form labels to the spelling {{spelling}}"
  ],
  form_labels_label: [
    "{{label}}词形标签",
    "{{label}}詞形標籤",
    "{{label}} form labels"
  ],
  empty_definition: ["待填写释义", "待填寫釋義", "Definition not entered"],
  dedicated_meanings: ["适配专用词义", "適配專用詞義", "Dedicated meanings"],
  dedicated_help: [
    "注意：该词形仅适配少量词义，请准确识别正确的词义。适配之后，该词形专属于适配词义，不用于其他词义。",
    "注意：此詞形僅適配少量詞義，請準確辨識正確的詞義。適配後，此詞形專屬於所選詞義，不用於其他詞義。",
    "Select the meanings carefully. This form will apply only to the selected meanings."
  ],
  dedicated_requirements: [
    "适配条件：1）至少选一项词义才能适配，可多选。2）只可适配同一词性下的词义。",
    "適配條件：1）至少選擇一個詞義，可複選。2）僅能適配相同詞性下的詞義。",
    "Select at least one meaning. Multiple selection is allowed, but all meanings must have the same part of speech."
  ],
  dedicated_help_label: [
    "查看适配专用词义说明",
    "檢視適配專用詞義說明",
    "View dedicated-meaning guidance"
  ],
  selected_meanings: [
    "已选 {{count}} 项",
    "已選 {{count}} 項",
    "Selected: {{count}}"
  ],
  no_meanings_yet: [
    "当前基本词性还没有词义，请先添加词义。",
    "目前基本詞性還沒有詞義，請先新增詞義。",
    "Add meanings for this part of speech first."
  ],
  go_add_meanings: ["前往添加词义", "前往新增詞義", "Go to add meanings"],
  save_meanings_first: [
    "尚未保存，请先保存词义",
    "尚未儲存，請先儲存詞義",
    "Save the meanings first"
  ],
  go_save_meanings: ["前往保存词义", "前往儲存詞義", "Go to save meanings"],
  dedicated_one_required: [
    "专用组至少保留一个词义，或选择“恢复适用全部词义”解除限制。",
    "專用組至少保留一個詞義，或選擇「恢復適用全部詞義」解除限制。",
    "Keep at least one dedicated meaning, or choose to apply to all meanings again."
  ],
  all_meanings: [
    "恢复适用全部词义",
    "恢復適用全部詞義",
    "Apply to all meanings again"
  ],
  confirm_selection: ["确认选择", "確認選擇", "Confirm selection"],
  dedicated_group_editor: [
    "第 {{group}} 组适用词义编辑",
    "第 {{group}} 組適用詞義編輯",
    "Edit meanings for group {{group}}"
  ],
  definition_count_unit_one: ["条", "條", "definition"],
  definition_count_unit_other: ["条", "條", "definitions"],
  item_count_unit_one: ["个", "個", "item"],
  item_count_unit_other: ["个", "個", "items"]
} as const satisfies Record<string, readonly [string, string, string]>;
export type LexiconEditorKey = keyof typeof lexiconEditorMessages;
const bundle = (column: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(lexiconEditorMessages).map(([key, values]) => [
      key,
      values[column]
    ])
  ) as Record<LexiconEditorKey, string>;
export const lexiconEditorResources = {
  "zh-Hans": { adminLexiconEditor: bundle(0) },
  "zh-Hant": { adminLexiconEditor: bundle(1) },
  en: { adminLexiconEditor: bundle(2) }
};
declare module "@nyaapet/tsz-frontend-core/shared/i18n" {
  interface InterfaceNamespaces {
    adminLexiconEditor: Record<LexiconEditorKey, string>;
  }
}
export function useLexiconEditorTranslation() {
  return useAdminModuleTranslation(
    "adminLexiconEditor",
    lexiconEditorResources
  );
}
export function LexiconEditorText({
  message,
  params
}: {
  message: LexiconEditorKey;
  params?: Record<string, string | number>;
}) {
  const { t } = useLexiconEditorTranslation();
  return <>{t(message, params ?? {})}</>;
}

export type LexiconEditorTranslation = (
  key: LexiconEditorKey,
  values?: Record<string, string | number>
) => string;
export const defaultLexiconEditorTranslation: LexiconEditorTranslation = (
  key,
  values
) =>
  lexiconEditorMessages[key][0].replace(/{{(\w+)}}/g, (_, name: string) =>
    String(values?.[name] ?? `{{${name}}}`)
  );

export type LexiconEditorMessage = {
  key: LexiconEditorKey;
  values?: Record<string, string | number>;
};
export function createLexiconEditorMessage(
  key: LexiconEditorKey,
  values?: Record<string, string | number>
): LexiconEditorMessage {
  return { key, values };
}
export function useLexiconEditorMessageState(initial = "") {
  const { t } = useLexiconEditorTranslation();
  const [message, setMessage] = useState<
    string | LexiconEditorMessage | undefined
  >(initial);
  return [
    typeof message === "object"
      ? t(message.key, message.values ?? {})
      : (message ?? ""),
    setMessage
  ] as const;
}

export function lexiconEditorMessageText(
  message: string | LexiconEditorMessage | undefined,
  t: LexiconEditorTranslation
) {
  return typeof message === "object"
    ? t(message.key, message.values ?? {})
    : message;
}

export function lexiconRequestError(
  error: unknown,
  fallback: LexiconEditorKey
) {
  return error instanceof ClientResponseError
    ? createLexiconEditorMessage("client_response_invalid")
    : error instanceof Error
      ? error.message
      : createLexiconEditorMessage(fallback);
}

const lexiconLocaleKeys: Readonly<Partial<Record<string, LexiconEditorKey>>> = {
  "en-GB": "british",
  "en-US": "american",
  en: "next_editor_english",
  "zh-Hans": "next_editor_zh_hans",
  "zh-Hant": "next_editor_zh_hant"
};

export function lexiconLocaleLabel(
  locale: string,
  t: LexiconEditorTranslation
): string {
  const key = Object.hasOwn(lexiconLocaleKeys, locale)
    ? lexiconLocaleKeys[locale]
    : undefined;
  return key ? t(key) : locale;
}
