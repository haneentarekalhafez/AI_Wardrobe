import { test } from "node:test";
import assert from "node:assert/strict";
import { explain, PriorityQueue, searchOrder, summarize, uniformCostSearch, type SearchGarment, type SearchOptions } from "./ucs.ts";
import { COLORS, NEUTRALS, OCCASIONS, OCCASION_STYLES, STYLES, type Category, type Color, type Style } from "./labels.ts";
import { tryOnPick } from "./tryon.ts";

const g = (id: string, category: Category, color: Color, styles: Style[]): SearchGarment => ({ id, name: id, category, color, styles });

const wardrobe: SearchGarment[] = [
  g("a-white-tee", "Top", "White", ["Casual", "Sporty"]),
  g("b-navy-shirt", "Top", "Navy", ["Smart casual", "Dressy"]),
  g("a-blue-jeans", "Bottom", "Blue", ["Casual"]),
  g("b-gray-trousers", "Bottom", "Gray", ["Smart casual", "Dressy"]),
  g("a-white-sneakers", "Shoes", "White", ["Casual", "Sporty"]),
  g("b-brown-oxfords", "Shoes", "Brown", ["Smart casual", "Dressy"]),
  g("red-dress", "One-piece", "Red", ["Elegant"]),
  g("beige-coat", "Outerwear", "Beige", ["Elegant"]),
  g("green-scarf", "Accessory", "Green", ["Casual"]),
];
const opts = (o: Partial<SearchOptions> = {}): SearchOptions => ({ occasion: null, style: null, outfitType: "separates", outerwear: false, ...o });
function run(o: Partial<SearchOptions>, items = wardrobe) {
  const r = uniformCostSearch(items, opts(o));
  assert.ok(r.ok);
  return r;
}
const ids = (r: { outfit: SearchGarment[] }) => r.outfit.map((x) => x.id);

// Scoring rules written out independently of the implementation.
function bruteForce(items: SearchGarment[], o: SearchOptions) {
  let best = Infinity;
  const order = searchOrder(o);
  const walk = (picked: SearchGarment[]) => {
    if (picked.length < order.length) {
      for (const x of items) if (x.category === order[picked.length]) walk([...picked, x]);
      return;
    }
    let cost = 0;
    picked.forEach((x, i) => {
      if (o.occasion && !OCCASION_STYLES[o.occasion].some((s) => x.styles.includes(s))) cost += 2;
      if (o.style && !x.styles.includes(o.style)) cost += 1;
      for (const y of picked.slice(0, i)) if (x.color !== y.color && !NEUTRALS.has(x.color) && !NEUTRALS.has(y.color)) cost += 1;
    });
    best = Math.min(best, cost);
  };
  walk([]);
  return best;
}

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

test("with nothing selected only colors are scored", () => {
  const r = run({});
  assert.ok(r.breakdown.every((b) => b.occasionCost === 0 && b.styleCost === 0));
  assert.equal(r.totalCost, 0);
  const clash = run({}, [g("t", "Top", "Red", []), g("b", "Bottom", "Green", []), g("s", "Shoes", "Blue", [])]);
  assert.equal(clash.totalCost, 3); // three pairs, each scored once
});

test("occasion adds 2 per garment outside its group", () => {
  assert.deepEqual(ids(run({ occasion: "Formal event" })), ["b-navy-shirt", "b-gray-trousers", "b-brown-oxfords"]);
  const r = run({ occasion: "Workout" });
  assert.deepEqual(ids(r), ["a-white-tee", "a-blue-jeans", "a-white-sneakers"]);
  assert.deepEqual(r.breakdown.map((b) => b.occasionCost), [0, 2, 0]);
});

test("preferred style adds 1 per garment without the tag, separately from occasion", () => {
  const r = run({ style: "Smart casual" }, wardrobe.filter((x) => x.id !== "b-brown-oxfords"));
  assert.deepEqual(ids(r), ["b-navy-shirt", "b-gray-trousers", "a-white-sneakers"]);
  assert.deepEqual(r.breakdown.map((b) => [b.occasionCost, b.styleCost]), [[0, 0], [0, 0], [0, 1]]);
  const both = run({ occasion: "Formal event", style: "Elegant" });
  assert.deepEqual(both.breakdown.map((b) => [b.occasionCost, b.styleCost]), [[0, 1], [0, 1], [0, 1]]);
});

