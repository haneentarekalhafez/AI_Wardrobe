import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCESSORY_CLASH, accessorize, bestSwaps, explain, outfitCost, PriorityQueue, searchOrder, summarize, uniformCostSearch, type SearchGarment, type SearchOptions } from "./ucs.ts";
import { COLORS, FORMALITIES, NEUTRALS, OCCASIONS, OCCASION_FORMALITY, OCCASION_STYLES, STYLES, WEATHERS, type Category, type Color, type Style } from "./labels.ts";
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
const opts = (o: Partial<SearchOptions> = {}): SearchOptions => ({ occasion: null, style: null, weather: null, outfitType: "separates", outerwear: false, ...o });
function run(o: Partial<SearchOptions>, items = wardrobe) {
  const r = uniformCostSearch(items, opts(o));
  assert.ok(r.ok);
  return { ...r, ...r.looks[0] };
}
const ids = (r: { outfit: SearchGarment[] }) => r.outfit.map((x) => x.id);

// Scoring rules written out independently of the implementation. Returns every outfit's cost.
function bruteForce(items: SearchGarment[], o: SearchOptions) {
  const costs: number[] = [];
  const order = searchOrder(o);
  const walk = (picked: SearchGarment[]) => {
    if (picked.length < order.length) {
      for (const x of items) if (x.category === order[picked.length]) walk([...picked, x]);
      return;
    }
    let cost = 0;
    picked.forEach((x, i) => {
      if (o.occasion) {
        const wanted = OCCASION_FORMALITY[o.occasion];
        const suits = wanted && x.formality ? wanted.includes(x.formality) : OCCASION_STYLES[o.occasion].some((s) => x.styles.includes(s));
        if (!suits) cost += 2;
      }
      if (o.style && !x.styles.includes(o.style)) cost += 1;
      if (o.weather && x.weather?.length && !x.weather.includes(o.weather)) cost += 1;
      for (const y of picked.slice(0, i)) if (x.color !== y.color && !NEUTRALS.has(x.color) && !NEUTRALS.has(y.color)) cost += 1;
    });
    costs.push(cost);
  };
  walk([]);
  return costs.sort((a, b) => a - b);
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
  assert.ok(r.breakdown.every((b) => b.occasionCost + b.styleCost + b.weatherCost === 0));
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
  assert.match(summarize(r, opts({ style: "Streetwear" })), /, though .+ may not feel streetwear\.$/);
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

test("weather adds 1 only for garments tagged for other weather", () => {
  const tee = { ...wardrobe[0], weather: ["Hot" as const] };
  const items = [tee, ...wardrobe.slice(2)];
  const cold = run({ weather: "Cold" }, items.filter((x) => x.id !== "b-navy-shirt"));
  assert.deepEqual(cold.breakdown.map((b) => b.weatherCost), [1, 0, 0]); // the others are unspecified
  assert.equal(run({ weather: "Hot" }, items).totalCost, 0);
  assert.equal(run({ weather: "Cold" }, [...items, wardrobe[1]]).outfit[0].id, "b-navy-shirt");
});

test("a stated formality decides for occasions that expect one", () => {
  const shirt = (formality?: SearchGarment["formality"]) => [{ ...wardrobe[1], formality }, ...wardrobe.slice(2)];
  const occasionCost = (f: SearchGarment["formality"], occasion: SearchOptions["occasion"]) => run({ occasion }, shirt(f)).breakdown[0].occasionCost;
  assert.equal(occasionCost(undefined, "Formal event"), 0); // unspecified: the Dressy tag decides
  assert.equal(occasionCost("Smart casual", "Formal event"), 2);
  assert.equal(occasionCost("Formal", "Formal event"), 0);
  assert.equal(occasionCost("Smart casual", "Dinner"), 0);
  assert.equal(occasionCost("Casual", "Work"), 2);
  assert.equal(occasionCost("Formal", "University"), 0); // no expectation: styles decide
});

test("returns up to three distinct looks in cost order", () => {
  const r = run({ occasion: "Dinner", style: "Dressy" });
  assert.equal(r.looks.length, 3);
  assert.equal(new Set(r.looks.map((l) => l.outfit.map((x) => x.id).join())).size, 3);
  assert.deepEqual(r.trace.filter((t) => t.look).map((t) => [t.look, t.cost]), r.looks.map((l, i) => [i + 1, l.totalCost]));
  assert.equal(run({ outfitType: "one-piece" }, wardrobe.filter((x) => x.id !== "a-white-sneakers")).looks.length, 1);
});

test("swap ideas keep the rest of the look and come cheapest first", () => {
  const o = opts({ occasion: "Formal event" });
  const r = run(o);
  const swaps = bestSwaps(r.outfit, 0, wardrobe, o);
  assert.deepEqual(swaps.map((x) => x.id), ["a-white-tee"]);
  assert.equal(outfitCost(r.outfit, o), r.totalCost);
});

test("optimal against brute force on random wardrobes", () => {
  let seed = 7;
  const rand = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const cats: Category[] = ["Top", "Bottom", "Shoes", "One-piece", "Outerwear"];
  for (let i = 0; i < 150; i++) {
    const items = cats.flatMap((c) =>
      Array.from({ length: 1 + rand(3) }, (_, k) => ({
        ...g(`${c}${k}`, c, COLORS[rand(COLORS.length)], STYLES.filter(() => rand(3) === 0)),
        formality: [undefined, ...FORMALITIES][rand(4)],
        weather: WEATHERS.filter(() => rand(3) === 0),
      })),
    );
    const o = opts({
      occasion: [null, ...OCCASIONS][rand(OCCASIONS.length + 1)],
      style: [null, ...STYLES][rand(STYLES.length + 1)],
      weather: [null, ...WEATHERS][rand(5)],
      outfitType: rand(2) ? "separates" : "one-piece",
      outerwear: rand(2) === 1,
    });
    const r = uniformCostSearch(items, o);
    assert.ok(r.ok);
    assert.deepEqual(r.looks.map((l) => l.totalCost), bruteForce(items, o).slice(0, 3));
    for (const l of r.looks) assert.equal(l.totalCost, l.breakdown.reduce((s, b) => s + b.stepCost, 0));
  }
});

test("trace: costs never decrease and it ends at the last look", () => {
  const r = run({ occasion: "Dinner", outerwear: true });
  for (let i = 1; i < r.trace.length; i++) assert.ok(r.trace[i].cost >= r.trace[i - 1].cost);
  assert.equal(r.trace.at(-1)!.look, r.looks.length);
  assert.equal(r.trace.find((t) => t.look === 1)!.cost, r.totalCost);
  assert.equal(r.trace.at(-1)!.frontierSize, r.generated - r.trace.length);
});

test("same input gives the same output regardless of array order", () => {
  assert.deepEqual(run({ occasion: "Work" }), run({ occasion: "Work" }, [...wardrobe].reverse()));
});

test("explanations come from the breakdown", () => {
  const o = opts({ occasion: "Formal event" });
  const r = run(o);
  assert.match(explain(r, o).join("\n"), /Navy and Brown are different non-neutral colors, \+1/);
  assert.equal(
    summarize(r, o),
    "This look suits a formal event, though navy with brown is a bold mix.",
  );
});

test("Style Me carries the outfit's exact top, or its one-piece", () => {
  assert.equal(tryOnPick(run({ occasion: "Formal event", outerwear: true }).outfit)?.id, "b-navy-shirt");
  assert.equal(tryOnPick(run({ outfitType: "one-piece", outerwear: true }).outfit)?.id, "red-dress");
});

test("each look gets its own fitting bag, varied across looks and by round", () => {
  const items = [
    g("t1", "Top", "White", ["Casual"]),
    g("t2", "Top", "Black", ["Casual"]),
    g("t3", "Top", "Gray", ["Casual"]),
    g("b1", "Bottom", "Blue", ["Casual"]),
    g("s1", "Shoes", "White", ["Casual"]),
  ];
  const bags = [g("bag-black", "Accessory", "Black", ["Casual"]), g("bag-tan", "Accessory", "Beige", ["Casual"]), g("bag-gown", "Accessory", "Pink", ["Elegant"])];
  const o = opts({ occasion: "Everyday" });
  const r = uniformCostSearch(items, o);
  assert.ok(r.ok);
  assert.equal(r.looks.length, 3);
  const first = accessorize(r.looks, bags, o);
  // The elegant bag does not suit everyday wear, so it is never offered.
  assert.ok(first.every((l) => !l.includes("bag-gown")));
  // Two bags fit, so the first two looks get different ones and the third repeats one.
  assert.notEqual(first[0][0], first[1][0]);
  assert.ok(["bag-black", "bag-tan"].includes(first[2][0]));
  // The next round moves every look on to another fitting bag.
  const next = accessorize(r.looks, bags, o, 1);
  next.forEach((l, i) => assert.notEqual(l[0], first[i][0]));
});

test("a single fitting accessory repeats, and none leaves the slot empty", () => {
  const r = uniformCostSearch(wardrobe, opts({ occasion: "Formal event" }));
  assert.ok(r.ok);
  const one = accessorize(r.looks, [g("pearls", "Accessory", "White", ["Elegant", "Dressy"]), g("cap", "Accessory", "Red", ["Sporty"])], opts({ occasion: "Formal event" }));
  assert.deepEqual(one.map((l) => l[0]), r.looks.map(() => "pearls"));
  assert.deepEqual(accessorize(r.looks, [g("cap", "Accessory", "Red", ["Sporty"])], opts({ occasion: "Formal event" })), r.looks.map(() => []));
});

test("an accessory may clash with one of the look's colors, not two", () => {
  const look = { outfit: [g("t", "Top", "Blue", []), g("b", "Bottom", "Blue", []), g("s", "Shoes", "White", [])], breakdown: [], totalCost: 0 };
  const two = { outfit: [g("t", "Top", "Red", []), g("b", "Bottom", "Blue", []), g("s", "Shoes", "White", [])], breakdown: [], totalCost: 0 };
  const bag = [g("bag", "Accessory", "Brown", [])];
  assert.deepEqual(accessorize([look, two], bag, opts()), [["bag"], []]);
});

test("a chosen accessory stays out of the search but the looks are ranked around it", () => {
  const items = [g("a-blue-top", "Top", "Blue", []), g("b-red-top", "Top", "Red", []), g("gray-trousers", "Bottom", "Gray", []), g("white-shoes", "Shoes", "White", [])];
  const plain = uniformCostSearch(items, opts());
  assert.ok(plain.ok);
  assert.equal(plain.looks[0].outfit[0].id, "a-blue-top");
  // A red bag makes the blue top a small mismatch, so the red top now ranks first.
  const redBag = g("red-bag", "Accessory", "Red", []);
  const around = uniformCostSearch(items, opts({ accessories: [redBag] }));
  assert.ok(around.ok);
  assert.deepEqual(around.looks.map((l) => [l.outfit[0].id, l.totalCost]), [["b-red-top", 0], ["a-blue-top", ACCESSORY_CLASH]]);
  assert.ok(around.looks.every((l) => !l.outfit.some((x) => x.id === "red-bag")));
  assert.ok(ACCESSORY_CLASH < 1);
});
