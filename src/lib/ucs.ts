// Uniform Cost Search over partial outfits.
//
// State:   an ordered partial outfit. The order depends on what the user asked for:
//            separates  Top -> Bottom -> Shoes
//            one-piece  One-piece -> Shoes
//          and, when a layer is wanted, Outerwear is added last.
// Actions: add one garment of the next category in that order.
// Step cost of adding garment g to state s:
//   +2 occasion  if an occasion is selected and g does not suit it. A formality the user set
//                decides where the occasion expects one; otherwise g's style tags decide.
//   +1 style     if a preferred style is selected and g does not have that tag
//   weather      if a weather is selected and g states the weather it is for (no tag = unknown, +0):
//                +0 if it includes that weather, +0.5 if only the next one on the scale
//                Hot - Mild - Cold (a Mild cap in Hot weather), +1 otherwise (a winter-only
//                hat in Hot weather). This applies to every piece, shoes and boots included,
//                and only through their own tags: boots are not assumed to be for the cold.
//   +1 color     for each earlier piece whose color differs from g's when neither is neutral
//                (each pair is scored once, when its second garment is added)
//   +0.5 color   for each bag or accessory the user chose that clashes with g the same way.
//                The chosen pieces are not searched: they are part of every look, and this
//                smaller cost lets the search rank the other pieces around them.
// Goal:    a state with every piece. Goals leave the queue in order of total cost, so the
//          first is optimal and continuing gives the next best. The search stops after
//          `maxLooks` goals. No outfit can repeat, because each state has one parent.
// Ties:    garments are expanded in ascending id order and equal costs leave the queue
//          in insertion order, so the same wardrobe always gives the same answer.

import {
  NEUTRALS,
  OCCASION_FORMALITY,
  OCCASION_STYLES,
  type Category,
  type Color,
  type Formality,
  type Occasion,
  type Style,
  type Weather,
} from "./labels.ts";

export interface SearchGarment {
  id: string;
  name: string;
  category: Category;
  color: Color;
  styles: Style[];
  formality?: Formality; // undefined = unspecified
  weather?: Weather[]; // undefined or empty = unspecified
}

export type OutfitType = "separates" | "one-piece";

/** null = no preference */
export interface Preferences {
  occasion: Occasion | null;
  style: Style | null;
  weather: Weather | null;
}

export interface SearchOptions extends Preferences {
  outfitType: OutfitType;
  outerwear: boolean;
  /** A bag and/or accessory the user chose for every look. */
  accessories?: SearchGarment[];
  /** Build around an item: the id of a clothing piece every look must include. */
  fixed?: string;
}

/** What a step is scored against: the preferences, and any accessory the user chose. */
export type Scoring = Preferences & Pick<SearchOptions, "accessories">;

/** The color cost of a clash with a chosen accessory: smaller than a clash between clothes. */
export const ACCESSORY_CLASH = 0.5;
/** Cost of a piece tagged only for the weather next to the selected one. */
export const WEATHER_NEAR = 0.5;
const NEAR: Partial<Record<Weather, readonly Weather[]>> = { Hot: ["Mild"], Mild: ["Hot", "Cold"], Cold: ["Mild"] };

/** Weather cost of a piece with these tags. Untagged pieces are unknown and cost nothing. */
export function weatherCostOf(tags: readonly Weather[] | undefined, weather: Weather | null): number {
  if (!weather || !tags?.length || tags.includes(weather)) return 0;
  return tags.some((t) => NEAR[weather]?.includes(t)) ? WEATHER_NEAR : 1;
}

export function searchOrder(o: Pick<SearchOptions, "outfitType" | "outerwear">): Category[] {
  const base: Category[] = o.outfitType === "one-piece" ? ["One-piece", "Shoes"] : ["Top", "Bottom", "Shoes"];
  return o.outerwear ? [...base, "Outerwear"] : base;
}

export interface ColorCost {
  withId: string;
  withName: string;
  colors: [Color, Color];
  cost: number; // 1 if the pair clashes (0.5 with a chosen accessory), 0 otherwise
}

export interface StepBreakdown {
  garment: SearchGarment;
  occasionCost: number; // 0 or 2
  styleCost: number; // 0 or 1
  weatherCost: number; // 0, 0.5 or 1
  colorCosts: ColorCost[]; // one entry per earlier piece
  stepCost: number;
}

export interface Node {
  pieces: SearchGarment[];
  breakdown: StepBreakdown[];
  cost: number;
  seq: number; // insertion order, used to break ties
}

export interface TraceEntry {
  order: number; // 1-based removal order from the priority queue
  pieces: string[];
  cost: number;
  look: number; // 1, 2, 3 for a complete outfit that became that look, 0 otherwise
  frontierSize: number; // queue size right after this removal
}

