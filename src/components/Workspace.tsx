"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CloudStore } from "@/lib/cloud";
import { resetWardrobe, seedOnce } from "@/lib/db";
import { importFromDevice, itemsToImport, type DeviceItems } from "@/lib/importDevice";
import type { Garment, OutfitState, SavedLook, WardrobeStore } from "@/lib/store";
import { tryOnPick } from "@/lib/tryon";
import { GarmentDialog } from "./GarmentDialog";
import { OutfitsTab, type OutfitsHandle } from "./OutfitsTab";
import { outfitName, SavedOutfits } from "./SavedOutfits";
import { TryOnTab } from "./TryOnTab";
import type { TabId } from "./WardrobeApp";
import { WardrobeTab } from "./WardrobeTab";

interface Props {
  store: WardrobeStore;
  /** The same store when signed in, otherwise null. */
  cloud: CloudStore | null;
  tab: TabId;
  go: (tab: TabId) => void;
  onSignIn: () => void;
}

interface Saved {
  outfit: OutfitState | null;
}

const DEVICE_ERROR = "Your wardrobe can't be opened because this browser is blocking storage. Private windows sometimes do this.";
const CLOUD_ERROR = "Your wardrobe couldn't be loaded. Check your connection and try again.";

/** One owner's wardrobe: the three screens, the item form and the import from this device. */
export function Workspace({ store, cloud, tab, go, onSignIn }: Props) {
  const [garments, setGarments] = useState<Garment[] | null>(null);
  const [saved, setSaved] = useState<Saved | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ editing: Garment | null } | null>(null);
  const [tryOn, setTryOn] = useState<{ id: string | null; fromOutfit: "picked" | "unsupported" | null }>({ id: null, fromOutfit: null });
  const [offer, setOffer] = useState<DeviceItems | null>(null);
  const [importing, setImporting] = useState<{ finished: number } | null>(null);
  const [importNote, setImportNote] = useState<string | null>(null);
  const [resets, setResets] = useState(0);
  const [looks, setLooks] = useState<SavedLook[]>([]);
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

  const load = useCallback(async () => {
    try {
      if (!cloud) await seedOnce();
      const [list, looks, outfit] = await Promise.all([refresh(), store.listLooks(), store.loadOutfit()]);
      setSaved({ outfit });
      setLooks(looks);
      setLoadError(null);
      // This browser's storage may be blocked. The account works without it.
      if (cloud) setOffer(await itemsToImport(cloud.key, list).catch(() => null));
    } catch {
      setLoadError(cloud ? CLOUD_ERROR : DEVICE_ERROR);
      setGarments((g) => g ?? []);
    }
  }, [cloud, refresh, store]);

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

  async function runImport() {
    if (!cloud || !offer || importing) return;
    setImportNote(null);
    setImporting({ finished: 0 });
    let failed = 1;
    try {
      failed = await importFromDevice(cloud, offer, (finished) => setImporting({ finished }));
    } catch {}
    setImporting(null);
    if (failed) setImportNote("Some items couldn't be imported. They're still saved on this device. Try again when you're online.");
    // Reads everything again: what arrived is shown, and only what is left is offered.
    await load();
    setResets((n) => n + 1);
  }

  const waiting = offer ? offer.garments.length || offer.looks.length : 0;

  return (
    <>
      {/* Every screen stays mounted, so selections and results survive tab changes. */}
      <main>
        <section hidden={tab !== "wardrobe"} aria-label="My Wardrobe">
          {waiting > 0 && offer && (
            <div className="import-offer" role="status">
              <p>
                <strong>
                  {offer.garments.length > 0
                    ? `${offer.garments.length} ${offer.garments.length === 1 ? "item is" : "items are"} saved only on this device.`
                    : "You have looks saved only on this device."}
                </strong>{" "}
                {importNote ?? "Add them to your account to use them anywhere."}
              </p>
              <button type="button" className="btn btn-primary" onClick={runImport} disabled={!!importing}>
                {importing ? `Importing ${importing.finished} of ${offer.garments.length}…` : "Import this device's wardrobe"}
              </button>
              {!importing && (
                <button type="button" className="link-btn" onClick={() => setOffer(null)}>
                  Not now
                </button>
              )}
            </div>
          )}
          {actionError && (
            <p className="error-text" role="alert">
              {actionError}
            </p>
          )}
          <WardrobeTab
            savedOutfits={
              garments && (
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
              )
            }
            garments={garments}
            loadError={loadError}
            onRetry={load}
            onEdit={(g) => setDialog({ editing: g })}
            onDelete={remove}
          />
          <footer className="site-footer">
            <Link href="/credits">Photo credits</Link>
            {!cloud && (
              <button
                type="button"
                className="link-btn"
                onClick={async () => {
                  if (!window.confirm("Remove all your items and bring back the demo wardrobe?")) return;
                  await resetWardrobe();
                  await load();
                  setResets((n) => n + 1);
                }}
              >
                Reset to demo wardrobe
              </button>
            )}
          </footer>
        </section>
        <section hidden={tab !== "outfit"} aria-label="Outfits">
          {garments && saved ? (
            <OutfitsTab
              key={resets}
              garments={garments}
              store={store}
              initial={saved.outfit}
              savedLooks={looks}
              onSaveLook={saveLook}
              ref={outfits}
              onAdd={addItem}
              onStyleMe={(outfit) => {
                const pick = tryOnPick(outfit);
                setTryOn({ id: pick?.id ?? null, fromOutfit: pick ? "picked" : "unsupported" });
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
            signedIn={!!cloud}
            onSignIn={onSignIn}
            selectedId={tryOn.id}
            onSelect={(id) => setTryOn({ id, fromOutfit: null })}
            fromOutfit={tryOn.fromOutfit}
            onShowOutfit={() => go("outfit")}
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
