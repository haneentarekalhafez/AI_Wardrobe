"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { CloudStore } from "@/lib/cloud";
import type { Garment, OutfitState, SavedLook, SavedTryOn } from "@/lib/store";
import { tryOnPick } from "@/lib/tryon";
import { GarmentDialog } from "./GarmentDialog";
import { OutfitsTab, type OutfitsHandle } from "./OutfitsTab";
import { outfitName, SavedOutfits } from "./SavedOutfits";
import { SavedTryOns } from "./SavedTryOns";
import { TryOnTab } from "./TryOnTab";
import type { TabId } from "./WardrobeApp";
import { WardrobeTab } from "./WardrobeTab";

interface Props {
  store: CloudStore;
  tab: TabId;
  go: (tab: TabId) => void;
}

interface Saved {
  outfit: OutfitState | null;
}

const LOAD_ERROR = "Your wardrobe couldn't be loaded. Check your connection and try again.";

/** One account's wardrobe: the three screens, and the item form. Everything is saved to the account. */
export function Workspace({ store, tab, go }: Props) {
  const [garments, setGarments] = useState<Garment[] | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ editing: Garment | null } | null>(null);
  const [tryOn, setTryOn] = useState<{ id: string | null; outfit: string[] | null }>({ id: null, outfit: null });
  const [looks, setLooks] = useState<SavedLook[]>([]);
  const [tryOns, setTryOns] = useState<SavedTryOn[]>([]);
  const [tryOnsFailed, setTryOnsFailed] = useState(false);
  const outfits = useRef<OutfitsHandle>(null);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const turn = ++latest.current;
    const show = (list: Garment[]) => {
      if (turn === latest.current) setGarments(list);
    };
    const list = await store.listGarments(show);
    show(list);
    return list;
  }, [store]);

  const loadTryOns = useCallback(async () => {
    try {
      const list = await store.listTryOns();
      // Keep any saved while the list was loading.
      setTryOns((now) => [...now.filter((t) => !list.some((x) => x.id === t.id)), ...list].sort((a, b) => b.createdAt - a.createdAt));
      setTryOnsFailed(false);
    } catch {
      setTryOnsFailed(true);
    }
  }, [store]);

  const load = useCallback(async () => {
    try {
      const [, looks, outfit] = await Promise.all([refresh(), store.listLooks(), store.loadOutfit()]);
      setSaved({ outfit });
      setLooks(looks);
      setLoadError(null);
      // Separate, so the wardrobe still opens if the saved try-ons can't be listed.
      void loadTryOns();
    } catch {
      setLoadError(LOAD_ERROR);
      setGarments((g) => g ?? []);
    }
  }, [refresh, store, loadTryOns]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- every update follows a request
    void load();
    return () => {
      latest.current = -1;
    };
  }, [load]);

  function addItem() {
    go("wardrobe");
    setDialog({ editing: null });
  }

  async function remove(g: Garment) {
    if (!window.confirm(`Delete "${g.name}" from your wardrobe?`)) return;
    setActionError(null);
    try {
      await store.deleteGarment(g);
      await refresh();
    } catch {
      setActionError(`"${g.name}" couldn't be deleted. Check your connection and try again.`);
    }
  }

  const keepLook = (look: SavedLook) => setLooks((all) => (all.some((l) => l.id === look.id) ? all.map((l) => (l.id === look.id ? look : l)) : [...all, look]));

  async function saveLook(look: SavedLook) {
    await store.putLook(look);
    keepLook(look);
  }

  async function renameLook(look: SavedLook, name: string) {
    setActionError(null);
    try {
      await saveLook({ ...look, name });
    } catch {
      setActionError("The outfit couldn't be renamed. Check your connection and try again.");
    }
  }

  async function deleteLook(look: SavedLook) {
    if (!window.confirm(`Delete "${outfitName(look, looks)}"? The clothes stay in your wardrobe.`)) return;
    setActionError(null);
    try {
      await store.deleteLook(look.id);
      setLooks((all) => all.filter((l) => l.id !== look.id));
    } catch {
      setActionError("The outfit couldn't be deleted. Check your connection and try again.");
    }
  }

  async function saveTryOn(image: Blob, garment: Garment) {
    const saved = await store.putTryOn(image, garment);
    setTryOns((all) => [saved, ...all]);
  }

  async function deleteTryOn(t: SavedTryOn) {
    if (!window.confirm(`Delete this try-on of "${t.garmentName}"?`)) return false;
    setActionError(null);
    try {
      await store.deleteTryOn(t);
      setTryOns((all) => all.filter((x) => x.id !== t.id));
      return true;
    } catch {
      setActionError("The try-on couldn't be deleted. Check your connection and try again.");
      return false;
    }
  }

  return (
    <>
      {/* Every screen stays mounted, so selections and results survive tab changes. */}
      <main>
        <section hidden={tab !== "wardrobe"} aria-label="My Wardrobe">
          {actionError && (
            <p className="error-text" role="alert">
              {actionError}
            </p>
          )}
          <WardrobeTab
            savedOutfits={
              garments && (
                <>
                <SavedOutfits
                  looks={looks}
                  garments={garments}
                  onOpen={(look) => {
                    outfits.current?.open(look);
                    go("outfit");
                  }}
                  onRename={renameLook}
                  onDelete={deleteLook}
                />
                <SavedTryOns tryOns={tryOns} store={store} onDelete={deleteTryOn} />
                {tryOnsFailed && (
                  <p className="error-text" role="alert">
                    Your saved try-ons couldn&apos;t be loaded.{" "}
                    <button type="button" className="link-btn" onClick={() => void loadTryOns()}>
                      Try again
                    </button>
                  </p>
                )}
                </>
              )
            }
            garments={garments}
            loadError={loadError}
            onRetry={load}
            onAdd={addItem}
            onEdit={(g) => setDialog({ editing: g })}
            onDelete={remove}
          />
        </section>
        <section hidden={tab !== "outfit"} aria-label="Outfits">
          {garments && saved ? (
            <OutfitsTab
              garments={garments}
              store={store}
              initial={saved.outfit}
              savedLooks={looks}
              onSaveLook={saveLook}
              ref={outfits}
              onAdd={addItem}
              active={tab === "outfit"}
              onStyleMe={(outfit, chosen) => {
                const pick = tryOnPick(outfit, chosen);
                setTryOn({ id: pick?.id ?? null, outfit: outfit.map((g) => g.id) });
                go("tryon");
              }}
            />
          ) : (
            <p className={loadError ? "error-text" : "muted"}>{loadError ?? "Loading your outfit…"}</p>
          )}
        </section>
        <section hidden={tab !== "tryon"} aria-label="Virtual Try-On">
          <TryOnTab
            garments={garments ?? []}
            selectedId={tryOn.id}
            onSelect={(id) => setTryOn((t) => ({ ...t, id }))}
            outfit={tryOn.outfit && garments ? tryOn.outfit.flatMap((id) => garments.find((g) => g.id === id) ?? []) : null}
            onShowOutfit={() => go("outfit")}
            onSaveTryOn={saveTryOn}
          />
        </section>
      </main>

      <div className="add-bar">
        <button type="button" className="btn btn-primary" onClick={addItem}>
          + Add Item
        </button>
      </div>

      {dialog && (
        <GarmentDialog
          key={dialog.editing?.id ?? "new"}
          editing={dialog.editing}
          store={store}
          onClose={() => setDialog(null)}
          onSave={async (g) => {
            await store.putGarment(g, dialog.editing ?? undefined);
            // Show the saved tags at once, so reopening the item before the reload ends shows them too.
            const { name, type, category, color, pattern, styles, formality, weather, keepOriginal } = g;
            const tags = { name, type, category, color, pattern, styles, formality, weather, keepOriginal };
            setGarments((list) => list?.map((x) => (x.id === g.id ? { ...x, ...tags } : x)) ?? list);
            setDialog(null);
            // The item is saved by now, so a failed reload must not look like a failed save.
            await refresh().catch(() => setActionError("Saved. Reload the page to see the change."));
          }}
          onLateCutout={() => void refresh().catch(() => {})}
        />
      )}
    </>
  );
}
