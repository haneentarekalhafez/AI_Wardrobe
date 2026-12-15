// How automatic suggestions are merged into the garment form. Kept free of React
// so the rule "a suggestion never overwrites the user" can be unit tested.

import {
  TYPE_FORMALITY,
  TYPE_TO_CATEGORY,
  TYPE_WEATHER,
  typesFor,
  type Category,
  type Color,
  type Formality,
  type GarmentType,
  type Pattern,
  type SavedType,
  type Style,
  type Weather,
} from "./labels.ts";

export interface FormValues {
  category: Category | "";
  type: SavedType | "";
  color: Color | "";
  pattern: Pattern | "";
  styles: Style[];
  /** "" and [] mean unspecified. */
  formality: Formality | "";
  weather: Weather[];
}

export type Field = keyof FormValues;
export const ALL_FIELDS: Field[] = ["category", "type", "color", "pattern", "styles", "formality", "weather"];
export const EMPTY_FORM: FormValues = { category: "", type: "", color: "", pattern: "", styles: [], formality: "", weather: [] };

export interface Suggestion {
  type: GarmentType;
  color: Color;
  pattern: Pattern;
  styles: Style[];
  ranked: { type: Array<{ label: GarmentType; score: number }> };
}

const bestTypeIn = (s: Suggestion, category: Category) =>
  s.ranked.type.find((t) => TYPE_TO_CATEGORY[t.label] === category)?.label;

/** Weather and formality follow the type where it makes them obvious, unless the user set them. */
export function withTypeDefaults(values: FormValues, touched: ReadonlySet<Field>): FormValues {
  const next = { ...values };
  if (!touched.has("formality")) next.formality = (values.type && TYPE_FORMALITY[values.type]) || "";
  if (!touched.has("weather")) next.weather = [...((values.type && TYPE_WEATHER[values.type]) || [])];
  return next;
}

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
  return withTypeDefaults(next, touched);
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
