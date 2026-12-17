// The signed-in account's wardrobe: rows in Supabase Postgres, photos in the private
// `garment-photos` bucket. Access rules live in supabase/migrations.
//
// A saved try-on is an image in the same bucket, in the owner's `try-ons` folder, so the
// bucket's rules keep it private to that account, plus a `saved_try_ons` record that lists it.
// Try-ons saved before the records existed carry their details in the file name instead.

import type { SupabaseClient } from "@supabase/supabase-js";
import { forEachLimit, newId, type Garment, type OutfitState, type SavedLook, type SavedTryOn, type WardrobeStore } from "./store.ts";

const BUCKET = "garment-photos";

interface GarmentRow {
  id: string;
  name: string;
  type: string;
  category: string;
  color: string;
  pattern: string;
  styles: string[];
  formality: string | null;
  weather: string[] | null;
  photo_id: string | null;
  display_edited: boolean;
  keep_original: boolean | null;
  original_path: string;
  display_path: string | null;
  cutout_path: string | null;
  created_at: string;
}

interface LookRow {
  id: string;
  name: string | null;
  outfit_type: SavedLook["outfitType"];
  pieces: SavedLook["pieces"];
  created_at: string;
}

/** Supabase reports failures in the result instead of throwing. */
function check<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(error.message);
  return data;
}

// Base64url, so any garment name fits in a storage path.
const encode = (text: string) =>
  btoa(String.fromCharCode(...new TextEncoder().encode(text))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const decode = (text: string) =>
  new TextDecoder().decode(Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0)));

const TRY_ON_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Reads an older saved try-on's file name: `<id>.<details>.<ext>`. Anything else is skipped. */
export function parseTryOn(folder: string, file: string): SavedTryOn | null {
  const [id, details, ext, extra] = file.split(".");
  if (!id || !details || !ext || extra !== undefined || !Object.values(TRY_ON_TYPES).includes(ext)) return null;
  try {
    const { g, n, t } = JSON.parse(decode(details)) as { g: string; n: string; t: number };
    if (typeof g !== "string" || typeof n !== "string" || typeof t !== "number") return null;
    return { id, garmentId: g, garmentName: n, createdAt: t, path: `${folder}/${file}` };
  } catch {
    return null;
  }
}

export function tryOnFileName(id: string, garment: Pick<Garment, "id" | "name">, createdAt: number, type: string) {
  return `${id}.${encode(JSON.stringify({ g: garment.id, n: garment.name, t: createdAt }))}.${TRY_ON_TYPES[type] ?? "jpg"}`;
}

interface TryOnRow {
  id: string;
  garment_id: string;
  garment_name: string;
  image_path: string;
  created_at: string;
}
const fromTryOnRow = (r: TryOnRow): SavedTryOn => ({
  id: r.id,
  garmentId: r.garment_id,
  garmentName: r.garment_name,
  createdAt: Date.parse(r.created_at),
  path: r.image_path,
});

const photoPaths = (g: Garment) => Object.values(g.paths ?? {}).filter((p): p is string => !!p);

/** The signed-in user's wardrobe, kept in their Supabase account. */
export type CloudStore = WardrobeStore;

