import { test } from "node:test";
import assert from "node:assert/strict";
import { collect, wordUrl } from "./youdao/tasks.js";
test("自主查词按词头编码，等待页面就绪，手动读取不新开页面", async () => {
  assert.equal(
    wordUrl("ice cream"),
    "https://dict.youdao.com/result?word=ice%20cream&lang=en"
  );
  assert.throws(() => wordUrl("https://evil.test/"));
  const calls = [];
  const api = {
    tabs: {
      create: async ({ url }) => {
        calls.push(url);
        return { id: 3 };
      },
      query: async () => [{ id: 4 }]
    },
    scripting: {
      executeScript: async ({ target, func }) => [
        {
          result:
            func.name === "capture"
              ? { headword: "we", id: target.tabId }
              : true
        }
      ]
    }
  };
  const signal = new AbortController().signal;
  assert.equal((await collect(api, "we", signal)).id, 3);
  assert.equal((await collect(api, null, signal)).id, 4);
  assert.deepEqual(calls, [wordUrl("we")]);
  await assert.rejects(collect(api, "us", signal));
  await assert.rejects(collect(api, "we", AbortSignal.abort()));
  assert.equal(calls.length, 2);
});
