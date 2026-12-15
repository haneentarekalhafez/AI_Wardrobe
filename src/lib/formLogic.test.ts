import { test } from "node:test";
import assert from "node:assert/strict";
import { applySuggestion, changeCategory, clearUntouched, EMPTY_FORM, type Field, type Suggestion } from "./formLogic.ts";
import { OCCASION_STYLES, STYLES, TYPE_PROMPTS, TYPES, slotOf, typeGroup, typePlural, typesFor } from "./labels.ts";

const s: Suggestion = {
  type: "T-shirt",
  color: "Blue",
  pattern: "Solid",
  styles: ["Casual"],
  ranked: { type: [{ label: "T-shirt", score: 0.6 }, { label: "Cardigan", score: 0.3 }, { label: "Coat", score: 0.1 }] },
};
const touched = (...f: Field[]) => new Set<Field>(f);

test("a suggestion fills every untouched field", () => {
  assert.deepEqual(applySuggestion(EMPTY_FORM, touched(), s), { category: "Top", type: "T-shirt", color: "Blue", pattern: "Solid", styles: ["Casual"], formality: "", weather: [] });
});

test("a late suggestion never changes what the user entered", () => {
  const mine = { category: "Top", type: "Hoodie", color: "Red", pattern: "Striped", styles: ["Sporty"], formality: "Formal" } as const;
  const values = { ...mine, styles: [...mine.styles], weather: ["Cold" as const] };
  assert.deepEqual(applySuggestion(values, touched("type", "color", "pattern", "styles", "formality", "weather"), s), values);
  // Deliberately cleared styles stay cleared.
  assert.deepEqual(applySuggestion({ ...values, styles: [] }, touched("styles"), s).styles, []);
});

test("if only the category was chosen, the type is suggested inside it", () => {
  const r = applySuggestion({ ...EMPTY_FORM, category: "Outerwear" }, touched("category"), s);
  assert.deepEqual([r.category, r.type], ["Outerwear", "Cardigan"]);
});

test("replacing the photo clears suggestions but keeps the user's fields", () => {
  const filled = applySuggestion({ ...EMPTY_FORM, color: "Red" }, touched("color"), s);
  assert.deepEqual(clearUntouched(filled, touched("color")), { ...EMPTY_FORM, color: "Red" });
});

test("changing category drops a type that does not belong", () => {
  const top = { ...EMPTY_FORM, category: "Top", type: "T-shirt" } as const;
  assert.equal(changeCategory({ ...top, styles: [] }, "Outerwear", s).type, "Cardigan");
  assert.equal(changeCategory({ ...top, styles: [] }, "Shoes", null).type, "");
});

test("weather and formality are suggested only for obvious types and never override the user", () => {
  const puffer = { ...s, type: "Puffer" } as Suggestion;
  assert.deepEqual(applySuggestion(EMPTY_FORM, touched(), puffer).weather, ["Cold"]);
  assert.equal(applySuggestion(EMPTY_FORM, touched(), puffer).formality, "");
  assert.deepEqual(applySuggestion({ ...EMPTY_FORM, weather: [] }, touched("weather"), puffer).weather, []);
});

test("older type names keep working in filters and outfit slots", () => {
  assert.equal(typeGroup("Button-down shirt"), "Shirt");
  assert.equal(slotOf({ category: "Accessory", type: "Bag" }), "Bag");
  assert.equal(slotOf({ category: "Accessory", type: "Hat" }), "Extra");
  assert.equal(slotOf({ category: "Top", type: "Blazer" }), "Top");
  assert.deepEqual((["Shirt", "Scarf", "Jeans", "Casual dress", "Jewelry"] as const).map(typePlural), ["Shirts", "Scarves", "Jeans", "Casual dresses", "Jewelry"]);
});

test("saved items with an older type or category stay selectable", () => {
  assert.ok(typesFor("Top", "Blazer").includes("Blazer"));
  assert.ok(typesFor("Top", "Button-down shirt").includes("Button-down shirt"));
  assert.ok(!typesFor("Top").includes("Blazer"));
});

test("label lists are consistent", () => {
  assert.deepEqual(Object.keys(TYPE_PROMPTS), TYPES);
  for (const group of Object.values(OCCASION_STYLES)) assert.ok(group.every((x) => STYLES.includes(x)));
});
