// Uniform Cost Search over partial outfits.
//
// State:   an ordered partial outfit: [] -> [top] -> [top, bottom] -> [top, bottom, shoes].
// Actions: add one garment of the next category in the fixed order Top, Bottom, Shoes.
// Step cost of adding garment g to state s:
//   +2 if g has no style tag equal to the selected occasion
//   +1 for each earlier piece p in s where p.color != g.color and neither color is neutral
//      (each color pair is scored exactly once, when its second garment is added)
// Goal:    a state with all three pieces. The search stops the first time a goal
//          state is removed from the priority queue, which is what makes UCS optimal.
// Ties:    garments are expanded in ascending id order and the queue breaks equal
//          costs by insertion order, so the same wardrobe always gives the same answer.

import { NEUTRALS, type Category, type Color, type Style } from "./labels.ts";

export interface SearchGarment {
  id: string;
  name: string;
  category: Category;
  color: Color;
  styles: Style[];
}

export const SEARCH_ORDER: Category[] = ["Top", "Bottom", "Shoes"];

export interface ColorCost {
  withId: string;
  withName: string;
  colors: [Color, Color];
  cost: number; // 1 if the pair clashes, 0 otherwise
}

export interface StepBreakdown {
  garment: SearchGarment;
  styleCost: number; // 0 or 2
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
  occasion: Style,
): StepBreakdown {
  const styleCost = g.styles.includes(occasion) ? 0 : 2;
  const colorCosts: ColorCost[] = state.map((p) => ({
    withId: p.id,
    withName: p.name,
    colors: [p.color, g.color],
    cost: p.color !== g.color && !isNeutral(p.color) && !isNeutral(g.color) ? 1 : 0,
  }));
  const total = styleCost + colorCosts.reduce((s, c) => s + c.cost, 0);
  return { garment: g, styleCost, colorCosts, stepCost: total };
}

export function missingCategories(garments: SearchGarment[]): Category[] {
  return SEARCH_ORDER.filter((c) => !garments.some((g) => g.category === c));
}

export function uniformCostSearch(garments: SearchGarment[], occasion: Style): SearchResult {
  const missing = missingCategories(garments);
  if (missing.length) return { ok: false, missing };

  const byCategory = new Map<Category, SearchGarment[]>(
    SEARCH_ORDER.map((c) => [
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
    const isGoal = node.pieces.length === SEARCH_ORDER.length;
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
    const nextCategory = SEARCH_ORDER[node.pieces.length];
    for (const g of byCategory.get(nextCategory)!) {
      const b = stepCost(node.pieces, g, occasion);
      frontier.push({
        pieces: [...node.pieces, g],
        breakdown: [...node.breakdown, b],
        cost: node.cost + b.stepCost,
        seq: seq++,
      });
    }
  }
  // Unreachable when every category has at least one garment.
  return { ok: false, missing: SEARCH_ORDER };
}

/** Human-readable explanation built only from the actual score breakdown. */
export function explain(breakdown: StepBreakdown[], occasion: Style): string[] {
  const lines: string[] = [];
  for (const step of breakdown) {
    const g = step.garment;
    lines.push(
      step.styleCost === 0
        ? `${g.name}: tagged ${occasion}, no style cost (+0).`
        : `${g.name}: not tagged ${occasion} (has ${g.styles.join(", ") || "no style"}), style cost +2.`,
    );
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
