// Label vocabularies shared by the form, the tagger and the outfit search.

export const CATEGORIES = ["Top", "Bottom", "Outerwear", "One-piece", "Shoes", "Accessory"] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABEL: Record<Category, string> = {
  Top: "Tops",
  Bottom: "Bottoms",
  Outerwear: "Outerwear",
  "One-piece": "Dresses & One-pieces",
  Shoes: "Shoes",
  Accessory: "Accessories",
};

export const TYPE_TO_CATEGORY = {
  "T-shirt": "Top",
  Blouse: "Top",
  "Button-down shirt": "Top",
  Sweater: "Top",
  Hoodie: "Top",
  "Tank top": "Top",
  Jeans: "Bottom",
  Trousers: "Bottom",
  Shorts: "Bottom",
  Skirt: "Bottom",
  Leggings: "Bottom",
  Coat: "Outerwear",
  "Trench coat": "Outerwear",
  Blazer: "Outerwear",
  "Denim jacket": "Outerwear",
  Puffer: "Outerwear",
  Cardigan: "Outerwear",
  "Casual dress": "One-piece",
  "Evening dress": "One-piece",
  Jumpsuit: "One-piece",
  Sneakers: "Shoes",
  Loafers: "Shoes",
  "Oxford shoes": "Shoes",
  Boots: "Shoes",
  Heels: "Shoes",
  Sandals: "Shoes",
  Bag: "Accessory",
  Belt: "Accessory",
  Scarf: "Accessory",
  Hat: "Accessory",
  Jewelry: "Accessory",
} as const satisfies Record<string, Category>;

export type GarmentType = keyof typeof TYPE_TO_CATEGORY;
export const TYPES = Object.keys(TYPE_TO_CATEGORY) as GarmentType[];

/** Garments saved before the list grew may have type "Shirt". They stay as they are. */
export type SavedType = GarmentType | "Shirt";

/**
 * Types offered for a category. `current` keeps a saved garment's own type
 * selectable even when its category predates the current list (for example a
 * blazer that was saved under Tops).
 */
export function typesFor(category: Category, current?: SavedType | ""): SavedType[] {
  const list: SavedType[] = TYPES.filter((t) => TYPE_TO_CATEGORY[t] === category);
  return current && !list.includes(current) ? [current, ...list] : list;
}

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

export const STYLES = [
  "Casual",
  "Smart casual",
  "Dressy",
  "Sporty",
  "Streetwear",
  "Minimalist",
  "Workwear",
  "Elegant",
] as const;
export type Style = (typeof STYLES)[number];

export const OCCASIONS = ["Everyday", "University", "Work", "Dinner", "Formal event", "Workout"] as const;
export type Occasion = (typeof OCCASIONS)[number];

/** A garment suits an occasion when it has at least one of these style tags. */
export const OCCASION_STYLES: Record<Occasion, readonly Style[]> = {
  Everyday: ["Casual", "Smart casual", "Streetwear", "Minimalist"],
  University: ["Casual", "Smart casual", "Streetwear", "Minimalist"],
  Work: ["Smart casual", "Workwear", "Dressy"],
  Dinner: ["Smart casual", "Dressy", "Elegant"],
  "Formal event": ["Dressy", "Elegant"],
  Workout: ["Sporty"],
};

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
export const TYPE_PROMPTS: Record<GarmentType, string> = {
  "T-shirt": "a photo of a short-sleeved t-shirt",
  Blouse: "a photo of a blouse",
  "Button-down shirt": "a photo of a button-up shirt",
  Sweater: "a photo of a sweater",
  Hoodie: "a photo of a hoodie",
  "Tank top": "a photo of a sleeveless tank top",
  Jeans: "a photo of jeans",
  Trousers: "a photo of trousers",
  Shorts: "a photo of shorts",
  Skirt: "a photo of a skirt",
  Leggings: "a photo of leggings",
  Coat: "a photo of a wool coat",
  "Trench coat": "a photo of a trench coat",
  Blazer: "a photo of a blazer jacket",
  "Denim jacket": "a photo of a denim jacket",
  Puffer: "a photo of a puffer jacket",
  Cardigan: "a photo of a cardigan",
  "Casual dress": "a photo of a casual dress",
  "Evening dress": "a photo of a long evening dress",
  Jumpsuit: "a photo of a jumpsuit",
  Sneakers: "a photo of sneakers",
  Loafers: "a photo of loafers",
  "Oxford shoes": "a photo of leather dress shoes",
  Boots: "a photo of boots",
  Heels: "a photo of high heels",
  Sandals: "a photo of sandals",
  Bag: "a photo of a handbag",
  Belt: "a photo of a belt",
  Scarf: "a photo of a scarf",
  Hat: "a photo of a hat",
  Jewelry: "a photo of jewelry",
};

export const COLOR_PROMPTS: Record<Color, string> = Object.fromEntries(
  COLORS.map((c) => [c, `a photo of a ${c.toLowerCase()} piece of clothing`]),
) as Record<Color, string>;

export const PATTERN_PROMPTS: Record<Pattern, string> = {
  Solid: "a photo of plain clothing in one solid color",
  Striped: "a photo of clothing with stripes all over",
  Plaid: "a photo of clothing with a plaid check pattern all over",
  Floral: "a photo of clothing with a floral print",
  Graphic: "a photo of clothing with a large graphic print",
};

export const STYLE_PROMPTS: Record<Style, string> = {
  Casual: "a photo of casual everyday clothes such as jeans and t-shirts",
  "Smart casual": "a photo of neat smart casual clothing for the office",
  Dressy: "a photo of elegant formal clothing for an evening event",
  Sporty: "a photo of athletic sportswear for the gym",
  Streetwear: "a photo of urban streetwear clothing",
  Minimalist: "a photo of minimalist black and white clothing",
  Workwear: "a photo of professional business workwear",
  Elegant: "a photo of elegant refined clothing",
};
