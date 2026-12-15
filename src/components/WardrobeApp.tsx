"use client";

import { useCallback, useEffect, useState } from "react";
import { deleteGarment, listGarments, putGarment, resetWardrobe, seedOnce, type Garment } from "@/lib/db";
import { PHOTO_CREDITS } from "@/lib/seed";
import { tryOnPick } from "@/lib/tryon";
import { GarmentDialog } from "./GarmentDialog";
import { OutfitTab } from "./OutfitTab";
import { TryOnTab } from "./TryOnTab";
import { WardrobeTab } from "./WardrobeTab";

const TABS = [
  { id: "wardrobe", label: "My Wardrobe" },
  { id: "outfit", label: "Suggest an Outfit" },
  { id: "tryon", label: "Virtual Try-On" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export function WardrobeApp() {
  const [tab, setTab] = useState<TabId>("wardrobe");
  const [garments, setGarments] = useState<Garment[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<{ editing: Garment | null } | null>(null);
  const [tryOn, setTryOn] = useState<{ id: string | null; fromOutfit: boolean }>({ id: null, fromOutfit: false });

  const refresh = useCallback(async () => {
    setGarments(await listGarments());
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await seedOnce();
        await refresh();
      } catch {
        setLoadError("Your wardrobe can't be opened because this browser is blocking storage. Private windows sometimes do this.");
        setGarments([]);
      }
    })();
  }, [refresh]);

  function go(next: TabId) {
    setTab(next);
    window.scrollTo(0, 0);
  }

  async function remove(g: Garment) {
    if (!window.confirm(`Delete "${g.name}" from your wardrobe?`)) return;
    await deleteGarment(g.id);
    await refresh();
  }

  return (
    <>
      <header className="site-header">
        <h1>Wardrobe AI</h1>
        <nav className="tabs" aria-label="Main">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={tab === t.id ? "page" : undefined}
              className={tab === t.id ? "on" : ""}
              onClick={() => go(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
      </header>

      {/* Every screen stays mounted, so selections and results survive tab changes. */}
      <main>
        <section hidden={tab !== "wardrobe"} aria-label="My Wardrobe">
          <WardrobeTab garments={garments} loadError={loadError} onEdit={(g) => setDialog({ editing: g })} onDelete={remove} />
          <footer className="site-footer">
            <details>
              <summary>About and photo credits</summary>
              <p>
                Intro to AI course project. Your wardrobe stays in this browser.{" "}
                <a href="https://github.com/haneentarekalhafez/AI_Wardrobe" target="_blank" rel="noreferrer">
                  Source code and credits
                </a>
                . Background removal by{" "}
                <a href="https://github.com/imgly/background-removal-js" target="_blank" rel="noreferrer">
                  IMG.LY
                </a>{" "}
                (AGPL-3.0).
              </p>
              <ul className="credits">
                {PHOTO_CREDITS.map(({ name, credit }) => (
                  <li key={name}>
                    {name}: “
                    <a href={credit.source} target="_blank" rel="noreferrer">
                      {credit.title}
                    </a>
                    ” by {credit.author},{" "}
                    <a href={credit.licenseUrl} target="_blank" rel="noreferrer">
                      {credit.license}
                    </a>
                    . Resized, background removed.
                  </li>
                ))}
              </ul>
              <button
                type="button"
                className="link-btn"
                onClick={async () => {
                  if (!window.confirm("Remove all your items and bring back the demo wardrobe?")) return;
                  await resetWardrobe();
                  await refresh();
                }}
              >
                Reset to demo wardrobe
              </button>
            </details>
          </footer>
        </section>
        <section hidden={tab !== "outfit"} aria-label="Suggest an Outfit">
          <OutfitTab
            garments={garments ?? []}
            onStyleMe={(outfit) => {
              const pick = tryOnPick(outfit);
              setTryOn({ id: pick?.id ?? null, fromOutfit: !!pick });
              go("tryon");
            }}
          />
        </section>
        <section hidden={tab !== "tryon"} aria-label="Virtual Try-On">
          <TryOnTab
            garments={garments ?? []}
            selectedId={tryOn.id}
            onSelect={(id) => setTryOn({ id, fromOutfit: false })}
            fromOutfit={tryOn.fromOutfit}
            onShowOutfit={() => go("outfit")}
          />
        </section>
      </main>

      <div className="add-bar">
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            go("wardrobe");
            setDialog({ editing: null });
          }}
        >
          + Add Item
        </button>
      </div>

      {dialog && (
        <GarmentDialog
          key={dialog.editing?.id ?? "new"}
          editing={dialog.editing}
          onClose={() => setDialog(null)}
          onSave={async (g) => {
            await putGarment(g);
            await refresh();
            setDialog(null);
          }}
          onLateCutout={refresh}
        />
      )}
    </>
  );
}
