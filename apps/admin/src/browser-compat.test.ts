import { webcrypto } from "node:crypto";
import { createHttpClient, createLexiconNextEndpoints } from "@tsz/api-client";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("preserves Admin behavior when Safari lacks modern browser APIs", async () => {
  vi.stubGlobal("structuredClone", undefined);
  vi.stubGlobal("crypto", {
    getRandomValues: webcrypto.getRandomValues.bind(webcrypto)
  });
  const signalPrototype = AbortSignal.prototype;
  const controllerPrototype = AbortController.prototype;
  const originals = [
    [signalPrototype, "reason"],
    [signalPrototype, "throwIfAborted"],
    [controllerPrototype, "abort"],
    [URLSearchParams.prototype, "size"]
  ] as const;
  const properties = originals.map(([target, key]) =>
    Object.getOwnPropertyDescriptor(target, key)
  );
  Reflect.deleteProperty(signalPrototype, "reason");
  Reflect.deleteProperty(signalPrototype, "throwIfAborted");
  Reflect.deleteProperty(URLSearchParams.prototype, "size");

  try {
    await import("./browser-compat");
    const draft = { rows: [{ id: crypto.randomUUID(), text: "original" }] };
    const copy = structuredClone(draft);
    expect(copy).toEqual(draft);
    copy.rows[0]!.text = "changed";
    expect(draft.rows[0]!.text).toBe("original");
    expect(draft.rows[0]!.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
    );
    expect(crypto.randomUUID()).not.toBe(draft.rows[0]!.id);
    const controller = new AbortController();
    expect(() => controller.signal.throwIfAborted()).not.toThrow();
    const reason = new Error("request deadline");
    controller.abort(reason);
    controller.abort(new Error("another cancellation"));
    expect(controller.signal.reason).toBe(reason);
    expect(() => controller.signal.throwIfAborted()).toThrow(reason);

    const fetchEntryList = vi.fn(async () =>
      Response.json({
        items: [],
        pagination: { page: 2, page_size: 10, total: 0, total_pages: 0 }
      })
    );
    vi.stubGlobal("fetch", fetchEntryList);
    const http = createHttpClient({ baseUrl: "/api/v1/admin" });
    await createLexiconNextEndpoints(http).list({
      headword: "ice cream",
      page: 2
    });
    expect(fetchEntryList).toHaveBeenCalledWith(
      "/api/v1/admin/lexicon-next/entries?headword=ice+cream&page=2",
      expect.anything()
    );
  } finally {
    originals.forEach(([target, key], index) => {
      const property = properties[index];
      if (property) Object.defineProperty(target, key, property);
      else Reflect.deleteProperty(target, key);
    });
  }
});
