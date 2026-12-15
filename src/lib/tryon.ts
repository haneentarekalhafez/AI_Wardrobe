// Which garments the virtual try-on can apply, and how each is sent.

import type { Category } from "./labels.ts";

export type TryOnCategory = "tops" | "bottoms" | "one-pieces";

export const TRY_ON_CATEGORY: Partial<Record<Category, TryOnCategory>> = {
  Top: "tops",
  Outerwear: "tops",
  Bottom: "bottoms",
  "One-piece": "one-pieces",
};

export const canTryOn = (g: { category: Category }) => g.category in TRY_ON_CATEGORY;

const PREFERRED: Category[] = ["Top", "One-piece", "Bottom", "Outerwear"];

/** The piece "Style Me" carries over: the outfit's exact top, or else its next supported piece. */
export function tryOnPick<T extends { category: Category }>(outfit: T[]): T | undefined {
  for (const c of PREFERRED) {
    const g = outfit.find((p) => p.category === c);
    if (g) return g;
  }
}
