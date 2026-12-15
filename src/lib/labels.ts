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
  "Tank top": "Top",
  Shirt: "Top",
  Blouse: "Top",
  Polo: "Top",
  Sweater: "Top",
  Hoodie: "Top",
  Sweatshirt: "Top",
  Jeans: "Bottom",
  Trousers: "Bottom",
  Shorts: "Bottom",
  Skirt: "Bottom",
  Leggings: "Bottom",
  Joggers: "Bottom",
  Coat: "Outerwear",
  Blazer: "Outerwear",
  Cardigan: "Outerwear",
  "Denim jacket": "Outerwear",
  "Leather jacket": "Outerwear",
  "Trench coat": "Outerwear",
  Puffer: "Outerwear",
  Raincoat: "Outerwear",
  "Winter coat": "Outerwear",
  "Casual dress": "One-piece",
  "Midi dress": "One-piece",
  "Evening dress": "One-piece",
  Jumpsuit: "One-piece",
  Sneakers: "Shoes",
  Loafers: "Shoes",
  "Oxford shoes": "Shoes",
  "Ankle boots": "Shoes",
  "Tall boots": "Shoes",
  Heels: "Shoes",
  Flats: "Shoes",
  Sandals: "Shoes",
  Handbag: "Accessory",
  Tote: "Accessory",
  Backpack: "Accessory",
  Belt: "Accessory",
  Scarf: "Accessory",
  Hat: "Accessory",
  Jewelry: "Accessory",
} as const satisfies Record<string, Category>;

export type GarmentType = keyof typeof TYPE_TO_CATEGORY;
export const TYPES = Object.keys(TYPE_TO_CATEGORY) as GarmentType[];

/** Types offered by earlier versions. Saved garments keep them until the user edits them. */
export type LegacyType = "Button-down shirt" | "Boots" | "Bag";
export type SavedType = GarmentType | LegacyType;

/** Text shown for a type in forms. */
export const typeLabel = (t: SavedType) => (t === "Shirt" ? "Shirt or button-down" : t);

/** Filters treat an older type name as its current equivalent. */
export const typeGroup = (t: SavedType): SavedType => (t === "Button-down shirt" ? "Shirt" : t);

const PLURALS: Partial<Record<SavedType, string>> = {
  Coat: "Coats",
  "Trench coat": "Trench coats",
  "Winter coat": "Winter coats",
  "Casual dress": "Casual dresses",
  "Midi dress": "Midi dresses",
  "Evening dress": "Evening dresses",
  Scarf: "Scarves",
};
export const typePlural = (t: SavedType) => PLURALS[t] ?? (/s$|Jewelry/.test(t) ? t : `${t}s`);

/**
 * Types offered for a category. `current` keeps a saved garment's own type
 * selectable even when its category predates the current list (for example a
 * blazer that was saved under Tops).
 */
export function typesFor(category: Category, current?: SavedType | ""): SavedType[] {
  const list: SavedType[] = TYPES.filter((t) => TYPE_TO_CATEGORY[t] === category);
  return current && !list.includes(current) ? [current, ...list] : list;
}

const BAG_TYPES: ReadonlySet<SavedType> = new Set<SavedType>(["Handbag", "Tote", "Backpack", "Bag"]);

/** A place in an outfit. The Accessories category fills two: one bag and one other accessory. */
export type Slot = Exclude<Category, "Accessory"> | "Bag" | "Extra";
export const slotOf = (g: { category: Category; type: SavedType }): Slot =>
  g.category !== "Accessory" ? g.category : BAG_TYPES.has(g.type) ? "Bag" : "Extra";

export const SLOT_LABEL: Record<Slot, { one: string; all: string }> = {
  Top: { one: "top", all: "All tops" },
  Bottom: { one: "bottom", all: "All bottoms" },
  Outerwear: { one: "outerwear", all: "All outerwear" },
  "One-piece": { one: "one-piece", all: "All one-pieces" },
  Shoes: { one: "shoes", all: "All shoes" },
  Bag: { one: "bag", all: "All bags" },
  Extra: { one: "accessory", all: "All accessories" },
};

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
  "Classic",
  "Preppy",
] as const;
export type Style = (typeof STYLES)[number];

