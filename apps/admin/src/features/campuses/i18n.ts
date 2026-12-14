import { useAdminModuleTranslation } from "@/i18n";
const messages = {
  title: ["校区管理", "校區管理", "Campuses"],
  group: ["班级管理", "班級管理", "Classes"],
  add: ["新增校区", "新增校區", "Add campus"],
  name: ["校区名称", "校區名稱", "Campus name"],
  search: ["搜索", "搜尋", "Search"],
  reset: ["重置", "重設", "Reset"],
  status: ["状态", "狀態", "Status"],
  actions: ["操作", "操作", "Actions"],
  enabled: ["已启用", "已啟用", "Enabled"],
  disabled: ["已停用", "已停用", "Disabled"],
  enable: ["启用", "啟用", "Enable"],
  disable: ["停用", "停用", "Disable"],
  rename: ["改名", "更名", "Rename"],
  rename_title: ["修改校区名称", "修改校區名稱", "Rename campus"],
  rename_note: [
    "已有班级会同步显示新名称。",
    "現有班級會同步顯示新名稱。",
    "Existing classes will show the updated name."
  ],
  confirm_disable: [
    "停用「{{name}}」",
    "停用「{{name}}」",
    "Disable “{{name}}”"
  ],
  confirm_enable: ["启用「{{name}}」", "啟用「{{name}}」", "Enable “{{name}}”"],
  disable_note: [
    "教师创建班级时将无法选择此校区，已有班级不受影响。",
    "教師建立班級時將無法選擇此校區，現有班級不受影響。",
    "Teachers will no longer be able to select this campus. Existing classes will be unaffected."
  ],
  enable_note: [
    "启用后，教师创建班级时可以搜索并选择此校区。",
    "啟用後，教師建立班級時可以搜尋並選擇此校區。",
    "Teachers will be able to find and select this campus when creating classes."
  ],
  cancel: ["取消", "取消", "Cancel"],
  save: ["保存", "儲存", "Save"],
  saved: ["校区已保存", "校區已儲存", "Campus saved"],
  empty: ["暂无校区", "暫無校區", "No campuses yet"],
  duplicate: [
    "已有同名校区，请更换名称或启用原校区。",
    "已有同名校區，請更換名稱或啟用原校區。",
    "This name is in use. Use another name or enable the existing campus."
  ],
  load_failed: ["校区加载失败", "校區載入失敗", "Could not load campuses"],
  save_failed: [
    "保存失败，请重试。",
    "儲存失敗，請重試。",
    "Could not save. Please try again."
  ],
  retry: ["重试", "重試", "Try again"]
} as const;
type CampusKey = keyof typeof messages;
const bundle = (column: 0 | 1 | 2) =>
  Object.fromEntries(
    Object.entries(messages).map(([key, values]) => [key, values[column]])
  ) as Record<CampusKey, string>;
export const campusResources = {
  "zh-Hans": { adminCampuses: bundle(0) },
  "zh-Hant": { adminCampuses: bundle(1) },
  en: { adminCampuses: bundle(2) }
};
declare module "@nyaapet/tsz-frontend-core/shared/i18n" {
  interface InterfaceNamespaces {
    adminCampuses: Record<CampusKey, string>;
  }
}
export function useCampusTranslation() {
  return useAdminModuleTranslation("adminCampuses", campusResources);
}
