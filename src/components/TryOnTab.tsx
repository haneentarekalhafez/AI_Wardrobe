"use client";

import { useEffect, useRef, useState } from "react";
import { ACCEPT_ATTR, checkImageFile, compressPair } from "@/lib/images";
import { CATEGORIES, CATEGORY_LABEL, type Category } from "@/lib/labels";
import type { Garment } from "@/lib/store";
import { supabase } from "@/lib/supabase";
import { canTryOn, TRY_ON_CATEGORY, TRY_ON_ERRORS, type TryOnError } from "@/lib/tryon";
import { useObjectUrl } from "@/lib/useObjectUrl";
import { GarmentThumb } from "./GarmentThumb";

interface Props {
  garments: Garment[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Set after "Style Me": whether the outfit had a piece that can be tried on. */
  /** The outfit's pieces after "Style Me", so the chosen piece can be shown among them. */
  outfit: Garment[] | null;
  onShowOutfit: () => void;
  /** Keeps a result in the account. Only called when the user taps Save try-on. */
  onSaveTryOn: (image: Blob, garment: Garment) => Promise<void>;
}

const OFFLINE = "The try-on couldn't be sent. Check your connection and try again.";

// The person photo lives only in this component's memory. A result is stored only when the
// user taps Save try-on.
export function TryOnTab({ garments, selectedId, onSelect, outfit, onShowOutfit, onSaveTryOn }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [person, setPerson] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [worn, setWorn] = useState(false);
  const [filter, setFilter] = useState<Category | null>(null);
  const [working, setWorking] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ image: Blob; garment: Garment; saved: "no" | "saving" | "yes" | "failed" } | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const personUrl = useObjectUrl(person);
  const resultUrl = useObjectUrl(result?.image);

  useEffect(() => {
    if (!working) return;
    const t = setTimeout(() => setSlow(true), 45_000);
    return () => clearTimeout(t);
  }, [working]);

  const choices = garments.filter(canTryOn);
  const garment = choices.find((g) => g.id === selectedId) ?? null;
  const categories = CATEGORIES.filter((c) => choices.some((g) => g.category === c));
  const visible = choices.filter((g) => !filter || g.category === filter);
  const shownResult = showOriginal || !resultUrl ? null : result;
  const choosePhoto = () => fileRef.current?.click();

