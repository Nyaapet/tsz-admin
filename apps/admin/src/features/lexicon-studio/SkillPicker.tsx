import { useState } from "react";
import { useCommandList } from "@nyaapet/ui/admin/controls";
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
import { Button } from "@nyaapet/ui/admin/display";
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

  const [manual, setManual] = useState<string>();
  const [hidden, setHidden] = useState<string>();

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
    menu.reset();
  };
  function pick(skill: Skill) {
    close();
    select(skill);
  }
  const menu = useCommandList({
    open,
    label: t("skillMenu"),
    onSelect: pick,
    onClose: close,
    items: choices.map((key) => {
      const f = skills[key],
        Icon = icons[key];
      return {
        value: key,
        label: t(f.label),
        icon: <Icon />,
        description:
          options && key === "preview" ? options.previewHint : t(f.hint),
        shortcut: f.command
      };
    })
  });
  const { keyDown } = menu;
  return {
    ...menu,
    close,
    slash,
    typing() {
      setManual(undefined);
      setHidden(undefined);
      menu.reset();
    },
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
            menu.reset();
            setHidden(undefined);
          }
        }}
      >
        {t("skillMenu")}
      </Button>
    )
  };
}
