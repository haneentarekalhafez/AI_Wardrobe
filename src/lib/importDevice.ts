// "Import this device's wardrobe": copies what this browser saved before sign-in into the account.
// Nothing local is changed or deleted, and every finished item is remembered, so a failed
// import can simply be run again.

import type { CloudStore } from "./cloud";
import { deviceStore, importedIds, markImported } from "./db";
import { forEachLimit, type Garment, type SavedLook } from "./store";

/**
 * The demo clothes earlier versions added to every browser. Their photos were not the user's,
 * so they are never imported. A demo item whose photo the user replaced is theirs.
 */
const isDemo = (g: Garment) => g.id.startsWith("seed-") && !g.photoId;

export interface DeviceItems {
  garments: Garment[];
  looks: SavedLook[];
}

/** What this browser has that the account does not. */
export async function itemsToImport(userId: string, account: Garment[]): Promise<DeviceItems> {
  const [local, looks, done] = await Promise.all([deviceStore.listGarments(), deviceStore.listLooks(), importedIds(userId)]);
  const inAccount = new Set(account.map((g) => g.id));
  return {
    garments: local.filter(
      (g) =>
        !done.has(g.id) &&
        !inAccount.has(g.id) &&
        !isDemo(g),
    ),
    // Looks only matter when some of their clothes come along.
    looks: looks.filter((l) => !done.has(l.id) && Object.values(l.pieces).some((id) => local.some((g) => g.id === id && !isDemo(g)))),
  };
}

/** Returns how many things could not be imported. */
export async function importFromDevice(
  store: CloudStore,
  { garments, looks }: DeviceItems,
  onProgress: (finished: number) => void,
): Promise<number> {
  let finished = 0;
  const failedGarments = await forEachLimit(garments, 3, async (g) => {
    await store.importGarment(g);
    await markImported(store.key, g.id);
    onProgress(++finished);
  });
  const failedLooks = await forEachLimit(looks, 3, async (l) => {
    await store.putLook(l);
    await markImported(store.key, l.id);
  });
  if (!failedGarments.length && !(await store.loadOutfit())) {
    const outfit = await deviceStore.loadOutfit();
    if (outfit) await store.saveOutfit(outfit);
  }
  return failedGarments.length + failedLooks.length;
}
