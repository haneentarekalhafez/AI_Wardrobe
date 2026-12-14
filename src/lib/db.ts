// IndexedDB storage for the wardrobe. Only confirmed garments are stored here.
// Personal try-on photos and generated results are never written to storage.

import type { Category, Color, GarmentType, Pattern, Style } from "./labels";
import { SEED_GARMENTS, type Credit } from "./seed";

export interface Garment {
  id: string;
  name: string;
  type: GarmentType;
  category: Category;
  color: Color;
  pattern: Pattern;
  styles: Style[];
  /** The photo exactly as uploaded (or the bundled demo photo). Never overwritten. */
  original: Blob;
  /** The photo shown in the app: the original, or an edited version such as background removed. */
  display: Blob;
  displayEdited: boolean;
  createdAt: number;
  credit?: Credit;
}

const DB_NAME = "ai-wardrobe";
const DB_VERSION = 1;
const GARMENTS = "garments";
const META = "meta";
const SEEDED_KEY = "seeded-v1";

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
 * Adds the six demo garments exactly once per browser. The "seeded" flag is
 * written in the same transaction as the garments, so a deleted demo item is
 * never re-added after a refresh.
 */
export async function seedOnce(): Promise<void> {
  const db = await openDb();
  const seeded = await request(db.transaction(META).objectStore(META).get(SEEDED_KEY));
  if (seeded) return;

  // Fetch the images before opening the write transaction (a transaction
  // closes if we await network work inside it).
  const blobs = await Promise.all(
    SEED_GARMENTS.map(async (s) => {
      const res = await fetch(s.image);
      if (!res.ok) throw new Error(`Could not load demo image ${s.image}`);
      return res.blob();
    }),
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
        original: blobs[i],
        display: blobs[i],
        displayEdited: false,
        createdAt: i,
        credit: s.credit,
      };
      store.put(g);
    });
    meta.put(Date.now(), SEEDED_KEY);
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