export interface Look {
  outfit: SearchGarment[];
  breakdown: StepBreakdown[];
  totalCost: number;
}

export type SearchResult =
  | { ok: false; missing: Category[] }
  | { ok: true; looks: Look[]; trace: TraceEntry[]; generated: number };

/** Binary min-heap ordered by (cost, seq). */
export class PriorityQueue {
  private heap: Node[] = [];

  get size() {
    return this.heap.length;
  }

  private less(a: Node, b: Node) {
    return a.cost < b.cost || (a.cost === b.cost && a.seq < b.seq);
  }

  push(node: Node) {
    const h = this.heap;
    h.push(node);
    let i = h.length - 1;
    while (i > 0) {
      const parent = (i - 1) >> 1;
      if (!this.less(h[i], h[parent])) break;
      [h[i], h[parent]] = [h[parent], h[i]];
      i = parent;
    }
  }

  pop(): Node | undefined {
    const h = this.heap;
    if (h.length === 0) return undefined;
    const top = h[0];
    const last = h.pop()!;
    if (h.length > 0) {
      h[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < h.length && this.less(h[l], h[m])) m = l;
        if (r < h.length && this.less(h[r], h[m])) m = r;
        if (m === i) break;
        [h[i], h[m]] = [h[m], h[i]];
        i = m;
      }
    }
    return top;
  }
}

export function isNeutral(c: Color) {
  return NEUTRALS.has(c);
}

export function suitsOccasion(g: Pick<SearchGarment, "styles" | "formality">, occasion: Occasion) {
  const expected = OCCASION_FORMALITY[occasion];
  if (expected && g.formality) return expected.includes(g.formality);
  return g.styles.some((s) => OCCASION_STYLES[occasion].includes(s));
}

const clashes = (a: Color, b: Color) => a !== b && !isNeutral(a) && !isNeutral(b);

export function stepCost(state: SearchGarment[], g: SearchGarment, { occasion, style, weather, accessories = [] }: Scoring): StepBreakdown {
  const occasionCost = occasion && !suitsOccasion(g, occasion) ? 2 : 0;
  const styleCost = style && !g.styles.includes(style) ? 1 : 0;
  const weatherCost = weatherCostOf(g.weather, weather);
  const colorCosts: ColorCost[] = [
    ...state.map((p) => ({ withId: p.id, withName: p.name, colors: [p.color, g.color] as [Color, Color], cost: clashes(p.color, g.color) ? 1 : 0 })),
    ...accessories
      .filter((a) => a.id !== g.id)
      .map((a) => ({ withId: a.id, withName: a.name, colors: [a.color, g.color] as [Color, Color], cost: clashes(a.color, g.color) ? ACCESSORY_CLASH : 0 })),
  ];
  const total = occasionCost + styleCost + weatherCost + colorCosts.reduce((s, c) => s + c.cost, 0);
  return { garment: g, occasionCost, styleCost, weatherCost, colorCosts, stepCost: total };
}

const byId = (a: SearchGarment, b: SearchGarment) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/**
 * The pieces that make a look a different outfit: its top and bottom, or its one-piece. Shoes or a
 * coat alone do not, and bags and accessories are not part of the search at all. A fixed piece
 * (Build around an item) is the same in every look, so it is left out; if that leaves no main
 * garment (a fixed one-piece), the other clothes decide instead.
 */
const MAIN: ReadonlySet<Category> = new Set<Category>(["Top", "Bottom", "One-piece"]);
export function mainKey(outfit: SearchGarment[], fixed?: string) {
  const free = outfit.filter((g) => g.id !== fixed);
  const main = free.filter((g) => MAIN.has(g.category));
  return (main.length ? main : free).map((g) => g.id).join("+");
}

/**
 * Complete outfits leave the queue cheapest first. A look is kept only if its main garments differ
 * from every earlier look's, so the looks vary when the wardrobe allows it; an outfit that only
 * changes the shoes or the coat is kept aside, and fills the remaining looks only when there are not
 * enough different main garments. `shown` (Regenerate) lists the main garments of looks shown
 * before: those come last, so the looks are new ones as long as the wardrobe has them, and once
 * every combination was shown the cheapest come back first.
 */
