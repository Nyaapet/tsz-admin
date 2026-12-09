import "core-js/modules/es.array.at.js";
import "core-js/modules/es.array.to-sorted.js";
import "core-js/modules/es.object.has-own.js";
import "core-js/modules/web.structured-clone.js";
import "core-js/modules/web.url-search-params.size.js";
import "wicg-inert";

// Safari 15.2 has native cancellation but predates abort reasons.
if (!("reason" in AbortSignal.prototype)) {
  const reasons = new WeakMap<AbortSignal, unknown>();
  const abort = AbortController.prototype.abort;
  AbortController.prototype.abort = function (reason?: unknown) {
    if (!this.signal.aborted) {
      reasons.set(
        this.signal,
        reason === undefined
          ? new DOMException("The operation was aborted", "AbortError")
          : reason
      );
    }
    abort.call(this);
  };
  Object.defineProperty(AbortSignal.prototype, "reason", {
    configurable: true,
    get(this: AbortSignal) {
      return reasons.get(this);
    }
  });
}

if (typeof AbortSignal.prototype.throwIfAborted !== "function") {
  AbortSignal.prototype.throwIfAborted = function () {
    if (this.aborted) throw this.reason;
  };
}

// Safari 15.2 has secure random bytes but does not expose randomUUID yet.
if (globalThis.crypto && typeof crypto.randomUUID !== "function") {
  Object.defineProperty(crypto, "randomUUID", {
    configurable: true,
    writable: true,
    value() {
      const bytes = crypto.getRandomValues(new Uint8Array(16));
      bytes[6] = (bytes[6]! & 0x0f) | 0x40;
      bytes[8] = (bytes[8]! & 0x3f) | 0x80;
      const hex = Array.from(bytes, (byte) =>
        byte.toString(16).padStart(2, "0")
      ).join("");
      return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
    }
  });
}
