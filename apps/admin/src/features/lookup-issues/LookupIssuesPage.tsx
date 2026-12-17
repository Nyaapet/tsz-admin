import { api, lookupIssues, useAuthStore, usePermission } from "@/lib/auth";
import type { LookupIssue } from "@tsz/api-client";
import { LookupIssues } from "./LookupIssues";
import { exampleFromPublication } from "./exampleSnapshot";

async function loadExample(issue: LookupIssue): Promise<string[] | null> {
  if (!issue.entry_id || !issue.publication_id || !issue.target_id) return null;
  const state = await api.lexiconNext.publication(issue.entry_id);
  const publication = state.current;
  return publication
    ? exampleFromPublication(publication, issue.publication_id, issue.target_id)
    : null;
}

async function findPublications(issue: LookupIssue, headword: string) {
  const entries = issue.entry_id
    ? [await api.lexiconNext.workspaceEntry(issue.entry_id)]
    : headword
      ? (
          await api.lexiconNext.workspaceList({
            headword,
            target_language: "en",
            medium_locale: "zh-Hans",
            status: "published",
            page: 1,
            page_size: 20
          })
        ).items
      : [];
  const results = await Promise.all(
    entries
      .filter((entry) => entry.status === "published")
      .map(async (entry) => {
        const state = await api.lexiconNext.publication(entry.id);
        return state.status === "published" && state.current
          ? {
              entryId: entry.id,
              publicationId: state.current.id,
              headword: entry.headword
            }
          : null;
      })
  );
  return results.filter((result) => result !== null);
}

export function LookupIssuesPage() {
  const currentAdminId = useAuthStore((state) => state.profile?.id);
  return (
    <LookupIssues
      requests={lookupIssues}
      canEdit={usePermission("words.edit")}
      currentAdminId={currentAdminId}
      findPublications={findPublications}
      loadExample={loadExample}
    />
  );
}
