import { SectionAI } from "./GenerationActions";
import { useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { BookOpen } from "lucide-react";
import type {
  NextPublication,
  WordRelationWritableV3,
  WordSenseWritableV3
} from "@tsz/types";
import { Alert, Button } from "@tsz/ui/admin/display";
import { AdminControls } from "@tsz/ui/admin/context";
import { useAuthStore } from "@/lib/auth";
import type { LexiconNextRequests } from "@/pages/LexiconNext";
import type {
  RelatedSuggestionsSource,
  RelatedWordChoice
} from "@/features/dictionary/relatedSuggestions";
import { V3RelationsGrid } from "@/features/dictionary/word-creation-v3/components/V3RelationsGrid";
import { groupRelations } from "@/features/dictionary/word-creation-v3/relationGroups";
import { SenseSection } from "@/features/dictionary/word-creation-v3/components/V3SenseSection";
import { useLexiconEditorTranslation } from "@/features/dictionary/i18n/editor";
import { relationLabel } from "@/features/dictionary/word-creation-v3/presentation";
import { entrySenseChoice } from "./entrySenseChoice";
import { SenseEmptyState } from "./SenseEmptyState";

async function publishedChoice(
  id: string,
  requests: LexiconNextRequests,
  target: string,
  medium: string
): Promise<RelatedWordChoice | undefined> {
  const state = await requests.publication(id);
  if (state.status !== "published" || !state.current) return undefined;
  const choice = entrySenseChoice(
    { id, draft: state.current.snapshot.draft },
    target,
    medium
  );
  return {
    ...choice,
    status: "published",
    publicationId: state.current.id,
    senses: choice.senses.map((sense) => ({ ...sense, status: "published" }))
  };
}

function useTargets(
  rows: WordRelationWritableV3[],
  requests: LexiconNextRequests,
  target: string,
  medium: string
) {
  const actor = useAuthStore((state) => state.profile?.id);
  const targets = [
    ...new Map(
      rows.flatMap((row) =>
        row.target_word_id
          ? [
              [
                `${row.relation === "contrast"}:${row.target_word_id}`,
                {
                  id: row.target_word_id,
                  contrast: row.relation === "contrast"
                }
              ] as const
            ]
          : []
      )
    ).values()
  ];
  const queries = useQueries({
    queries: targets.map(({ id, contrast }) => ({
      queryKey: [
        "admin-lexicon-next",
        "relation-target",
        actor,
        id,
        contrast,
        target,
        medium
      ],
      queryFn: async () => {
        const choice = contrast
          ? await publishedChoice(id, requests, target, medium)
          : entrySenseChoice(await requests.get(id), target, medium);
        if (!choice) throw new Error("关联词未发布");
        return { choice, contrast };
      },
      retry: false
    }))
  });
  return {
    choices: queries.flatMap((query) => (query.data ? [query.data] : [])),
    failed: queries.some((query) => query.isError),
    retry: () => {
      for (const query of queries) if (query.isError) void query.refetch();
    }
  };
}

export function Relations({
  rows,
  entryId,
  senseId,
  target,
  medium,
  requests,
  disabled,
  contrastsAvailable = false,
  onChange
}: {
  rows: WordRelationWritableV3[];
  entryId: string;
  senseId: string;
  target: string;
  medium: string;
  requests: LexiconNextRequests;
  disabled: boolean;
  contrastsAvailable?: boolean;
  onChange: (
    update: (rows: WordRelationWritableV3[]) => WordRelationWritableV3[]
  ) => void;
}) {
  const { t } = useLexiconEditorTranslation();
  const [collapsed, setCollapsed] = useState(false);
  const actor = useAuthStore((state) => state.profile?.id);
  const targets = useTargets(rows, requests, target, medium);
  const relatedSource: RelatedSuggestionsSource = {
    key: ["admin-lexicon-next", "relations", actor ?? "", target, medium],
    suggestions: async (query, exclude) => {
      const page = await requests.list({
        target_language: "en",
        medium_locale: medium,
        headword: query,
        page_size: 4
      });
      return Promise.all(
        page.items
          .filter((entry) => entry.id !== exclude)
          .slice(0, 3)
          .map(async (entry) =>
            entrySenseChoice(await requests.get(entry.id), target, medium)
          )
      );
    },
    senses: async (id) => ({
      entry_id: id,
      senses: entrySenseChoice(await requests.get(id), target, medium).senses
    })
  };
  const contrastSource: RelatedSuggestionsSource = {
    key: [
      "admin-lexicon-next",
      "contrast-relations",
      actor ?? "",
      target,
      medium
    ],
    suggestions: async (query, exclude) => {
      const page = await requests.workspaceList({
        target_language: "en",
        medium_locale: medium,
        headword: query,
        status: "published",
        page_size: 4
      });
      const choices = await Promise.all(
        page.items
          .filter((entry) => entry.id !== exclude)
          .slice(0, 3)
          .map((entry) => publishedChoice(entry.id, requests, target, medium))
      );
      return choices.filter((choice): choice is RelatedWordChoice =>
        Boolean(choice)
      );
    },
    senses: async (id, publicationId) => {
      const choice = await publishedChoice(id, requests, target, medium);
      if (!choice || (publicationId && choice.publicationId !== publicationId))
        throw new Error("对照词义已更新，请重新选择");
      return {
        entry_id: id,
        publication_id: choice.publicationId,
        senses: choice.senses
      };
    }
  };
  const snapshots = Object.fromEntries(
    rows.flatMap((row) => {
      const word = targets.choices.find(
        (item) =>
          item.choice.word_id === row.target_word_id &&
          item.contrast === (row.relation === "contrast")
      )?.choice;
      if (!word) return [];
      return [
        [
          row.id,
          {
            headword: word.headword,
            gloss:
              row.relation === "contrast" &&
              row.target_publication_id &&
              row.target_publication_id !== word.publicationId
                ? "对照词义已更新，请重新选择"
                : (word.senses.find(
                    (sense) => sense.sense_id === row.target_sense_id
                  )?.gloss ?? "")
          }
        ]
      ];
    })
  );
  const sense: WordSenseWritableV3 = {
    id: senseId,
    sub_pos: "",
    level: "A1",
    depends_on_context: false,
    definitions: [],
    sentences: [],
    relations: rows
  };
  return (
    <SenseSection
      headerAction={<SectionAI section="relations" disabled={disabled} />}
      label={t("related_words")}
      count={groupRelations(rows).length}
      unit="项"
      collapsed={collapsed}
      onToggle={() => setCollapsed(!collapsed)}
    >
      {targets.failed && (
        <Alert
          type="error"
          title="关联词读取失败"
          action={<Button onClick={targets.retry}>重试</Button>}
        />
      )}
      <AdminControls componentDisabled={disabled}>
        <V3RelationsGrid
          key={`${target}:${medium}`}
          sense={sense}
          posIndex={0}
          senseIndex={0}
          currentWordId={entryId}
          includeContrasts={contrastsAvailable}
          relatedSource={relatedSource}
          contrastSource={contrastSource}
          relationDisplaySnapshots={snapshots}
          renderEmpty={(type) => (
            <SenseEmptyState
              icon={BookOpen}
              description={t(`relations_empty_${type}`)}
            />
          )}
          idFactory={() => crypto.randomUUID()}
          change={(mutation) => {
            if (disabled) return;
            onChange((current) => {
              const draft = {
                sense_groups: [],
                pos: [
                  {
                    pos_id: "relations",
                    grammar_structures: [],
                    senses: [{ ...sense, relations: structuredClone(current) }]
                  }
                ]
              };
              mutation(draft);
              return draft.pos[0]!.senses[0]!.relations;
            });
          }}
        />
      </AdminControls>
    </SenseSection>
  );
}

export function RelationsPreview({
  frozenTargets,
  rows,
  target,
  medium,
  requests
}: {
  rows: WordRelationWritableV3[];
  frozenTargets?: NextPublication["snapshot"]["relation_targets"];
  target: string;
  medium: string;
  requests: LexiconNextRequests;
}) {
  const { t } = useLexiconEditorTranslation();
  const targets = useTargets(
    frozenTargets ? [] : rows,
    requests,
    target,
    medium
  );
  if (!rows.length) return null;
  return (
    <section aria-label={t("related_words")}>
      <h4>{t("related_words")}</h4>
      {targets.failed && (
        <Alert
          type="error"
          title="关联词读取失败"
          action={<Button onClick={targets.retry}>重试</Button>}
        />
      )}
      {(["derivative", "synonym", "antonym", "contrast"] as const).map(
        (kind) => {
          const group = rows.filter((row) => row.relation === kind);
          return group.length ? (
            <div key={kind}>
              <strong>{relationLabel(kind, t)}</strong>
              <ul>
                {group.map((row) => {
                  const word = targets.choices.find(
                    (item) =>
                      item.choice.word_id === row.target_word_id &&
                      item.contrast === (row.relation === "contrast")
                  )?.choice;
                  const frozen = frozenTargets?.find(
                    (v) =>
                      v.entry_id === row.target_word_id &&
                      v.sense_id === row.target_sense_id
                  );
                  const gloss =
                    frozen?.gloss ??
                    (row.relation === "contrast" &&
                    row.target_publication_id &&
                    row.target_publication_id !== word?.publicationId
                      ? "对照词义已更新，请重新选择"
                      : word?.senses.find(
                          (sense) => sense.sense_id === row.target_sense_id
                        )?.gloss) ??
                    row.pending_target_gloss;
                  return (
                    <li key={row.id}>
                      <span className="tsz-words">
                        {frozen?.forms.find((form) => form.locale === target)
                          ?.text ??
                          frozen?.forms.find((form) => form.locale === "en")
                            ?.text ??
                          frozen?.headword ??
                          word?.headword ??
                          row.pending_target_headword ??
                          "关联词读取中"}
                      </span>
                      {gloss && ` · ${gloss}`} · {row.score}%
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null;
        }
      )}
    </section>
  );
}
