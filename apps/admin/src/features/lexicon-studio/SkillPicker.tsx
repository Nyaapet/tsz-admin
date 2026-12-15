import { useId, useState, type KeyboardEvent } from "react";
import {
  BookOpen,
  ClipboardCheck,
  SearchCheck,
  BookOpenCheck,
  GitCompareArrows,
  FilePenLine,
  MessageSquare,
  Sparkles,
  WandSparkles
} from "lucide-react";
import { Button } from "@tsz/ui/admin/display";
import { useStudioT } from "./messages";
import { matchCommands, skills, type Skill } from "./studioAgent";
const icons = {
  status: BookOpen,
  diagnose: SearchCheck,
  review: BookOpenCheck,
  diff: GitCompareArrows,
  check: ClipboardCheck,
  template: FilePenLine,
  preview: Sparkles,
  chat: MessageSquare
};

export function useSkillPicker(
  text: string,
  thread: string,
  enabled: boolean,
  select: (skill: Skill) => void,
  options?: { available: readonly Skill[]; previewHint: string }
) {
  const t = useStudioT();
  const id = useId();
  const [manual, setManual] = useState<string>();
  const [hidden, setHidden] = useState<string>();
  const [cursor, setCursor] = useState(0);
  const slash = /^\/[^\s/]*$/.test(text);
  const choices = matchCommands(slash ? text : "/").filter(
    (skill) => !options || options.available.includes(skill)
  );
  const open =
    enabled &&
    choices.length > 0 &&
    (manual === thread || (slash && hidden !== text));
  const close = () => {
    setManual(undefined);
    setHidden(text);
    setCursor(0);
  };
  function pick(skill: Skill) {
    close();
    select(skill);
  }
  function keyDown(e: KeyboardEvent) {
    if (!open || e.nativeEvent.isComposing) return false;
    switch (e.key) {
      case "ArrowUp":
      case "ArrowDown":
        {
          const next =
            (cursor + choices.length + (e.key === "ArrowUp" ? -1 : 1)) %
            choices.length;
          setCursor(next);
          document
            .getElementById(id + next)
            ?.scrollIntoView?.({ block: "nearest" });
        }
        break;
      case "Escape":
        e.stopPropagation();
        close();
        break;
      case "Enter":
      case "Tab":
        if (e.shiftKey) return false;
        pick(choices[cursor % choices.length]!);
        break;
      default:
        return false;
    }
    e.preventDefault();
    return true;
  }
  return {
    open,
    close,
    accept: () => {
      if (open) pick(choices[cursor % choices.length]!);
    },
    keyDown,
    slash,
    typing() {
      setManual(undefined);
      setHidden(undefined);
      setCursor(0);
    },
    list: open && (
      <div
        role="listbox"
        id={id}
        className="studio-skill-options"
        aria-label={t("skillMenu")}
      >
        {choices.map((key, i) => {
          const f = skills[key],
            Icon = icons[key];
          return (
            <Button
              type="text"
              role="option"
              key={key}
              id={id + i}
              aria-label={t(f.label)}
              aria-selected={i === cursor % choices.length}
              icon={<Icon />}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(key)}
            >
              <span className="studio-skill-name">{t(f.label)}</span>
              <span className="studio-skill-description">
                {options && key === "preview" ? options.previewHint : t(f.hint)}
              </span>
              <span className="studio-skill-command">{f.command}</span>
            </Button>
          );
        })}
      </div>
    ),
    controls: open
      ? {
          "aria-controls": id,
          "aria-activedescendant": id + (cursor % choices.length)
        }
      : {},
    button: (
      <Button
        type="text"
        size="small"
        icon={<WandSparkles />}
        aria-label={t("skillMenu")}
        title={t("skillMenu") + " (/)"}
        aria-haspopup="listbox"
        aria-expanded={open}
        disabled={!enabled}
        onKeyDown={keyDown}
        onClick={() => {
          if (open) close();
          else {
            setManual(thread);
            setCursor(0);
            setHidden(undefined);
          }
        }}
      >
        {t("skillMenu")}
      </Button>
    )
  };
}
