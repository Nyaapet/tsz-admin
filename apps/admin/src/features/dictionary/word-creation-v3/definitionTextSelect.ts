import type { SelectProps } from "@nyaapet/ui/admin/forms";

export const DEFINITION_TEXT_SELECT_PROPS = {
  className: "word-definition-text-select",
  classNames: { popup: { root: "word-definition-text-options" } },
  variant: "borderless",
  suffixIcon: null,
  popupMatchSelectWidth: false,
  popupAlign: {
    points: ["tc", "bc"],
    overflow: { adjustX: true, adjustY: true, shiftX: true }
  }
} satisfies SelectProps;
