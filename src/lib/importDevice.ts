// "Import this device's wardrobe": copies what this browser saved before sign-in into the account.
// Nothing local is changed or deleted, and every finished item is remembered, so a failed
// import can simply be run again.

import type { CloudStore } from "./cloud";
import { deviceStore, importedIds, markImported } from "./db";
import { SEED_GARMENTS } from "./seed";
import { forEachLimit, type Garment, type SavedLook } from "./store";

const seeds = new Map(SEED_GARMENTS.map((s) => [s.id, s]));

/** A demo item nobody changed. */
function isUntouchedDemo(g: Garment) {
  const s = seeds.get(g.id);
  const tags = (x: Pick<Garment, "name" | "type" | "color" | "pattern" | "styles" | "formality" | "weather">) =>
    JSON.stringify([x.name, x.type, x.color, x.pattern, x.styles, x.formality, x.weather]);
  return !!s && !g.photoId && tags(s) === tags(g);
}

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
        // Every new browser starts with the demo items. They are only worth offering to an empty account.
        (account.length === 0 || done.size > 0 || !isUntouchedDemo(g)),
    ),
    looks: looks.filter((l) => !done.has(l.id)),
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