test("a style no garment has still returns the best available outfit", () => {
  const r = run({ style: "Streetwear" });
  assert.equal(r.totalCost, 3);
  assert.match(summarize(r.breakdown, opts({ style: "Streetwear" })).join(" "), /Small compromise/);
});

test("one-piece, outerwear and accessories", () => {
  assert.deepEqual(ids(run({ outfitType: "one-piece" })), ["red-dress", "a-white-sneakers"]);
  const layered = run({ outfitType: "one-piece", outerwear: true });
  assert.deepEqual(layered.outfit.map((x) => x.category), ["One-piece", "Shoes", "Outerwear"]);
  for (const o of [{}, { outerwear: true }, { outfitType: "one-piece" as const }])
    assert.ok(run(o).outfit.every((x) => x.category !== "Accessory"));
});

test("missing categories are reported for the chosen outfit type only", () => {
  const noDress = wardrobe.filter((x) => x.category !== "One-piece" && x.category !== "Outerwear");
  assert.ok(uniformCostSearch(noDress, opts()).ok);
  assert.deepEqual(uniformCostSearch(noDress, opts({ outfitType: "one-piece", outerwear: true })), {
    ok: false,
    missing: ["One-piece", "Outerwear"],
  });
});

test("optimal against brute force on random wardrobes", () => {
  let seed = 7;
  const rand = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const cats: Category[] = ["Top", "Bottom", "Shoes", "One-piece", "Outerwear"];
  for (let i = 0; i < 150; i++) {
    const items = cats.flatMap((c) =>
      Array.from({ length: 1 + rand(3) }, (_, k) => g(`${c}${k}`, c, COLORS[rand(COLORS.length)], STYLES.filter(() => rand(3) === 0))),
    );
    const o = opts({
      occasion: [null, ...OCCASIONS][rand(OCCASIONS.length + 1)],
      style: [null, ...STYLES][rand(STYLES.length + 1)],
      outfitType: rand(2) ? "separates" : "one-piece",
      outerwear: rand(2) === 1,
    });
    const r = uniformCostSearch(items, o);
    assert.ok(r.ok);
    assert.equal(r.totalCost, bruteForce(items, o));
    assert.equal(r.totalCost, r.breakdown.reduce((s, b) => s + b.stepCost, 0));
  }
});

test("trace: costs never decrease and it ends at the only goal", () => {
  const r = run({ occasion: "Dinner", outerwear: true });
  for (let i = 1; i < r.trace.length; i++) assert.ok(r.trace[i].cost >= r.trace[i - 1].cost);
  assert.deepEqual(r.trace.filter((t) => t.isGoal), [r.trace.at(-1)]);
  assert.equal(r.trace.at(-1)!.cost, r.totalCost);
  assert.equal(r.trace.at(-1)!.frontierSize, r.generated - r.trace.length);
});

test("same input gives the same output regardless of array order", () => {
  assert.deepEqual(run({ occasion: "Work" }), run({ occasion: "Work" }, [...wardrobe].reverse()));
});

test("explanations come from the breakdown", () => {
  const o = opts({ occasion: "Formal event" });
  const r = run(o);
  assert.match(explain(r.breakdown, o).join("\n"), /Navy and Brown are different non-neutral colors, \+1/);
  assert.equal(
    summarize(r.breakdown, o).join(" "),
    "This look suits a formal event. Small compromise: it pairs navy with brown. No other combination in your wardrobe scored better.",
  );
});

test("Style Me carries the outfit's exact top, or its one-piece", () => {
  assert.equal(tryOnPick(run({ occasion: "Formal event", outerwear: true }).outfit)?.id, "b-navy-shirt");
  assert.equal(tryOnPick(run({ outfitType: "one-piece", outerwear: true }).outfit)?.id, "red-dress");
});
