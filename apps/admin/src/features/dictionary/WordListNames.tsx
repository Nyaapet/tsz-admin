import type { ReactNode } from "react";
import type { EntryNameVariantV3 } from "@tsz/types";
import { useLexiconListTranslation } from "./i18n/list";

export function WordListNames({
  fallbackName,
  variants,
  annotation,
  kindLabel,
  renderName,
  showDialectLabel
}: {
  renderName?: (text: string) => ReactNode;
  showDialectLabel?: boolean;
  fallbackName: string;
  variants?: EntryNameVariantV3[];
  annotation?: string | null;
  kindLabel: string;
}) {
  const { t } = useLexiconListTranslation();
  const names = variants?.length
    ? variants
    : [{ text: fallbackName, dialects: [] }];
  return (
    <div className="word-list-names">
      <div className="word-list-name-variants">
        {names.map((name) => {
          const [dialect] = name.dialects;
          return (
            <div className="word-list-name" key={name.text}>
              <span className="tsz-words word-list-name-text">
                {renderName ? renderName(name.text) : name.text}
              </span>
              {annotation ? (
                <sup className="word-list-name-annotation">{annotation}</sup>
              ) : null}
              {name.dialects.length === 1 &&
              (dialect === "uk" || dialect === "us") ? (
                <span
                  className={
                    showDialectLabel
                      ? "lexicon-dialect"
                      : `word-list-dialect-dot word-list-dialect-dot-${dialect}`
                  }
                  role="img"
                  aria-label={
                    dialect === "uk" ? t("spelling_uk") : t("spelling_us")
                  }
                  data-spelling-dialect={dialect}
                >
                  {showDialectLabel && t(`next_spelling_${dialect}`)}
                </span>
              ) : null}
            </div>
          );
        })}
      </div>
      <span className="word-list-type-compact">{kindLabel}</span>
    </div>
  );
}
