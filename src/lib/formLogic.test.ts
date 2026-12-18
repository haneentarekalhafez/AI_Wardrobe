import { test } from "node:test";
import assert from "node:assert/strict";
import { applySuggestion, changeCategory, clearUntouched, EMPTY_FORM, withTypeDefaults, type Field, type Suggestion } from "./formLogic.ts";
import { CATEGORIES, GARMENT_TYPES, OCCASION_STYLES, STYLES, TYPES, TYPE_TO_CATEGORY, currentType, slotOf, typeGroup, typeLabel, typePlural, typesFor } from "./labels.ts";
import { rankTypes, typeChoices, typePrompts } from "./typeRanking.ts";
import { PATTERN_PROMPTS, WEATHER_EVIDENCE, patternPrompts, rankPattern, rankWeather, weatherPrompts } from "./attributeRanking.ts";

const s: Suggestion = {
  type: "T-shirt",
  category: "Top",
  color: "Blue",
  pattern: "Solid",
  weather: [],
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

test("changing category clears a type that does not belong and keeps one that does", () => {
  const top = { ...EMPTY_FORM, category: "Top", type: "T-shirt" } as const;
  assert.equal(changeCategory({ ...top, styles: [] }, "Outerwear").type, "");
  assert.equal(changeCategory({ ...top, styles: [] }, "Shoes").type, "");
  const legacy = { ...EMPTY_FORM, category: "Top", type: "Blazer" } as const;
  assert.equal(changeCategory({ ...legacy, styles: [] }, "Outerwear").type, "Blazer");
});

test("an unsure type is left for the user to confirm, with a sure category still filled", () => {
  const unsure: Suggestion = { ...s, type: null, category: "Outerwear", ranked: { type: [{ label: "Cardigan", score: 0.4 }, { label: "Blazer", score: 0.35 }, { label: "Sweater", score: 0.25 }] } };
  const r = applySuggestion(EMPTY_FORM, touched(), unsure);
  assert.deepEqual([r.category, r.type, r.color], ["Outerwear", "", "Blue"]);
  assert.deepEqual(typeChoices(unsure.ranked.type, r.category), ["Cardigan", "Blazer"]);
  assert.deepEqual(typeChoices(unsure.ranked.type, ""), ["Cardigan", "Blazer", "Sweater"]);
  // Nothing sure at all: both stay empty.
  assert.deepEqual(applySuggestion(EMPTY_FORM, touched(), { ...unsure, category: null }).category, "");
  // A category the user chose gets a type only when the model is sure of one inside it.
  assert.equal(applySuggestion({ ...EMPTY_FORM, category: "Top" }, touched("category"), unsure).type, "Sweater");
  assert.equal(applySuggestion({ ...EMPTY_FORM, category: "Outerwear" }, touched("category"), unsure).type, "Cardigan");
});

test("weather and formality are suggested only for obvious types and never override the user", () => {
  const puffer = { ...s, type: "Puffer" } as Suggestion;
  assert.deepEqual(applySuggestion(EMPTY_FORM, touched(), puffer).weather, ["Cold"]);
  assert.equal(applySuggestion(EMPTY_FORM, touched(), puffer).formality, "");
  assert.deepEqual(applySuggestion({ ...EMPTY_FORM, weather: [] }, touched("weather"), puffer).weather, []);
});

test("photo weather is used only when the type does not settle it, and the user's choice is kept", () => {
  const beanie = { ...s, type: "Hat", category: "Accessory", weather: ["Cold"] } as Suggestion;
  assert.deepEqual(applySuggestion(EMPTY_FORM, touched(), beanie).weather, ["Cold"]);
  // A guessed type does not outweigh clear evidence in the photo (a puffer guessed as a raincoat)...
  assert.deepEqual(applySuggestion(EMPTY_FORM, touched(), { ...beanie, type: "Raincoat" }).weather, ["Cold"]);
  // ...but fills in when the photo shows nothing, and a type the user chose settles it.
  assert.deepEqual(applySuggestion(EMPTY_FORM, touched(), { ...s, type: "Shorts" }).weather, ["Hot"]);
  assert.deepEqual(withTypeDefaults({ ...EMPTY_FORM, type: "Raincoat" }, touched("type"), beanie).weather, ["Rainy"]);
  // No evidence: unspecified.
  assert.deepEqual(applySuggestion(EMPTY_FORM, touched(), { ...s, type: "Sweater" }).weather, []);
  // The user's own weather, including none at all, is never replaced.
  assert.deepEqual(applySuggestion({ ...EMPTY_FORM, weather: ["Mild"] }, touched("weather"), beanie).weather, ["Mild"]);
  assert.deepEqual(applySuggestion(EMPTY_FORM, touched("weather"), beanie).weather, []);
  // Choosing a type that says nothing about weather keeps the photo's evidence.
  assert.deepEqual(withTypeDefaults({ ...EMPTY_FORM, type: "Hat" }, touched("type"), beanie).weather, ["Cold"]);
});

test("an unsure pattern is left for the user, and a chosen pattern is kept", () => {
  assert.equal(applySuggestion(EMPTY_FORM, touched(), { ...s, pattern: null }).pattern, "");
  assert.equal(applySuggestion({ ...EMPTY_FORM, pattern: "Solid" }, touched("pattern"), { ...s, pattern: "Patterned" }).pattern, "Solid");
});

const scorer = (prompts: string[], weights: Record<string, number>) => {
  const raw = prompts.map((p) => weights[p] ?? 0.01);
  const z = raw.reduce((a, b) => a + b, 0);
  return (p: string) => raw[prompts.indexOf(p)] / z;
};

test("weather needs clear evidence; anything else stays unspecified", () => {
  const ps = weatherPrompts();
  assert.equal(new Set(ps).size, ps.length);
  const beanie = scorer(ps, { [WEATHER_EVIDENCE.Cold[0]]: 3 });
  assert.deepEqual(rankWeather(beanie).weather, ["Cold"]);
  const sweater = scorer(ps, { [WEATHER_EVIDENCE.Any[1]]: 1, [WEATHER_EVIDENCE.Cold[0]]: 0.5 });
  assert.deepEqual(rankWeather(sweater).weather, []);
  // Evenly split between cold and hot: unspecified.
  const unsure = scorer(ps, { [WEATHER_EVIDENCE.Cold[1]]: 1, [WEATHER_EVIDENCE.Hot[0]]: 1 });
  assert.deepEqual(rankWeather(unsure).weather, []);
});

test("Solid only without a visible pattern; other repeated motifs are Patterned", () => {
  const ps = patternPrompts();
  assert.equal(new Set(ps).size, ps.length);
  assert.equal(rankPattern(scorer(ps, Object.fromEntries(PATTERN_PROMPTS.Solid.map((p) => [p, 2])))).pattern, "Solid");
  assert.equal(rankPattern(scorer(ps, Object.fromEntries(PATTERN_PROMPTS.Striped.map((p) => [p, 2])))).pattern, "Striped");
  assert.equal(rankPattern(scorer(ps, Object.fromEntries(PATTERN_PROMPTS.Patterned.map((p) => [p, 2])))).pattern, "Patterned");
  // No label is sure: the user chooses, rather than getting Solid by default.
  const mixed = Object.fromEntries([...PATTERN_PROMPTS.Striped, ...PATTERN_PROMPTS.Plaid, ...PATTERN_PROMPTS.Patterned].map((p) => [p, 1]));
  assert.equal(rankPattern(scorer(ps, mixed)).pattern, null);
  const even = Object.fromEntries([...PATTERN_PROMPTS.Solid, ...PATTERN_PROMPTS.Floral, ...PATTERN_PROMPTS.Striped].map((p) => [p, 1]));
  assert.equal(rankPattern(scorer(ps, even)).pattern, null);
});

test("older type names keep working in filters and outfit slots", () => {
  assert.equal(typeGroup("Button-down shirt"), "Shirt");
  assert.equal(slotOf({ category: "Accessory", type: "Bag" }), "Bag");
  assert.equal(slotOf({ category: "Accessory", type: "Hat" }), "Extra");
  assert.equal(slotOf({ category: "Top", type: "Blazer" }), "Top");
  assert.deepEqual((["Shirt", "Scarf", "Jeans", "Casual dress", "Jewelry"] as const).map(typePlural), ["Shirts", "Scarf / Hijab", "Jeans", "Casual dresses", "Jewelry"]);
});

test("saved items with an older type or category stay selectable", () => {
  assert.ok(typesFor("Top", "Blazer").includes("Blazer"));
  assert.ok(typesFor("Top", "Button-down shirt").includes("Button-down shirt"));
  assert.ok(!typesFor("Top").includes("Blazer"));
});

test("label lists are consistent", () => {
  // One list: every category has types, every type has prompts, and no prompt is used twice.
  for (const c of CATEGORIES) assert.ok(typesFor(c).length > 0, c);
  for (const t of TYPES) assert.ok(GARMENT_TYPES[t].prompts.length > 0 && TYPE_TO_CATEGORY[t] === GARMENT_TYPES[t].category, t);
  assert.equal(new Set(typePrompts()).size, typePrompts().length);
  for (const group of Object.values(OCCASION_STYLES)) assert.ok(group.every((x) => STYLES.includes(x)));
});

test("types of every category compete, and the type brings its category", () => {
  // Scores as CLIP would give them: one prompt clearly ahead.
  const scoreFor = (wanted: string, share = 0.9) => {
    const all = typePrompts();
    return (p: string) => (p === wanted ? share : (1 - share) / (all.length - 1));
  };
  for (const [prompt, type, category] of [
    ["a photo of a handbag", "Handbag", "Accessory"],
    ["a photo of a scarf", "Scarf", "Accessory"],
    ["a photo of a knitted beanie", "Hat", "Accessory"],
    ["a photo of a leather jacket", "Leather jacket", "Outerwear"],
    ["a photo of a knitted sweater", "Sweater", "Top"],
  ] as const) {
    const g = rankTypes(scoreFor(prompt));
    assert.deepEqual([g.type, g.category], [type, category], prompt);
  }
  // Two close guesses: no type, and the category only if they share one.
  const close = (a: string, b: string) => (p: string) => (p === a || p === b ? 0.45 : 0.1 / (typePrompts().length - 2));
  const knit = rankTypes(close("a photo of a knitted sweater", "a photo of a hoodie"));
  assert.deepEqual([knit.type, knit.category], [null, "Top"]);
  const mixed = rankTypes(close("a photo of a knitted sweater", "a photo of a handbag"));
  assert.deepEqual([mixed.type, mixed.category], [null, null]);
});

test("Scarf / Hijab: one accessory type for scarves, hijabs and headscarves", () => {
  assert.equal(TYPE_TO_CATEGORY.Scarf, "Accessory");
  assert.equal(typeLabel("Scarf"), "Scarf / Hijab");
  assert.equal(typePlural("Scarf"), "Scarf / Hijab");
  assert.equal(slotOf({ category: "Accessory", type: "Scarf" }), "Extra");
  assert.ok(!(TYPES as readonly string[]).includes("Hijab"), "no separate Hijab type");
  // Items saved as Hijab share the filter, the slot and the label, and open in the form as Scarf / Hijab.
  assert.equal(typeGroup("Hijab"), "Scarf");
  assert.equal(typeLabel("Hijab"), "Scarf / Hijab");
  assert.equal(slotOf({ category: "Accessory", type: "Hijab" }), "Extra");
  assert.equal(currentType("Hijab"), "Scarf");
  assert.equal(currentType("Button-down shirt"), "Button-down shirt");
  // The model recognizes each of them as this type.
  const only = (prompt: string) => (p: string) => (p === prompt ? 0.9 : 0.1 / (typePrompts().length - 1));
  for (const prompt of ["a photo of a hijab", "a photo of a headscarf", "a photo of a neck scarf", "a photo of a scarf"]) {
    const g = rankTypes(only(prompt));
    assert.deepEqual([g.type, g.category], ["Scarf", "Accessory"], prompt);
  }
  // Unsure but leading: Accessories, with Scarf / Hijab offered first.
  const unsure = rankTypes((p) => (p === "a photo of a hijab" ? 0.3 : p === "a photo of a hoodie" ? 0.25 : 0.45 / (typePrompts().length - 2)));
  assert.equal(unsure.type, null);
  assert.equal(unsure.category, "Accessory");
  assert.equal(typeChoices(unsure.ranked, "Accessory")[0], "Scarf");
});
