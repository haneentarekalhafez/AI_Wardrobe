// Turns CLIP's scores for the garment-type prompts into a type and a category, and says how sure
// that is. Kept free of the model so the rules can be unit tested.
//
// Every type of every category is compared with the photo at once, so a handbag, a scarf or a
// beanie is found among all the types and brings its own category (Accessories) with it.

import { CATEGORIES, GARMENT_TYPES, TYPES, type Category, type GarmentType } from "./labels.ts";

export interface Ranked<T extends string> {
  label: T;
  score: number;
}

/** A type is filled in only when it has at least this share of the scores. */
export const TYPE_SURE = 0.5;
/** When the type is unsure, its category is still filled in if the category has this share. */
export const CATEGORY_SURE = 0.8;
/** An unsure Scarf / Hijab that leads with this share still fills in Accessories, to confirm the type there. */
export const SCARF_LEADS = 0.2;

export interface TypeGuess {
  /** Best first; scores add up to 1. */
  ranked: Ranked<GarmentType>[];
  categories: Ranked<Category>[];
  /** Set only when the model is sure; otherwise the user is asked to confirm. */
  type: GarmentType | null;
  category: Category | null;
}

/** All the prompts to score, in a fixed order. */
export const typePrompts = (): string[] => TYPES.flatMap((t) => GARMENT_TYPES[t].prompts);

/**
 * `score` gives CLIP's probability for one prompt. A type scores the average of its prompts, or
 * its best one for a type that joins different-looking things (Scarf / Hijab).
 */
export function rankTypes(score: (prompt: string) => number): TypeGuess {
  const raw = TYPES.map((t) => {
    const def: { prompts: readonly string[]; anyOf?: boolean } = GARMENT_TYPES[t];
    const s = def.prompts.map(score);
    return { label: t, score: def.anyOf ? Math.max(...s) : s.reduce((a, b) => a + b, 0) / s.length };
  });
  const total = raw.reduce((s, r) => s + r.score, 0) || 1;
  const ranked = raw.map((r) => ({ label: r.label, score: r.score / total })).sort((a, b) => b.score - a.score);
  const categories = CATEGORIES.map((c) => ({
    label: c,
    score: ranked.filter((r) => GARMENT_TYPES[r.label].category === c).reduce((s, r) => s + r.score, 0),
  })).sort((a, b) => b.score - a.score);
  const [best] = ranked;
  const type = best.score >= TYPE_SURE ? best.label : null;
  const scarfLeads = best.label === "Scarf" && best.score >= SCARF_LEADS;
  const category = type
    ? GARMENT_TYPES[type].category
    : scarfLeads
      ? "Accessory"
      : categories[0].score >= CATEGORY_SURE
        ? categories[0].label
        : null;
  return { ranked, categories, type, category };
}

/** The best types inside one category, with scores rescaled to that category. */
export function rankIn(ranked: Ranked<GarmentType>[], category: Category): Ranked<GarmentType>[] {
  const inside = ranked.filter((r) => GARMENT_TYPES[r.label].category === category);
  const total = inside.reduce((s, r) => s + r.score, 0) || 1;
  return inside.map((r) => ({ label: r.label, score: r.score / total }));
}

/** What to offer when the type needs confirming: the likeliest few, inside the chosen category if there is one. */
export const typeChoices = (ranked: Ranked<GarmentType>[], category: Category | "", n = 3) =>
  (category ? rankIn(ranked, category) : ranked).slice(0, n).map((r) => r.label);
