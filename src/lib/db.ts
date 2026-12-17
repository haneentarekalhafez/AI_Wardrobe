// The wardrobe an earlier version of the app kept in this browser (IndexedDB).
// It is only read now, to offer "Import this device's wardrobe" after sign-in.
// Personal try-on photos and generated results are never written to storage.

import type { Garment, OutfitState, SavedLook, WardrobeStore } from "./store";

const DB_NAME = "ai-wardrobe";
const DB_VERSION = 1;
const GARMENTS = "garments";
const META = "meta";
const LOOKS_KEY = "looks";
const OUTFIT_KEY = "outfit";
const importedKey = (userId: string) => `imported:${userId}`;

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

async function listGarments(): Promise<Garment[]> {
  const db = await openDb();
  const all = await request(db.transaction(GARMENTS).objectStore(GARMENTS).getAll() as IDBRequest<Garment[]>);
  for (const g of all) {
    // Items edited before both versions were stored kept the cutout only as `display`.
    if (g.displayEdited && !g.cutout) g.cutout = g.display;
  }
  return all.sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : 1));
}

async function putGarment(g: Garment) {
  const db = await openDb();
  const tx = db.transaction(GARMENTS, "readwrite");
  tx.objectStore(GARMENTS).put(g);
  await done(tx);
}

async function deleteGarment(id: string) {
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
async function attachCutout(id: string, photoId: string, cutout: Blob): Promise<boolean> {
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

async function readMeta<T>(key: string): Promise<T | undefined> {
  const db = await openDb();
  return request(db.transaction(META).objectStore(META).get(key) as IDBRequest<T | undefined>);
}

/** Changes one saved value inside a single transaction, so two tabs never overwrite each other. */
async function updateMeta<T>(key: string, change: (value: T | undefined) => T) {
  const db = await openDb();
  const tx = db.transaction(META, "readwrite");
  const store = tx.objectStore(META);
  const req = store.get(key) as IDBRequest<T | undefined>;
  req.onsuccess = () => store.put(change(req.result), key);
  await done(tx);
}

export const deviceStore: WardrobeStore = {
  key: "device",
  listGarments: () => listGarments(),
  putGarment: (g) => putGarment(g),
  deleteGarment: (g) => deleteGarment(g.id),
  attachCutout,
  loadOriginal: async (g) => g.original!,
  listLooks: async () => (await readMeta<SavedLook[]>(LOOKS_KEY)) ?? [],
  putLook: (look) => updateMeta<SavedLook[]>(LOOKS_KEY, (all = []) => [...all.filter((l) => l.id !== look.id), look]),
  deleteLook: (id) => updateMeta<SavedLook[]>(LOOKS_KEY, (all = []) => all.filter((l) => l.id !== id)),
  loadOutfit: async () => (await readMeta<OutfitState>(OUTFIT_KEY)) ?? null,
  saveOutfit: (state) => updateMeta<OutfitState>(OUTFIT_KEY, () => state),
};

/** Ids already imported into this account from this browser, so nothing is imported twice. */
export const importedIds = async (userId: string) => new Set(await readMeta<string[]>(importedKey(userId)));
export const markImported = (userId: string, id: string) =>
  updateMeta<string[]>(importedKey(userId), (ids = []) => [...new Set([...ids, id])]);

export function newId() {
  return `g-${Date.now().toString(36)}-${crypto.getRandomValues(new Uint32Array(1))[0].toString(36)}`;
}