export const FORMALITIES = ["Casual", "Smart casual", "Formal"] as const;
export type Formality = (typeof FORMALITIES)[number];

export const WEATHERS = ["Hot", "Mild", "Cold", "Rainy"] as const;
export type Weather = (typeof WEATHERS)[number];

/** Weather and formality are suggested only where the type makes them obvious. */
export const TYPE_WEATHER: Partial<Record<SavedType, readonly Weather[]>> = {
  "Tank top": ["Hot"],
  Shorts: ["Hot"],
  Sandals: ["Hot"],
  Puffer: ["Cold"],
  "Winter coat": ["Cold"],
  Raincoat: ["Rainy"],
};
export const TYPE_FORMALITY: Partial<Record<SavedType, Formality>> = {
  "Evening dress": "Formal",
  Hoodie: "Casual",
  Joggers: "Casual",
  Leggings: "Casual",
};

export const OCCASIONS = ["Everyday", "University", "Work", "Dinner", "Formal event", "Workout"] as const;
export type Occasion = (typeof OCCASIONS)[number];

/** A garment suits an occasion when it has at least one of these style tags. */
export const OCCASION_STYLES: Record<Occasion, readonly Style[]> = {
  Everyday: ["Casual", "Smart casual", "Streetwear", "Minimalist", "Preppy"],
  University: ["Casual", "Smart casual", "Streetwear", "Minimalist", "Preppy"],
  Work: ["Smart casual", "Workwear", "Dressy", "Classic"],
  Dinner: ["Smart casual", "Dressy", "Elegant"],
  "Formal event": ["Dressy", "Elegant"],
  Workout: ["Sporty"],
};

/** Occasions that expect a certain formality. It is only checked on garments that state one. */
export const OCCASION_FORMALITY: Partial<Record<Occasion, readonly Formality[]>> = {
  Work: ["Smart casual", "Formal"],
  Dinner: ["Smart casual", "Formal"],
  "Formal event": ["Formal"],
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
  "Tank top": "a photo of a sleeveless tank top",
  Shirt: "a photo of a button-up shirt",
  Blouse: "a photo of a blouse",
  Polo: "a photo of a polo shirt with a collar",
  Sweater: "a photo of a knitted sweater",
  Hoodie: "a photo of a hoodie",
  Sweatshirt: "a photo of a crewneck sweatshirt",
  Jeans: "a photo of jeans",
  Trousers: "a photo of formal trousers",
  Shorts: "a photo of shorts",
  Skirt: "a photo of a skirt",
  Leggings: "a photo of leggings",
  Joggers: "a photo of jogger sweatpants",
  Coat: "a photo of a wool coat",
  Blazer: "a photo of a blazer jacket",
  Cardigan: "a photo of a cardigan",
  "Denim jacket": "a photo of a denim jacket",
  "Leather jacket": "a photo of a leather jacket",
  "Trench coat": "a photo of a trench coat",
  Puffer: "a photo of a puffer jacket",
  Raincoat: "a photo of a hooded rain jacket",
  "Winter coat": "a photo of a parka",
  "Casual dress": "a photo of a casual dress",
  "Midi dress": "a photo of a midi dress",
  "Evening dress": "a photo of a long dress",
  Jumpsuit: "a photo of a jumpsuit",
  Sneakers: "a photo of sneakers",
  Loafers: "a photo of loafers",
  "Oxford shoes": "a photo of leather dress shoes",
  "Ankle boots": "a photo of ankle boots",
  "Tall boots": "a photo of knee-high tall boots",
  Heels: "a photo of high heels",
  Flats: "a photo of ballet flats",
  Sandals: "a photo of sandals",
  Handbag: "a photo of a handbag",
  Tote: "a photo of a tote bag",
  Backpack: "a photo of a backpack",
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
  Classic: "a photo of classic vintage tailoring",
  Preppy: "a photo of a preppy school uniform",
};
