export function issueSearchRoute(term: string): string {
  return `/lexicon-next?${new URLSearchParams({ headword: term })}`;
}

export function issueEntryRoute(
  entryId: string,
  meaningId?: string | null
): string {
  const path = `/lexicon-next/${encodeURIComponent(entryId)}`;
  return meaningId
    ? `${path}?${new URLSearchParams({ published_meaning: meaningId })}`
    : path;
}