export function uniformCostSearch(garments: SearchGarment[], options: SearchOptions, maxLooks = 3, shown: readonly string[] = []): SearchResult {
  const order = searchOrder(options);
  const missing = order.filter((c) => !garments.some((g) => g.category === c));
  if (missing.length) return { ok: false, missing };

  // A fixed piece is the only candidate for its place, so the search fills the others around it.
  const fixed = garments.find((g) => g.id === options.fixed);
  const byCategory = new Map<Category, SearchGarment[]>(
    order.map((c) => [c, c === fixed?.category ? [fixed] : garments.filter((g) => g.category === c).sort(byId)]),
  );

  let seq = 0;
  const frontier = new PriorityQueue();
  frontier.push({ pieces: [], breakdown: [], cost: 0, seq: seq++ });
  const trace: (TraceEntry & { goal?: Look })[] = [];
  const before = new Set(shown);
  const fresh: Look[] = [];
  const again: Look[] = [];
  const repeats: Look[] = [];
  const seen = new Set<string>();

  while (frontier.size > 0 && fresh.length < maxLooks) {
    const node = frontier.pop()!;
    const isGoal = node.pieces.length === order.length;
    const entry: TraceEntry & { goal?: Look } = {
      order: trace.length + 1,
      pieces: node.pieces.map((p) => p.name),
      cost: node.cost,
      look: 0,
      frontierSize: frontier.size,
    };
    trace.push(entry);
    if (isGoal) {
      const look: Look = { outfit: node.pieces, breakdown: node.breakdown, totalCost: node.cost };
      const key = mainKey(node.pieces, fixed?.id);
      if (seen.has(key)) {
        if (repeats.length < maxLooks) repeats.push(look);
      } else {
        seen.add(key);
        if (!before.has(key)) fresh.push(look);
        else if (again.length < maxLooks) again.push(look);
      }
      entry.goal = look;
      continue;
    }
    for (const g of byCategory.get(order[node.pieces.length])!) {
      const b = stepCost(node.pieces, g, options);
      frontier.push({
        pieces: [...node.pieces, g],
        breakdown: [...node.breakdown, b],
        cost: node.cost + b.stepCost,
        seq: seq++,
      });
    }
  }

  // New outfits first, then ones shown before, then near-repeats, each cheapest first.
  const looks = [...fresh, ...again, ...repeats].slice(0, maxLooks);
  const number = new Map(looks.map((l, i) => [l, i + 1]));
  const steps = trace.map(({ goal, ...t }) => ({ ...t, look: goal ? (number.get(goal) ?? 0) : 0 }));
  return { ok: true, looks, trace: steps, generated: seq };
}

/** Total cost of a complete outfit under the same rules as the search. */
export const outfitCost = (pieces: SearchGarment[], p: Scoring) =>
  pieces.reduce((sum, g, i) => sum + stepCost(pieces.slice(0, i), g, p).stepCost, 0);

/** The best garments to swap in for one piece while the rest of the look stays the same. */
export function bestSwaps(outfit: SearchGarment[], index: number, garments: SearchGarment[], p: Scoring, max = 4): SearchGarment[] {
  const current = outfit[index];
  return garments
    .filter((g) => g.category === current.category && g.id !== current.id)
    .sort(byId)
    .map((g) => ({ g, cost: outfitCost(outfit.map((x, i) => (i === index ? g : x)), p) }))
    .sort((a, b) => a.cost - b.cost)
    .slice(0, max)
    .map((x) => x.g);
}

/**
 * Whether an optional piece (a bag or another accessory) fits a finished look: it suits the
 * occasion and style, is not for the opposite weather (the next weather is close enough), and clashes with at most one of the look's colors (a brown bag can go
 * with a blue shirt and blue jeans, but not with blue jeans and a red top).
 */
export const fitsLook = (b: StepBreakdown) =>
  b.occasionCost + b.styleCost === 0 && b.weatherCost < 1 && new Set(b.colorCosts.filter((c) => c.cost > 0).map((c) => c.colors[0])).size <= 1;

/**
 * Picks one optional piece for each look, after the search has ranked the looks.
 * Candidates are scored with the same step cost as the search, as if added last to the look;
 * only those that fit are kept, cheapest first; at equal cost a piece tagged for the selected weather
 * comes before one with no weather tag, which is unknown. Among the equally best pieces, a look
 * prefers one no earlier look got, so they are spread over the looks, and `round` moves each look
 * on to the next of them, so Regenerate shows another. A worse fit is never chosen over a better one.
 * Returns, for each look, the fitting ids with the chosen one first; an empty list leaves the slot empty.
 */
export function accessorize(looks: Look[], candidates: SearchGarment[], p: Scoring, round = 0): string[][] {
  const used = new Map<string, number>();
  const unknown = (g: SearchGarment) => (p.weather && g.weather?.includes(p.weather) ? 0 : 1);
  return looks.map(({ outfit }) => {
    const ranked = [...candidates]
      .sort(byId)
      .map((g) => ({ g, cost: stepCost(outfit, g, p) }))
      .filter((x) => fitsLook(x.cost))
      .map((x) => ({ g: x.g, key: [x.cost.stepCost, unknown(x.g)] }))
      .sort((a, b) => a.key[0] - b.key[0] || a.key[1] - b.key[1]);
    if (!ranked.length) return [];
    // Variety and Regenerate only move between the equally best pieces: a better fit always wins.
    const top = ranked.filter((x) => x.key[0] === ranked[0].key[0] && x.key[1] === ranked[0].key[1]).map((x) => x.g);
    const turned = top.map((_, k) => top[(k + round) % top.length]);
    // Stable sort: among pieces worn equally often, the turned order decides.
    const order = [...turned].sort((a, b) => (used.get(a.id) ?? 0) - (used.get(b.id) ?? 0));
    used.set(order[0].id, (used.get(order[0].id) ?? 0) + 1);
    return [...order, ...ranked.slice(top.length).map((x) => x.g)].map((g) => g.id);
  });
}

