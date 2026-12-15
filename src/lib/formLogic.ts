// How automatic suggestions are merged into the garment form. Kept free of React
// so the rule "a suggestion never overwrites the user" can be unit tested.

import { TYPE_TO_CATEGORY, typesFor, type Category, type Color, type GarmentType, type Pattern, type SavedType, type Style } from "./labels.ts";

export interface FormValues {
  category: Category | "";
  type: SavedType | "";
  color: Color | "";
  pattern: Pattern | "";
  styles: Style[];
}

export type Field = keyof FormValues;
export const ALL_FIELDS: Field[] = ["category", "type", "color", "pattern", "styles"];
export const EMPTY_FORM: FormValues = { category: "", type: "", color: "", pattern: "", styles: [] };

export interface Suggestion {
  type: GarmentType;
  color: Color;
  pattern: Pattern;
  styles: Style[];
  ranked: { type: Array<{ label: GarmentType; score: number }> };
}

const bestTypeIn = (s: Suggestion, category: Category) =>
  s.ranked.type.find((t) => TYPE_TO_CATEGORY[t.label] === category)?.label;

/** Fills only the fields the user has not touched. */
export function applySuggestion(values: FormValues, touched: ReadonlySet<Field>, s: Suggestion): FormValues {
  const next = { ...values };
  if (!touched.has("type")) {
    if (touched.has("category") && values.category) {
      // The user chose the category: suggest the best type inside it.
      next.type = bestTypeIn(s, values.category) ?? values.type;
    } else if (!touched.has("category")) {
      next.type = s.type;
      next.category = TYPE_TO_CATEGORY[s.type];
    }
  }
  if (!touched.has("color")) next.color = s.color;
  if (!touched.has("pattern")) next.pattern = s.pattern;
  if (!touched.has("styles")) next.styles = [...s.styles];
  return next;
}

/** A new photo clears earlier suggestions but keeps everything the user entered. */
export function clearUntouched(values: FormValues, touched: ReadonlySet<Field>): FormValues {
  const next: FormValues = { ...values };
  for (const f of ALL_FIELDS) if (!touched.has(f)) Object.assign(next, { [f]: EMPTY_FORM[f] });
  // A type the user chose always brings its category with it.
  if (touched.has("type")) next.category = values.category;
  return next;
}

/** Changing the category keeps the type only if it belongs there. */
export function changeCategory(values: FormValues, category: Category, s: Suggestion | null): FormValues {
  const fits = values.type && typesFor(category).includes(values.type);
  return { ...values, category, type: fits ? values.type : ((s && bestTypeIn(s, category)) ?? "") };
}
