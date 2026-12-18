import { test } from "node:test";
import assert from "node:assert/strict";
import { ACCESSORY_CLASH, describe, fillPlaces, mainKey, rankOptional, bestSwaps, explain, outfitCost, PriorityQueue, searchOrder, summarize, uniformCostSearch, type SearchGarment, type SearchOptions } from "./ucs.ts";
import { CATEGORIES, COLORS, FORMALITIES, NEUTRALS, OCCASIONS, OCCASION_FORMALITY, OCCASION_STYLES, STYLES, WEATHERS, type Category, type Color, type Style } from "./labels.ts";
import { canTryOn, TRY_ON_CATEGORY, tryOnPick } from "./tryon.ts";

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
/** One optional place filled for each look. */
const fillOne = (looks: { outfit: SearchGarment[] }[], candidates: SearchGarment[], o: SearchOptions) =>
  fillPlaces(looks.map((l) => l.outfit), [{ key: "x", candidates }], o).map((l) => l.x);
const ids = (r: { outfit: SearchGarment[] }) => r.outfit.map((x) => x.id);

// Scoring rules written out independently of the implementation. Returns every outfit's cost.
function bruteForce(items: SearchGarment[], o: SearchOptions) {
  return bruteForceOutfits(items, o).map((x) => x.cost);
}
function bruteForceOutfits(items: SearchGarment[], o: SearchOptions) {
  const costs: { cost: number; main: string }[] = [];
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
      if (o.weather && x.weather?.length && !x.weather.includes(o.weather)) {
        const near = { Hot: ["Mild"], Mild: ["Hot", "Cold"], Cold: ["Mild"] }[o.weather as string] ?? [];
        cost += x.weather.some((t) => near.includes(t)) ? 0.5 : 1;
      }
      for (const y of picked.slice(0, i)) if (x.color !== y.color && !NEUTRALS.has(x.color) && !NEUTRALS.has(y.color)) cost += 1;
    });
    const main = picked.filter((x) => ["Top", "Bottom", "One-piece"].includes(x.category)).map((x) => x.id).join("+");
    costs.push({ cost, main });
  };
  walk([]);
  return costs.sort((a, b) => a.cost - b.cost);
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
    // Expected: the cheapest outfit of each different main-garment combination, cheapest first;
    // if there are fewer than three combinations, the cheapest of the other outfits fill up.
    const all = bruteForceOutfits(items, o), best = new Map<string, number>();
    for (const x of all) if (!best.has(x.main)) best.set(x.main, x.cost);
    const firsts = [...best.values()].sort((a, b) => a - b).slice(0, 3);
    const rest = [...all];
    for (const c of [...best.values()]) rest.splice(rest.findIndex((x) => x.cost === c), 1);
    const expected = [...firsts, ...rest.map((x) => x.cost)].slice(0, 3);
    assert.deepEqual(r.looks.map((l) => l.totalCost).slice(0, firsts.length), firsts);
    assert.deepEqual([...r.looks.map((l) => l.totalCost)].sort((a, b) => a - b), [...expected].sort((a, b) => a - b));
    assert.equal(r.looks[0].totalCost, bruteForce(items, o)[0], "the first look is still the optimum");
    assert.equal(new Set(r.looks.map((l) => mainKey(l.outfit))).size, Math.min(3, best.size));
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

test("Style Me carries a jacket the user chose, and the model gets it as a top", () => {
  const outfit = [...run({}).outfit, g("jacket", "Outerwear", "Black", []), g("bag", "Accessory", "Black", [])];
  assert.equal(tryOnPick(outfit)?.category, "Top");
  assert.equal(tryOnPick(outfit, "jacket")?.id, "jacket");
  assert.equal(tryOnPick(outfit, "bag")?.category, "Top");
  assert.equal(tryOnPick(outfit.slice(3))?.id, "jacket");
  assert.equal(TRY_ON_CATEGORY.Outerwear, "tops");
  assert.deepEqual(CATEGORIES.filter((category) => !canTryOn({ category })), ["Shoes", "Accessory"]);
});

