import "fake-indexeddb/auto";
import { it, expect } from "vitest";
import { IDBFactory } from "fake-indexeddb";
import { collectImages, remember, recall, forget } from "./images";

it("拒绝伪装成图片的文档和超出批量限制的图片", async () => {
  await expect(
    collectImages([], [new File(["<svg/>"], "a.jpg", { type: "image/jpeg" })])
  ).rejects.toThrow();
  const large = new File([new Uint8Array(9 * 1024 * 1024)], "a.png");
  await expect(collectImages([], [large, large])).rejects.toThrow(RangeError);
  await expect(collectImages([], Array(9).fill(large))).rejects.toThrow(
    RangeError
  );
});
it("本机原图按管理员和会话隔离，仅删除指定对话", async () => {
  const db = new IDBFactory();
  const image = {
    id: "img",
    name: "a.png",
    data_url: "data:image/png;base64,iVBORw0KGgo=",
    size: 8
  };
  await remember("a", "one", [image], db);
  await remember("a", "two", [image], db);
  expect(await recall("b", "one", db)).toEqual([]);
  expect(await recall("a", "one", db)).toEqual([image]);
  await forget("a", "one", db);
  expect(await recall("a", "one", db)).toEqual([]);
  expect(await recall("a", "two", db)).toEqual([image]);
});
