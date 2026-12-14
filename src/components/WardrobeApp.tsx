"use client";

import { useCallback, useEffect, useState } from "react";
import { deleteGarment, listGarments, putGarment, resetWardrobe, seedOnce, type Garment } from "@/lib/db";
import { COLOR_SWATCH, type Category } from "@/lib/labels";
import { SEED_GARMENTS } from "@/lib/seed";
import { GarmentDialog } from "./GarmentDialog";
import { GarmentThumb } from "./GarmentThumb";
import { OutfitPanel } from "./OutfitPanel";
import { TryOnDialog } from "./TryOnDialog";

const FILTERS: Array<{ label: string; category: Category | null }> = [
  { label: "All", category: null },
  { label: "Tops", category: "Top" },
  { label: "Bottoms", category: "Bottom" },
  { label: "Shoes", category: "Shoes" },
];

export function WardrobeApp() {
  const [garments, setGarments] = useState<Garment[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Category | null>(null);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<Garment | null>(null);
  const [tryOnTop, setTryOnTop] = useState<Garment | null>(null);

  const refresh = useCallback(async () => {
    setGarments(await listGarments());
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await seedOnce();
        await refresh();
      } catch (e) {
        console.warn(e);
        setLoadError("This browser blocked local storage (IndexedDB), so the wardrobe cannot be loaded. Private windows in some browsers do this.");
        setGarments([]);
      }
    })();
  }, [refresh]);

  async function save(g: Garment) {
    await putGarment(g);
    await refresh();
    setDialogOpen(false);
    setEditing(null);
  }

  async function remove(g: Garment) {
    if (!window.confirm(`Delete "${g.name}" from your wardrobe?`)) return;
    await deleteGarment(g.id);
    await refresh();
  }

  const visible = (garments ?? []).filter((g) => !filter || g.category === filter);
  const count = (c: Category | null) => (garments ?? []).filter((g) => !c || g.category === c).length;

  return (
    <>
      <header className="site-header">
        <div className="brand">
          <span className="logo" aria-hidden>
            ◐
          </span>
          <div>
            <h1>Wardrobe AI</h1>
            <p className="tagline">Tag your clothes with CLIP, get outfits from Uniform Cost Search.</p>
          </div>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => {
            setEditing(null);
            setDialogOpen(true);
          }}
        >
          + Add clothing
        </button>
      </header>

      <main className="layout">
        <section className="panel wardrobe" aria-labelledby="wardrobe-title">
          <div className="wardrobe-head">
            <h2 id="wardrobe-title">My wardrobe</h2>
            <div className="filters" role="tablist" aria-label="Filter by category">
              {FILTERS.map((f) => (
                <button
                  key={f.label}
                  type="button"
                  role="tab"
                  aria-selected={filter === f.category}
                  className={`filter ${filter === f.category ? "on" : ""}`}
                  onClick={() => setFilter(f.category)}
                >
                  {f.label} <span className="count">{count(f.category)}</span>
                </button>
              ))}
            </div>
          </div>

          {loadError && <p className="error-text">{loadError}</p>}
          {garments === null && <p className="muted">Loading your wardrobe…</p>}
          {garments && visible.length === 0 && !loadError && (
            <div className="empty">
              <p>No {filter ? FILTERS.find((f) => f.category === filter)!.label.toLowerCase() : "clothes"} yet.</p>
              <button type="button" className="btn btn-ghost" onClick={() => setDialogOpen(true)}>
                Add clothing
              </button>
            </div>
          )}

          <ul className="grid">
            {visible.map((g) => (
              <li key={g.id} className="card">
                <button
                  type="button"
                  className="card-photo"
                  onClick={() => {
                    setEditing(g);
                    setDialogOpen(true);
                  }}
                  aria-label={`Edit ${g.name}`}
                >
                  <GarmentThumb garment={g} />
                </button>
                <div className="card-body">
                  <div className="card-title">
                    <i className="dot" style={{ background: COLOR_SWATCH[g.color] }} title={g.color} />
                    <strong>{g.name}</strong>
                  </div>
                  <p className="muted small">
                    {g.type} · {g.color} · {g.pattern}
                  </p>
                  <div className="tags">
                    {g.styles.map((s) => (
                      <span key={s} className="tag">
                        {s}
                      </span>
                    ))}
                  </div>
                  <div className="card-actions">
                    <button
                      type="button"
                      className="link-btn"
                      onClick={() => {
                        setEditing(g);
                        setDialogOpen(true);
                      }}
                    >
                      Edit
                    </button>
                    <button type="button" className="link-btn danger" onClick={() => remove(g)}>
                      Delete
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <aside className="side">
          <OutfitPanel garments={garments ?? []} onTryOn={setTryOnTop} />
        </aside>
      </main>

      <footer className="site-footer">
        <p>
          Intro to AI course project. Wardrobe data stays in this browser (IndexedDB). Tagging runs locally with{" "}
          <a href="https://huggingface.co/Xenova/clip-vit-base-patch32" target="_blank" rel="noreferrer">
            CLIP ViT-B/32
          </a>
          . Live try-on uses{" "}
          <a href="https://huggingface.co/spaces/fashn-ai/fashn-vton-1.5" target="_blank" rel="noreferrer">
            FASHN VTON v1.5
          </a>
          . Background removal uses{" "}
          <a href="https://github.com/imgly/background-removal-js" target="_blank" rel="noreferrer">
            @imgly/background-removal
          </a>{" "}
          (AGPL-3.0).{" "}
          <a href="https://github.com/haneentarekalhafez/AI_Wardrobe" target="_blank" rel="noreferrer">
            Source code
          </a>
          .
        </p>
        <details>
          <summary>Demo photo credits</summary>
          <ul className="credits">
            {SEED_GARMENTS.map((s) => (
              <li key={s.id}>
                {s.name}: “
                <a href={s.credit.source} target="_blank" rel="noreferrer">
                  {s.credit.title}
                </a>
                ” by {s.credit.author},{" "}
                <a href={s.credit.licenseUrl} target="_blank" rel="noreferrer">
                  {s.credit.license}
                </a>
                . Cropped and resized.
              </li>
            ))}
          </ul>
        </details>
        <button
          type="button"
          className="link-btn"
          onClick={async () => {
            if (!window.confirm("Remove all your garments and restore the six demo items?")) return;
            await resetWardrobe();
            await refresh();
          }}
        >
          Reset demo wardrobe
        </button>
      </footer>

      {dialogOpen && (
      <GarmentDialog
        key={editing?.id ?? "new"}
        editing={editing}
        onClose={() => {
          setDialogOpen(false);
          setEditing(null);
        }}
        onSave={save}
      />
      )}
      {tryOnTop && <TryOnDialog key={tryOnTop.id} top={tryOnTop} onClose={() => setTryOnTop(null)} />}
    </>
  );
}
