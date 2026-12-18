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

/**
 * The one list of garment types. Add Item, Edit Item, the My Wardrobe filters and the tagging
 * model all read it: each type belongs to one category, and its prompts are what CLIP compares
 * a photo with. A type with several prompts is scored by their average.
 */
export const GARMENT_TYPES = {
  "T-shirt": { category: "Top", prompts: ["a photo of a short-sleeved t-shirt"] },
  "Tank top": { category: "Top", prompts: ["a photo of a sleeveless tank top"] },
  Shirt: { category: "Top", prompts: ["a photo of a button-up shirt"] },
  Blouse: { category: "Top", prompts: ["a photo of a blouse"] },
  Polo: { category: "Top", prompts: ["a photo of a polo shirt with a collar"] },
  Sweater: { category: "Top", prompts: ["a photo of a knitted sweater"] },
  Hoodie: { category: "Top", prompts: ["a photo of a hoodie"] },
  Sweatshirt: { category: "Top", prompts: ["a photo of a crewneck sweatshirt"] },
  Jeans: { category: "Bottom", prompts: ["a photo of jeans"] },
  Trousers: { category: "Bottom", prompts: ["a photo of formal trousers"] },
  Shorts: { category: "Bottom", prompts: ["a photo of shorts"] },
  Skirt: { category: "Bottom", prompts: ["a photo of a skirt"] },
  Leggings: { category: "Bottom", prompts: ["a photo of leggings"] },
  Joggers: { category: "Bottom", prompts: ["a photo of jogger sweatpants"] },
  Coat: { category: "Outerwear", prompts: ["a photo of a wool coat"] },
  Blazer: { category: "Outerwear", prompts: ["a photo of a blazer jacket"] },
  Cardigan: { category: "Outerwear", prompts: ["a photo of a cardigan", "a photo of a button-front knit cardigan", "a photo of a cardigan sweater with buttons"] },
  "Denim jacket": { category: "Outerwear", prompts: ["a photo of a denim jacket"] },
  "Leather jacket": { category: "Outerwear", prompts: ["a photo of a leather jacket"] },
  "Trench coat": { category: "Outerwear", prompts: ["a photo of a trench coat"] },
  Puffer: { category: "Outerwear", prompts: ["a photo of a puffer jacket"] },
  Raincoat: { category: "Outerwear", prompts: ["a photo of a hooded rain jacket"] },
  "Winter coat": { category: "Outerwear", prompts: ["a photo of a parka"] },
  "Casual dress": { category: "One-piece", prompts: ["a photo of a casual dress"] },
  "Midi dress": { category: "One-piece", prompts: ["a photo of a midi dress"] },
  "Evening dress": { category: "One-piece", prompts: ["a photo of a long dress"] },
  Jumpsuit: { category: "One-piece", prompts: ["a photo of a jumpsuit"] },
  Sneakers: { category: "Shoes", prompts: ["a photo of sneakers"] },
  Loafers: { category: "Shoes", prompts: ["a photo of loafers"] },
  "Oxford shoes": { category: "Shoes", prompts: ["a photo of leather dress shoes"] },
  "Ankle boots": { category: "Shoes", prompts: ["a photo of ankle boots"] },
  "Tall boots": { category: "Shoes", prompts: ["a photo of knee-high tall boots"] },
  Heels: { category: "Shoes", prompts: ["a photo of high heels"] },
  Flats: { category: "Shoes", prompts: ["a photo of ballet flats"] },
  Sandals: { category: "Shoes", prompts: ["a photo of sandals"] },
  Handbag: { category: "Accessory", prompts: ["a photo of a handbag"] },
  Tote: { category: "Accessory", prompts: ["a photo of a tote bag"] },
  Backpack: { category: "Accessory", prompts: ["a photo of a backpack"] },
  Belt: { category: "Accessory", prompts: ["a photo of a belt", "a photo of a leather belt with a buckle"] },
  // One type for scarves, hijabs and headscarves, shown as "Scarf / Hijab". Its prompts cover all
  // three, and it scores its best-matching prompt, since a photo shows only one of them.
  Scarf: {
    category: "Accessory",
    anyOf: true,
    prompts: ["a photo of a scarf", "a photo of a hijab", "a photo of a headscarf", "a photo of a neck scarf", "a photo of a silk scarf"],
  },
  Hat: { category: "Accessory", prompts: ["a photo of a hat", "a photo of a baseball cap", "a photo of a knitted beanie"] },
  Jewelry: { category: "Accessory", prompts: ["a photo of jewelry"] },
} as const satisfies Record<string, { category: Category; prompts: readonly string[]; anyOf?: boolean }>;

