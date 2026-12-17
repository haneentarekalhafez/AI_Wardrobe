"use client";

import { useEffect, useRef, useState } from "react";
import type { SavedTryOn, WardrobeStore } from "@/lib/store";
import { useObjectUrl } from "@/lib/useObjectUrl";

interface Props {
  tryOns: SavedTryOn[];
  store: WardrobeStore;
  onDelete: (t: SavedTryOn) => Promise<boolean>;
}

export const tryOnDate = (t: SavedTryOn) =>
  new Date(t.createdAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });

/** Loads a saved try-on's image from the account. */
function TryOnImage({ tryOn, store, alt }: { tryOn: SavedTryOn; store: WardrobeStore; alt: string }) {
  const [image, setImage] = useState<Blob | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    store.loadTryOn(tryOn).then(
      (blob) => live && setImage(blob),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [store, tryOn]);
  const url = useObjectUrl(image);
  if (url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt={alt} />;
  }
  return <span className="muted">{failed ? "Couldn't load" : "Loading…"}</span>;
}

function TryOnViewer({ tryOn, store, onClose, onDelete }: { tryOn: SavedTryOn; store: WardrobeStore; onClose: () => void; onDelete: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} className="dialog tryon-viewer" onClose={onClose} aria-labelledby="tryon-view-title">
      <div className="dialog-inner">
        <header className="dialog-head">
          <h2 id="tryon-view-title">Wearing {tryOn.garmentName}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>
        <div className="tryon-view-photo">
          <TryOnImage tryOn={tryOn} store={store} alt={`You wearing ${tryOn.garmentName}`} />
        </div>
        <footer className="dialog-foot">
          <span className="muted">Saved {tryOnDate(tryOn)}</span>
          <button type="button" className="btn btn-ghost danger-text" onClick={onDelete}>
            Delete
          </button>
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Close
          </button>
        </footer>
      </div>
    </dialog>
  );
}

/** Try-on results the user saved, shown next to the saved outfits. */
export function SavedTryOns({ tryOns, store, onDelete }: Props) {
  const [open, setOpen] = useState<SavedTryOn | null>(null);
  if (!tryOns.length) return null;

  return (
    <section className="saved-outfits saved-tryons" aria-label="Saved try-ons">
      <h3>
        Saved try-ons <span className="count">{tryOns.length}</span>
      </h3>
      <ul>
        {tryOns.map((t) => (
          <li key={t.id} className="outfit-card tryon-card">
            <button type="button" className="tryon-thumb" onClick={() => setOpen(t)} aria-label={`Open try-on of ${t.garmentName}`}>
              <TryOnImage tryOn={t} store={store} alt="" />
            </button>
            <div className="card-body">
              <span className="card-text">
                <strong className="card-name">{t.garmentName}</strong>
                <small className="muted">{tryOnDate(t)}</small>
              </span>
              <button
                type="button"
                className="card-action danger"
                onClick={() => void onDelete(t)}
                aria-label={`Delete try-on of ${t.garmentName}`}
                title="Delete"
              >
                <svg viewBox="0 0 24 24" aria-hidden>
                  <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5" />
                </svg>
              </button>
            </div>
          </li>
        ))}
      </ul>
      {open && (
        <TryOnViewer
          tryOn={open}
          store={store}
          onClose={() => setOpen(null)}
          onDelete={async () => {
            if (await onDelete(open)) setOpen(null);
          }}
        />
      )}
    </section>
  );
}
