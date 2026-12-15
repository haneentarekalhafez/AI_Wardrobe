// IndexedDB storage for the wardrobe. Only confirmed garments are stored here.
// Personal try-on photos and generated results are never written to storage.

import type { Category, Color, Formality, Pattern, SavedType, Style, Weather } from "./labels";
import { LEGACY_CUTOUTS, SEED_GARMENTS, type Credit } from "./seed";
import { trimTransparent } from "./images";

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
  /** The photo exactly as uploaded (or the bundled demo photo). Never overwritten. */
  original: Blob;
  /** The photo shown in the app: the original, or an edited version such as background removed. */
  display: Blob;
  /** True when `display` is the cutout. */
  displayEdited: boolean;
  /** Photo with the background removed, kept so the user can switch either way later. */
  cutout?: Blob;
  /** The user's "Keep original background" choice. Undefined on items saved before it existed. */
  keepOriginal?: boolean;
  /** Identifies the uploaded photo, so a late cutout is never attached to a different one. */
  photoId?: string;
  createdAt: number;
  credit?: Credit;
}

const DB_NAME = "ai-wardrobe";
const DB_VERSION = 1;
const GARMENTS = "garments";
const META = "meta";
const SEEDED_KEY = "seeded-v1";
const LEGACY_CUTOUTS_KEY = "legacy-cutouts-v1";

let dbPromise: Promise<IDBDatabase> | null = null;

function openDb(): Promise<IDBDatabase> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(GARMENTS)) db.createObjectStore(GARMENTS, { keyPath: "id" });
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    dbPromise.catch(() => (dbPromise = null));
  }
  return dbPromise;
}

function done(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error ?? new Error("Transaction aborted"));
  });
}

function request<T>(req: IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listGarments(): Promise<Garment[]> {
  const db = await openDb();
  const all = await request(db.transaction(GARMENTS).objectStore(GARMENTS).getAll() as IDBRequest<Garment[]>);
  for (const g of all) {
    // Items edited before both versions were stored kept the cutout only as `display`.
    if (g.displayEdited && !g.cutout) g.cutout = g.display;
  }
  return all.sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
}

export async function putGarment(g: Garment) {
  const db = await openDb();
  const tx = db.transaction(GARMENTS, "readwrite");
  tx.objectStore(GARMENTS).put(g);
  await done(tx);
}

export async function deleteGarment(id: string) {
  const db = await openDb();
  const tx = db.transaction(GARMENTS, "readwrite");
  tx.objectStore(GARMENTS).delete(id);
  await done(tx);
}

/**
 * Stores a cutout that finished after the garment was saved. Reads the garment
 * inside the transaction and changes only the photo fields, so confirmed tags and
 * a "keep original background" choice always win. Returns false if it no longer applies.
 */
export async function attachCutout(id: string, photoId: string, cutout: Blob): Promise<boolean> {
  const db = await openDb();
  const tx = db.transaction(GARMENTS, "readwrite");
  const store = tx.objectStore(GARMENTS);
  let applied = false;
  const req = store.get(id) as IDBRequest<Garment | undefined>;
  req.onsuccess = () => {
    const g = req.result;
    if (!g || g.photoId !== photoId || g.cutout) return;
    g.cutout = cutout;
    if (!g.keepOriginal) {
      g.display = cutout;
      g.displayEdited = true;
    }
    store.put(g);
    applied = true;
  };
  await done(tx);
  return applied;
}

async function fetchImage(path: string) {
  const res = await fetch(path);
  if (!res.ok) throw new Error(`Could not load demo image ${path}`);
  return res.blob();
}

/**
 * Gives items saved by the first version of the app a cutout for the outfit preview.
 * Only the `cutout` field is added: photo, tags and category stay as saved.
 */
async function addLegacyCutouts(db: IDBDatabase) {
  const meta = await request(db.transaction(META).objectStore(META).get(LEGACY_CUTOUTS_KEY));
  if (meta) return;
  const saved = await request(db.transaction(GARMENTS).objectStore(GARMENTS).getAll() as IDBRequest<Garment[]>);
  const todo = saved.filter((g) => g.original.size === LEGACY_CUTOUTS[g.id]?.photoBytes && !g.cutout && !g.displayEdited);
  const blobs = new Map(
    await Promise.all([
      ...todo.map(async (g) => [g.id, await fetchImage(LEGACY_CUTOUTS[g.id].cutout)] as const),
      // Cutouts the user made earlier have wide transparent margins: crop them for the preview.
      ...saved
        .filter((g) => g.displayEdited && !g.cutout)
        .map(async (g) => [g.id, await trimTransparent(g.display).catch(() => g.display)] as const),
    ]),
  );
  const tx = db.transaction([GARMENTS, META], "readwrite");
  const store = tx.objectStore(GARMENTS);
  for (const [id, blob] of blobs) {
    const req = store.get(id) as IDBRequest<Garment | undefined>;
    req.onsuccess = () => {
      if (req.result && !req.result.cutout) store.put({ ...req.result, cutout: blob });
    };
  }
  tx.objectStore(META).put(Date.now(), LEGACY_CUTOUTS_KEY);
  await done(tx);
}

/**
 * Adds the demo garments exactly once per browser. The "seeded" flag is
 * written in the same transaction as the garments, so a deleted demo item is
 * never re-added after a refresh.
 */
export async function seedOnce(): Promise<void> {
  const db = await openDb();
  const seeded = await request(db.transaction(META).objectStore(META).get(SEEDED_KEY));
  if (seeded) {
    // A cosmetic upgrade must never stop a saved wardrobe from loading.
    await addLegacyCutouts(db).catch(() => {});
    return;
  }

  // Fetch the images before opening the write transaction (a transaction
  // closes if we await network work inside it).
  const blobs = await Promise.all(
    SEED_GARMENTS.map((s) => Promise.all([fetchImage(s.image), fetchImage(s.cutout)])),
  );

  const tx = db.transaction([GARMENTS, META], "readwrite");
  const meta = tx.objectStore(META);
  const store = tx.objectStore(GARMENTS);
  // Re-check inside the transaction in case another tab seeded meanwhile.
  const check = meta.get(SEEDED_KEY);
  check.onsuccess = () => {
    if (check.result) return;
    SEED_GARMENTS.forEach((s, i) => {
      const g: Garment = {
        id: s.id,
        name: s.name,
        type: s.type,
        category: s.category,
        color: s.color,
        pattern: s.pattern,
        styles: [...s.styles],
        formality: s.formality,
        weather: s.weather,
        original: blobs[i][0],
        display: blobs[i][1],
        displayEdited: true,
        cutout: blobs[i][1],
        keepOriginal: false,
        createdAt: i,
        credit: s.credit,
      };
      store.put(g);
    });
    meta.put(Date.now(), SEEDED_KEY);
    meta.put(Date.now(), LEGACY_CUTOUTS_KEY);
  };
  await done(tx);
}

/** Clears everything and re-seeds (used by the "Reset demo" link). */
export async function resetWardrobe() {
  const db = await openDb();
  const tx = db.transaction([GARMENTS, META], "readwrite");
  tx.objectStore(GARMENTS).clear();
  tx.objectStore(META).delete(SEEDED_KEY);
  await done(tx);
  await seedOnce();
}

export function newId() {
  return `g-${Date.now().toString(36)}-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;
}
