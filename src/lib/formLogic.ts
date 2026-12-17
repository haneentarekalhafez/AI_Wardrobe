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
import { rankIn, TYPE_SURE } from "./typeRanking.ts";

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
  /** Null when the model is unsure of the type; `category` may still be known. */
  type: GarmentType | null;
  category: Category | null;
  color: Color;
  /** Null when unsure, so the user chooses. */
  pattern: Pattern | null;
  /** Empty unless the photo clearly shows a weather. */
  weather: Weather[];
  styles: Style[];
  ranked: { type: Array<{ label: GarmentType; score: number }> };
}

/** The best type inside a category, if the model is sure enough of it there. */
function sureTypeIn(s: Suggestion, category: Category) {
  const [best] = rankIn(s.ranked.type, category);
  return best && best.score >= TYPE_SURE ? best.label : undefined;
}

/**
 * Formality follows the type where it makes it obvious. Weather comes from the type too, or from
 * clear evidence in the photo, and otherwise stays unspecified. A type the user chose settles the
 * weather; a type the model only guessed does not outweigh what the photo clearly shows.
 * A field the user set is kept.
 */
export function withTypeDefaults(values: FormValues, touched: ReadonlySet<Field>, s?: Pick<Suggestion, "weather"> | null): FormValues {
  const next = { ...values };
  if (!touched.has("formality")) next.formality = (values.type && TYPE_FORMALITY[values.type]) || "";
  if (!touched.has("weather")) {
    const byType = (values.type && TYPE_WEATHER[values.type]) || [];
    const byPhoto = s?.weather ?? [];
    const [first, second] = touched.has("type") ? [byType, byPhoto] : [byPhoto, byType];
    next.weather = [...(first.length ? first : second)];
  }
  return next;
}

/** Fills only the fields the user has not touched. */
export function applySuggestion(values: FormValues, touched: ReadonlySet<Field>, s: Suggestion): FormValues {
  const next = { ...values };
  if (!touched.has("type")) {
    if (touched.has("category") && values.category) {
      // The user chose the category: suggest a type inside it, or leave it to be confirmed.
      next.type = sureTypeIn(s, values.category) ?? "";
    } else if (!touched.has("category")) {
      // An unsure type is left empty for the user to confirm, never filled with a guess.
      next.type = s.type ?? "";
      next.category = s.type ? TYPE_TO_CATEGORY[s.type] : (s.category ?? "");
    }
  }
  if (!touched.has("color")) next.color = s.color;
  if (!touched.has("pattern")) next.pattern = s.pattern ?? "";
  if (!touched.has("styles")) next.styles = [...s.styles];
  return withTypeDefaults(next, touched, s);
}

/** A new photo clears earlier suggestions but keeps everything the user entered. */
export function clearUntouched(values: FormValues, touched: ReadonlySet<Field>): FormValues {
  const next: FormValues = { ...values };
  for (const f of ALL_FIELDS) if (!touched.has(f)) Object.assign(next, { [f]: EMPTY_FORM[f] });
  // A type the user chose always brings its category with it.
  if (touched.has("type")) next.category = values.category;
  return next;
}

/** Changing the category keeps the type only if it belongs there; otherwise the type is cleared. */
export function changeCategory(values: FormValues, category: Category): FormValues {
  const fits = values.type && typesFor(category).includes(values.type);
  return { ...values, category, type: fits ? values.type : "" };
}
