import { dictationMessages } from "./dictation-messages";
const fixedVoiceMessages = {
  select_a_recommendation_group: [
    "请选择推荐分组。",
    "請選擇推薦分組。",
    "Select a recommendation group."
  ],
  recommendation_group_removed: [
    "该分组已被移除。",
    "此組已被移除。",
    "This group has been removed."
  ],
  recommendation_removed: [
    "这条推荐已被移除。",
    "這條推薦已被移除。",
    "This recommendation has been removed."
  ],
  this_group_already_has_20_recommendations_organise_them_in_group_: [
    "该组已有 20 个推荐，请先在分组配音中整理。",
    "此組已有 20 個推薦，請先在分組配音中整理。",
    "This group already has 20 recommendations. Organise them in group dubbing first."
  ],
  correct_the_preview_parameters_first_your_input_has_been_kept: [
    "请先修正当前试听参数，输入已保留。",
    "請先修正目前試聽參數，輸入已保留。",
    "Correct the preview parameters first. Your input has been kept."
  ],
  applied_to_the_group_draft_return_to_the_workspace_and_save_the_g: [
    "已应用到分组草稿，请到分组配音点击「保存本组」使其生效。",
    "已套用至分組草稿，請到分組配音點擊「儲存本組」使其生效。",
    "Applied to the group draft. Click Save group in Group dubbing to apply it."
  ],
  done: ["完成", "完成", "Done"],
  could_not_load_groups: [
    "分组加载失败。",
    "無法載入分組。",
    "Could not load groups."
  ],
  try_again: ["重试", "重試", "Try again"],
  recommendation_group: ["推荐分组", "推薦分組", "Recommendation group"],
  cancel_addition: ["取消添加", "取消新增", "Cancel addition"],
  awaiting_update: ["等待更新", "等待更新", "Awaiting update"],
  generating: ["生成中", "產生中", "Generating"],
  failed: ["失败", "失敗", "Failed"],
  partially_successful: ["部分成功", "部分成功", "Partially successful"],
  scheduled_time_reached_awaiting_automatic_update: [
    "已到执行时间，等待自动更新",
    "已到執行時間，等待自動更新",
    "Scheduled time reached. Awaiting automatic update"
  ],
  cancel_pending_update: ["撤销待更新", "撤銷待更新", "Cancel pending update"],
  retry_failed_items: ["重试失败项", "重試失敗項目", "Retry failed items"],
  the_submitting_account_lacks_generation_or_target_editing_permiss: [
    "提交账号缺少生成或目标内容编辑权限，未替换原音频。",
    "提交帳號缺少產生或目標內容編輯權限，原音訊未替換。",
    "The submitting account lacks generation or target editing permission. Original audio was not replaced."
  ],
  some_targets_were_not_updated_original_audio_has_been_kept: [
    "部分目标未更新，原音频保留。",
    "部分目標未更新，原音訊保留。",
    "Some targets were not updated. Original audio has been kept."
  ],
  the_text_or_recommendation_has_changed_submit_again_using_the_cur: [
    "正文或推荐已变化，请按当前配置重新提交。",
    "正文或推薦已變更，請依目前設定重新提交。",
    "The text or recommendation has changed. Submit again using the current configuration."
  ],
  check_the_reading_voice_or_service_status_and_try_again: [
    "请检查读法、音色或服务状态后重试。",
    "請檢查讀法、音色或服務狀態後重試。",
    "Check the reading, voice or service status and try again."
  ],
  the_operation_failed_or_the_task_state_changed_refresh_and_try_ag: [
    "操作失败或任务状态已变化，请刷新后重试。",
    "操作失敗或任務狀態已變更，請重新整理後重試。",
    "The operation failed or the task state changed. Refresh and try again."
  ],
  audio_update_status_is_unavailable: [
    "音频更新状态暂不可用",
    "音訊更新狀態暫時無法使用",
    "Audio update status is unavailable"
  ],
  preview: ["试听", "試聽", "Preview"],
  current_settings: ["当前设置", "目前設定", "Current settings"],
  original_parameters: ["原参数", "原參數", "Original parameters"],
  current_parameters: ["当前参数", "目前參數", "Current parameters"],
  preview_failed_check_the_voice_or_try_again_later_current_paramet: [
    "试听失败，请检查音色或稍后重试；当前参数已保留。",
    "試聽失敗，請檢查音色或稍後重試；目前參數已保留。",
    "Preview failed. Check the voice or try again later. Current parameters have been kept."
  ],
  preview_original_parameters: [
    "试听原参数",
    "試聽原參數",
    "Preview original parameters"
  ],
  speech_generation_permission_is_required_to_preview: [
    "需要语音生成权限才能试听。",
    "需要語音產生權限才可試聽。",
    "Speech generation permission is required to preview."
  ],
  form_spellings: ["词形拼写", "詞形拼寫", "Form spellings"],
  grammar_structures: [
    "词性的语法结构",
    "詞性的文法結構",
    "Grammar structures"
  ],
  english_definitions: ["英文释义语句", "英文釋義語句", "English definitions"],
  sentence_library: ["多维例句", "多維例句", "Sentence library"],
  enter_a_group_name: [
    "请填写分组名称。",
    "請填寫分組名稱。",
    "Enter a group name."
  ],
  enter_a_recommendation_name: [
    "请填写推荐名称。",
    "請填寫推薦名稱。",
    "Enter a recommendation name."
  ],
  recommendation_names_must_be_at_most_40_characters: [
    "推荐名称最多 40 字。",
    "推薦名稱最多 40 字。",
    "Recommendation names must be at most 40 characters."
  ],
  this_group_changed_or_its_name_is_in_use_all_drafts_have_been_kep: [
    "本组已被修改或名称已被使用，全部草稿已保留。放弃本组修改后可按最新配置编辑。",
    "此組已變更或名稱已被使用，全部草稿已保留。放棄此組修改後可依最新設定編輯。",
    "This group changed or its name is in use. All drafts have been kept. Discard this group’s changes to edit the latest configuration."
  ],
  could_not_save_all_drafts_in_this_group_have_been_kept_try_again: [
    "保存失败，本组全部草稿已保留，请重试。",
    "儲存失敗，此組全部草稿已保留，請重試。",
    "Could not save. All drafts in this group have been kept. Try again."
  ],
  group_order_saved_incomplete_content_remains_in_each_group_s_draf: [
    "分组顺序已保存，未完成内容仍保留在各组草稿。",
    "分組順序已儲存，未完成內容仍保留在各組草稿。",
    "Group order saved. Incomplete content remains in each group’s draft."
  ],
  the_group_set_or_order_changed_the_order_was_not_saved_all_drafts: [
    "分组集合或顺序已变化，排序未保存；全部草稿已保留，请重新载入后重排。",
    "分組集合或順序已變更，排序未儲存；全部草稿已保留，請重新載入後重新排序。",
    "The group set or order changed. The order was not saved; all drafts have been kept. Reload and reorder."
  ],
  could_not_save_the_order_all_drafts_have_been_kept_try_again: [
    "排序失败，全部草稿已保留，请重试。",
    "排序失敗，全部草稿已保留，請重試。",
    "Could not save the order. All drafts have been kept. Try again."
  ],
  other_applicable_groups_or_global_defaults_will_be_used_published: [
    "删除后按其他适用组或全局常用解析；已发布音频保持原样。",
    "刪除後將依其他適用分組或全域常用解析；已發布音訊保持原樣。",
    "Other applicable groups or global defaults will be used. Published audio is unchanged."
  ],
  delete_group_label: ["删除分组", "刪除分組", "Delete group"],
  cancel: ["取消", "取消", "Cancel"],
  the_group_changed_and_was_not_deleted_all_drafts_have_been_kept_r: [
    "分组已更新，删除未生效；全部草稿保留，请重新载入。",
    "分組已更新，刪除未生效；全部草稿保留，請重新載入。",
    "The group changed and was not deleted. All drafts have been kept. Reload."
  ],
  could_not_delete_the_current_draft_has_been_kept: [
    "删除失败，当前草稿保留。",
    "刪除失敗，目前草稿保留。",
    "Could not delete. The current draft has been kept."
  ],
  rate: ["语速", "語速", "Rate"],
  volume: ["音量", "音量", "Volume"],
  review_voices: ["核对声音", "核對聲音", "Review voices"],
  not_selected: ["（未选）", "（未選）", "(not selected)"],
  use_first: ["优先使用", "優先使用", "Use first"],
  selected: ["已选用", "已選用", "Selected"],
  not_selected_834924: ["未选用", "未選用", "Not selected"],
  move_up: ["上移", "上移", "Move up"],
  move_down: ["下移", "下移", "Move down"],
  delete: ["删除", "刪除", "Delete"],
  no_recommendations_yet: ["暂无推荐", "尚無推薦", "No recommendations yet"],
  could_not_load_groups_try_again: [
    "分组加载失败，请重试。",
    "無法載入分組，請重試。",
    "Could not load groups. Try again."
  ],
  group_changes_have_not_been_saved: [
    "分组还有未保存的修改",
    "分組仍有未儲存的修改",
    "Group changes have not been saved"
  ],
  continue_editing: ["继续编辑", "繼續編輯", "Continue editing"],
  discard_and_leave: ["放弃并离开", "放棄並離開", "Discard and leave"],
  leaving_discards_the_current_group_drafts: [
    "离开后将丢弃当前分组草稿。",
    "離開後將捨棄目前分組草稿。",
    "Leaving discards the current group drafts."
  ],
  group_dubbing: ["分组配音", "分組配音", "Group dubbing"],
  lexicon_preview: ["词库预览", "詞庫預覽", "Lexicon preview"],
  add_group: ["新增分组", "新增分組", "Add group"],
  selection_status: ["状态", "狀態", "Status"],
  change_voice: ["更换音色", "更換音色", "Change voice"],
  close_catalog: ["收起目录", "收起目錄", "Hide catalog"],
  remove_choice: [
    "移除已选音色 {{name}}",
    "移除已選音色 {{name}}",
    "Remove selected voice {{name}}"
  ],
  group_readonly: ["只读模式", "唯讀模式", "Read-only mode"],
  group_readonly_detail: [
    "当前账号可以查看分组，编辑需要分组配音权限。",
    "目前帳號可檢視分組，編輯需要分組配音權限。",
    "You can view groups. Editing requires group dubbing permission."
  ],
  group_revoked: [
    "编辑权限已撤回，当前草稿已保留。",
    "編輯權限已撤回，目前草稿已保留。",
    "Editing access was withdrawn. Your drafts are kept."
  ],
  group_gone: [
    "该分组已被移除，本地草稿仍可查看。",
    "此組已被移除，仍可檢視本機草稿。",
    "This group has been removed. Your draft is still available for review."
  ],
  newer_group: [
    "已保存配置有更新。请核对最新版本，放弃本组修改后可按新版本编辑。",
    "已儲存設定有更新。請核對最新版本，放棄此組修改後可按新版本編輯。",
    "The saved settings have changed. Check the latest version before discarding this draft and editing again."
  ],
  saved_parameters: [
    "音调 {{pitch}} 半音 · 风格 {{style}} · 强度 {{degree}} · 角色 {{role}}",
    "音調 {{pitch}} 半音 · 風格 {{style}} · 強度 {{degree}} · 角色 {{role}}",
    "Pitch {{pitch}} semitones · Style {{style}} · Intensity {{degree}} · Role {{role}}"
  ],
  view_saved: ["查看已保存版本", "檢視已儲存版本", "View saved version"],
  saved_version: ["已保存版本", "已儲存版本", "Saved version"],
  saved_only: [
    "仅展示已保存配置，不含本地草稿。",
    "僅顯示已儲存設定，不含本機草稿。",
    "Only saved settings are shown. Local drafts are excluded."
  ],
  global_in_use: [
    "该板块没有匹配分组，使用全局常用。",
    "此模組沒有相符分組，使用全域常用。",
    "No group matches this area. Using global defaults."
  ],
  audio_progress: ["音频更新进度", "音訊更新進度", "Audio update progress"],
  draft_count_leave: [
    "离开将丢弃 {{total}} 个分组的草稿，已提交的音频任务不受影响。",
    "離開將捨棄 {{total}} 個分組的草稿，已提交的音訊任務不受影響。",
    "Leaving discards drafts for {{total}} groups. Submitted audio jobs are unaffected."
  ],
  recommendation_column: ["推荐名称", "推薦名稱", "Name"],
  volume_column: ["音量", "音量", "Vol."],
  recommendations_total: ["推荐", "推薦", "Recommendations"],
  group_stats: ["分组统计", "分組統計", "Group totals"],
  groups_label: ["分组", "分組", "Groups"],
  more: ["更多", "更多", "More"],
  more_recommendation: [
    "更多操作，{{side}} {{name}}",
    "更多操作，{{side}} {{name}}",
    "More actions, {{side}} {{name}}"
  ],
  remove_item: ["移除推荐", "移除推薦", "Remove recommendation"],
  remove_item_help: [
    "只从本组草稿移除，保存本组后生效。音色库和其他分组不受影响。",
    "只從本組草稿移除，儲存本組後生效。音色庫與其他分組不受影響。",
    "This removes the recommendation when you save this group. Other groups and the voice library are unaffected."
  ],
  locate_group: ["定位分组", "定位分組", "Go to group"],
  sort_groups: ["调整分组顺序", "調整分組順序", "Reorder groups"],
  close_groups: ["关闭", "關閉", "Close"],
  order_effect: [
    "分组顺序立即保存，各组草稿保持不变。",
    "分組順序立即儲存，各組草稿保持不變。",
    "Group order is saved immediately. Drafts are kept."
  ],
  reset_trial: ["恢复默认", "恢復預設", "Reset text"],
  group_limit: [
    "最多可添加 5 个普通分组",
    "最多可新增 5 個一般分組",
    "Up to 5 custom groups"
  ],
  side_limit: ["已达 20 条上限", "已達 20 條上限", "Limit of 20 reached"],
  group_pending: [
    "本组修改尚未生效",
    "本組修改尚未生效",
    "Changes to this group are not live yet"
  ],
  save_group: ["保存本组", "儲存本組", "Save group"],
  global_usage: [
    "没有匹配的分组时使用",
    "沒有相符分組時使用",
    "Used when no group matches"
  ],
  reload: ["重新载入", "重新載入", "Reload"],
  no_group_recommendations_configured: [
    "尚未设置分组推荐",
    "尚未設定分組推薦",
    "No group recommendations configured"
  ],
  global_fallback: ["全局兜底", "全域預設", "Global fallback"],
  no_areas_selected: ["未设置适用板块", "未設定適用模組", "No areas selected"],
  edit_group: ["编辑分组", "編輯分組", "Edit group"],
  add_recommendation: ["新增推荐", "新增推薦", "Add recommendation"],
  unsaved: ["未保存", "未儲存", "Unsaved"],
  saved: ["已保存", "已儲存", "Saved"],
  create_group: ["新建分组", "新增分組", "Create group"],
  group_name: ["分组名称", "分組名稱", "Group name"],
  enter_a_group_name_c4069d: [
    "请填写分组名称",
    "請填寫分組名稱",
    "Enter a group name"
  ],
  applicable_areas: ["适用板块", "適用模組", "Applicable areas"],
  areas: ["使用板块", "使用模組", "Areas"],
  apply_to_this_group: ["应用到本组", "套用至此組", "Apply to this group"],
  understood: ["知道了", "知道了", "Understood"],
  preview_area: ["预览内容板块", "預覽內容模組", "Preview area"],
  no_recommendations_yet_add_one_first: [
    "暂无推荐，请先添加。",
    "尚無推薦，請先新增。",
    "No recommendations yet. Add one first."
  ],
  confirm_existing_voices: [
    "确认原有声音",
    "確認原有聲音",
    "Confirm existing voices"
  ],
  recommendation_name: ["推荐名称", "推薦名稱", "Recommendation name"],
  existing_voice_recommendation_name: [
    "原有声音推荐名称",
    "原有聲音推薦名稱",
    "Existing voice recommendation name"
  ],
  organise_later: ["暂不整理", "暫不整理", "Organise later"],
  recommendation: ["推荐", "推薦", "Recommendation"],
  voice_parameters: ["声音参数", "聲音參數", "Voice parameters"],
  select_a_voice_from_the_catalog_to_adjust_its_parameters_and_prev: [
    "先从目录选择声音，即可调节参数并试听。",
    "先從目錄選擇聲音，即可調整參數並試聽。",
    "Select a voice from the catalog to adjust its parameters and preview it."
  ],
  e_g_natural_reading_or_slow_practice: [
    "例如：自然朗读、慢速跟读",
    "例如：自然朗讀、慢速跟讀",
    "e.g. Natural reading or slow practice"
  ],
  select_an_existing_voice_or_add_one_below: [
    "选择现有声音，或在下方补充音色",
    "選擇現有聲音，或在下方補充音色",
    "Select an existing voice or add one below"
  ],
  add_a_voice_select_below: [
    "补充音色（下方选择）",
    "補充音色（下方選擇）",
    "Add a voice (select below)"
  ],
  voice_not_selected: ["待选音色", "待選音色", "Voice not selected"],
  select_from_catalog: ["从目录选择", "從目錄選擇", "Select from catalog"],
  select: ["选择", "選擇", "Select"],
  search_recommendation_voices: [
    "搜索推荐音色",
    "搜尋推薦音色",
    "Search recommendation voices"
  ],
  search_name_or_official_id: [
    "搜索名称或官方 ID",
    "搜尋名稱或官方 ID",
    "Search name or official ID"
  ],
  voice_gender: ["音色性别", "音色性別", "Voice gender"],
  all: ["全部", "全部", "All"],
  female_voice: ["女声", "女聲", "Female voice"],
  male_voice: ["男声", "男聲", "Male voice"],
  unavailable: ["暂不可用", "暫時無法使用", "Unavailable"],
  common: ["常用", "常用", "Common"],
  no_matching_voices_adjust_the_search_or_filters: [
    "没有符合条件的音色，请调整搜索或筛选",
    "沒有符合條件的音色，請調整搜尋或篩選",
    "No matching voices. Adjust the search or filters"
  ],
  changes_are_kept_in_this_group_s_draft_first: [
    "调整先存入本组草稿",
    "調整先存入此組草稿",
    "Changes are kept in this group’s draft first"
  ],
  british: ["英式", "英式", "British"],
  american: ["美式", "美式", "American"],
  save_to_this_group: ["保存到本组", "儲存至此組", "Save to this group"],
  add_to_this_group: ["加入本组", "加入此組", "Add to this group"],
  dubbing_settings: ["配音设置", "配音設定", "Dubbing settings"],
  preview_and_review: ["试听与审听", "試聽與審聽", "Preview and review"],
  preview_content: ["试听内容", "試聽內容", "Preview content"],
  preview_output_format: [
    "试听输出格式",
    "試聽輸出格式",
    "Preview output format"
  ],
  preview_current_parameters: [
    "试听当前参数",
    "試聽目前參數",
    "Preview current parameters"
  ],
  audio_review: ["音频审听", "音訊審聽", "Audio review"],
  hd_flash_standard_hd: [
    "HD Flash · 普通高清",
    "HD Flash · 一般高清",
    "HD Flash · Standard HD"
  ],
  neutral: ["中性", "中性", "Neutral"],
  child: ["儿童", "兒童", "Child"],
  teen: ["青少年", "青少年", "Teen"],
  young_adult: ["青年", "青年", "Young adult"],
  adult: ["成年", "成年", "Adult"],
  senior: ["老年", "老年", "Senior"],
  unclassified: ["不归类", "不歸類", "Unclassified"],
  not_provided: ["未提供", "未提供", "Not provided"],
  none: ["无", "無", "None"],
  voice_library: ["音色库", "音色庫", "Voice library"],
  voices: ["音色列表", "音色列表", "Voices"],
  no_voices_are_available_ask_an_administrator_to_check_the_speech_: [
    "暂无可用音色，请联系管理员检查语音服务配置。",
    "尚無可用音色，請聯絡管理員檢查語音服務設定。",
    "No voices are available. Ask an administrator to check the speech service configuration."
  ],
  actions: ["操作", "操作", "Actions"],
  synthesis_is_not_enabled_for_this_voice_or_language_its_capabilit: [
    "当前音色或语种尚未开放合成，能力需验证",
    "目前音色或語言尚未開放合成，能力須驗證",
    "Synthesis is not enabled for this voice or language; its capabilities need verification"
  ],
  lexicon_viewing_and_speech_generation_permissions_are_required: [
    "需要词库查看和语音生成权限",
    "需要詞庫檢視和語音產生權限",
    "Lexicon viewing and speech generation permissions are required"
  ],
  loading_personal_voice_settings: [
    "正在加载个人音色设置",
    "正在載入個人音色設定",
    "Loading personal voice settings"
  ],
  enter_1_500_characters_of_preview_text: [
    "请输入 1–500 个字符的试听文本",
    "請輸入 1–500 個字元的試聽文字",
    "Enter 1–500 characters of preview text"
  ],
  adjust: ["调节", "調整", "Adjust"],
  voice: ["音色", "音色", "Voice"],
  common_voices_only: ["只看常用", "只看常用", "Common voices only"],
  name_order: ["名称排序", "名稱排序", "Sort by name"],
  age_order: ["年龄排序", "年齡排序", "Sort by age"],
  common_voices_first: ["常用优先", "常用優先", "Common voices first"],
  name_ascending: ["名称升序", "名稱升冪", "Name ascending"],
  name_descending: ["名称倒序", "名稱降冪", "Name descending"],
  age_ascending: ["年龄升序", "年齡升冪", "Age ascending"],
  age_descending: ["年龄倒序", "年齡降冪", "Age descending"],
  catalog_discard_public: [
    "放弃音色资料修改？",
    "放棄音色資料修改？",
    "Discard voice edits?"
  ],
  catalog_public_warning: [
    "此字段尚未保存，继续会丢弃本次输入。",
    "此欄位尚未儲存，繼續會捨棄這次輸入。",
    "Continuing will discard the unsaved changes to this field."
  ],
  catalog_stop: [
    "停止生成 {{name}}",
    "停止產生 {{name}}",
    "Stop generating {{name}}"
  ],
  catalog_pause: ["暂停试听 {{name}}", "暫停試聽 {{name}}", "Pause {{name}}"],
  catalog_resume: ["继续试听 {{name}}", "繼續試聽 {{name}}", "Resume {{name}}"],
  catalog_confirm_reload: ["确认载入", "確認載入", "Reload notes"],
  catalog_confirm_reload_notes: [
    "重新载入会替换当前未保存的听感。",
    "重新載入會取代目前未儲存的聽感。",
    "Reloading replaces your unsaved listening notes."
  ],
  catalog_confirm_restore: ["确认恢复", "確認恢復", "Restore description"],
  catalog_restore_warning: [
    "将用官方介绍替换当前中文介绍及未保存的输入。个人听感不受影响。",
    "將以官方介紹取代目前的中文介紹及未儲存的輸入。個人聽感不受影響。",
    "The official description will replace the Chinese description and any unsaved edits. Your listening notes will stay unchanged."
  ],
  catalog_close_preview: ["关闭试听", "關閉試聽", "Close preview"],
  catalog_revoked: [
    "音色资料编辑权限已撤回，未保存的输入已保留。",
    "音色資料編輯權限已撤回，未儲存的輸入已保留。",
    "Editing access has been revoked. Your unsaved changes are still available."
  ],
  catalog_totals: ["音色统计", "音色統計", "Voice counts"],
  catalog_locale: ["语言 / 地区", "語言 / 地區", "Language / region"],
  catalog_description: ["音色介绍", "音色介紹", "Description"],
  catalog_id: ["音色 ID", "音色 ID", "Voice ID"],
  catalog_apply: ["应用", "套用", "Apply"],
  catalog_fixed_hint: [
    "音色和操作固定在两侧。请至少保留一列资料。",
    "音色和操作固定在兩側。請至少保留一欄資料。",
    "Voice and actions stay pinned. Keep at least one detail column."
  ],
  catalog_reset: ["重置", "重設", "Reset"],
  catalog_filters: ["目录筛选", "目錄篩選", "Voice filters"],
  catalog_more_filters: ["更多筛选", "更多篩選", "More filters"],
  catalog_less_filters: ["收起筛选", "收起篩選", "Fewer filters"],
  catalog_remove_filter: [
    "移除{{filter}}",
    "移除{{filter}}",
    "Remove {{filter}}"
  ],
  catalog_all_accents: ["全部口音", "全部口音", "All accents"],
  catalog_more: [
    "{{name}} 更多操作",
    "{{name}} 更多操作",
    "More actions for {{name}}"
  ],
  catalog_info: ["音色资料", "音色資料", "Voice details"],
  catalog_tuning: ["参数与试听", "參數與試聽", "Parameters and preview"],
  catalog_session: [
    "试听稿仅本页有效",
    "試聽稿僅本頁有效",
    "Preview changes last for this page only"
  ],
  catalog_unavailable: [
    "暂未开放合成",
    "暫未開放合成",
    "Synthesis unavailable"
  ],
  catalog_traits: ["音色特征", "音色特徵", "Characteristics"],
  catalog_public: [
    "有音色查看权限的管理员可见",
    "有音色檢視權限的管理員可見",
    "Visible to administrators who can view voices"
  ],
  search_voices: ["搜索音色", "搜尋音色", "Search voices"],
  search_names_descriptions_or_listening_notes: [
    "搜索名称、介绍或听感",
    "搜尋名稱、介紹或聽感",
    "Search names, descriptions or listening notes"
  ],
  this_voice_s_preview_draft_is_kept_for_this_page_session: [
    "已保留该音色本次页面的试听草稿",
    "已保留此音色在本頁的試聽草稿",
    "This voice’s preview draft is kept for this page session"
  ],
  current_preview: ["本次试听", "本次試聽", "Current preview"],
  language: ["语言", "語言", "Language"],
  official_region: ["官方地区", "官方地區", "Official region"],
  accent_classification: ["口音归属", "口音歸屬", "Accent classification"],
  gender: ["性别", "性別", "Gender"],
  gender_not_provided: ["性别未提供", "性別未提供", "Gender not provided"],
  age_group: ["年龄组", "年齡組", "Age group"],
  age_not_provided: ["年龄未提供", "年齡未提供", "Age not provided"],
  description: ["介绍", "介紹", "Description"],
  no_description_yet_preview_the_voice_to_hear_it: [
    "暂无介绍，可试听了解声音。",
    "尚無介紹，可試聽了解聲音。",
    "No description yet. Preview the voice to hear it."
  ],
  description_cleared: ["介绍已清空", "介紹已清空", "Description cleared"],
  suggested_scenarios: ["推荐场景", "推薦情境", "Suggested scenarios"],
  model: ["模型", "模型", "Model"],
  available_styles: ["可选风格", "可選風格", "Available styles"],
  default: ["默认", "預設", "Default"],
  available_roles: ["可选角色", "可選角色", "Available roles"],
  you_do_not_have_permission_to_generate_previews_contact_an_admini: [
    "没有生成试听的权限，请联系管理员。",
    "沒有產生試聽的權限，請聯絡管理員。",
    "You do not have permission to generate previews. Contact an administrator."
  ],
  this_voice_is_unavailable_refresh_the_voice_list: [
    "这个音色已不可用，请刷新音色列表。",
    "此音色已無法使用，請重新整理音色列表。",
    "This voice is unavailable. Refresh the voice list."
  ],
  the_same_preview_is_being_generated_try_again_later: [
    "相同试听正在生成，请稍后重试。",
    "相同試聽正在產生，請稍後重試。",
    "The same preview is being generated. Try again later."
  ],
  too_many_preview_requests_try_again_later: [
    "试听请求过于频繁，请稍后重试。",
    "試聽請求過於頻繁，請稍後重試。",
    "Too many preview requests. Try again later."
  ],
  the_preview_text_or_parameters_are_unsupported_adjust_them_and_tr: [
    "试听文本或参数不受支持，请调整后重试。",
    "試聽文字或參數不受支援，請調整後重試。",
    "The preview text or parameters are unsupported. Adjust them and try again."
  ],
  the_preview_service_is_unavailable_try_again_later: [
    "试听服务暂时不可用，请稍后重试。",
    "試聽服務暫時無法使用，請稍後重試。",
    "The preview service is unavailable. Try again later."
  ],
  preview_failed_check_the_connection_and_try_again: [
    "试听失败，请检查网络后重试。",
    "試聽失敗，請檢查網路後重試。",
    "Preview failed. Check the connection and try again."
  ],
  voice_settings_have_not_been_saved: [
    "还有未保存的音色设置",
    "仍有未儲存的音色設定",
    "Voice settings have not been saved"
  ],
  unsaved_changes_to_this_voice_will_be_discarded_added_group_draft: [
    "当前音色的未保存修改将丢弃，已添加的分组草稿会保留。",
    "將捨棄目前音色未儲存的修改，已新增的分組草稿會保留。",
    "Unsaved changes to this voice will be discarded. Added group drafts will be kept."
  ],
  leaving_discards_unsaved_voice_changes_and_group_drafts: [
    "离开后将丢弃尚未保存的音色修改和分组草稿。",
    "離開後將捨棄未儲存的音色修改和分組草稿。",
    "Leaving discards unsaved voice changes and group drafts."
  ],
  linked_readings_or_annotations_are_no_longer_valid_confirm_the_fo: [
    "关联读法或标注已失效，请重新确认词形和读法后再试听。草稿已保留。",
    "關聯讀法或標註已失效，請重新確認詞形和讀法後再試聽。草稿已保留。",
    "Linked readings or annotations are no longer valid. Confirm the form and reading before previewing. The draft has been kept."
  ],
  restore_shared_preview_text: [
    "恢复共用试听文本？",
    "恢復共用試聽文字？",
    "Restore shared preview text?"
  ],
  this_clears_text_annotations_and_linked_readings_for_this_voice_v: [
    "会清除当前音色的文本标注和关联读法，声音参数保持不变。",
    "將清除目前音色的文字標註和關聯讀法，聲音參數保持不變。",
    "This clears text annotations and linked readings for this voice. Voice parameters are kept."
  ],
  restore_shared_text: ["恢复共用文本", "恢復共用文字", "Restore shared text"],
  keep_draft: ["保留草稿", "保留草稿", "Keep draft"],
  listening_notes_saved_only_you_can_view_them: [
    "听感已保存，仅你可见。",
    "聽感已儲存，僅自己可見。",
    "Listening notes saved. Only you can view them."
  ],
  settings_changed_in_another_page_your_input_has_been_kept_reload_: [
    "设置已在其他页面修改。当前输入已保留，请重新载入最新设置后再编辑。",
    "設定已在其他頁面變更。目前輸入已保留，請重新載入最新設定後再編輯。",
    "Settings changed in another page. Your input has been kept. Reload the latest settings before editing."
  ],
  you_do_not_have_permission_to_save_your_input_has_been_kept: [
    "没有保存权限，当前输入已保留。",
    "沒有儲存權限，目前輸入已保留。",
    "You do not have permission to save. Your input has been kept."
  ],
  could_not_save_your_input_has_been_kept_try_again: [
    "保存失败，当前输入已保留，请重试。",
    "儲存失敗，目前輸入已保留，請重試。",
    "Could not save. Your input has been kept. Try again."
  ],
  closing_discards_unsaved_listening_notes: [
    "关闭会丢弃尚未保存的听感。",
    "關閉將捨棄未儲存的聽感。",
    "Closing discards unsaved listening notes."
  ],
  discard_changes_9b7824: ["放弃修改", "放棄修改", "Discard changes"],
  access_denied: ["无权限", "無權限", "Access denied"],
  lexicon_or_sentence_viewing_permission_is_required_to_browse_the_: [
    "需要词库或例句查看权限才能浏览音色库。",
    "需要詞庫或例句檢視權限才可瀏覽音色庫。",
    "Lexicon or sentence viewing permission is required to browse the voice library."
  ],
  refresh_voices: ["刷新音色", "重新整理音色", "Refresh voices"],
  voice_preview: ["音色试听", "音色試聽", "Voice preview"],
  preview_text: ["试听文本", "試聽文字", "Preview text"],
  enter_1_500_characters_of_preview_text_4dc82c: [
    "请输入 1–500 个字符的试听文本。",
    "請輸入 1–500 個字元的試聽文字。",
    "Enter 1–500 characters of preview text."
  ],
  shared_preview_text: ["共用试听文本", "共用試聽文字", "Shared preview text"],
  dubbing_centre: ["配音中心", "配音中心", "Dubbing centre"],
  you_can_browse_voices_generating_previews_requires_lexicon_viewin: [
    "当前账号可以浏览音色；生成试听需要词库查看和语音生成权限。",
    "目前帳號可瀏覽音色；產生試聽需要詞庫檢視和語音產生權限。",
    "You can browse voices. Generating previews requires lexicon viewing and speech generation permissions."
  ],
  voice_information_and_personal_settings_could_not_be_loaded_you_c: [
    "音色资料和个人设置未能加载，仍可使用默认参数试听。",
    "無法載入音色資料和個人設定，仍可使用預設參數試聽。",
    "Voice information and personal settings could not be loaded. You can still preview with default parameters."
  ],
  retry_loading_information: [
    "重试资料",
    "重試資料",
    "Retry loading information"
  ],
  could_not_load_voices_try_again: [
    "音色列表加载失败，请重试。",
    "無法載入音色列表，請重試。",
    "Could not load voices. Try again."
  ],
  adjust_voice_label: ["调节声音", "調整聲音", "Adjust voice"],
  listening_notes_are_unsaved: [
    "听感尚未保存",
    "聽感尚未儲存",
    "Listening notes are unsaved"
  ],
  applies_to_this_page_only_resets_on_refresh: [
    "仅本页有效，刷新后重置",
    "僅在本頁有效，重新整理後重設",
    "Applies to this page only; resets on refresh"
  ],
  keep_current_preview: [
    "保留本次试听",
    "保留本次試聽",
    "Keep current preview"
  ],
  other_regions_are_supplementary_text_voices_and_are_not_added_to_: [
    "其他地区仅作文本补充音色，不加入英美默认推荐",
    "其他地區僅作文字補充音色，不加入英美預設推薦",
    "Other regions are supplementary text voices and are not added to British or American defaults"
  ],
  add_to_group_recommendations: [
    "加入分组推荐",
    "加入分組推薦",
    "Add to group recommendations"
  ],
  reload_settings: ["重新载入设置", "重新載入設定", "Reload settings"],
  my_listening_notes: ["我的听感", "我的聽感", "My listening notes"],
  visible_only_to_you: ["仅自己可见", "僅自己可見", "Visible only to you"],
  listening_notes_must_be_at_most_3000_characters: [
    "听感最多 3000 个字符",
    "聽感最多 3000 個字元",
    "Listening notes must be at most 3000 characters"
  ],
  record_your_listening_notes: [
    "记录试听感受",
    "記錄試聽感受",
    "Record your listening notes"
  ],
  save_listening_notes: ["保存听感", "儲存聽感", "Save listening notes"],
  create_a_recommendation_using_the_current_volume_rate_pitch_and_s: [
    "使用当前音量、语速、音调和风格创建推荐。",
    "使用目前音量、語速、音調和風格建立推薦。",
    "Create a recommendation using the current volume, rate, pitch and style."
  ],
  accent: ["口音", "口音", "Accent"],
  accent_classification_saved: [
    "口音归属已保存。",
    "口音歸屬已儲存。",
    "Accent classification saved."
  ],
  official_description_restored: [
    "已恢复官方介绍。",
    "已恢復官方介紹。",
    "Official description restored."
  ],
  chinese_description_saved_all_administrators_with_voice_viewing_p: [
    "中文介绍已保存，所有有权查看音色的管理员可见。",
    "中文介紹已儲存，所有有權檢視音色的管理員皆可見。",
    "Chinese description saved. All administrators with voice viewing permission can see it."
  ],
  this_information_changed_in_another_page_your_input_has_been_kept: [
    "资料已在其他页面修改，当前输入已保留，请重新载入后再试。",
    "資料已在其他頁面變更，目前輸入已保留，請重新載入後再試。",
    "This information changed in another page. Your input has been kept. Reload and try again."
  ],
  could_not_reload_your_input_has_been_kept_try_again: [
    "重新载入失败，当前输入已保留，请重试。",
    "重新載入失敗，目前輸入已保留，請重試。",
    "Could not reload. Your input has been kept. Try again."
  ],
  accent_classification_cannot_be_changed_for_this_voice_yet: [
    "当前音色暂不支持修改口音归属",
    "目前音色暫不支援修改口音歸屬",
    "Accent classification cannot be changed for this voice yet"
  ],
  descriptions_must_be_at_most_3000_characters: [
    "介绍最多 3000 个字符",
    "介紹最多 3000 個字元",
    "Descriptions must be at most 3000 characters"
  ],
  chinese_description: ["中文介绍", "中文介紹", "Chinese description"],
  current_accent_classification: [
    "当前口音归属",
    "目前口音歸屬",
    "Current accent classification"
  ],
  save_description: ["保存介绍", "儲存介紹", "Save description"],
  save_accent: ["保存口音", "儲存口音", "Save accent"],
  restore_official_description: [
    "恢复官方介绍",
    "恢復官方介紹",
    "Restore official description"
  ],
  generating_preview: ["正在生成试听…", "正在產生試聽…", "Generating preview…"],
  no_preview_audio_yet: [
    "暂无试听音频",
    "尚無試聽音訊",
    "No preview audio yet"
  ],
  british_english: ["英式英语", "英式英語", "British English"],
  american_english: ["美式英语", "美式英語", "American English"],
  audio_could_not_be_loaded_or_the_link_has_expired_generate_a_new_: [
    "音频加载失败或链接已过期，请重新生成试听。",
    "音訊載入失敗或連結已過期，請重新產生試聽。",
    "Audio could not be loaded or the link has expired. Generate a new preview."
  ],
  select_preview_again: [
    "请重新点击试听。",
    "請重新點擊試聽。",
    "Select preview again."
  ],
  if_playback_does_not_start_automatically_select_play: [
    "若未自动播放，请点击播放按钮。",
    "若未自動播放，請點擊播放按鈕。",
    "If playback does not start automatically, select play."
  ],
  synthesis_is_not_enabled_yet: [
    "暂未开放合成",
    "尚未開放合成",
    "Synthesis is not enabled yet"
  ],
  pronunciation_annotations_are_unavailable: [
    "发音标注暂不可用",
    "發音標註暫時無法使用",
    "Pronunciation annotations are unavailable"
  ],
  phonemes_and_linked_readings_are_only_available_for_british_and_a: [
    "音标与关联读法仅限英美音色",
    "音標與關聯讀法僅限英美音色",
    "Phonemes and linked readings are only available for British and American voices"
  ],
  current_preview_text: [
    "本次试听文本",
    "本次試聽文字",
    "Current preview text"
  ],
  enter_preview_text: ["输入试听文本", "輸入試聽文字", "Enter preview text"],
  at_most_500_characters: [
    "最多 500 字符",
    "最多 500 個字元",
    "At most 500 characters"
  ],
  unnamed_group: ["未命名分组", "未命名分組", "Unnamed group"],
  unnamed_recommendation: [
    "未命名推荐",
    "未命名推薦",
    "Unnamed recommendation"
  ],
  this_voice_does_not_support_specified_phonemes_or_linked_word_rea: [
    "当前音色暂未开放指定音标或关联单词读法，请移除标注或使用支持的音色。",
    "目前音色尚未開放指定音標或關聯單字讀法，請移除標註或使用支援的音色。",
    "This voice does not support specified phonemes or linked word readings yet. Remove the annotations or use a supported voice."
  ],
  this_voice_does_not_support_these_readings_or_pauses_yet_remove_t: [
    "当前音色暂未开放这些读法或停顿，请移除标注或使用支持的音色。",
    "目前音色尚未開放這些讀法或停頓，請移除標註或使用支援的音色。",
    "This voice does not support these readings or pauses yet. Remove the annotations or use a supported voice."
  ],
  confirm_a_specific_reading_for_the_linked_word_in_the_current_acc: [
    "当前口音尚未确认关联词的具体读法，请重新选择。",
    "目前口音尚未確認關聯字的具體讀法，請重新選擇。",
    "Confirm a specific reading for the linked word in the current accent."
  ],
  advertisement: ["广告", "廣告", "Advertisement"],
  assistant: ["助手", "助手", "Assistant"],
  audiobook: ["有声书", "有聲書", "Audiobook"],
  conversation: ["日常交流", "日常交流", "Conversation"],
  documentary: ["纪录片", "紀錄片", "Documentary"],
  e_learning: ["在线学习", "線上學習", "E-learning"],
  gaming: ["游戏", "遊戲", "Gaming"],
  meditation: ["冥想", "冥想", "Meditation"],
  narration: ["旁白", "旁白", "Narration"],
  news: ["新闻", "新聞", "News"],
  podcast: ["播客", "播客", "Podcast"],
  social_media: ["社交媒体", "社群媒體", "Social media"],
  approachable: ["亲切", "親切", "Approachable"],
  authentic: ["真实", "真實", "Authentic"],
  authoritative: ["权威", "權威", "Authoritative"],
  bright: ["明亮", "明亮", "Bright"],
  calm: ["平静", "平靜", "Calm"],
  caring: ["关怀", "關懷", "Caring"],
  casual: ["随和", "隨和", "Casual"],
  cheerful: ["愉快", "愉快", "Cheerful"],
  clear: ["清晰", "清晰", "Clear"],
  confident: ["自信", "自信", "Confident"],
  crisp: ["清脆", "清脆", "Crisp"],
  curious: ["好奇", "好奇", "Curious"],
  deep: ["低沉", "低沉", "Deep"],
  empathetic: ["共情", "共情", "Empathetic"],
  engaging: ["有感染力", "有感染力", "Engaging"],
  expressive: ["富有表现力", "富有表現力", "Expressive"],
  formal: ["正式", "正式", "Formal"],
  friendly: ["友好", "友好", "Friendly"],
  gentle: ["温柔", "溫柔", "Gentle"],
  honest: ["诚恳", "誠懇", "Honest"],
  knowledgeable: ["知识丰富", "知識豐富", "Knowledgeable"],
  light_hearted: ["轻松", "輕鬆", "Light-hearted"],
  mature: ["成熟", "成熟", "Mature"],
  pleasant: ["悦耳", "悅耳", "Pleasant"],
  polite: ["礼貌", "禮貌", "Polite"],
  professional: ["专业", "專業", "Professional"],
  resonant: ["浑厚", "渾厚", "Resonant"],
  serious: ["严肃", "嚴肅", "Serious"],
  shy: ["腼腆", "靦腆", "Shy"],
  sincere: ["真诚", "真誠", "Sincere"],
  smooth: ["流畅", "流暢", "Smooth"],
  soft: ["柔和", "柔和", "Soft"],
  soothing: ["舒缓", "舒緩", "Soothing"],
  thoughtful: ["体贴", "體貼", "Thoughtful"],
  upbeat: ["积极", "積極", "Upbeat"],
  versatile: ["多变", "多變", "Versatile"],
  warm: ["温暖", "溫暖", "Warm"],
  whimsical: ["灵动", "靈動", "Whimsical"],
  youthful: ["年轻", "年輕", "Youthful"],
  sad: ["悲伤", "悲傷", "Sad"],
  angry: ["生气", "生氣", "Angry"],
  excited: ["兴奋", "興奮", "Excited"],
  hopeful: ["充满希望", "充滿希望", "Hopeful"],
  whispering: ["耳语", "耳語", "Whispering"],
  shouting: ["高声", "高聲", "Shouting"],
  terrified: ["惊恐", "驚恐", "Terrified"],
  unfriendly: ["冷淡", "冷淡", "Unfriendly"],
  newscast: ["新闻播报", "新聞播報", "Newscast"],
  casual_newscast: ["轻松播报", "輕鬆播報", "Casual newscast"],
  formal_newscast: ["正式播报", "正式播報", "Formal newscast"],
  customer_service: ["客户服务", "客戶服務", "Customer service"],
  professional_narration: ["专业叙述", "專業敘述", "Professional narration"]
} as const satisfies Record<string, readonly [string, string, string]>;