  async function generate() {
    if (!garment || !person || !supabase || busy.current) return;
    busy.current = true;
    setWorking(true);
    setSlow(false);
    setError(null);
    try {
      // Refreshes the session first when it is about to run out.
      const { data } = await supabase.auth.getSession();
      if (!data.session) return setError(TRY_ON_ERRORS.signed_out.message);
      let photos: [Blob, Blob];
      try {
        photos = await compressPair(person, garment.display!);
      } catch {
        return setError(TRY_ON_ERRORS.bad_request.message);
      }
      const fd = new FormData();
      fd.append("garmentPhotoType", worn ? "model" : "flat-lay");
      fd.append("category", TRY_ON_CATEGORY[garment.category]!);
      fd.append("person", new File([photos[0]], "person.jpg", { type: "image/jpeg" }));
      fd.append("garment", new File([photos[1]], "garment.jpg", { type: "image/jpeg" }));
      const res = await fetch("/api/try-on", {
        method: "POST",
        body: fd,
        headers: { Authorization: `Bearer ${data.session.access_token}` },
      });
      if (res.ok && res.headers.get("content-type")?.startsWith("image/")) {
        setResult({ image: await res.blob(), garment, saved: "no" });
        setShowOriginal(false);
      } else {
        const kind = ((await res.json().catch(() => null)) as { error?: TryOnError } | null)?.error;
        setError((TRY_ON_ERRORS[kind ?? "failed"] ?? TRY_ON_ERRORS.failed).message);
      }
    } catch {
      setError(OFFLINE);
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }

  async function save() {
    if (!result || result.saved === "saving" || result.saved === "yes") return;
    const current = result;
    const mark = (saved: "saving" | "yes" | "failed") => setResult((r) => (r === null || r.image !== current.image ? r : { ...r, saved }));
    mark("saving");
    try {
      await onSaveTryOn(current.image, current.garment);
      mark("yes");
    } catch {
      mark("failed");
    }
  }

  return (
    <div className="tryon">
      <section className="stage" aria-label="Your photo">
        <div className="stage-photo" aria-live="polite">
          {shownResult ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={resultUrl!} alt={`You wearing ${shownResult.garment.name}`} />
          ) : personUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={personUrl} alt="You" />
          ) : (
            <button type="button" className="stage-empty" onClick={choosePhoto}>
              <svg viewBox="0 0 120 260" aria-hidden>
                <circle cx="60" cy="28" r="20" />
                <path d="M60 54c-26 0-38 12-40 34l-8 62 14 3 10-48v55l-6 90h24l6-80 6 80h24l-6-90v-55l10 48 14-3-8-62c-2-22-14-34-40-34z" />
              </svg>
              <strong>Upload your photo</strong>
              <span>Facing the camera, half or full body</span>
            </button>
          )}
          {working && (
            <p className="stage-status">
              <span className="spinner" aria-hidden />{" "}
              {slow ? "Still working. The service is busy." : "Creating your try-on. This takes about a minute."}
            </p>
          )}
          {shownResult && <p className="stage-label">Wearing {shownResult.garment.name}</p>}
        </div>
        {person && (
          <div className="stage-tools">
            {result && (
              <div className="segmented" role="radiogroup" aria-label="Photo shown">
                {[false, true].map((original) => (
                  <button
                    key={String(original)}
                    type="button"
                    role="radio"
                    aria-checked={showOriginal === original}
                    className={showOriginal === original ? "on" : ""}
                    onClick={() => setShowOriginal(original)}
                  >
                    {original ? "Original" : "Try-on"}
                  </button>
                ))}
              </div>
            )}
            {result && (
              <button
                type="button"
                className="btn btn-primary btn-small tryon-save"
                onClick={save}
                disabled={result.saved === "saving" || result.saved === "yes"}
              >
                {result.saved === "yes" ? "Saved to My Wardrobe" : result.saved === "saving" ? "Saving…" : result.saved === "failed" ? "Try saving again" : "Save try-on"}
              </button>
            )}
            <button type="button" className="link-btn" onClick={choosePhoto} disabled={working}>
              Change photo
            </button>
          </div>
        )}
        {result?.saved === "failed" && (
          <p className="error-text" role="alert">
            The try-on couldn&apos;t be saved yet. It&apos;s still here, so try again.
          </p>
        )}
        {photoError && <p className="error-text">{photoError}</p>}
        <input
          ref={fileRef}
          type="file"
          accept={ACCEPT_ATTR}
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            const err = checkImageFile(f);
            setPhotoError(err);
            if (err) return;
            setPerson(f);
            setResult(null);
            setError(null);
          }}
        />
      </section>

      <section className="tryon-picker" aria-label="Choose an item">
        <h2>Virtual Try-On</h2>
        {choices.length === 0 && <p className="hint">Add a top, bottom or one-piece to try it on.</p>}
        {categories.length > 1 && (
          <div className="filters sub" role="group" aria-label="Filter items">
            {[null, ...categories].map((c) => (
              <button
                key={c ?? "all"}
                type="button"
                aria-pressed={filter === c}
                className={`filter ${filter === c ? "on" : ""}`}
                onClick={() => setFilter(c)}
              >
                {c ? CATEGORY_LABEL[c] : "All"}
              </button>
            ))}
          </div>
        )}
        <div className="picker" role="radiogroup" aria-label="Choose an item from My Wardrobe">
          {visible.map((g) => (
            <button
              key={g.id}
              type="button"
              role="radio"
              aria-checked={g.id === garment?.id}
              aria-label={g.name}
              title={g.name}
              className={g.id === garment?.id ? "on" : ""}
              onClick={() => onSelect(g.id)}
              disabled={working}
            >
              <GarmentThumb garment={g} />
            </button>
          ))}
        </div>
      </section>

      <section className="tryon-action" aria-label="Create a try-on">
        {outfit && (
          <div className="from-outfit">
            <p className="hint">
              {outfit.some(canTryOn)
                ? "From your outfit. One piece is tried on at a time: tap another to switch."
                : "Nothing in this outfit can be tried on. Choose an item from your wardrobe."}
            </p>
            <div className="from-outfit-pieces" role="radiogroup" aria-label="Pieces in your outfit">
              {outfit.map((g) =>
                canTryOn(g) ? (
                  <button
                    key={g.id}
                    type="button"
                    role="radio"
                    aria-checked={g.id === garment?.id}
                    aria-label={g.name}
                    title={g.name}
                    className={g.id === garment?.id ? "on" : ""}
                    onClick={() => onSelect(g.id)}
                    disabled={working}
                  >
                    <GarmentThumb garment={g} />
                    {g.id === garment?.id && <span className="picked">Selected</span>}
                  </button>
                ) : (
                  <span key={g.id} className="off" title={`${g.name} can't be tried on`}>
                    <GarmentThumb garment={g} />
                  </span>
                ),
              )}
            </div>
            <button type="button" className="link-btn" onClick={onShowOutfit}>
              Back to the outfit
            </button>
          </div>
        )}
        {garment ? (
          <div className="tryon-selected">
            <GarmentThumb garment={garment} />
            <p>
              <span className="muted">Trying on</span>
              <strong>{garment.name}</strong>
            </p>
          </div>
        ) : (
          <p className="tryon-selected muted">Choose an item to try on</p>
        )}
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        {garment && person && (
          <div className="tryon-form">
            <label className="check">
              <input type="checkbox" checked={worn} onChange={(e) => setWorn(e.target.checked)} disabled={working} />
              Someone is wearing this item in its photo
            </label>
            <button type="button" className="btn btn-accent wide" onClick={generate} disabled={working || !garment.display}>
              {working ? "Creating…" : "Generate try-on"}
            </button>
            <p className="hint">
              Your photo is sent to an outside service to create the image. This site doesn&apos;t save your photo; the result is kept
              only if you tap Save try-on.
            </p>
          </div>
        )}
        {garment && !person && (
          <button type="button" className="btn btn-accent wide" onClick={choosePhoto}>
            Upload your photo
          </button>
        )}
      </section>
    </div>
  );
}
