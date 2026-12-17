import type { NextPublication } from "@tsz/types";

export function exampleFromPublication(
  publication: NextPublication,
  publicationId: string,
  sentenceId: string
): string[] | null {
  if (publication.id !== publicationId) return null;
  const sentence = publication.snapshot.sentence_resources.find(
    (item) => item.id === sentenceId
  );
  return (
    sentence?.draft.variants
      .flatMap((variant) => [
        variant.content.text,
        ...variant.translations.map((translation) => translation.content.text)
      ])
      .filter(Boolean) ?? null
  );
}