export const voiceMessages = {
  ...dictationMessages,
  new_side_recommendation: [
    "新增{{side}}推荐",
    "新增{{side}}推薦",
    "Add {{side}} recommendation"
  ],
  recommendation_selection_count: [
    "已选 {{selected}} 条，可添加 {{limit}} 条",
    "已選 {{selected}} 條，可新增 {{limit}} 條",
    "{{selected}} selected · {{limit}} available slots"
  ],
  recommendation_selection_exceeds_capacity: [
    "已选音色超过剩余名额，请取消部分勾选。",
    "已選音色超過剩餘名額，請取消部分勾選。",
    "Deselect voices to fit the remaining slots."
  ],
  remove_unavailable_selection: [
    "移除失效音色 {{name}}",
    "移除失效音色 {{name}}",
    "Remove unavailable voice {{name}}"
  ],
  use_recommendation: ["选用", "選用", "Use"],
  order: ["顺序", "順序", "Order"],
  new_group: ["新分组", "新分組", "New group"],
  choose_side_voice: [
    "请选择{{side}}音色。",
    "請選擇{{side}}音色。",
    "Select a {{side}} voice."
  ],
  side_recommendations: [
    "{{name}} {{side}}推荐",
    "{{name}} {{side}}推薦",
    "{{name}} {{side}} recommendations"
  ],
  select_side_recommendation: [
    "选用{{side}} {{name}}",
    "選用{{side}} {{name}}",
    "Use {{side}} {{name}}"
  ],
  drag_recommendation: [
    "拖动排序{{side}} {{name}}",
    "拖曳排序{{side}} {{name}}",
    "Reorder {{side}} {{name}}"
  ],
  drag_recommendation_help: [
    "拖动排序，或使用上下方向键",
    "拖曳排序，或使用上下方向鍵",
    "Drag to reorder, or use the Up and Down arrow keys"
  ],
  recommendation_duplicate_voice: [
    "同侧音色重复",
    "同側音色重複",
    "Duplicate voice on this side"
  ],
  recommendation_voice_conflict: [
    "本组同侧已使用「{{voice}}」，请换用其他音色或移除重复推荐。",
    "此組同側已使用「{{voice}}」，請改用其他音色或移除重複推薦。",
    "This side already uses {{voice}}. Choose another voice or remove the duplicate recommendation."
  ],
  delete_side_recommendation: [
    "删除{{side}} {{name}}",
    "刪除{{side}} {{name}}",
    "Delete {{side}} {{name}}"
  ],
  search_side_gender: [
    "搜索{{side}}{{gender}}",
    "搜尋{{side}}{{gender}}",
    "Search {{side}} {{gender}}"
  ],
  side_gender_catalog: [
    "{{side}}{{gender}}目录",
    "{{side}}{{gender}}目錄",
    "{{side}} {{gender}} catalog"
  ],
  side_gender_voice: [
    "{{side}}{{gender}}音色",
    "{{side}}{{gender}}音色",
    "{{side}} {{gender}} voice"
  ],

  ...fixedVoiceMessages,
  audio_update_due: [
    "配置已保存，{{count}} 秒后自动更新相关草稿音频",
    "設定已儲存，{{count}} 秒後自動更新相關草稿音訊",
    "Configuration saved. Related draft audio updates automatically in {{count}} seconds"
  ],
  audio_update_due_one: [
    "配置已保存，{{count}} 秒后自动更新相关草稿音频",
    "設定已儲存，{{count}} 秒後自動更新相關草稿音訊",
    "Configuration saved. Related draft audio updates automatically in {{count}} second"
  ],
  audio_update_due_other: [
    "配置已保存，{{count}} 秒后自动更新相关草稿音频",
    "設定已儲存，{{count}} 秒後自動更新相關草稿音訊",
    "Configuration saved. Related draft audio updates automatically in {{count}} seconds"
  ],
  audio_update_progress: [
    "完成 {{completed}}／{{total}}{{failed}}{{skipped}}",
    "完成 {{completed}}／{{total}}{{failed}}{{skipped}}",
    "Completed {{completed}}/{{total}}{{failed}}{{skipped}}"
  ],
  audio_update_failed: [
    "，失败 {{count}}",
    "，失敗 {{count}}",
    ", failed {{count}}"
  ],
  audio_update_skipped: [
    "，跳过 {{count}}",
    "，略過 {{count}}",
    ", skipped {{count}}"
  ],
  group_saved: [
    "「{{name}}」配音已保存。",
    "「{{name}}」配音已儲存。",
    "Dubbing for ‘{{name}}’ saved."
  ],
  delete_group: [
    "删除「{{name}}」？",
    "刪除「{{name}}」？",
    "Delete ‘{{name}}’?"
  ],
  audition_side: [
    "试听{{side}} {{name}}",
    "試聽{{side}} {{name}}",
    "Preview {{side}} {{name}}"
  ],
  edit_side: [
    "修改{{side}} {{name}}",
    "修改{{side}} {{name}}",
    "Edit {{side}} {{name}}"
  ],
  recommendation_index: [
    "推荐名称 {{index}}",
    "推薦名稱 {{index}}",
    "Recommendation name {{index}}"
  ],
  delete_recommendation: [
    "删除推荐「{{name}}」？",
    "刪除推薦「{{name}}」？",
    "Delete recommendation ‘{{name}}’?"
  ],
  remove_recommendation: [
    "移除推荐 {{name}}",
    "移除推薦 {{name}}",
    "Remove recommendation {{name}}"
  ],
  group_order: [
    "{{name}} 分组顺序",
    "{{name}} 分組順序",
    "{{name}} group order"
  ],
  move_group_up: [
    "上移分组 {{name}}",
    "上移分組 {{name}}",
    "Move group {{name}} up"
  ],
  move_group_down: [
    "下移分组 {{name}}",
    "下移分組 {{name}}",
    "Move group {{name}} down"
  ],
  group_settings: [
    "{{name}} 分组配置",
    "{{name}} 分組設定",
    "{{name}} group settings"
  ],
  group_preview: [
    "{{name}} 词库推荐预览",
    "{{name}} 詞庫推薦預覽",
    "{{name}} lexicon recommendation preview"
  ],
  side_voice: ["{{side}}音色", "{{side}}音色", "{{side}} voice"],
  configure_side: [
    "配置{{side}}声音",
    "設定{{side}}聲音",
    "Configure {{side}} voice"
  ],
  side_catalog: [
    "{{side}}音色目录",
    "{{side}}音色目錄",
    "{{side}} voice catalog"
  ],
  side_scroll_list: [
    "{{side}}音色滚动列表",
    "{{side}}音色捲動列表",
    "{{side}} voice list"
  ],
  side_parameters_preview: [
    "{{side}}参数与试听",
    "{{side}}參數與試聽",
    "{{side}} parameters and preview"
  ],
  side_parameters: [
    "{{side}}声音参数",
    "{{side}}聲音參數",
    "{{side}} voice parameters"
  ],
  select_side_voice: [
    "选择{{side}}声音",
    "選擇{{side}}聲音",
    "Select a {{side}} voice"
  ],
  side_voice_name: [
    "{{side}}声音 · {{name}}",
    "{{side}}聲音 · {{name}}",
    "{{side}} voice · {{name}}"
  ],
  voice_count: [
    "共 {{count}} 个音色",
    "共 {{count}} 個音色",
    "{{count}} voices"
  ],
  voice_count_one: [
    "共 {{count}} 个音色",
    "共 {{count}} 個音色",
    "{{count}} voice"
  ],
  voice_count_other: [
    "共 {{count}} 个音色",
    "共 {{count}} 個音色",
    "{{count}} voices"
  ],
  voice_count_short: [
    "{{count}} 个音色",
    "{{count}} 個音色",
    "{{count}} voices"
  ],
  voice_count_short_one: [
    "{{count}} 个音色",
    "{{count}} 個音色",
    "{{count}} voice"
  ],
  voice_count_short_other: [
    "{{count}} 个音色",
    "{{count}} 個音色",
    "{{count}} voices"
  ],
  audition_voice: ["试听 {{name}}", "試聽 {{name}}", "Preview {{name}}"],
  adjust_voice: ["调节 {{name}} 声音", "調整 {{name}} 聲音", "Adjust {{name}}"],
  listening_notes: [
    "我的听感：{{notes}}",
    "我的聽感：{{notes}}",
    "My listening notes: {{notes}}"
  ],
  edit_field: ["编辑{{field}}", "編輯{{field}}", "Edit {{field}}"],
  edit_voice_field: [
    "编辑 {{name}} {{field}}",
    "編輯 {{name}} {{field}}",
    "Edit {{name}} {{field}}"
  ],
  preview_player: [
    "{{name}} 试听播放器",
    "{{name}} 試聽播放器",
    "{{name}} preview player"
  ],
  unavailable_voice: [
    "音色已不可用：{{alias}}",
    "音色已無法使用：{{alias}}",
    "Voice unavailable: {{alias}}"
  ],
  no_side_voices: [
    "尚无{{side}}声音",
    "尚無{{side}}聲音",
    "No {{side}} voices yet"
  ],
  voice_location: [
    "{{group}} / {{accent}} / {{name}}",
    "{{group}} / {{accent}} / {{name}}",
    "{{group}} / {{accent}} / {{name}}"
  ],
  recommendation_voice_unavailable: [
    "{{location}}：音色已不可用，请重新选择{{accent}}音色。",
    "{{location}}：音色已無法使用，請重新選擇{{accent}}音色。",
    "{{location}}: voice unavailable. Select another {{accent}} voice."
  ],
  recommendation_accent_mismatch: [
    "{{location}}：音色口音与{{accent}}推荐不符，请重新选择{{accent}}音色。",
    "{{location}}：音色口音與{{accent}}推薦不符，請重新選擇{{accent}}音色。",
    "{{location}}: the voice accent does not match the {{accent}} recommendation. Select another {{accent}} voice."
  ],
  recommendation_name_required: [
    "{{location}}：请填写推荐名称。",
    "{{location}}：請填寫推薦名稱。",
    "{{location}}: enter a recommendation name."
  ],
  recommendation_original_volume: [
    "{{location}}：该模型仅支持原音量，请明确恢复原音量。",
    "{{location}}：此模型僅支援原音量，請明確恢復原音量。",
    "{{location}}: this model only supports original volume. Restore the original volume explicitly."
  ],
  recommendation_volume_range: [
    "{{location}}：音量需为 0 到 100 之间的整数，请调整音量。",
    "{{location}}：音量須為 0 到 100 之間的整數，請調整音量。",
    "{{location}}: volume must be an integer from 0 to 100. Adjust the volume."
  ],
  recommendation_rate_range: [
    "{{location}}：语速需在 {{min}}×–{{max}}× 之间，最多两位小数，请调整语速。",
    "{{location}}：語速須在 {{min}}×–{{max}}× 之間，最多兩位小數，請調整語速。",
    "{{location}}: rate must be between {{min}}× and {{max}}× with at most two decimal places. Adjust the rate."
  ],
  recommendation_pitch_range: [
    "{{location}}：音调需为 {{min}} 到 {{max}} 之间的整数半音，请调整音调。",
    "{{location}}：音調須為 {{min}} 到 {{max}} 之間的整數半音，請調整音調。",
    "{{location}}: pitch must be an integer from {{min}} to {{max}} semitones. Adjust the pitch."
  ],
  recommendation_style_unsupported: [
    "{{location}}：当前风格不支持，请选择“默认”或该音色支持的风格。",
    "{{location}}：目前風格不受支援，請選擇「預設」或此音色支援的風格。",
    "{{location}}: this style is unsupported. Select Default or a supported style."
  ],
  recommendation_style_degree_unsupported: [
    "{{location}}：当前风格强度不适用，请恢复默认或选择支持的风格。",
    "{{location}}：目前風格強度不適用，請恢復預設或選擇支援的風格。",
    "{{location}}: style intensity is not applicable. Restore the default or select a supported style."
  ],
  recommendation_role_unsupported: [
    "{{location}}：当前角色不支持，请恢复默认角色。",
    "{{location}}：目前角色不受支援，請恢復預設角色。",
    "{{location}}: this role is unsupported. Restore the default role."
  ],
  editor_status_side: [
    "调整先存入本组草稿，点击「保存本组」后生效。",
    "調整先存入此組草稿，點擊「儲存本組」後生效。",
    "Changes stay in this group’s draft and apply when you click Save group."
  ],
  editor_status_missing: [
    "还需选择{{side}}声音，点击「保存本组」后生效。",
    "仍須選擇{{side}}聲音，點擊「儲存本組」後生效。",
    "Select a {{side}} voice, then click Save group to apply it."
  ],
  preview_parameters: [
    "本次试听：音量 {{volume}}%，{{rate}}×，{{style}}",
    "本次試聽：音量 {{volume}}%，{{rate}}×，{{style}}",
    "Preview: volume {{volume}}%, rate {{rate}}×, {{style}}"
  ],
  list_separator: ["、", "、", ", "],
  preview_parameters_intro: [
    "本次试听：音量",
    "本次試聽：音量",
    "Preview: volume"
  ],
  preview_style_suffix: ["，{{style}}", "，{{style}}", ", {{style}}"],
  preview_parameter_separator: ["，", "，", ", "]
} as const satisfies Record<string, readonly [string, string, string]>;
export const voiceLabelKeys = Object.fromEntries(
  Object.entries(fixedVoiceMessages).map(([key, values]) => [values[0], key])
) as Readonly<Record<string, keyof typeof voiceMessages>>;