/**
 * Every candidate for an optional place (a bag or one accessory type), best first, so swiping
 * reaches all of them: pieces that fit the look come first (cheapest, then tagged for the weather),
 * then the others by the same cost. Nothing is left out for being a weak match.
 */
export function rankOptional(outfit: SearchGarment[], candidates: SearchGarment[], p: Scoring): string[] {
  const unknown = (g: SearchGarment) => (p.weather && g.weather?.includes(p.weather) ? 0 : 1);
  return [...candidates]
    .sort(byId)
    .map((g) => ({ g, b: stepCost(outfit, g, p) }))
    .sort((x, y) => Number(!fitsLook(x.b)) - Number(!fitsLook(y.b)) || x.b.stepCost - y.b.stepCost || unknown(x.g) - unknown(y.g))
    .map((x) => x.g.id);
}

const list = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

const FOR_OCCASION: Record<Occasion, string> = {
  Everyday: "everyday wear",
  University: "university",
  Work: "work",
  Dinner: "dinner",
  "Formal event": "a formal event",
  Workout: "a workout",
};

/** One natural sentence for the user, built only from the actual score breakdown. */
export function summarize({ breakdown }: Look, { occasion, style, weather }: Preferences): string {
  const names = (steps: StepBreakdown[]) => list(steps.map((s) => s.garment.name));
  const offOccasion = breakdown.filter((s) => s.occasionCost > 0);
  const offStyle = breakdown.filter((s) => s.styleCost > 0);
  const offWeather = breakdown.filter((s) => s.weatherCost > 0);
  const clashes = breakdown.flatMap((s) =>
    s.colorCosts.filter((c) => c.cost > 0).map((c) => `${c.colors[0].toLowerCase()} with ${c.colors[1].toLowerCase()}`),
  );

  const good: string[] = [];
  if (occasion && !offOccasion.length) good.push(`suits ${FOR_OCCASION[occasion]}`);
  if (style && !offStyle.length) good.push(`matches your ${style.toLowerCase()} style`);
  if (weather && !offWeather.length) good.push(`should work in ${weather.toLowerCase()} weather`);
  if (!clashes.length) good.push("has colors that work together");

  const off: string[] = [];
  if (offOccasion.length) off.push(`${names(offOccasion)} may not suit ${FOR_OCCASION[occasion!]}`);
  if (offStyle.length) off.push(`${names(offStyle)} may not feel ${style!.toLowerCase()}`);
  if (offWeather.length) off.push(`${names(offWeather)} may not suit ${weather!.toLowerCase()} weather`);
  if (clashes.length) off.push(`${list([...new Set(clashes)])} is a bold mix`);
  const start = good.length ? `This look ${list(good)}` : "This is the closest match in your wardrobe";
  return `${start}${off.length ? `, though ${off.join(", and ")}` : ""}.`;
}

/** The full cost breakdown, line by line, for the course demo (npm run ucs-demo). */
export function explain({ breakdown }: Look, { occasion, style, weather }: Preferences): string[] {
  const lines: string[] = [];
  for (const step of breakdown) {
    const g = step.garment;
    const parts: string[] = [];
    if (occasion) parts.push(step.occasionCost ? `does not suit ${occasion}, +2` : `suits ${occasion}, +0`);
    if (style) parts.push(step.styleCost ? `not ${style}, +1` : `${style}, +0`);
    if (weather) {
      if (step.weatherCost) parts.push(`only for ${g.weather!.join(", ")} weather, +${step.weatherCost}`);
      else parts.push(g.weather?.length ? `fits ${weather} weather, +0` : "weather unspecified, +0");
    }
    lines.push(`${g.name}: ${parts.length ? parts.join("; ") : "no preferences selected, +0"}.`);
    for (const c of step.colorCosts) {
      const [a, b] = c.colors;
      let why: string;
      if (c.cost > 0) why = `${a} and ${b} are different non-neutral colors, +${c.cost}`;
      else if (a === b) why = `both ${a}, +0`;
      else {
        const n = [a, b].filter(isNeutral);
        why = `${n.join(" and ")} ${n.length > 1 ? "are" : "is"} neutral, +0`;
      }
      lines.push(`  ${c.withName} with ${g.name}: ${why}.`);
    }
  }
  return lines;
}
