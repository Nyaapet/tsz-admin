import { webcrypto } from "node:crypto";
import { afterEach, expect, it, vi } from "vitest";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.resetModules();
});

it("can create independent drafts and UUIDs without Safari 15.4 APIs", async () => {
  vi.stubGlobal("structuredClone", undefined);
  vi.stubGlobal("crypto", {
    getRandomValues: webcrypto.getRandomValues.bind(webcrypto)
  });
  const signalPrototype = AbortSignal.prototype;
  const controllerPrototype = AbortController.prototype;
  const originals = [
    [signalPrototype, "reason"],
    [signalPrototype, "throwIfAborted"],
    [controllerPrototype, "abort"]
  ] as const;
  const properties = originals.map(([target, key]) =>
    Object.getOwnPropertyDescriptor(target, key)
  );
  Reflect.deleteProperty(signalPrototype, "reason");
  Reflect.deleteProperty(signalPrototype, "throwIfAborted");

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
  } finally {
    originals.forEach(([target, key], index) => {
      const property = properties[index];
      if (property) Object.defineProperty(target, key, property);
      else Reflect.deleteProperty(target, key);
    });
  }
});
