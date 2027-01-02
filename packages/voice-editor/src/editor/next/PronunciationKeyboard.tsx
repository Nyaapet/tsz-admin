import { useSyncExternalStore, useMemo } from "react";
import { ChevronDownIcon, ChevronUpIcon, KeyboardIcon } from "lucide-react";
import { Button } from "@nyaapet/ui/admin/display";
import { Segmented } from "@nyaapet/ui/admin/forms";
import type { PronunciationDialog, PronunciationKeyboardMode } from "../dialog";
import { useVoiceEditorTranslation } from "../i18n";

export const commonSymbols = [
  "ə",
  "æ",
  "ɪ",
  "ʌ",
  "ɑː",
  "ɔː",
  "ʊ",
  "ŋ",
  "θ",
  "ð"
];
const groups = {
  common: commonSymbols,
  single: ["iː", "ɪ", "ɛ", "æ", "ʌ", "ɑː", "ɒ", "ɔː", "ʊ", "uː", "ɜː", "ə"],
  double: ["eɪ", "aɪ", "ɔɪ", "əʊ", "aʊ", "ɪə", "eə", "ʊə"],
  consonant: ["ɡ", "ŋ", "θ", "ð", "ʃ", "ʒ", "tʃ", "dʒ"],
  mark: ["ˈ", "ˌ", "ː"]
};
const categories = ["single", "double", "consonant", "mark"] as const;
// 有校验或标注反馈时预留一行，避免最下面的标记键被底栏挡住。
function keyboardViewport(hasNotice: boolean) {
  const media = window.matchMedia?.(
    hasNotice ? "(max-height: 544px)" : "(max-height: 475px)"
  );
  return {
    subscribe(onChange: () => void) {
      media?.addEventListener?.("change", onChange);
      return () => media?.removeEventListener?.("change", onChange);
    },
    matches: () => media?.matches ?? false
  };
}

export function PronunciationKeyboard({
  keyboard,
  onKeyboardChange,
  disabled,
  hasNotice,
  insert
}: Pick<PronunciationDialog, "keyboard" | "onKeyboardChange"> & {
  disabled?: boolean;
  hasNotice: boolean;
  insert: (symbol: string) => void;
}) {
  const { t } = useVoiceEditorTranslation();
  const viewport = useMemo(() => keyboardViewport(hasNotice), [hasNotice]);
  const low = useSyncExternalStore(
    viewport.subscribe,
    viewport.matches,
    () => false
  );
  const labels = {
    common: t("ipa_frequent"),
    single: t("ipa_single"),
    double: t("ipa_double"),
    consonant: t("ipa_consonant"),
    mark: t("ipa_mark")
  };
  const marks = [
    t("ipa_primary_stress"),
    t("ipa_secondary_stress"),
    t("ipa_length")
  ];
  const expanded = keyboard !== "common";
  const current = keyboard === "all" ? "single" : keyboard;
  const rows: readonly (keyof typeof groups)[] = low
    ? [current]
    : expanded
      ? categories
      : ["common"];
  return (
    <div className="tsz-ipa-keys" role="group" aria-label={t("ipa_keyboard")}>
      <div className="tsz-ipa-key-heading">
        <KeyboardIcon aria-hidden size={20} />
        {t("ipa_keyboard")}
        {!low && (
          <Button
            type="link"
            size="small"
            disabled={disabled}
            aria-expanded={expanded}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => onKeyboardChange(expanded ? "common" : "all")}
            iconPlacement="end"
            icon={expanded ? <ChevronUpIcon /> : <ChevronDownIcon />}
          >
            {expanded ? t("ipa_frequent_only") : t("ipa_all")}
          </Button>
        )}
      </div>
      {low && (
        <Segmented<PronunciationKeyboardMode>
          value={current}
          variant="surface"
          aria-label={t("ipa_keyboard")}
          disabled={disabled}
          options={["common" as const, ...categories].map((value) => ({
            value,
            label: labels[value]
          }))}
          onChange={onKeyboardChange}
        />
      )}
      {rows.map((group) => (
        <div
          className="tsz-ipa-key-row"
          key={group}
          role="group"
          aria-label={labels[group]}
        >
          {!low && expanded && <span>{labels[group]}</span>}
          <div className="tsz-ipa-key-set" data-group={group}>
            {groups[group].map((symbol, index) => (
              <Button
                key={symbol}
                disabled={disabled}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => insert(symbol)}
              >
                <span className="tsz-phonetics">{symbol}</span>
                {group === "mark" && <span>{marks[index]}</span>}
              </Button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