export function cloudStore(client: SupabaseClient, userId: string): CloudStore {
  // Photos already fetched or uploaded in this visit, by path.
  const photos = new Map<string, Blob>();
  const bucket = client.storage.from(BUCKET);
  const tryOnFolder = `${userId}/try-ons`;
  const toTryOnRow = (t: SavedTryOn) => ({
    user_id: userId,
    id: t.id,
    garment_id: t.garmentId,
    garment_name: t.garmentName.slice(0, 80),
    image_path: t.path,
    created_at: new Date(t.createdAt).toISOString(),
  });

  async function upload(g: Garment, kind: "original" | "display" | "cutout", blob: Blob) {
    // The same photo always gets the same path, so repeating a failed save or import is safe.
    const path = `${userId}/${g.id}/${g.photoId ?? "first"}-${kind}`;
    check(await bucket.upload(path, blob, { upsert: true, contentType: blob.type || "image/jpeg" }));
    photos.set(path, blob);
    return path;
  }

  async function download(path: string) {
    const known = photos.get(path);
    if (known) return known;
    const blob = check(await bucket.download(path));
    if (!blob) throw new Error("Photo not found");
    photos.set(path, blob);
    return blob;
  }

  async function removePhotos(paths: string[]) {
    for (const p of paths) photos.delete(p);
    // The item itself is already changed. A leftover private file is harmless.
    if (paths.length) await bucket.remove(paths).catch(() => {});
  }

  function fromRow(r: GarmentRow): Garment {
    const cutout = r.cutout_path ? photos.get(r.cutout_path) : undefined;
    return {
      id: r.id,
      name: r.name,
      type: r.type as Garment["type"],
      category: r.category as Garment["category"],
      color: r.color as Garment["color"],
      pattern: r.pattern as Garment["pattern"],
      styles: r.styles as Garment["styles"],
      formality: (r.formality as Garment["formality"]) ?? undefined,
      weather: (r.weather as Garment["weather"]) ?? undefined,
      photoId: r.photo_id ?? undefined,
      displayEdited: r.display_edited,
      keepOriginal: r.keep_original ?? undefined,
      createdAt: Date.parse(r.created_at),
      paths: { original: r.original_path, display: r.display_path ?? undefined, cutout: r.cutout_path ?? undefined },
      original: photos.get(r.original_path),
      cutout,
      display: r.display_edited ? cutout : photos.get(r.display_path ?? r.original_path),
    };
  }

  /** Uploads whatever is not stored yet and returns the row to save. */
  async function toRow(g: Garment) {
    const original_path = g.paths?.original ?? (await upload(g, "original", g.original!));
    const cutout_path = g.paths?.cutout ?? (g.cutout && (await upload(g, "cutout", g.cutout)));
    const display_path =
      g.paths?.display ?? (!g.displayEdited && g.display && g.display !== g.original ? await upload(g, "display", g.display) : null);
    return {
      user_id: userId,
      id: g.id,
      name: g.name,
      type: g.type,
      category: g.category,
      color: g.color,
      pattern: g.pattern,
      styles: g.styles,
      formality: g.formality ?? null,
      weather: g.weather ?? null,
      photo_id: g.photoId ?? null,
      display_edited: g.displayEdited,
      keep_original: g.keepOriginal ?? null,
      created_at: new Date(g.createdAt).toISOString(),
      original_path,
      display_path,
      // Left out when an edited item has none, so a cutout added meanwhile is not erased.
      ...(cutout_path || !g.paths ? { cutout_path: cutout_path ?? null } : {}),
    };
  }

  return {
    key: userId,

    async listGarments(onPhotos) {
      const rows = check(await client.from("garments").select("*").order("created_at").order("id")) as GarmentRow[];
      const needed = rows
        .flatMap((r) => [r.display_edited ? r.cutout_path : (r.display_path ?? r.original_path), r.cutout_path])
        .filter((p): p is string => !!p && !photos.has(p));
      if (needed.length && onPhotos) {
        let shownAt = Date.now();
        void forEachLimit([...new Set(needed)], 6, async (path) => {
          await download(path);
          if (Date.now() - shownAt < 300) return;
          shownAt = Date.now();
          onPhotos(rows.map(fromRow));
        }).then(() => onPhotos(rows.map(fromRow)));
      }
      return rows.map(fromRow);
    },

    async putGarment(g, previous) {
      const row = await toRow(g);
      check(await client.from("garments").upsert(row, { onConflict: "user_id,id" }));
      if (!previous || previous.photoId === g.photoId) return;
      const kept = [row.original_path, row.display_path, row.cutout_path];
      await removePhotos(photoPaths(previous).filter((p) => !kept.includes(p)));
    },

    async deleteGarment(g) {
      check(await client.from("garments").delete().eq("user_id", userId).eq("id", g.id));
      await removePhotos(photoPaths(g));
    },

    async attachCutout(id, photoId, cutout) {
      const mine = () => client.from("garments").select("id").eq("user_id", userId).eq("id", id).eq("photo_id", photoId);
      if (!check(await mine())?.length) return false;
      const cutout_path = await upload({ id, photoId } as Garment, "cutout", cutout);
      const added = check(
        await client
          .from("garments")
          .update({ cutout_path })
          .eq("user_id", userId)
          .eq("id", id)
          .eq("photo_id", photoId)
          .is("cutout_path", null)
          .select("id"),
      );
      if (!added?.length) return false;
      // Separate, so a "keep original background" choice made meanwhile always wins.
      check(
        await client
          .from("garments")
          .update({ display_edited: true })
          .eq("user_id", userId)
          .eq("id", id)
          .eq("photo_id", photoId)
          .not("keep_original", "is", true),
      );
      return true;
    },

    loadOriginal: (g) => (g.original ? Promise.resolve(g.original) : download(g.paths!.original)),

    async listLooks() {
      const rows = check(await client.from("saved_looks").select("*").order("created_at")) as LookRow[];
      return rows.map((r) => ({ id: r.id, name: r.name ?? undefined, outfitType: r.outfit_type, pieces: r.pieces, createdAt: Date.parse(r.created_at) }));
    },
    async putLook(look) {
      const row = {
        user_id: userId,
        id: look.id,
        name: look.name ?? null,
        outfit_type: look.outfitType,
        pieces: look.pieces,
        created_at: new Date(look.createdAt).toISOString(),
      };
      check(await client.from("saved_looks").upsert(row, { onConflict: "user_id,id" }));
    },
    async deleteLook(id) {
      check(await client.from("saved_looks").delete().eq("user_id", userId).eq("id", id));
    },

    async loadOutfit() {
      const row = check(await client.from("outfit_state").select("state").maybeSingle()) as { state: OutfitState } | null;
      return row?.state ?? null;
    },
    async saveOutfit(state) {
      const row = { user_id: userId, state, updated_at: new Date().toISOString() };
      check(await client.from("outfit_state").upsert(row, { onConflict: "user_id" }));
    },

    async listTryOns() {
      const rows = (check(await client.from("saved_try_ons").select("id, garment_id, garment_name, image_path, created_at")) ?? []) as TryOnRow[];
      const listed = rows.map(fromTryOnRow);
      // Older saves are only files: give each its record once, so it is listed like the rest.
      const files = check(await bucket.list(tryOnFolder, { limit: 1000 })) ?? [];
      const known = new Set(listed.map((t) => t.path));
      const older = files.map((f) => parseTryOn(tryOnFolder, f.name)).filter((t): t is SavedTryOn => !!t && !known.has(t.path));
      for (const t of older) {
        const { error } = await client.from("saved_try_ons").upsert(toTryOnRow(t), { onConflict: "user_id,id", ignoreDuplicates: true });
        if (!error) listed.push(t);
      }
      return listed.sort((a, b) => b.createdAt - a.createdAt);
    },
    async putTryOn(image, garment) {
      const ext = TRY_ON_TYPES[image.type];
      if (!ext) throw new Error("Unsupported image type");
      const id = newId().replace(/^g-/, "t-");
      const path = `${tryOnFolder}/${id}.${ext}`;
      check(await bucket.upload(path, image, { contentType: image.type }));
      const saved: SavedTryOn = { id, garmentId: garment.id, garmentName: garment.name.slice(0, 80), createdAt: Date.now(), path };
      const { data, error } = await client.from("saved_try_ons").insert(toTryOnRow(saved)).select("created_at").single();
      if (error) {
        // Without its record the image would never be listed: take it away again.
        await bucket.remove([path]).catch(() => {});
        throw new Error(error.message);
      }
      photos.set(path, image);
      return { ...saved, createdAt: Date.parse((data as { created_at: string }).created_at) };
    },
    loadTryOn: (t) => download(t.path),
    async deleteTryOn(t) {
      // The record first: once it is gone the try-on is no longer listed, even if removing the file fails.
      check(await client.from("saved_try_ons").delete().eq("id", t.id));
      photos.delete(t.path);
      const { error } = await bucket.remove([t.path]);
      // An older save without a record would come back from its file name, so that file must go.
      if (error && parseTryOn(tryOnFolder, t.path.slice(tryOnFolder.length + 1))) throw new Error(error.message);
    },
  };
}