test("each look gets its own fitting bag, varied across looks and by Regenerate", () => {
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
  const first = fillOne(r.looks, bags, o);
  // The elegant bag does not suit everyday wear: it ranks last, but can still be chosen.
  assert.ok(first.every((l) => l.at(-1) === "bag-gown"));
  // Two bags fit, so the first two looks get different ones and the third repeats one.
  assert.notEqual(first[0][0], first[1][0]);
  assert.ok(["bag-black", "bag-tan"].includes(first[2][0]));
  // Regenerate moves every look on to another fitting bag.
  const next = fillPlaces(r.looks.map((l) => l.outfit), [{ key: "x", candidates: bags, last: first.map((l) => l[0]) }], o).map((l) => l.x);
  next.forEach((l, i) => assert.notEqual(l[0], first[i][0]));
});

test("the best piece repeats when it is best for every look, and a weak match is still worn", () => {
  const o = opts({ occasion: "Formal event" });
  const r = uniformCostSearch(wardrobe, o);
  assert.ok(r.ok);
  const pearls = g("pearls", "Accessory", "White", ["Elegant", "Dressy"]), cap = g("cap", "Accessory", "Red", ["Sporty"]);
  assert.deepEqual(fillOne(r.looks, [pearls, cap], o), r.looks.map(() => ["pearls", "cap"]));
  assert.deepEqual(fillOne(r.looks, [cap], o), r.looks.map(() => ["cap"]));
});

test("a matching bag is worn even without the style or weather tag, or with two color clashes", () => {
  const outfit = [g("t", "Top", "Red", ["Casual"]), g("b", "Bottom", "Blue", ["Casual"]), g("s", "Shoes", "Brown", ["Casual"])];
  const bag = { ...g("bag", "Accessory", "Brown", ["Classic"]), type: "Handbag" as const, weather: ["Cold" as const] };
  const o = opts({ occasion: "Everyday", style: "Casual", weather: "Hot" });
  assert.deepEqual(fillOne([{ outfit }], [bag], o), [["bag"]]);
  // A bag is for any weather; a winter hat is not.
  assert.equal(describe([...outfit, bag], o).breakdown[3].weatherCost, 0);
  assert.deepEqual(fillOne([{ outfit }], [{ ...bag, type: "Hat" }], o), [[]]);
});

test("the coat, bag and accessories are ranked against each whole look and around chosen pieces", () => {
  const blue = [g("t", "Top", "Blue", []), g("b", "Bottom", "Gray", []), g("s", "Shoes", "White", [])];
  const red = [g("t2", "Top", "Red", []), g("b", "Bottom", "Gray", []), g("s", "Shoes", "White", [])];
  const coats = [g("a-red-coat", "Outerwear", "Red", []), g("b-blue-coat", "Outerwear", "Blue", [])];
  const bags = [g("a-red-bag", "Accessory", "Red", []), g("b-blue-bag", "Accessory", "Blue", [])];
  const first = (l: Record<string, string[]>) => [l.Outerwear[0], l.Bag[0]];
  const places = (coat?: SearchGarment, bag?: SearchGarment) => [{ key: "Outerwear", candidates: coats, pinned: coat }, { key: "Bag", candidates: bags, pinned: bag }];
  assert.deepEqual(fillPlaces([blue, red], places(), opts()).map(first), [["b-blue-coat", "b-blue-bag"], ["a-red-coat", "a-red-bag"]]);
  // On neutral clothes the bag follows a coat chosen by hand, and the coat follows a chosen bag.
  const plain = [g("t3", "Top", "White", []), ...blue.slice(1)];
  assert.equal(fillPlaces([plain], places(coats[1]), opts())[0].Bag[0], "b-blue-bag");
  assert.equal(fillPlaces([plain], places(undefined, bags[1]), opts())[0].Outerwear[0], "b-blue-coat");
  // Choosing a piece does not reorder its own row.
  assert.deepEqual(fillPlaces([plain], places(coats[1]), opts())[0].Outerwear, fillPlaces([plain], places(), opts())[0].Outerwear);
});

