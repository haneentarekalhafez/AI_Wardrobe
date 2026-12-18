// What the app needs from a place that keeps a wardrobe. The signed-in account (cloud.ts) implements it.

import type { Category, Color, Formality, Pattern, SavedType, Slot, Style, Weather } from "./labels.ts";
import type { OutfitType, Preferences, SearchOptions } from "./ucs.ts";

export interface Garment {
  id: string;
  name: string;
  type: SavedType;
  category: Category;
  color: Color;
  pattern: Pattern;
  styles: Style[];
  /** Undefined when unspecified, which includes everything saved before these fields existed. */
  formality?: Formality;
  weather?: Weather[];
  /**
   * The photo exactly as uploaded (or the bundled demo photo). Never overwritten.
   * Undefined for an account's item until the store's loadOriginal fetches it.
   */
  original?: Blob;
  /** The photo shown in the app: the original or the cutout. Undefined while it is still loading. */
  display?: Blob;
  /** True when `display` is the cutout. */
  displayEdited: boolean;
  /** Photo with the background removed, kept so the user can switch either way later. */
  cutout?: Blob;
  /** The user's "Keep original background" choice. Undefined on items saved before it existed. */
  keepOriginal?: boolean;
  /** Identifies the uploaded photo, so a late cutout is never attached to a different one. */
  photoId?: string;
  createdAt: number;
  /** Where the photos are stored in the account. */
  paths?: { original: string; display?: string; cutout?: string };
}

/**
 * A place in a saved outfit: a clothing slot, the bag, or one accessory type ("Extra:Scarf",
 * "Extra:Belt"), so a look can hold several accessories. Outfits saved before that have one "Extra".
 */
export type PieceKey = Slot | `Extra:${string}`;

export interface SavedLook {
  id: string;
  /** Chosen by the user. Older saved outfits have none. */
  name?: string;
  outfitType: OutfitType;
  pieces: Partial<Record<PieceKey, string>>;
  createdAt: number;
}

/** A try-on result the user chose to keep. The photo of the person is never stored. */
export interface SavedTryOn {
  id: string;
  /** The garment tried on, kept by name so the result still makes sense if the item is deleted. */
  garmentId: string;
  garmentName: string;
  createdAt: number;
  path: string;
}

export function newId() {
  return `g-${Date.now().toString(36)}-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;
}

/** The outfit being built, so it can be continued later or on another device. */
export interface OutfitState {
  prefs: Preferences;
  outfitType: OutfitType;
  shown: Partial<Record<Slot, boolean>>;
  picked: Partial<Record<Slot, string>>;
  /**
   * "Bag": "auto", "none", or the id of the bag the user chose. "Extra:<type>": one entry per
   * accessory type added, "auto" or the id of the piece chosen. (Earlier: one "Extra" entry.)
   */
  extras?: Partial<Record<PieceKey, string>>;
  /** Bags and accessories that came with an opened saved outfit, not chosen by swiping: automatic again on the next suggestion. */
  fromSaved?: Partial<Record<PieceKey, string>>;
  /** The suggestion being browsed. Suggestions are deterministic, so the inputs are enough. */
  /**
   * `round` counts Regenerate presses, which change the bag and accessory; `shown` lists the
   * outfits (main garments) shown before this suggestion, which it avoided; `last` the hat and
   * jewelry each look had before it.
   */
  suggestion: { options: SearchOptions; index: number; round?: number; shown?: string[]; last?: Record<string, string[]> } | null;
  /** Full outfit, or looks built around one item the user fixed. Missing means Full outfit. */
  build?: { mode: "full" | "around"; anchor: string | null };
}

export interface WardrobeStore {
  /** Identifies whose wardrobe this is. */
  key: string;
  /** Calls `onPhotos` again as photos arrive, when they load after the list. */
  listGarments(onPhotos?: (garments: Garment[]) => void): Promise<Garment[]>;
  /** `previous` is the saved version being edited. */
  putGarment(g: Garment, previous?: Garment): Promise<void>;
  deleteGarment(g: Garment): Promise<void>;
  /**
   * Stores a cutout that finished after the garment was saved, changing only the photo.
   * Returns false if it no longer applies.
   */
  attachCutout(id: string, photoId: string, cutout: Blob): Promise<boolean>;
  loadOriginal(g: Garment): Promise<Blob>;
  listLooks(): Promise<SavedLook[]>;
  putLook(look: SavedLook): Promise<void>;
  deleteLook(id: string): Promise<void>;
  loadOutfit(): Promise<OutfitState | null>;
  saveOutfit(state: OutfitState): Promise<void>;
  /** Newest first. */
  listTryOns(): Promise<SavedTryOn[]>;
  putTryOn(image: Blob, garment: Pick<Garment, "id" | "name">): Promise<SavedTryOn>;
  loadTryOn(t: SavedTryOn): Promise<Blob>;
  deleteTryOn(t: SavedTryOn): Promise<void>;
}

/** Runs `job` for every item, a few at a time. Returns the items that failed. */
export async function forEachLimit<T>(items: T[], limit: number, job: (item: T) => Promise<void>): Promise<T[]> {
  const queue = [...items];
  const failed: T[] = [];
  const worker = async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
      try {
        await job(item);
      } catch {
        failed.push(item);
      }
    }
  };
  await Promise.all(Array.from({ length: limit }, worker));
  return failed;
}
