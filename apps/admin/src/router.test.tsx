import { act, render, screen, waitFor } from "@testing-library/react";
import {
  createMemoryRouter,
  Outlet,
  RouterProvider,
  useLocation
} from "react-router-dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/pages/Words", () => ({
  WordsPage: () => <div>words-page</div>
}));
vi.mock("@/pages/WordWizardV3", () => ({
  WordWizardV3Page: () => <div>v3-wizard-page</div>
}));

vi.mock("@/pages/LegacySentences", () => ({
  LegacySentencesPage: () => <div>legacy-sentence-page</div>
}));
vi.mock("@/pages/Sentences", () => ({
  SentencesPage: () => <div>next-sentence-page</div>
}));

import { sentenceRoutes, wordRoutes } from "./router";

function LocationProbe() {
  const location = useLocation();
  return (
    <output data-testid="location">
      {location.pathname}
      {location.search}
    </output>
  );
}

function TestShell() {
  return (
    <>
      <LocationProbe />
      <Outlet />
    </>
  );
}

function renderRoute(initialEntry: string, previousEntry?: string) {
  const router = createMemoryRouter(
    [
      {
        path: "/",
        children: [
          ...wordRoutes,
          ...sentenceRoutes,
          { path: "lexicon-next/new", element: <div>new-lexicon-create</div> },
          { path: "*", element: <div>not-found</div> }
        ],
        element: <TestShell />
      }
    ],
    {
      initialEntries: previousEntry
        ? [previousEntry, initialEntry]
        : [initialEntry]
    }
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe("word route parsing", () => {
  it.each(["/words/new", "/words/new?kind=word", "/words/new?kind=phrase"])(
    "keeps every product creation entry on the unified page: %s",
    async (entry) => {
      const router = renderRoute(entry);

      expect(await screen.findByText("new-lexicon-create")).toBeInTheDocument();
      expect(router.state.location.pathname).toBe("/lexicon-next/new");
    }
  );

  it("redirects the old V3 creation deep link to the unified page", async () => {
    const router = renderRoute("/words/new/v3");

    expect(await screen.findByText("new-lexicon-create")).toBeInTheDocument();
    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/lexicon-next/new")
    );
  });

  it("resolves the V3 wizard deep link", async () => {
    renderRoute("/words/v3-1/v3/wizard/forms");
    expect(await screen.findByText("v3-wizard-page")).toBeInTheDocument();
  });

  it("旧向导路径已下线，落到 404 而不是静默跳回某个编辑器", async () => {
    renderRoute("/words/v2-1/wizard/forms");
    expect(await screen.findByText("not-found")).toBeInTheDocument();
  });
});

describe("例句入口", () => {
  it("旧版书签保留例句 ID 并直接打开旧版页面", async () => {
    const router = renderRoute("/sentences?sentence=old-id", "/previous");
    expect(await screen.findByText("legacy-sentence-page")).toBeInTheDocument();
    expect(router.state.location.pathname + router.state.location.search).toBe(
      "/sentences/legacy?sentence=old-id"
    );
    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe("/previous");
  });

  it("新版列表入口独立打开", async () => {
    renderRoute("/sentences");
    expect(await screen.findByText("next-sentence-page")).toBeInTheDocument();
    expect(screen.queryByText("legacy-sentence-page")).toBeNull();
  });
});
