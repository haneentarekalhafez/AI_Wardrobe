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

/** The piece "Style Me" carries over: the outfit's exact top, or its one-piece. */
export function tryOnPick<T extends { category: Category }>(outfit: T[]): T | undefined {
  return outfit.find((g) => g.category === "Top") ?? outfit.find((g) => g.category === "One-piece");
}
