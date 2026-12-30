# 管理员列表固定列修复与「更多」菜单统一

> 复现基线为 `origin/main` 的 `dc768c22`。下列复现步骤针对修改前的版本。页面验收使用本地预览数据。

**目标**　横向滚动时，左右固定列始终遮住下方文字，原按钮仍可继续用键盘操作。管理员列表与用户管理列表的「更多」使用相同的菜单样式和触发方式，悬停即可展开。

**方案**　在账号列表共用样式中，让焦点行和悬停行使用相同的不透明表格底色。保留选中行底色、列宽和表格内横滚。

**技术栈**　Node 24.19.0、pnpm 10.33.0、Vite、React、`AdminTable`、CSS、Vitest。

**依据**　[界面规范的表格要求](../../../apps/admin/style.md#L142) 与 [管理员列表窄窗口约定](2026-12-26-admin-management-ui.md#L28)。

## 复现记录

1. 运行 `VITE_ADMIN_MOCK=1 pnpm --filter @tsz/admin exec vite --host 127.0.0.1 --port 45271 --strictPort`，用 Codex 内置浏览器打开 `http://127.0.0.1:45271/admins`，选择中文默认列，窗口设为 1240 × 900。
2. 表格停在最左端。点击第三行已禁用账号的「更多」，按 Esc 或再次点击同一按钮收起菜单。将鼠标移到第一行，不点击。
3. 第三行的「已禁用」透到「设置权限」下方。移回第三行即消失，再移开可重复触发。向右横滚到底，「账号状态」完整显示，左侧「管理员」列则透出「普通管理员」。

### 原因与边界

- 此时表格内容宽 1150px，可视宽约 1071px，固定操作列覆盖约 79px。1210px 窗口采用紧凑布局，1440px 窗口能放下所有默认列，两种情况下均未出现文字重叠。
- 修复前，[账号列表的焦点样式](../../../apps/admin/src/components/AccountList.css#L253) 给单元格应用半透明的 `--ui-color-fill-alter`，浅色实测为 `rgba(90, 90, 110, 0.055)`。鼠标在同一行时，[公共悬停样式](../../../packages/ui/src/admin/appearance.css#L375) 使用不透明的 `--ui-color-table-fill`，因此仅悬停不会复现。
- 仅调列宽会遗漏其他可横滚布局。提高层级仍会透字，清除焦点会破坏键盘操作。按现有规范保留表内滚动，窄窗口下仍可能需要横滚才能看全状态。若另有默认完整展示的需求，可按表格可用宽度提前启用紧凑列宽。

## 实施范围与验收

管理员列表和用户列表共用 [AccountList.css](../../../apps/admin/src/components/AccountList.css#L222) 的菜单宽度和行底色规则。保留公共表格、列设置、断点、接口和焦点管理。

| 检查场景                             | 通过标准                                               |
| ------------------------------------ | ------------------------------------------------------ |
| 1240px，菜单关闭后焦点与鼠标分处两行 | 右侧固定列不透字，两行各自保持连续底色                 |
| 横向滚动至中间及最右                 | 两端均不透字，滚至最右能看全状态，整页不横滚           |
| Tab 聚焦、Esc 收起、取消编辑昵称     | 焦点正确保留或归还，键盘焦点框可见                     |
| 1210px、1240px、1440px，浅色和深色   | 表头、普通行、悬停和焦点行底色正常，布局保持原样       |
| `/users` 打开和关闭用户详情          | 选中行、头像指示器和固定列底色一致，关闭后高亮正确恢复 |

### 任务 1　统一焦点行和悬停行底色

- [x] 用上述步骤记录修复前失败场景。修复前，`pnpm check:admin-ui` 和当时的 67 个相关测试均通过。固定列对文字的实际遮挡效果需在浏览器中验证。
- [x] 将 `tr:hover > td` 和 `tr:focus-within > td` 共用的背景改为 `var(--ui-color-table-fill)`。保留选中行 `--ui-color-selected`。
- [x] 移除过时的 `.ui-table-cell-fix-left` 和 `.ui-table-cell-fix-right` 规则。实际类名以 `-fix-start` 和 `-fix-end` 结尾，整行规则已经覆盖两端。
- [x] 在内置浏览器检查 1210px、1240px、1440px 桌面布局，复测 1240px 下横滚起点、中间、终点和菜单焦点归还，确认用户详情选中行与头像底色一致。

### 任务 2　按用户管理列表统一「更多」菜单

- [x] [管理员列表](../../../apps/admin/src/features/admins/AdminManagement.tsx#L391) 和 [用户列表](../../../apps/admin/src/features/users/UserManagement.tsx#L286) 共用 `account-list-action-menu`。最小宽度 166px，按文案伸展。移除管理员的额外内边距、圆角、背景和阴影覆盖，解除用户菜单对词库样式的依赖。
- [x] 复用用户菜单的编辑与启禁用图标，重置密码使用钥匙图标。两页保留原有权限和确认弹窗。
- [x] 两页使用 `Dropdown` 的 `hover` 和 `click` 触发方式。悬停即可展开，继续点击按钮或移入菜单时保持展开，移出后关闭。普通聚焦不展开，回车展开，Esc 关闭并归还键盘焦点。
- [x] 进入菜单后快速选择操作时，忽略弹窗打开后才执行的悬停展开回调。取消弹窗后焦点回到对应行，菜单保持关闭。
- [x] 在内置浏览器对比两页浅色与深色菜单。两页使用 14px 图标、36px 菜单项行高、4px 容器内边距和 12px 圆角。
- [x] 在 [管理员列表测试](../../../apps/admin/src/features/admins/AdminManagement.test.tsx#L336) 补充菜单图标及分隔符、焦点行两端背景和悬停用例。在 [用户列表测试](../../../apps/admin/src/features/users/UserManagement.test.tsx#L451) 验证快速选择后的菜单状态。

复查命令为 `pnpm check:admin-ui` 和 `pnpm test apps/admin/src/components/AdminTable.test.tsx apps/admin/src/features/admins/AdminManagement.test.tsx apps/admin/src/features/users/UserManagement.test.tsx`。
