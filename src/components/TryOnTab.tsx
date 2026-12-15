"use client";

import { useRef, useState } from "react";
import type { Garment } from "@/lib/db";
import { ACCEPT_ATTR, checkImageFile, compressPair } from "@/lib/images";
import { canTryOn, TRY_ON_CATEGORY } from "@/lib/tryon";
import { useObjectUrl } from "@/lib/useObjectUrl";
import { GarmentThumb } from "./GarmentThumb";

interface Props {
  garments: Garment[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** True when the selection came from a suggested outfit. */
  fromOutfit: boolean;
  onShowOutfit: () => void;
}

type Status =
  | { kind: "idle" }
  | { kind: "working" }
  | { kind: "error"; text: string }
  | { kind: "done"; image: string; garmentName: string };

const UNAVAILABLE = "Try-on is temporarily unavailable. Please try again later.";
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
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const personUrl = useObjectUrl(person);

  const choices = garments.filter(canTryOn);
  const garment = choices.find((g) => g.id === selectedId) ?? null;
  const working = status.kind === "working";

  async function generate() {
    if (!garment || !person || !code || busy.current) return;
    busy.current = true;
    setStatus({ kind: "working" });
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
      if (res.ok && body?.image) setStatus({ kind: "done", image: body.image, garmentName: garment.name });
      else setStatus({ kind: "error", text: MESSAGES[body?.error ?? ""] ?? UNAVAILABLE });
    } catch {
      setStatus({ kind: "error", text: UNAVAILABLE });
    } finally {
      busy.current = false;
    }
  }

  return (
    <div className="tryon-screen">
      <h2>Virtual try-on</h2>
      <p className="muted lead">
        See one item on a photo of you. Your photo is sent to an outside service to create the image, and this site doesn&apos;t
        save it.
      </p>

      <div className="tryon-grid">
        <section className="panel" aria-label="Item to try on">
          <h3>Item to try on</h3>
          {garment ? (
            <>
              <GarmentThumb garment={garment} />
              <p className="tryon-selected">
                <strong>{garment.name}</strong>
              </p>
              {fromOutfit && (
                <p className="hint">
                  Only this item is added to your photo.{" "}
                  <button type="button" className="link-btn" onClick={onShowOutfit}>
                    See the full outfit
                  </button>
                </p>
              )}
            </>
          ) : (
            <p className="hint">
              {choices.length
                ? "Choose a top, bottom, outer layer or one-piece."
                : "Add a top, bottom, outer layer or one-piece to your wardrobe first."}
            </p>
          )}
          {choices.length > 0 && (
            <div className="picker" role="radiogroup" aria-label="Choose an item from My Wardrobe">
              {choices.map((g) => (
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
          )}
        </section>

        <section className="panel" aria-label="Your photo">
          <h3>Your photo</h3>
          <button type="button" className="tall-frame upload-frame" onClick={() => fileRef.current?.click()} disabled={working}>
            {personUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={personUrl} alt="You" />
            ) : (
              <span>
                <span className="plus">+</span>
                Upload a front-facing photo
              </span>
            )}
          </button>
          {person && !working && (
            <button type="button" className="link-btn" onClick={() => fileRef.current?.click()}>
              Change photo
            </button>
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
              if (!err) setPerson(f);
            }}
          />
        </section>

        <section className="panel result-panel" aria-label="Your try-on">
          <h3>Your try-on</h3>
          <div className={`tall-frame ${status.kind === "done" ? "" : "waiting"}`} aria-live="polite">
            {status.kind === "done" ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={status.image} alt={`You wearing ${status.garmentName}`} />
            ) : working ? (
              <span>
                <span className="spinner" aria-hidden /> Creating your try-on…
              </span>
            ) : (
              <span className="muted">Your result will appear here</span>
            )}
          </div>
          {status.kind === "done" && (
            <p className="tryon-selected">
              Wearing <strong>{status.garmentName}</strong>
            </p>
          )}
          {status.kind === "error" && (
            <p className="error-text" role="alert">
              {status.text}
            </p>
          )}

          {garment && person ? (
            <div className="tryon-form">
              <label className="field">
                <span>The item&apos;s photo shows it</span>
                <select value={photoType} onChange={(e) => setPhotoType(e.target.value as "flat-lay" | "model")} disabled={working}>
                  <option value="flat-lay">On its own</option>
                  <option value="model">Worn by a person</option>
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
              <button type="button" className="btn btn-primary wide" onClick={generate} disabled={!code || working}>
                {working ? "Creating…" : "Generate try-on"}
              </button>
            </div>
          ) : (
            <p className="hint">Choose an item and add your photo to continue.</p>
          )}
        </section>
      </div>
    </div>
  );
}
