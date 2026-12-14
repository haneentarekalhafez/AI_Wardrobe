"use client";

import { useEffect, useRef, useState } from "react";
import type { Garment } from "@/lib/db";
import { ACCEPT_ATTR, checkImageFile, compressPair } from "@/lib/images";
import { useObjectUrl } from "@/lib/useObjectUrl";
import { GarmentThumb } from "./GarmentThumb";

interface Props {
  top: Garment;
  onClose: () => void;
}

type Status =
  | { kind: "idle" }
  | { kind: "working"; text: string }
  | { kind: "error"; text: string }
  | { kind: "done"; image: string; seconds: number };

export function TryOnDialog({ top, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const busy = useRef(false);
  const [code, setCode] = useState("");
  const [person, setPerson] = useState<File | null>(null);
  const [photoType, setPhotoType] = useState<"flat-lay" | "model">("flat-lay");
  const [status, setStatus] = useState<Status>({ kind: "idle" });
  const personUrl = useObjectUrl(person);

  // Mounted fresh each time it opens: the person photo and result live only in
  // this component's memory and disappear when it closes.
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  function close() {
    if (busy.current) return; // keep the request visible until it finishes
    onClose();
  }

  async function generate() {
    if (!top || !person || busy.current) return;
    busy.current = true;
    const started = Date.now();
    try {
      setStatus({ kind: "working", text: "Compressing photos…" });
      const [p, g] = await compressPair(person, top.display);
      const fd = new FormData();
      fd.append("code", code);
      fd.append("garmentPhotoType", photoType);
      fd.append("person", new File([p], "person.jpg", { type: "image/jpeg" }));
      fd.append("garment", new File([g], "garment.jpg", { type: "image/jpeg" }));
      setStatus({ kind: "working", text: "Generating with FASHN VTON 1.5… this usually takes 20–90 seconds." });
      const res = await fetch("/api/try-on", { method: "POST", body: fd });
      const body = (await res.json().catch(() => null)) as { image?: string; message?: string } | null;
      if (!res.ok || !body?.image) {
        setStatus({ kind: "error", text: body?.message ?? `Request failed (HTTP ${res.status}).` });
        return;
      }
      setStatus({ kind: "done", image: body.image, seconds: Math.round((Date.now() - started) / 1000) });
    } catch (e) {
      setStatus({
        kind: "error",
        text: e instanceof Error && e.message.includes("3 MB") ? e.message : "Network error. The request did not complete.",
      });
    } finally {
      busy.current = false;
    }
  }

  const working = status.kind === "working";

  return (
    <dialog
      ref={ref}
      className="dialog"
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      aria-labelledby="tryon-title"
    >
      <div className="dialog-inner">
        <header className="dialog-head">
          <h2 id="tryon-title">Try on this top</h2>
          <button type="button" className="icon-btn" onClick={close} aria-label="Close" disabled={working}>
            ×
          </button>
        </header>
        <p className="muted small">
          Instructor-only live demo using FASHN VTON v1.5 on Hugging Face. The photos are sent to that Space only
          for this one generation. Nothing is saved in the app.
        </p>

        {top && (
          <div className="tryon-grid">
            <div className="tryon-col">
              <h3>Selected top</h3>
              <GarmentThumb garment={top} />
              <p className="small">{top.name}</p>
            </div>
            <div className="tryon-col">
              <h3>Person photo</h3>
              <button type="button" className="thumb upload-thumb" onClick={() => fileRef.current?.click()} disabled={working}>
                {personUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={personUrl} alt="Person photo to try on" />
                ) : (
                  <span>
                    <span className="plus">+</span>One front-facing photo of a person
                  </span>
                )}
              </button>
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
                  if (err) setStatus({ kind: "error", text: err });
                  else {
                    setPerson(f);
                    setStatus({ kind: "idle" });
                  }
                }}
              />
            </div>
            <div className="tryon-col result-col">
              <h3>Result</h3>
              <div className={`thumb result-thumb ${status.kind === "done" ? "has-result" : "is-empty"}`}>
                {status.kind === "done" ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={status.image} alt={`Live try-on result with ${top.name}`} />
                ) : working ? (
                  <span className="hint">
                    <span className="spinner" aria-hidden /> Working…
                  </span>
                ) : (
                  <span className="muted small">The live result will appear here.</span>
                )}
              </div>
              {status.kind === "done" && (
                <p className="small live-label">Live generation · {status.seconds}s · FASHN VTON 1.5</p>
              )}
            </div>
          </div>
        )}

        <div className="tryon-form">
          <label className="field">
            <span>Garment photo type</span>
            <select value={photoType} onChange={(e) => setPhotoType(e.target.value as "flat-lay" | "model")} disabled={working}>
              <option value="flat-lay">Flat-lay or product photo</option>
              <option value="model">Worn by a person</option>
            </select>
          </label>
          <label className="field">
            <span>Demo code</span>
            <input
              type="password"
              autoComplete="off"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Instructor code"
              disabled={working}
            />
          </label>
        </div>

        <div aria-live="polite">
          {working && (
            <p className="hint">
              <span className="spinner" aria-hidden /> {status.text}
            </p>
          )}
          {status.kind === "error" && (
            <p className="error-text" role="alert">
              {status.text}
            </p>
          )}
        </div>

        <footer className="dialog-foot">
          <button type="button" className="btn btn-ghost" onClick={close} disabled={working}>
            Close
          </button>
          <button
            type="button"
            className="btn btn-primary"
            onClick={generate}
            disabled={!person || !code || working}
          >
            {working ? "Generating…" : "Generate try-on"}
          </button>
        </footer>
      </div>
    </dialog>
  );
}
