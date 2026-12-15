// Uniform Cost Search over partial outfits.
//
// State:   an ordered partial outfit. The order depends on what the user asked for:
//            separates  Top -> Bottom -> Shoes
//            one-piece  One-piece -> Shoes
//          and, when a layer is wanted, Outerwear is added last.
// Actions: add one garment of the next category in that order.
// Step cost of adding garment g to state s:
//   +2 occasion  if an occasion is selected and g has no style tag in that occasion's group
//   +1 style     if a preferred style is selected and g does not have that tag
//   +1 color     for each earlier piece whose color differs from g's when neither is neutral
//                (each pair is scored once, when its second garment is added)
// Goal:    a state with every piece. The search stops the first time a goal state is
//          removed from the priority queue, which is what makes the result optimal.
// Ties:    garments are expanded in ascending id order and equal costs leave the queue
//          in insertion order, so the same wardrobe always gives the same answer.

import { NEUTRALS, OCCASION_STYLES, type Category, type Color, type Occasion, type Style } from "./labels.ts";

export interface SearchGarment {
  id: string;
  name: string;
  category: Category;
  color: Color;
  styles: Style[];
}

export type OutfitType = "separates" | "one-piece";

export interface SearchOptions {
  occasion: Occasion | null; // null = any
  style: Style | null; // null = any
  outfitType: OutfitType;
  outerwear: boolean;
}

export function searchOrder(o: Pick<SearchOptions, "outfitType" | "outerwear">): Category[] {
  const base: Category[] = o.outfitType === "one-piece" ? ["One-piece", "Shoes"] : ["Top", "Bottom", "Shoes"];
  return o.outerwear ? [...base, "Outerwear"] : base;
}

export interface ColorCost {
  withId: string;
  withName: string;
  colors: [Color, Color];
  cost: number; // 1 if the pair clashes, 0 otherwise
}

export interface StepBreakdown {
  garment: SearchGarment;
  occasionCost: number; // 0 or 2
  styleCost: number; // 0 or 1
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
  isGoal: boolean;
  frontierSize: number; // queue size right after this removal
}

export type SearchResult =
  | { ok: false; missing: Category[] }
  | {
      ok: true;
      outfit: SearchGarment[];
      breakdown: StepBreakdown[];
      totalCost: number;
      trace: TraceEntry[];
      generated: number;
    };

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

export function stepCost(
  state: SearchGarment[],
  g: SearchGarment,
  { occasion, style }: Pick<SearchOptions, "occasion" | "style">,
): StepBreakdown {
  const occasionCost = occasion && !g.styles.some((s) => OCCASION_STYLES[occasion].includes(s)) ? 2 : 0;
  const styleCost = style && !g.styles.includes(style) ? 1 : 0;
  const colorCosts: ColorCost[] = state.map((p) => ({
    withId: p.id,
    withName: p.name,
    colors: [p.color, g.color],
    cost: p.color !== g.color && !isNeutral(p.color) && !isNeutral(g.color) ? 1 : 0,
  }));
  const total = occasionCost + styleCost + colorCosts.reduce((s, c) => s + c.cost, 0);
  return { garment: g, occasionCost, styleCost, colorCosts, stepCost: total };
}

export function uniformCostSearch(garments: SearchGarment[], options: SearchOptions): SearchResult {
  const order = searchOrder(options);
  const missing = order.filter((c) => !garments.some((g) => g.category === c));
  if (missing.length) return { ok: false, missing };

  const byCategory = new Map<Category, SearchGarment[]>(
    order.map((c) => [
      c,
      garments.filter((g) => g.category === c).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
    ]),
  );

  let seq = 0;
  const frontier = new PriorityQueue();
  frontier.push({ pieces: [], breakdown: [], cost: 0, seq: seq++ });
  const trace: TraceEntry[] = [];

  while (frontier.size > 0) {
    const node = frontier.pop()!;
    const isGoal = node.pieces.length === order.length;
    trace.push({
      order: trace.length + 1,
      pieces: node.pieces.map((p) => p.name),
      cost: node.cost,
      isGoal,
      frontierSize: frontier.size,
    });
    if (isGoal) {
      return {
        ok: true,
        outfit: node.pieces,
        breakdown: node.breakdown,
        totalCost: node.cost,
        trace,
        generated: seq,
      };
    }
    const nextCategory = order[node.pieces.length];
    for (const g of byCategory.get(nextCategory)!) {
      const b = stepCost(node.pieces, g, options);
      frontier.push({
        pieces: [...node.pieces, g],
        breakdown: [...node.breakdown, b],
        cost: node.cost + b.stepCost,
        seq: seq++,
      });
    }
  }
  // Unreachable when every category has at least one garment.
  return { ok: false, missing: order };
}

const list = (names: string[]) =>
  names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;

/** One to three short sentences for the user, built only from the actual score breakdown. */
export function summarize(breakdown: StepBreakdown[], { occasion, style }: SearchOptions): string[] {
  const out: string[] = [];
  const names = (steps: StepBreakdown[]) => list(steps.map((s) => s.garment.name));
  const offOccasion = breakdown.filter((s) => s.occasionCost > 0);
  const offStyle = breakdown.filter((s) => s.styleCost > 0);
  const clashes = breakdown.flatMap((s) =>
    s.colorCosts.filter((c) => c.cost > 0).map((c) => `${c.colors[0].toLowerCase()} with ${c.colors[1].toLowerCase()}`),
  );

  const good: string[] = [];
  if (occasion && !offOccasion.length) good.push(`suits ${occasion === "Formal event" ? "a formal event" : occasion.toLowerCase()}`);
  if (style && !offStyle.length) good.push(`matches your ${style.toLowerCase()} style`);
  if (!clashes.length) good.push("has colors that work together");
  if (good.length) out.push(`This look ${list(good)}.`);

  const compromises: string[] = [];
  if (offOccasion.length) compromises.push(`${names(offOccasion)} ${offOccasion.length > 1 ? "aren't" : "isn't"} tagged for ${occasion}`);
  if (offStyle.length) compromises.push(`${names(offStyle)} ${offStyle.length > 1 ? "aren't" : "isn't"} tagged ${style}`);
  if (clashes.length) compromises.push(`it pairs ${list([...new Set(clashes)])}`);
  if (compromises.length) {
    out.push(`Small compromise: ${compromises.join("; ")}. No other combination in your wardrobe scored better.`);
  }
  return out;
}

/** The full cost breakdown, line by line, for the "How this outfit was chosen" section. */
export function explain(breakdown: StepBreakdown[], { occasion, style }: SearchOptions): string[] {
  const lines: string[] = [];
  for (const step of breakdown) {
    const g = step.garment;
    const parts: string[] = [];
    if (occasion) parts.push(step.occasionCost ? `no tag suited to ${occasion}, +2` : `suits ${occasion}, +0`);
    if (style) parts.push(step.styleCost ? `not ${style}, +1` : `${style}, +0`);
    lines.push(`${g.name}: ${parts.length ? parts.join("; ") : "no occasion or style selected, +0"}.`);
    for (const c of step.colorCosts) {
      const [a, b] = c.colors;
      let why: string;
      if (c.cost === 1) why = `${a} and ${b} are different non-neutral colors, +1`;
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
