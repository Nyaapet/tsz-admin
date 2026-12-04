import type { CoverageV8Options } from "vitest";

export const vitestProjects = [
  "packages/shared",
  "packages/ui",
  "packages/api-client",
  "packages/voice-editor",
  "apps/admin"
];

export const coverageCollectionConfig = {
  provider: "v8" as const,
  reportsDirectory: "./coverage",
  // 覆盖率聚焦运行时逻辑：各 package + admin 的业务与请求层。
  include: [
    "packages/shared/src/**",
    "packages/frontend-core/src/**",
    "packages/ui/src/**",
    "packages/api-client/src/**",
    "packages/voice-editor/src/**",
    "apps/admin/src/features/**",
    "apps/admin/src/lib/**",
    "apps/admin/src/components/**"
  ],
  exclude: [
    "**/index.ts",
    "**/*.d.ts",
    "**/*.test.*",
    // 纯静态展示 / 装配代码，无逻辑分支。
    // SEO 常量单一来源，纯文案对象无逻辑分支。
    // 根布局渲染 <html>/<body> 装配壳，不纳入单测。
    "apps/admin/src/app/layout.tsx",
    // 定级测试(placement):流程编排(PlacementFlow)与各屏组件已有 jsdom
    // 智能词库已接真实接口:纯逻辑层(mapping/listQuery/labels/editorConstants)
    // 纳入应用覆盖率报告;下面两类仍排除——
    // ① legacy .tsx 表单/表格装配与交互组件:由 WordEditor/pages 冒烟测试保底,
    //    TODO(智能词库): 补组件级交互测试(保存冲突 409、发布 422 详情、关联词选择)后移除;
    //    新版 word-creation 向导包含大量业务分支且已有组件测试，必须纳入覆盖率报告。
    // ② api.ts 是 React Query 薄装配(useQuery/useMutation 包 api.words.*),无业务分支。
    "apps/admin/src/features/dictionary/*.tsx",
    "apps/admin/src/features/dictionary/word-editor/**/*.tsx",
    "apps/admin/src/features/dictionary/api.ts"
  ]
};

export const fullCoverageConfig: CoverageV8Options = {
  ...coverageCollectionConfig,
  reporter: ["text", "html"]
  // 不设百分比门槛：覆盖率报告用来找盲区，不用固定数字替代测试质量审查。
  // 曾对 packages/** 要求 100%，实际促成的是「为凑数补一条弱断言」，
  // 而不是更好的用例设计——报告照出，是否补测由 review 判断。
};

export const shardCoverageConfig: CoverageV8Options = {
  ...coverageCollectionConfig,
  // 覆盖率模式下分片只收集数据，最终 reporter 在 merge 阶段统一执行。
  reporter: []
};
