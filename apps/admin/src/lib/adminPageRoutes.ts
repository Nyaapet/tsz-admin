import { matchRoutes } from "react-router-dom";
import type { AdminProfile } from "@tsz/types";
import { hasAdminPermission, hasAnyAdminPermission } from "@tsz/shared/auth";

const voiceRouteHandle = {
  anyPermission: ["words.access", "sentences.access", "speech.global_dubbing"]
} as const;

/** Router、直链守卫与已落地菜单共用路径及页面权限。匹配采用 Router 默认语义。 */
export const ADMIN_PAGE_ROUTES = {
  aiLedger: { path: "ai-ledger", handle: { superOnly: true } },
  wordlists: { path: "wordlists", handle: { permission: "wordlists.access" } },
  reviews: { path: "reviews", handle: { permission: "wordlists.access" } },
  coins: { path: "coins", handle: { permission: "coins.access" } },
  myCoins: { path: "account/coins", handle: {} },
  lexiconStudio: {
    path: "lexicon-next/studio",
    handle: { anyPermission: ["words.edit"] }
  },
  multiSelectReviews: {
    path: "lexicon-next/multi-select-reviews",
    handle: { permission: "words.access" }
  },
  recognition: {
    path: "lexicon-next/recognition",
    handle: { anyPermission: ["words.edit", "words.publish"] }
  },
  lookupIssues: {
    path: "lexicon-next/lookup-issues",
    handle: { permission: "words.access" }
  },
  lexiconNextNew: {
    path: "lexicon-next/new",
    handle: { permission: "words.create" }
  },
  lexiconNext: {
    path: "lexicon-next/:entryId?",
    handle: { permission: "words.access" }
  },
  words: { path: "words", handle: { permission: "words.access" } },
  wordsTrash: { path: "words/trash", handle: { permission: "words.access" } },
  wordsNewV3: { path: "words/new/v3", handle: { permission: "words.create" } },
  wordsNew: { path: "words/new", handle: { permission: "words.create" } },
  wordWizard: {
    path: "words/:wordId/v3/wizard/:step",
    handle: { permission: "words.access" }
  },
  sentencesTrash: {
    path: "sentences/trash",
    handle: { permission: "sentences.access" }
  },
  legacySentences: {
    path: "sentences/legacy",
    handle: { anyPermission: ["sentences.access", "sentences.read_published"] }
  },
  sentences: {
    path: "sentences",
    handle: { permission: "sentences.access" }
  },
  voices: { path: "voices", handle: voiceRouteHandle },
  dictationBatches: {
    path: "voices/dictation-batches",
    handle: { superOnly: true }
  },
  voiceLibrary: { path: "voices/library", handle: voiceRouteHandle },
  users: { path: "users", handle: { permission: "users.access" } },
  teacherApplications: {
    path: "teacher-applications",
    handle: { permission: "teacherapply.access" }
  },
  permissions: { path: "permissions", handle: { superOnly: true } },
  admins: { path: "admins", handle: { superOnly: true } },
  profileSettings: { path: "settings/profile", handle: {} },
  registers: {
    path: "words/registers",
    handle: { permission: "lexicon_settings.access" }
  },
  domains: {
    path: "words/domains",
    handle: { permission: "lexicon_settings.access" }
  },
  tags: {
    path: "words/tags",
    handle: { permission: "lexicon_settings.access" }
  },
  partsOfSpeech: {
    path: "settings/parts-of-speech",
    handle: { permission: "lexicon_settings.access" }
  }
} as const;

export function canVisitAdminRoute(
  profile: AdminProfile | null,
  pathname: string
): boolean {
  if (!profile) return false;
  const matches = matchRoutes(
    [{ path: "/", handle: {} }, ...Object.values(ADMIN_PAGE_ROUTES)],
    pathname
  );
  if (!matches) return false;
  const handle = matches.at(-1)?.route.handle as
    | {
        permission?: string;
        anyPermission?: readonly string[];
        superOnly?: boolean;
      }
    | undefined;
  if (handle?.superOnly) return profile.role === "super_admin";
  if (handle?.anyPermission)
    return hasAnyAdminPermission(profile, handle.anyPermission);
  return !handle?.permission || hasAdminPermission(profile, handle.permission);
}
