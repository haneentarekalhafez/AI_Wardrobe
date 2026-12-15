// Background removal for garment photos, run in a Web Worker.

import { resizeImage, trimTransparent } from "./images";
import { runModel, savesMemory } from "./modelQueue";
import type { WardrobeStore } from "./store";

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<number, { resolve: (b: Blob) => void; reject: (e: Error) => void }>();

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./cutout.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent<{ id: number; cutout?: Blob; message?: string }>) => {
      const p = pending.get(e.data.id);
      pending.delete(e.data.id);
      if (e.data.cutout) p?.resolve(e.data.cutout);
      else p?.reject(new Error(e.data.message ?? "Background removal failed"));
    };
    worker.onerror = () => {
      for (const p of pending.values()) p.reject(new Error("Background removal stopped"));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

function unload() {
  if (!savesMemory() || pending.size) return;
  worker?.terminate();
  worker = null;
}

/** Returns the garment on a transparent background, cropped to its outline. */
export function makeCutout(original: Blob): Promise<Blob> {
  return runModel(() => removeBackground(original).finally(unload));
}

async function removeBackground(original: Blob): Promise<Blob> {
  // A moderate-size copy, so phones do not run out of memory.
  const image = await resizeImage(original, 1024, "image/png");
  const id = ++nextId;
  const raw = await new Promise<Blob>((resolve, reject) => {
    pending.set(id, { resolve, reject });
    getWorker().postMessage({ id, image });
  });
  return trimTransparent(raw);
}

// Cutouts still running for garments that were already saved, by photo id.
const unfinished = new Map<string, Promise<Blob>>();

export function unfinishedCutout(photoId: string | undefined) {
  return photoId ? unfinished.get(photoId) : undefined;
}

/** Adds the cutout to a garment that was saved before its cutout was ready. */
export function finishAfterSave(
  store: WardrobeStore,
  garmentId: string,
  photoId: string,
  job: Promise<Blob>,
  onAttached: () => void,
) {
  unfinished.set(photoId, job);
  job
    .then((cutout) => store.attachCutout(garmentId, photoId, cutout))
    .then((applied) => applied && onAttached())
    .catch(() => {}) // the original photo is already saved
    .finally(() => unfinished.delete(photoId));
}
