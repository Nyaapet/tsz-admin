import assert from "node:assert/strict";
import test from "node:test";
import { contractWithoutRetiredAdminSurfaces } from "./api-contract.mjs";

test("filters only retired Admin API surfaces from the locked core contract", () => {
  const expected = {
    version: 1,
    surface: "admin",
    errorCodes: [],
    operations: {
      "get /api/v1/admin/dictation-batches": "retired",
      "post /api/v1/admin/dictation-batches/{id}/review": "retired",
      "get /api/v1/admin/lexicon-next/lookup-issues": "retired",
      "patch /api/v1/admin/lexicon-next/lookup-issues/{id}": "retired",
      "get /api/v1/admin/lexicon-next/entries": "active"
    },
    components: {
      "#/components/schemas/DictationBatch": "retired",
      "#/components/schemas/LookupFeedbackCategory": "retired",
      "#/components/schemas/LookupIssuePage": "retired",
      "#/components/schemas/NextEntry": "active"
    }
  };

  assert.deepEqual(contractWithoutRetiredAdminSurfaces(expected), {
    ...expected,
    operations: {
      "get /api/v1/admin/lexicon-next/entries": "active"
    },
    components: {
      "#/components/schemas/NextEntry": "active"
    }
  });
});
