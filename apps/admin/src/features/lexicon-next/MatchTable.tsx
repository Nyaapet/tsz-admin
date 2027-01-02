import type { ReactNode } from "react";
import { ResultGrid } from "@nyaapet/ui/admin/controls";
import "./matches.css";

export function MatchTable({
  labelledBy,
  paged,
  headers,
  rows
}: {
  labelledBy: string;
  paged?: boolean;
  headers: readonly [string, string, string, string, string];
  rows: readonly {
    id: string;
    status?: ReactNode;
    name: ReactNode;
    description?: ReactNode;
    category?: ReactNode;
    actions?: ReactNode;
  }[];
}) {
  return (
    <ResultGrid
      aria-labelledby={labelledBy}
      rows={rows}
      rowKey={(row) => row.id}
      classNames={{
        root: paged
          ? "lexicon-next-matches lexicon-next-paged"
          : "lexicon-next-matches",
        header: "lexicon-match-columns",
        row: "lexicon-match-row"
      }}
      columns={[
        {
          key: "status",
          title: headers[0],
          render: (row) => row.status,
          className: "lexicon-match-status"
        },
        {
          key: "name",
          title: headers[1],
          render: (row) => row.name,
          className: "lexicon-match-name"
        },
        {
          key: "description",
          title: headers[2],
          render: (row) => row.description,
          className: "lexicon-match-gloss"
        },
        {
          key: "category",
          title: headers[3],
          render: (row) => row.category,
          className: "lexicon-match-pos"
        },
        {
          key: "actions",
          title: headers[4],
          render: (row) => row.actions,
          className: "lexicon-next-match-actions"
        }
      ]}
    />
  );
}