test("equally good pieces take turns over the looks and after Regenerate; a better one repeats", () => {
  const looks = ["White", "Black", "Gray"].map((c, i) => [g(`t${i}`, "Top", c as Color, ["Casual"]), g("b", "Bottom", "Blue", ["Casual"])]);
  for (const category of ["Outerwear", "Shoes", "Accessory"] as const) {
    const items = ["Black", "Beige", "Gray", "White"].map((c, i) => g(`c${i}`, category, c as Color, ["Casual"]));
    const wear = (candidates: SearchGarment[], o = opts(), last?: string[]) => fillPlaces(looks, [{ key: "x", candidates, last }], o).map((l) => l.x[0]);
    for (const n of [2, 3, 4]) {
      const a = wear(items.slice(0, n));
      const b = wear(items.slice(0, n), opts(), a);
      assert.equal(new Set(a).size, Math.min(n, 3));
      a.forEach((id, i) => assert.notEqual(id, b[i]));
      if (n === 4) assert.equal(b[0], "c3"); // one not worn yet comes first
    }
    const warm = items.map((x, i) => ({ ...x, weather: [i === 1 ? ("Cold" as const) : ("Hot" as const)] }));
    assert.deepEqual(wear(warm, opts({ weather: "Cold" })), ["c1", "c1", "c1"]);
    const elegant = items.map((x, i) => (i === 2 ? { ...x, styles: ["Elegant" as const] } : x));
    assert.deepEqual(wear(elegant, opts({ style: "Elegant" })), ["c2", "c2", "c2"]);
  }
  // Looks with the same clothes get different shoes or coats, even when one fits better.
  const pair = [g("s0", "Shoes", "Red", ["Sporty"]), g("s1", "Shoes", "Black", ["Casual"])];
  assert.deepEqual(fillPlaces([looks[0], looks[0]], [{ key: "Shoes", candidates: pair }], opts({ occasion: "Everyday" })).map((l) => l.Shoes[0]), ["s1", "s0"]);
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

// The same wardrobe in Hot and in Cold weather: a winter beanie, a lighter cap, boots and sneakers.
const tagged = (x: SearchGarment, weather?: SearchGarment["weather"]) => ({ ...x, weather });
const weatherWardrobe = [
  g("top-white", "Top", "White", ["Casual"]),
  g("top-red", "Top", "Red", ["Casual", "Sporty"]),
  g("jeans", "Bottom", "Blue", ["Casual", "Sporty"]),
  g("boots", "Shoes", "Black", ["Casual"]), // no weather tag: not assumed to be for the cold
  g("sneakers", "Shoes", "Blue", ["Casual", "Sporty"]),
];
const beanie = tagged(g("beanie", "Accessory", "Gray", ["Casual"]), ["Cold"]);
const cap = tagged(g("cap", "Accessory", "Beige", ["Casual"]), ["Hot", "Mild"]);
const hatsFor = (weather: "Hot" | "Cold", hats: SearchGarment[]) => {
  const o = opts({ occasion: "Everyday", weather });
  const r = uniformCostSearch(weatherWardrobe, o);
  assert.ok(r.ok);
  return { looks: r.looks, hats: fillOne(r.looks, hats, o).map((l) => l[0] ?? null) };
};

test("the hat follows the weather in every look, from the tags saved on each hat", () => {
  assert.deepEqual(hatsFor("Hot", [beanie, cap]).hats, ["cap", "cap", "cap"]);
  assert.deepEqual(hatsFor("Cold", [beanie, cap]).hats, ["beanie", "beanie", "beanie"]);
  // A Mild cap is close enough for Hot and beats the winter-only beanie.
  assert.deepEqual(hatsFor("Hot", [beanie, tagged(cap, ["Mild"])]).hats, ["cap", "cap", "cap"]);
  // Only a winter-only hat for Hot weather: the automatic slot stays empty.
  assert.deepEqual(hatsFor("Hot", [beanie]).hats, [null, null, null]);
  // An untagged hat is unknown: it still fits, but one tagged for the weather comes first.
  const plain = tagged(g("a-plain-hat", "Accessory", "Beige", ["Casual"]));
  const hot = fillOne(hatsFor("Hot", []).looks, [plain, cap], opts({ occasion: "Everyday", weather: "Hot" }));
  assert.ok(hot.every((l) => l.includes("a-plain-hat") && l.includes("cap")));
  assert.equal(hot[0][0], "cap");
});

test("shoes answer to color and occasion, and to weather only through their own tags", () => {
  const shoes = (o: Partial<SearchOptions>, items = weatherWardrobe) => run(o, items).outfit.find((x) => x.category === "Shoes")!.id;
  // Untagged boots and sneakers: the weather changes nothing.
  assert.equal(shoes({ occasion: "Everyday", weather: "Hot" }), shoes({ occasion: "Everyday", weather: "Cold" }));
  // Color: black boots go with anything; blue sneakers would clash with a red top.
  assert.equal(shoes({ occasion: "Everyday", weather: "Hot" }), "boots");
  // Occasion: for a workout the sporty sneakers win despite clashing with the red sporty top.
  assert.equal(shoes({ occasion: "Workout", weather: "Cold" }), "sneakers");
  // Boots explicitly tagged Cold are avoided in Hot weather, but kept for Cold.
  const winterBoots = weatherWardrobe.map((x) => (x.id === "boots" ? tagged(x, ["Cold"]) : x));
  assert.equal(shoes({ occasion: "Everyday", weather: "Hot" }, winterBoots), "sneakers");
  assert.equal(shoes({ occasion: "Everyday", weather: "Cold" }, winterBoots), "boots");
});

test("weather costs 0.5 for the next weather on the scale and 1 for the opposite", () => {
  const top = (weather: SearchGarment["weather"]) => run({ weather: "Hot" }, [tagged(g("t", "Top", "White", []), weather), ...weatherWardrobe.slice(2, 4)]).breakdown[0].weatherCost;
  assert.deepEqual([top(["Hot"]), top(["Mild"]), top(["Cold"]), top(undefined), top(["Rainy"])], [0, 0.5, 1, 0, 1]);
});

test("build around an item: every look keeps the fixed piece and the search fills the rest", () => {
  // Brown oxfords do not suit everyday wear, so without fixing them the search would not pick them.
  const items = [...weatherWardrobe, ...wardrobe];
  assert.ok(uniformCostSearch(items, opts({ occasion: "Everyday" })).ok);
  assert.ok(!(uniformCostSearch(items, opts({ occasion: "Everyday" })) as { looks: { outfit: SearchGarment[] }[] }).looks.some((l) => l.outfit.some((x) => x.id === "b-brown-oxfords")));
  for (const fixed of ["b-brown-oxfords", "boots", "top-red"]) {
    const o = opts({ occasion: "Everyday", fixed });
    const r = uniformCostSearch(items, o);
    assert.ok(r.ok);
    assert.equal(r.looks.length, 3);
    assert.ok(r.looks.every((l) => l.outfit.some((x) => x.id === fixed)), fixed);
    // The rest still varies, cheapest first, and the fixed piece's cost is counted.
    assert.equal(new Set(r.looks.map((l) => l.outfit.map((x) => x.id).join())).size, 3);
    assert.deepEqual(r.looks.map((l) => l.totalCost), [...r.looks.map((l) => l.totalCost)].sort((a, b) => a - b));
  }
  // Fixing a one-piece in a separates search changes nothing: the caller sets the outfit type.
  assert.ok(uniformCostSearch(wardrobe, opts({ fixed: "red-dress" })).ok);
  const dress = uniformCostSearch(wardrobe, opts({ outfitType: "one-piece", fixed: "red-dress" }));
  assert.ok(dress.ok && dress.looks.every((l) => l.outfit[0].id === "red-dress"));
});

test("looks vary their main garments; shoes, a coat or an accessory alone is not a new outfit", () => {
  // One top and one bottom, three shoes: only one outfit, so the other looks may differ in shoes.
  const few = [g("t", "Top", "White", []), g("b", "Bottom", "Blue", []), g("s1", "Shoes", "Black", []), g("s2", "Shoes", "White", []), g("s3", "Shoes", "Red", [])];
  const r1 = uniformCostSearch(few, opts());
  assert.ok(r1.ok && r1.looks.length === 3 && new Set(r1.looks.map((l) => mainKey(l.outfit))).size === 1);
  // Enough tops and bottoms: every look has a different top or bottom, even though changing shoes would be cheaper.
  const many = [...few, g("t2", "Top", "Gray", []), g("b2", "Bottom", "Black", [])];
  const r2 = uniformCostSearch(many, opts({ outerwear: false }));
  assert.ok(r2.ok);
  assert.equal(new Set(r2.looks.map((l) => mainKey(l.outfit))).size, 3);
});

test("Regenerate brings outfits not shown yet, then starts over", () => {
  const items = [
    ...["White", "Gray", "Black"].map((c, i) => g(`t${i}`, "Top", c as Color, ["Casual"])),
    ...["Blue", "Beige"].map((c, i) => g(`b${i}`, "Bottom", c as Color, ["Casual"])),
    g("s", "Shoes", "White", ["Casual"]),
  ];
  const o = opts({ occasion: "Everyday" });
  const keys = (shown: string[], extra: Partial<SearchOptions> = {}) => {
    const r = uniformCostSearch(items, { ...o, ...extra }, 3, shown);
    assert.ok(r.ok);
    return r.looks.map((l) => mainKey(l.outfit));
  };
  const a = keys([]);
  const b = keys(a);
  // 3 tops x 2 bottoms = 6 outfits: two rounds of three, all different, then the first three again.
  assert.equal(new Set([...a, ...b]).size, 6);
  assert.deepEqual(keys([...a, ...b]), a);
  // A different ranking (here a chosen accessory) still avoids what was shown.
  const c = keys(a, { accessories: [g("belt", "Accessory", "Red", ["Casual"])] });
  assert.ok(!c.some((k) => a.includes(k)));
  // Only part left: the new ones first, then the cheapest shown before.
  const d = keys([...a, b[0], b[1]]);
  assert.equal(d[0], b[2]);
  // A fixed piece stays in every look of every round.
  for (const shown of [[], a]) {
    const r = uniformCostSearch(items, { ...o, fixed: "t2" }, 3, shown);
    assert.ok(r.ok && r.looks.every((l) => l.outfit.some((x) => x.id === "t2")));
  }
});

test("building around a one-piece varies the shoes and coat instead", () => {
  const items = [
    g("d", "One-piece", "Black", ["Casual"]),
    g("d2", "One-piece", "White", ["Casual"]),
    ...["White", "Black", "Beige"].map((c, i) => g(`s${i}`, "Shoes", c as Color, ["Casual"])),
  ];
  const r = uniformCostSearch(items, opts({ outfitType: "one-piece", fixed: "d" }));
  assert.ok(r.ok);
  assert.ok(r.looks.every((l) => l.outfit.some((x) => x.id === "d")));
  assert.equal(new Set(r.looks.map((l) => l.outfit.find((x) => x.category === "Shoes")!.id)).size, 3);
});

test("rankOptional lists every candidate, fitting ones first", () => {
  const outfit = [g("t", "Top", "Blue", ["Casual"]), g("b", "Bottom", "Red", ["Casual"])];
  const cands = [g("x", "Accessory", "Green", ["Dressy"]), g("y", "Accessory", "Black", ["Casual"]), g("z", "Accessory", "Pink", ["Casual"])];
  const o = opts({ occasion: "Everyday" });
  const ids = rankOptional(outfit, cands, o);
  assert.deepEqual([...ids].sort(), ["x", "y", "z"]);
  assert.equal(ids[0], "y");
  assert.deepEqual(fillOne([{ outfit }], cands, o)[0], ids);
});

test("similar pieces take turns when only one is the best; unsuitable ones do not", () => {
  const looks = ["White", "Black", "Gray"].map((c, i) => [g(`t${i}`, "Top", c as Color, ["Casual"]), g("b", "Bottom", "Blue", ["Casual"])]);
  const hat = (id: string, color: Color, styles: Style[], weather?: SearchGarment["weather"]) => ({ ...g(id, "Accessory", color, styles), type: "Hat" as const, weather });
  const prefs = opts({ occasion: "Everyday", weather: "Hot" });
  const turn = (candidates: SearchGarment[], last?: string[]) => fillPlaces(looks, [{ key: "x", candidates, last }], prefs).map((l) => l.x[0]);
  // The sun hat is the better match (tagged, neutral); the brown cap has one clash with the jeans.
  const hats = [hat("sun", "Beige", ["Casual"], ["Hot"]), hat("cap", "Brown", ["Casual"]), hat("beanie", "Black", ["Casual"], ["Cold"]), hat("gala", "Black", ["Elegant"])];
  const first = turn(hats);
  assert.deepEqual(first, ["sun", "cap", "sun"]);
  assert.deepEqual(turn(hats, first), ["cap", "sun", "cap"]);
  // Without real alternatives the best one repeats.
  assert.deepEqual(turn([hats[0], hats[2], hats[3]]), ["sun", "sun", "sun"]);
  // A weather tag on jewelry does not count.
  const rings = [hat("a-ring", "Gray", ["Casual"]), hat("b-ring", "Gray", ["Casual"], ["Hot"])].map((x) => ({ ...x, type: "Jewelry" as const }));
  assert.deepEqual(rankOptional(looks[0], rings, prefs), ["a-ring", "b-ring"]);
  assert.deepEqual(turn(rings), ["a-ring", "b-ring", "a-ring"]);
});
