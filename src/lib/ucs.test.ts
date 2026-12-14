import { test } from "node:test";
import assert from "node:assert/strict";
import { uniformCostSearch, explain, PriorityQueue, type SearchGarment } from "./ucs.ts";
import { SEED_GARMENTS } from "./seed.ts";
import type { Style } from "./labels.ts";

const seed: SearchGarment[] = SEED_GARMENTS.map((g) => ({
  id: g.id,
  name: g.name,
  category: g.category,
  color: g.color,
  styles: [...g.styles],
}));

const names = (r: ReturnType<typeof uniformCostSearch>) => (r.ok ? r.outfit.map((g) => g.name) : r.missing);

test("priority queue pops by cost, then insertion order", () => {
  const q = new PriorityQueue();
  [3, 1, 2, 1, 0].forEach((cost, seq) => q.push({ pieces: [], breakdown: [], cost, seq }));
  const out: string[] = [];
  while (q.size) {
    const n = q.pop()!;
    out.push(`${n.cost}:${n.seq}`);
  }
  assert.deepEqual(out, ["0:4", "1:1", "1:3", "2:2", "3:0"]);
});

test("seeded wardrobe: occasion changes the result", () => {
  const casual = uniformCostSearch(seed, "Casual");
  const dressy = uniformCostSearch(seed, "Dressy");
  assert.ok(casual.ok && dressy.ok);
  assert.deepEqual(names(casual), ["White T-shirt", "Blue Jeans", "White Sneakers"]);
  assert.equal(casual.totalCost, 0);
  assert.deepEqual(names(dressy), ["Navy Blazer", "Gray Trousers", "Brown Leather Shoes"]);
  // Navy blazer + brown shoes: two different non-neutral colors.
  assert.equal(dressy.totalCost, 1);
});

test("search stops when the first complete outfit leaves the queue", () => {
  const r = uniformCostSearch(seed, "Casual");
  assert.ok(r.ok);
  const goals = r.trace.filter((t) => t.isGoal);
  assert.equal(goals.length, 1);
  assert.equal(r.trace.at(-1)!.isGoal, true);
  // Costs leave the queue in non-decreasing order.
  for (let i = 1; i < r.trace.length; i++) assert.ok(r.trace[i].cost >= r.trace[i - 1].cost);
});

test("result is optimal against brute force for every occasion", () => {
  const tops = seed.filter((g) => g.category === "Top");
  const bottoms = seed.filter((g) => g.category === "Bottom");
  const shoes = seed.filter((g) => g.category === "Shoes");
  for (const occ of ["Casual", "Smart casual", "Dressy", "Sporty"] as Style[]) {
    let best = Infinity;
    for (const t of tops)
      for (const b of bottoms)
        for (const s of shoes) {
          const outfit = [t, b, s];
          let c = 0;
          outfit.forEach((g, i) => {
            if (!g.styles.includes(occ)) c += 2;
            for (const p of outfit.slice(0, i))
              if (p.color !== g.color && !["Black", "White", "Gray", "Beige"].includes(p.color) && !["Black", "White", "Gray", "Beige"].includes(g.color)) c += 1;
          });
          best = Math.min(best, c);
        }
    const r = uniformCostSearch(seed, occ);
    assert.ok(r.ok);
    assert.equal(r.totalCost, best, occ);
  }
});

test("changing a confirmed style tag changes the score (controlled example)", () => {
  // Sporty: jeans and trousers both lack the Sporty tag, so both cost +2 and the
  // tie is broken by id (jeans first).
  const before = uniformCostSearch(seed, "Sporty");
  assert.ok(before.ok);
  assert.deepEqual(names(before), ["White T-shirt", "Blue Jeans", "White Sneakers"]);
  assert.equal(before.totalCost, 2);
  // The user confirms an extra Sporty tag on the trousers.
  const edited = seed.map((g) =>
    g.id === "seed-gray-trousers" ? { ...g, styles: [...g.styles, "Sporty"] as Style[] } : g,
  );
  const after = uniformCostSearch(edited, "Sporty");
  assert.ok(after.ok);
  assert.deepEqual(names(after), ["White T-shirt", "Gray Trousers", "White Sneakers"]);
  assert.equal(after.totalCost, 0);
});

test("missing category is reported", () => {
  const r = uniformCostSearch(seed.filter((g) => g.category !== "Shoes"), "Casual");
  assert.deepEqual(r, { ok: false, missing: ["Shoes"] });
});

test("same input gives same output regardless of array order", () => {
  const a = uniformCostSearch(seed, "Sporty");
  const b = uniformCostSearch([...seed].reverse(), "Sporty");
  assert.deepEqual(names(a), names(b));
  assert.ok(a.ok && b.ok);
  assert.deepEqual(a.trace, b.trace);
});

test("explanation reflects the breakdown", () => {
  const r = uniformCostSearch(seed, "Dressy");
  assert.ok(r.ok);
  const text = explain(r.breakdown, "Dressy").join("\n");
  assert.match(text, /Navy and Brown are different non-neutral colors, \+1/);
  assert.match(text, /Gray is neutral, \+0/);
});
