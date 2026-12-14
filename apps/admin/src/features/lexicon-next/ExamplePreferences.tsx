import type { NextExampleOptions } from "@tsz/types";
import { Card, Space } from "@tsz/ui/admin/display";
import { Checkbox, Input, Select } from "@tsz/ui/admin/forms";
import { exampleLevels } from "./sentenceModel";
import { useFormGenerationTranslation } from "./formGenerationMessages";

export const defaultExampleOptions: NextExampleOptions = {
  levels: [],
  count: 6,
  scene: "",
  requirements: "",
  translate: false
};

export function ExamplePreferences({
  options,
  change,
  disabled
}: {
  options: NextExampleOptions;
  change: (options: NextExampleOptions) => void;
  disabled: boolean;
}) {
  const { t } = useFormGenerationTranslation();
  const patch = (update: Partial<NextExampleOptions>) =>
    change({ ...options, ...update });
  return (
    <Card size="small">
      <details className="example-preferences">
        <summary>
          <span>{t("example_preferences")}</span>
          <span className="example-options-summary">
            {[
              options.levels.join(" / ") || t("example_auto"),
              t("example_quantity", { count: options.count }),
              options.translate ? t("example_translate") : null
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </summary>
        <div className="example-preferences-body">
          <div>{t("example_level")}</div>
          <Space wrap>
            <Checkbox
              checked={!options.levels.length}
              disabled={disabled}
              onChange={() => patch({ levels: [] })}
            >
              {t("example_auto")}
            </Checkbox>
            {exampleLevels.map((level) => (
              <Checkbox
                key={level}
                disabled={disabled}
                checked={options.levels.includes(level)}
                onChange={(e) =>
                  patch({
                    levels: exampleLevels.filter((l) =>
                      l === level
                        ? e.target.checked
                        : options.levels.includes(l)
                    )
                  })
                }
              >
                {level}
              </Checkbox>
            ))}
          </Space>
          <div>{t("example_count")}</div>
          <Space wrap>
            <Select
              aria-label={t("example_count")}
              disabled={disabled}
              value={options.count}
              options={Array.from({ length: 12 }, (_, i) => ({
                value: i + 1,
                label: String(i + 1)
              }))}
              onChange={(count) => patch({ count })}
            />
            <Checkbox
              disabled={disabled}
              checked={options.translate}
              onChange={(e) => patch({ translate: e.target.checked })}
            >
              {t("example_translate")}
            </Checkbox>
          </Space>
          {(["scene", "requirements"] as const).map((key) => (
            <label className="example-option" key={key}>
              <span>{t(`example_${key}`)}</span>
              <Input
                aria-label={t(`example_${key}`)}
                value={options[key]}
                maxLength={500}
                disabled={disabled}
                placeholder={t(`example_${key}_hint`)}
                onChange={(e) => patch({ [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
      </details>
    </Card>
  );
}
