import { memo, useMemo } from "react";
import { Alert } from "@nyaapet/ui/admin/display";
import { auditPreview, levels } from "./graded";
import { useStudioT } from "./messages";
export const GradedPreview = memo(function GradedPreview({
  answer,
  question
}: {
  answer: string;
  question: string;
}) {
  const t = useStudioT();
  const { data, counts, issues, valid } = useMemo(
    () => auditPreview(answer, question),
    [answer, question]
  );
  return (
    <div className="studio-check">
      {data && (
        <div className="studio-counts">
          <strong>{data.word}</strong>
          <span>{t("counts", counts)}</span>
        </div>
      )}
      <Alert
        type={valid ? "info" : "warning"}
        title={t(valid ? "checked" : "issues")}
        description={
          valid ? (
            t("manual")
          ) : (
            <ul>
              {issues.slice(0, 10).map((v, i) => (
                <li key={i}>
                  {v.at} · {t(v.code)}
                </li>
              ))}
              {issues.length > 10 && (
                <li>
                  <details>
                    <summary>
                      {t("moreIssues", { count: issues.length - 10 })}
                    </summary>
                    <ul>
                      {issues.slice(10).map((issue, index) => (
                        <li key={index}>
                          {issue.at} · {t(issue.code)}
                        </li>
                      ))}
                    </ul>
                  </details>
                </li>
              )}
            </ul>
          )
        }
      />
      {data?.groups.map((group, i) => (
        <section key={i} className="studio-grade-group">
          <h3>
            {group.id} · {group.zh}{" "}
            <span lang="en">
              {group.en} · {group.pos}
            </span>
          </h3>
          {group.meanings.map((meaning, j) => (
            <div key={j}>
              <h4>
                {meaning.id} · {t(meaning.kind)} · {meaning.zh}
                {meaning.level && " · " + meaning.level}
              </h4>
              <table>
                <tbody>
                  {levels
                    .filter(
                      (level) =>
                        level !== "Pre-A1" || meaning.definitions[level]
                    )
                    .map((level) => (
                      <tr key={level}>
                        <th scope="row">{level}</th>
                        <td
                          lang="en"
                          data-invalid={issues.some(
                            (issue) => issue.at === meaning.id + " · " + level
                          )}
                        >
                          {meaning.definitions[level] || "—"}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {meaning.examples.map((ex, k) => (
                <div key={k} className="studio-example">
                  <small>
                    {ex.id} → {ex.ref} · {ex.scene}
                    {ex.level && " · " + ex.level}
                  </small>
                  <div lang="en">{ex.en}</div>
                  <div>{ex.zh}</div>
                </div>
              ))}
            </div>
          ))}
        </section>
      ))}
      {!!data?.pending.length && (
        <>
          <h4>{t("needsReview")}</h4>
          <ul>
            {data.pending.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </>
      )}
      <details>
        <summary>{t("sourceData")}</summary>
        <pre>{answer}</pre>
      </details>
    </div>
  );
});
