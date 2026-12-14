// Label vocabularies shared by the form, the tagger and the outfit search.

export const CATEGORIES = ["Top", "Bottom", "Shoes"] as const;
export type Category = (typeof CATEGORIES)[number];

export const TYPE_TO_CATEGORY = {
  "T-shirt": "Top",
  Shirt: "Top",
  Blouse: "Top",
  Sweater: "Top",
  Blazer: "Top",
  Jeans: "Bottom",
  Trousers: "Bottom",
  Shorts: "Bottom",
  Skirt: "Bottom",
  Sneakers: "Shoes",
  Loafers: "Shoes",
  Boots: "Shoes",
  Heels: "Shoes",
} as const satisfies Record<string, Category>;

export type GarmentType = keyof typeof TYPE_TO_CATEGORY;
export const TYPES = Object.keys(TYPE_TO_CATEGORY) as GarmentType[];

export const COLORS = [
  "Black",
  "White",
  "Gray",
  "Beige",
  "Brown",
  "Navy",
  "Blue",
  "Green",
  "Red",
  "Pink",
] as const;
export type Color = (typeof COLORS)[number];

/** Neutral colors never add a color-clash cost. */
export const NEUTRALS: ReadonlySet<Color> = new Set<Color>(["Black", "White", "Gray", "Beige"]);

export const PATTERNS = ["Solid", "Striped", "Plaid", "Floral", "Graphic"] as const;
export type Pattern = (typeof PATTERNS)[number];

export const STYLES = ["Casual", "Smart casual", "Dressy", "Sporty"] as const;
export type Style = (typeof STYLES)[number];

/** Swatches used only for the small color dot in the UI. */
export const COLOR_SWATCH: Record<Color, string> = {
  Black: "#1f1f1f",
  White: "#ffffff",
  Gray: "#9a9a9a",
  Beige: "#d9c7a7",
  Brown: "#7a4e2d",
  Navy: "#1f2f57",
  Blue: "#3f74c9",
  Green: "#4f8a55",
  Red: "#c23b32",
  Pink: "#e79ab3",
};

// Text prompts given to CLIP. Each field is ranked only against its own list.
// Tuned on the six demo photos plus one extra tee: 25/28 field suggestions
// correct, versus 20/28 with plain "a photo of a {label}" prompts.
export const TYPE_PROMPTS: Record<GarmentType, string> = {
  "T-shirt": "a photo of a short-sleeved t-shirt",
  Shirt: "a photo of a button-up shirt",
  Blouse: "a photo of a blouse",
  Sweater: "a photo of a sweater",
  Blazer: "a photo of a blazer jacket",
  Jeans: "a photo of jeans",
  Trousers: "a photo of trousers",
  Shorts: "a photo of shorts",
  Skirt: "a photo of a skirt",
  Sneakers: "a photo of sneakers",
  Loafers: "a photo of leather dress shoes",
  Boots: "a photo of boots",
  Heels: "a photo of high heels",
};

export const COLOR_PROMPTS: Record<Color, string> = Object.fromEntries(
  COLORS.map((c) => [c, `a photo of a ${c.toLowerCase()} piece of clothing`]),
) as Record<Color, string>;

export const PATTERN_PROMPTS: Record<Pattern, string> = {
  Solid: "a photo of plain solid-colored clothing",
  Striped: "a photo of striped clothing",
  Plaid: "a photo of plaid clothing",
  Floral: "a photo of clothing with a floral print",
  Graphic: "a photo of clothing with a graphic print",
};

export const STYLE_PROMPTS: Record<Style, string> = {
  Casual: "a photo of relaxed casual everyday clothing",
  "Smart casual": "a photo of neat smart casual clothing for the office",
  Dressy: "a photo of elegant formal clothing for an evening event",
  Sporty: "a photo of athletic sportswear for the gym",
};
