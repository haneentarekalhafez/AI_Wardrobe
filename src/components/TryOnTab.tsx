"use client";

import { useRef, useState } from "react";
import type { Garment } from "@/lib/db";
import { ACCEPT_ATTR, checkImageFile, compressPair } from "@/lib/images";
import { CATEGORIES, CATEGORY_LABEL, type Category } from "@/lib/labels";
import { canTryOn, TRY_ON_CATEGORY } from "@/lib/tryon";
import { useObjectUrl } from "@/lib/useObjectUrl";
import { GarmentThumb } from "./GarmentThumb";

interface Props {
  garments: Garment[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Set after "Style Me": whether the outfit had a piece that can be tried on. */
  fromOutfit: "picked" | "unsupported" | null;
  onShowOutfit: () => void;
}

const UNAVAILABLE = "Live try-on is temporarily unavailable. Please try again later.";
const MESSAGES: Record<string, string> = {
  bad_code: "That access code isn't correct.",
  busy: "Another try-on is being created. Please wait a moment.",
  bad_request: "Those photos couldn't be used. Please try different ones.",
};

// The person photo and the result live only in this component's memory.
export function TryOnTab({ garments, selectedId, onSelect, fromOutfit, onShowOutfit }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [code, setCode] = useState("");
  const [person, setPerson] = useState<File | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [photoType, setPhotoType] = useState<"flat-lay" | "model">("flat-lay");
  const [filter, setFilter] = useState<Category | null>(null);
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ image: string; garmentName: string } | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const personUrl = useObjectUrl(person);

  const choices = garments.filter(canTryOn);
  const garment = choices.find((g) => g.id === selectedId) ?? null;
  const categories = CATEGORIES.filter((c) => choices.some((g) => g.category === c));
  const visible = choices.filter((g) => !filter || g.category === filter);
  const shownResult = showOriginal ? null : result;
  const choosePhoto = () => fileRef.current?.click();

  async function generate() {
    if (!garment || !person || !code || busy.current) return;
    busy.current = true;
    setWorking(true);
    setError(null);
    try {
      const [p, g] = await compressPair(person, garment.display);
      const fd = new FormData();
      fd.append("code", code);
      fd.append("garmentPhotoType", photoType);
      fd.append("category", TRY_ON_CATEGORY[garment.category]!);
      fd.append("person", new File([p], "person.jpg", { type: "image/jpeg" }));
      fd.append("garment", new File([g], "garment.jpg", { type: "image/jpeg" }));
      const res = await fetch("/api/try-on", { method: "POST", body: fd });
      const body = (await res.json().catch(() => null)) as { image?: string; error?: string } | null;
      if (res.ok && body?.image) {
        setResult({ image: body.image, garmentName: garment.name });
        setShowOriginal(false);
      } else setError(MESSAGES[body?.error ?? ""] ?? UNAVAILABLE);
    } catch {
      setError(UNAVAILABLE);
    } finally {
      busy.current = false;
      setWorking(false);
    }
  }

  return (
    <div className="tryon">
      <section className="stage" aria-label="Your photo">
        <div className="stage-photo" aria-live="polite">
          {shownResult ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={shownResult.image} alt={`You wearing ${shownResult.garmentName}`} />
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
              <span className="spinner" aria-hidden /> Creating your try-on…
            </p>
          )}
          {shownResult && <p className="stage-label">Wearing {shownResult.garmentName}</p>}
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
            <button type="button" className="link-btn" onClick={choosePhoto} disabled={working}>
              Change photo
            </button>
          </div>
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
        {fromOutfit === "unsupported" && <p className="hint">Nothing in this outfit can be tried on. Choose another item.</p>}
        {choices.length === 0 && <p className="hint">Add a top, bottom, outer layer or one-piece to try it on.</p>}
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
        <p className="tryon-selected">
          {garment ? (
            <>
              <span className="muted">Trying on</span> <strong>{garment.name}</strong>
            </>
          ) : (
            <span className="muted">Choose an item to try on</span>
          )}
        </p>
        {garment && fromOutfit === "picked" && (
          <button type="button" className="link-btn" onClick={onShowOutfit}>
            See the full outfit
          </button>
        )}
        {error && (
          <p className="error-text" role="alert">
            {error}
          </p>
        )}
        {garment && person && (
          <div className="tryon-form">
            <label className="field">
              <span>In its photo, the item is</span>
              <select value={photoType} onChange={(e) => setPhotoType(e.target.value as "flat-lay" | "model")} disabled={working}>
                <option value="flat-lay">On its own</option>
                <option value="model">Worn by someone</option>
              </select>
            </label>
            <label className="field">
              <span>Access code</span>
              <input
                type="password"
                autoComplete="off"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="From your instructor"
                disabled={working}
              />
            </label>
            <button type="button" className="btn btn-accent wide" onClick={generate} disabled={!code || working}>
              {working ? "Creating…" : "Generate try-on"}
            </button>
            <p className="hint">Your photo is sent to an outside service to create the image. This site doesn&apos;t save it.</p>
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
