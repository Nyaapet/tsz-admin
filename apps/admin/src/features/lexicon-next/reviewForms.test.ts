import { expect, it } from "vitest";
import {
  commonFormFixture,
  formsFixture,
  UUIDS
} from "../dictionary/word-creation-v3/fixtures";
import { reviewFormGroups, applicableGroups } from "./reviewForms";
it("按具体词形而非拼写关联专用组，保留没有分组的历史词形", () => {
  const forms = [
    commonFormFixture(),
    commonFormFixture({ id: UUIDS.form_2, spelling: "centre" }),
    commonFormFixture({ id: "legacy" })
  ];
  const rows = formsFixture({
    forms,
    groups: forms.slice(0, 2).map((f, i) => ({
      id: "group" + i,
      is_regular: true,
      scope: i ? "dedicated" : "general",
      members: [{ id: "member" + i, form_id: f.id }]
    }))
  }).pos[0]!;
  const groups = reviewFormGroups(rows);
  expect(groups.flatMap((g) => g.forms.map((f) => f.id))).toEqual(
    forms.map((f) => f.id)
  );
  expect(applicableGroups(groups, ["group1"]).map((g) => g.id)).toEqual([
    "group1",
    "group0"
  ]);
  expect(applicableGroups(groups, ["expired"]).map((g) => g.id)).toEqual([
    "group0"
  ]);
  expect(applicableGroups(groups, []).map((g) => g.id)).toEqual(["group0"]);
});
it("同组同类型的同拼写词形保留第 2 步序号，单个同类型词形不显示序号", () => {
  const forms = [
    commonFormFixture(),
    commonFormFixture({ id: UUIDS.form_2 }),
    commonFormFixture({ id: "other", form_type: "plural" })
  ];
  const pos = formsFixture({
    forms,
    groups: [
      {
        id: "g",
        scope: "general",
        is_regular: false,
        members: forms.map((f, n) => ({ form_id: f.id, id: "m" + n }))
      }
    ]
  }).pos[0]!;
  const [group] = reviewFormGroups(pos);
  expect(group!.forms.map((f) => f.ordinal)).toEqual([1, 2, undefined]);
});
