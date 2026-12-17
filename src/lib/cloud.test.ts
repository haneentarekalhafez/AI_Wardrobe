import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTryOn, tryOnFileName } from "./cloud.ts";

test("a saved try-on's details survive its file name, whatever the garment is called", () => {
  for (const name of ["Blue jeans", "Café crème / 50% wool. Größe M", "👗 Summer dress", "x".repeat(80)]) {
    const file = tryOnFileName("t-1", { id: "g-9", name }, 1_797_000_000_000, "image/png");
    assert.match(file, /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.png$/);
    assert.deepEqual(parseTryOn("u/try-ons", file), {
      id: "t-1",
      garmentId: "g-9",
      garmentName: name,
      createdAt: 1_797_000_000_000,
      path: `u/try-ons/${file}`,
    });
  }
});

test("other files in the folder are skipped", () => {
  for (const file of [".emptyFolderPlaceholder", "t-1.jpg", "t-1.bm90IGpzb24.jpg", "t-1.e30.jpg", "a.b.c.jpg", "t-1.e30.gif"])
    assert.equal(parseTryOn("u/try-ons", file), null, file);
});
