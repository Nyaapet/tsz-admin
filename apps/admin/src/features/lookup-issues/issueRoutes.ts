export function issueSearchRoute(term: string): string {
  return `/lexicon-next?${new URLSearchParams({ headword: term })}`;
}

export function issueEntryRoute(
  entryId: string,
  senseId?: string | null
): string {
  const path = `/lexicon-next/${encodeURIComponent(entryId)}`;
  return senseId
    ? `${path}?${new URLSearchParams({ published_sense: senseId })}`
    : path;
}