export type GarmentType = keyof typeof GARMENT_TYPES;
export const TYPES = Object.keys(GARMENT_TYPES) as GarmentType[];
export const TYPE_TO_CATEGORY = Object.fromEntries(TYPES.map((t) => [t, GARMENT_TYPES[t].category])) as Record<GarmentType, Category>;

/** Types offered by earlier versions. Saved garments keep them until the user edits them. */
export type LegacyType = "Button-down shirt" | "Boots" | "Bag" | "Hijab";
export type SavedType = GarmentType | LegacyType;

/** Text shown for a type in forms. */
const TYPE_LABELS: Partial<Record<SavedType, string>> = {
  Shirt: "Shirt or button-down",
  Hat: "Hat, cap or beanie",
  Scarf: "Scarf / Hijab",
  Hijab: "Scarf / Hijab",
};
export const typeLabel = (t: SavedType) => TYPE_LABELS[t] ?? t;

/** Filters treat an older type name as its current equivalent. */
const GROUPS: Partial<Record<SavedType, SavedType>> = { "Button-down shirt": "Shirt", Hijab: "Scarf" };
export const typeGroup = (t: SavedType): SavedType => GROUPS[t] ?? t;
/** A saved type to show in the form: an older name that is now part of another type takes that type. */
export const currentType = (t: SavedType): SavedType => (t === "Hijab" ? "Scarf" : t);

const PLURALS: Partial<Record<SavedType, string>> = {
  Coat: "Coats",
  "Trench coat": "Trench coats",
  "Winter coat": "Winter coats",
  "Casual dress": "Casual dresses",
  "Midi dress": "Midi dresses",
  "Evening dress": "Evening dresses",
  Scarf: "Scarf / Hijab",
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

/**
 * Accessories other than bags each have a place per type, so one outfit can hold a scarf and a
 * belt: "Extra:Scarf", "Extra:Belt". Older names group with their type (a hijab is a Scarf).
 */
export type AccessoryKey = `Extra:${string}`;
export const accessoryKey = (g: { type: SavedType }): AccessoryKey => `Extra:${typeGroup(g.type)}`;
export const isAccessoryKey = (key: string): key is AccessoryKey => key.startsWith("Extra:");
/** The type's name on its button: "Scarf / Hijab", "Hat", "Belt", "Jewelry". */
export const accessoryLabel = (key: AccessoryKey) => {
  const type = key.slice("Extra:".length) as SavedType;
  return type === "Scarf" ? typeLabel(type) : type;
};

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

/** Patterned covers any repeated motif the other labels do not name, such as dots or an animal print. */
export const PATTERNS = ["Solid", "Striped", "Plaid", "Floral", "Graphic", "Patterned"] as const;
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

/** Types that settle the weather on their own. Otherwise weather comes from clear evidence in the photo, or stays unspecified. */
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

// Text prompts given to CLIP for the other fields. Each field is ranked only against its own list.
export const COLOR_PROMPTS: Record<Color, string> = Object.fromEntries(
  COLORS.map((c) => [c, `a photo of a ${c.toLowerCase()} piece of clothing`]),
) as Record<Color, string>;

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
