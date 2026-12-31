import { AdminBootFallback } from "@/i18n/boot";
import {
  createBrowserRouter,
  redirect,
  replace,
  type RouteObject
} from "react-router-dom";
import { RouteErrorPage } from "@/pages/RouteError";
import { RootProviders } from "./providers";
import { ADMIN_PAGE_ROUTES } from "@/lib/adminPageRoutes";

/** Shared by browser routing and MemoryRouter contract tests. */
export const wordRoutes: RouteObject[] = [
  {
    ...ADMIN_PAGE_ROUTES.words,
    lazy: async () => ({
      Component: (await import("@/pages/Words")).WordsPage
    })
  },
  {
    ...ADMIN_PAGE_ROUTES.wordsTrash,
    lazy: async () => ({
      Component: (await import("@/pages/WordsTrash")).WordsTrashPage
    })
  },
  {
    ...ADMIN_PAGE_ROUTES.wordsNewV3,
    loader: () => redirect("/lexicon-next/new")
  },
  {
    ...ADMIN_PAGE_ROUTES.wordsNew,
    loader: () => redirect("/lexicon-next/new")
  },
  {
    ...ADMIN_PAGE_ROUTES.wordWizard,
    lazy: async () => ({
      Component: (await import("@/pages/WordWizardV3")).WordWizardV3Page
    })
  }
];

export const sentenceRoutes: RouteObject[] = [
  {
    ...ADMIN_PAGE_ROUTES.sentencesTrash,
    lazy: async () => ({
      Component: (await import("@/pages/LegacySentences")).SentencesTrashPage
    })
  },
  {
    ...ADMIN_PAGE_ROUTES.legacySentences,
    lazy: async () => ({
      Component: (await import("@/pages/LegacySentences")).LegacySentencesPage
    })
  },
  {
    ...ADMIN_PAGE_ROUTES.sentences,
    loader: ({ request }) => {
      const sentence = new URL(request.url).searchParams.get("sentence");
      return sentence
        ? replace(`/sentences/legacy?${new URLSearchParams({ sentence })}`)
        : null;
    },
    lazy: async () => ({
      Component: (await import("@/pages/Sentences")).SentencesPage
    })
  }
];

// 路由树：RootProviders（Query + 会话恢复）为根 layout，包住登录页与受保护后台壳。
// (console) 分组 → ConsoleLayout 这个 pathless layout route（门禁 + 侧栏 + 顶栏）。
//
// 路由级代码分割：页面与后台壳都走 route.lazy 动态 import，各自成 chunk——
// 登录页不再驮上后台全量代码（词条编辑器、表格等），首屏包显著变小。
// RootProviders 与 RouteErrorPage 保持同步加载：错误兜底页必须在「chunk 加载失败」
// 这种场景下也能渲染，不能自己也依赖异步 chunk。
export const router = createBrowserRouter([
  {
    element: <RootProviders />,
    // 兜底：任一子路由渲染/loader 抛错（含 lazy chunk 加载失败）时渲染此页，
    // 而非 react-router 的空白默认错误页。
    errorElement: (
      <RootProviders>
        <RouteErrorPage />
      </RootProviders>
    ),
    hydrateFallbackElement: <AdminBootFallback />,
    children: [
      {
        path: "/login",
        lazy: async () => ({
          Component: (await import("@/pages/Login")).LoginPage
        })
      },
      {
        // 顶层路由（不进 (console) 门禁壳）：强制改密态 profile 为空、其余接口皆 403，
        // 唯有独立可达的改密页能让被重置的管理员完成改密。
        path: "/change-password",
        lazy: async () => ({
          Component: (await import("@/pages/ChangePassword")).ChangePasswordPage
        })
      },
      {
        lazy: async () => ({
          Component: (await import("@/layouts/ConsoleLayout")).ConsoleLayout
        }),
        children: [
          {
            index: true,
            lazy: async () => ({
              Component: (await import("@/pages/Home")).HomePage
            })
          },
          ...wordRoutes,
          {
            ...ADMIN_PAGE_ROUTES.lexiconStudio,
            lazy: async () => ({
              Component: (await import("@/features/lexicon-studio/StudioPage"))
                .StudioPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.multiSelectReviews,
            lazy: async () => ({
              Component: (
                await import("@/features/multi-select-reviews/Reviews")
              ).MultiSelectReviewsPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.recognition,
            lazy: async () => ({
              Component: (
                await import("@/features/recognition/RecognitionPage")
              ).RecognitionPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.lookupIssues,
            lazy: async () => ({
              Component: (
                await import("@/features/lookup-issues/LookupIssuesPage")
              ).LookupIssuesPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.lexiconNext,
            lazy: async () => ({
              Component: (await import("@/pages/LexiconNext")).LexiconNextPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.aiLedger,
            lazy: async () => ({
              Component: (await import("@/pages/AiLedger")).AiLedgerPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.voices,
            lazy: async () => ({
              Component: (await import("@/pages/Voices")).VoicesPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.dictationBatches,
            lazy: async () => ({
              Component: (await import("@/features/voices/DictationBatches"))
                .DictationBatches
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.voiceLibrary,
            lazy: async () => ({
              Component: (await import("@/pages/Voices")).VoicesPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.wordlists,
            lazy: async () => ({
              Component: (await import("@/pages/WordLists")).WordListsPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.reviews,
            lazy: async () => ({
              Component: (await import("@/pages/Reviews")).ReviewsPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.coins,
            lazy: async () => ({
              Component: (await import("@/pages/Coins")).CoinsPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.myCoins,
            lazy: async () => ({
              Component: (await import("@/pages/MyCoins")).MyCoinsPage
            })
          },
          ...sentenceRoutes,
          {
            ...ADMIN_PAGE_ROUTES.users,
            lazy: async () => ({
              Component: (await import("@/pages/Users")).UsersPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.teacherApplications,
            lazy: async () => ({
              Component: (
                await import("@/features/teacher-certification/TeacherApplications")
              ).TeacherApplicationsPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.permissions,
            lazy: async () => ({
              Component: (
                await import("@/features/permissions/PermissionManagement")
              ).PermissionManagement
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.admins,
            lazy: async () => ({
              Component: (await import("@/pages/Admins")).AdminsPage
            })
          },
          // roles 路由随 RBAC 后端一起待定：页面与请求层留在 pages/Roles.tsx、
          // features/roles 下不动，后端就绪后把这段接回来即可。
          {
            // 个人设置：入口在顶栏头像菜单，不进侧栏（侧栏由后端菜单权限驱动）。
            ...ADMIN_PAGE_ROUTES.profileSettings,
            lazy: async () => ({
              Component: (await import("@/pages/ProfileSettings"))
                .ProfileSettingsPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.registers,
            lazy: async () => ({
              Component: (await import("@/pages/LexiconTaxonomies"))
                .RegistersPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.domains,
            lazy: async () => ({
              Component: (await import("@/pages/LexiconTaxonomies")).DomainsPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.tags,
            lazy: async () => ({
              Component: (await import("@/pages/LexiconTaxonomies")).TagsPage
            })
          },
          {
            ...ADMIN_PAGE_ROUTES.partsOfSpeech,
            lazy: async () => ({
              Component: (await import("@/pages/PartOfSpeechSettings"))
                .PartOfSpeechSettingsPage
            })
          }
        ]
      },
      // 未知路径：显示 404（替代 Next 内置 404），保留错误 URL 而非静默跳回首页，
      // 避免掩盖坏链/拼写错误。
      {
        path: "*",
        lazy: async () => ({
          Component: (await import("@/pages/NotFound")).NotFoundPage
        })
      }
    ]
  }
]);
