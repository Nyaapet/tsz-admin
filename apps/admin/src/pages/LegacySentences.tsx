import { SentenceLibrary } from "@/features/sentences/SentenceLibrary";

export function LegacySentencesPage() {
  return <SentenceLibrary />;
}

export function SentencesTrashPage() {
  return <SentenceLibrary trash />;
}
