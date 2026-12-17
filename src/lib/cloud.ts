// The signed-in account's wardrobe: rows in Supabase Postgres, photos in the private
// `garment-photos` bucket. Access rules live in supabase/migrations.

import type { SupabaseClient } from "@supabase/supabase-js";
import { forEachLimit, type Garment, type OutfitState, type SavedLook, type WardrobeStore } from "./store.ts";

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

const photoPaths = (g: Garment) => Object.values(g.paths ?? {}).filter((p): p is string => !!p);

export interface CloudStore extends WardrobeStore {
  /** Adds a garment from this device. An item that is already in the account is left alone. */
  importGarment(g: Garment): Promise<void>;
}

export function cloudStore(client: SupabaseClient, userId: string): CloudStore {
  // Photos already fetched or uploaded in this visit, by path.
  const photos = new Map<string, Blob>();
  const bucket = client.storage.from(BUCKET);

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

    async importGarment(g) {
      const row = await toRow({ ...g, paths: undefined });
      check(await client.from("garments").upsert(row, { onConflict: "user_id,id", ignoreDuplicates: true }));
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
  };
}
