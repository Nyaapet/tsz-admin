import { useEffect, useState } from "react";
import type { NextStudioThreadSummary, NextStudioThreadPage } from "@tsz/types";
import { Alert, Button, Skeleton } from "@tsz/ui/admin/display";
import { MessageSquare, Pin } from "lucide-react";
import type { Scale, ThreadIndex } from "./scale";
import { pageSize } from "./scale";
import { useStudioT } from "./messages";

export interface RemoteList {
  index: ThreadIndex;
  fetch: Scale["threads"];
  pending?: string;
  deleting: string[];
  more: () => void;
  loadingMore: boolean;
  open: (row: NextStudioThreadSummary, search: boolean) => void;
}

export function RemoteThreads({
  remote,
  term,
  archived,
  loaded,
  hasLocal
}: {
  remote: RemoteList;
  term: string;
  archived: boolean;
  loaded: Set<string>;
  hasLocal: boolean;
}) {
  const t = useStudioT();
  const [result, setResult] = useState<{
    term: string;
    page: NextStudioThreadPage;
  }>();
  const [request, setRequest] = useState({ term: "", page: 1 });
  const [failure, setFailure] = useState<string>();
  const page = request.term === term ? request.page : 1;
  const { fetch, index } = remote;
  useEffect(() => {
    if (!term) {
      setResult(undefined);
      if (request.term) setRequest({ term: "", page: 1 });
      return;
    }
    if (request.term !== term) {
      setRequest({ term, page: 1 });
      return;
    }
    const controller = new AbortController();
    setFailure(undefined);
    const timer = setTimeout(() => {
      void fetch({ page, page_size: pageSize, q: term }, controller.signal)
        .then((next) => {
          if (controller.signal.aborted) return;
          setResult((previous) => {
            if (page === 1 || previous?.term !== term)
              return { term, page: next };
            const rows = new Map(previous.page.items.map((r) => [r.id, r]));
            for (const r of next.items) rows.set(r.id, r);
            return { term, page: { ...next, items: [...rows.values()] } };
          });
        })
        .catch(() => {
          if (!controller.signal.aborted) setFailure(term);
        });
    }, 65);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [term, page, request, fetch]);
  const search = result?.term === term ? result.page : undefined;
  const rows = (term ? (search?.items ?? []) : index.items).filter(
    (r) =>
      !remote.deleting.includes(r.id) &&
      !index.deleted.has(r.id) &&
      !loaded.has(r.id) &&
      (term || r.archived === archived)
  );
  const loading = term ? search?.page !== page : remote.loadingMore;
  const hasMore = term
    ? search && search.total > search.page * pageSize
    : index.refresh || index.total > index.page * pageSize;
  return (
    <>
      {rows.map((row) => (
        <div key={row.id} className="studio-row studio-template-row">
          <Button
            type="text"
            onClick={() => remote.open(row, !!term)}
            loading={remote.pending === row.id}
            icon={row.pinned ? <Pin /> : <MessageSquare />}
            title={row.title || t("newChat")}
          >
            <span className="studio-version">
              <span>{row.title || t("newChat")}</span>
              <small>
                {row.archived ? t("archived") + " · " : ""}
                {row.match_index != null
                  ? t("matchAt", { count: row.match_index + 1 }) + " · "
                  : null}
                {row.match_text || t("roundCount", { count: row.turn_count })}
              </small>
            </span>
          </Button>
        </div>
      ))}
      {failure === term ? (
        <Alert
          type="error"
          title={t("searchFailed")}
          action={
            <Button onClick={() => setRequest({ term, page })}>
              {t("retry")}
            </Button>
          }
        />
      ) : loading && term ? (
        <Skeleton active paragraph={{ rows: 2 }} />
      ) : hasMore ? (
        <Button
          type="link"
          loading={!!loading}
          onClick={() =>
            term ? setRequest({ term, page: page + 1 }) : remote.more()
          }
        >
          {t("resultsMore")}
        </Button>
      ) : !rows.length && !hasLocal ? (
        <p>{t(term ? "noMatches" : archived ? "noArchive" : "emptyChats")}</p>
      ) : null}
    </>
  );
}
