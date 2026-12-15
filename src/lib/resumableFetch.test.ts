import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { resumableFetch } from "./resumableFetch.ts";

const file = Buffer.from(Array.from({ length: 200_000 }, (_, i) => i % 251));

/** Serves `file`, cutting each of the first `drops` connections after 50 KB. */
async function withServer(drops: number, run: (url: string, ranges: string[]) => Promise<void>) {
  const ranges: string[] = [];
  const server = createServer((req, res) => {
    const from = Number(/bytes=(\d+)-/.exec(req.headers.range ?? "")?.[1] ?? 0);
    ranges.push(req.headers.range ?? "");
    res.writeHead(from ? 206 : 200, { "Content-Length": file.length - from });
    if (drops-- > 0) res.write(file.subarray(from, from + 50_000), () => setTimeout(() => res.destroy(), 20));
    else res.end(file.subarray(from));
  });
  await new Promise<void>((r) => server.listen(0, r));
  try {
    await run(`http://localhost:${(server.address() as AddressInfo).port}`, ranges);
  } finally {
    server.closeAllConnections();
    server.close();
  }
}

test("a dropped download continues where it stopped", () =>
  withServer(2, async (url, ranges) => {
    const res = await resumableFetch(url, undefined, 1000, 5);
    assert.ok(Buffer.from(await res.arrayBuffer()).equals(file));
    assert.deepEqual(ranges, ["", "bytes=50000-", "bytes=100000-"]);
  }));

test("it gives up when the connection never recovers", () =>
  withServer(Infinity, async (url) => {
    let calls = 0;
    const original = globalThis.fetch;
    globalThis.fetch = (...args) => (calls++ ? Promise.reject(new Error("offline")) : original(...args));
    try {
      const res = await resumableFetch(url, undefined, 1000, 2);
      await assert.rejects(res.arrayBuffer());
    } finally {
      globalThis.fetch = original;
    }
  }));
