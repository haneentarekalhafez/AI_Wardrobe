"use client";

import { useEffect, useRef, useState } from "react";
import {
  COLORS,
  COLOR_SWATCH,
  PATTERNS,
  STYLES,
  TYPES,
  TYPE_TO_CATEGORY,
  type Color,
  type GarmentType,
  type Pattern,
  type Style,
} from "@/lib/labels";
import { newId, type Garment } from "@/lib/db";
import { ACCEPT_ATTR, checkImageFile, resizeImage } from "@/lib/images";
import { isModelLoaded, suggestTags, type LoadProgress, type TagSuggestion } from "@/lib/tagger";
import { useObjectUrl } from "@/lib/useObjectUrl";
import { BackgroundRemover } from "./BackgroundRemover";

interface Props {
  editing: Garment | null;
  onClose: () => void;
  onSave: (g: Garment) => Promise<void>;
}

type TagStatus =
  | { kind: "idle" }
  | { kind: "loading"; text: string }
  | { kind: "done"; suggestion: TagSuggestion }
  | { kind: "error"; text: string };

const pct = (n: number) => `${Math.round(n * 100)}%`;

export function GarmentDialog({ editing, onClose, onSave }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // The dialog is mounted fresh (keyed by garment) every time it opens,
  // so its state starts from the garment being edited or from empty.
  const [original, setOriginal] = useState<Blob | null>(editing?.original ?? null);
  const [photoVersion, setPhotoVersion] = useState(0);
  const [display, setDisplay] = useState<Blob | null>(editing?.display ?? null);
  const [displayEdited, setDisplayEdited] = useState(editing?.displayEdited ?? false);
  const [name, setName] = useState(editing?.name ?? "");
  const [type, setType] = useState<GarmentType | "">(editing?.type ?? "");
  const [color, setColor] = useState<Color | "">(editing?.color ?? "");
  const [pattern, setPattern] = useState<Pattern | "">(editing?.pattern ?? "");
  const [styles, setStyles] = useState<Style[]>(editing?.styles ?? []);
  const [fileError, setFileError] = useState<string | null>(null);
  const [tagStatus, setTagStatus] = useState<TagStatus>({ kind: "idle" });
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const tagRun = useRef(0);

  const originalUrl = useObjectUrl(original);
  const displayUrl = useObjectUrl(display);

  useEffect(() => {
    const d = dialogRef.current;
    if (d && !d.open) d.showModal();
  }, []);

  async function onFile(file: File | undefined) {
    if (!file) return;
    const err = checkImageFile(file);
    if (err) {
      setFileError(err);
      return;
    }
    setFileError(null);
    tagRun.current++;
    setTagStatus({ kind: "idle" });
    setOriginal(file);
    setPhotoVersion((v) => v + 1);
    try {
      // A lighter copy for the grid; the untouched upload is kept as `original`.
      setDisplay(await resizeImage(file, 1200, "image/jpeg", 0.88));
    } catch {
      setDisplay(file);
    }
    setDisplayEdited(false);
  }

  async function runTagger() {
    if (!original) return;
    const run = ++tagRun.current;
    setTagStatus({
      kind: "loading",
      text: isModelLoaded() ? "Analyzing photo…" : "Downloading the CLIP model (about 150 MB, first time only)…",
    });
    const progress = (p: LoadProgress) => {
      if (run !== tagRun.current) return;
      if (p.status === "progress" && typeof p.progress === "number" && p.file?.endsWith(".onnx")) {
        setTagStatus({ kind: "loading", text: `Downloading the CLIP model… ${Math.round(p.progress)}%` });
      } else if (p.status === "ready" || p.status === "analyzing") {
        setTagStatus({ kind: "loading", text: "Analyzing photo…" });
      }
    };
    try {
      // Always classify the original upload, never the background-removed version.
      const s = await suggestTags(original, progress);
      if (run !== tagRun.current) return;
      setType(s.type);
      setColor(s.color);
      setPattern(s.pattern);
      setStyles((prev) => (prev.includes(s.style) ? prev : [s.style, ...prev]));
      setTagStatus({ kind: "done", suggestion: s });
    } catch (e) {
      if (run !== tagRun.current) return;
      console.warn("Tagging failed", e);
      setTagStatus({
        kind: "error",
        text: "The tagging model could not load or run in this browser. You can still fill in the tags yourself.",
      });
    }
  }

  function toggleStyle(s: Style) {
    setStyles((prev) => (prev.includes(s) ? prev.filter((x) => x !== s) : [...prev, s]));
  }

  const canSave = !!original && !!display && !!type && !!color && !!pattern && styles.length > 0 && !saving;

  async function save() {
    if (!canSave || !original || !display || !type || !color || !pattern) return;
    setSaving(true);
    setSaveError(null);
    const g: Garment = {
      id: editing?.id ?? newId(),
      name: name.trim() || `${color} ${type}`,
      type,
      category: TYPE_TO_CATEGORY[type],
      color,
      pattern,
      styles: STYLES.filter((s) => styles.includes(s)),
      original,
      display,
      displayEdited,
      createdAt: editing?.createdAt ?? Date.now(),
      credit: editing?.credit,
    };
    try {
      await onSave(g);
    } catch {
      setSaveError("Could not save to this browser's storage. Check that storage is not full or blocked.");
    } finally {
      setSaving(false);
    }
  }

  const suggestion = tagStatus.kind === "done" ? tagStatus.suggestion : null;
  const badge = (field: string, value: string) =>
    suggestion && (suggestion as unknown as Record<string, string>)[field] === value ? (
      <span className="ai-badge" title="Suggested by CLIP">AI</span>
    ) : null;

  return (
    <dialog ref={dialogRef} className="dialog" onClose={onClose} aria-labelledby="garment-title">
      <form method="dialog" className="dialog-inner" onSubmit={(e) => e.preventDefault()}>
        <header className="dialog-head">
          <h2 id="garment-title">{editing ? "Edit garment" : "Add clothing"}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="garment-form">
          <div className="photo-col">
            <div className="photo-frame">
              {displayUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={displayUrl} alt="Garment preview" />
              ) : (
                <button type="button" className="photo-empty" onClick={() => fileRef.current?.click()}>
                  <span className="plus">+</span>
                  Choose a photo
                  <small>JPEG, PNG or WebP</small>
                </button>
              )}
            </div>
            <input
              ref={fileRef}
              type="file"
              accept={ACCEPT_ATTR}
              hidden
              onChange={(e) => {
                onFile(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            {fileError && <p className="error-text">{fileError}</p>}
            {original && (
              <div className="photo-actions">
                {!editing && (
                  <button type="button" className="btn btn-ghost" onClick={() => fileRef.current?.click()}>
                    Change photo
                  </button>
                )}
                <BackgroundRemover
                  key={photoVersion}
                  original={original}
                  displayEdited={displayEdited}
                  onUseEdited={(blob) => {
                    setDisplay(blob);
                    setDisplayEdited(true);
                  }}
                  onRestoreOriginal={async () => {
                    try {
                      setDisplay(await resizeImage(original, 1200, "image/jpeg", 0.88));
                    } catch {
                      setDisplay(original);
                    }
                    setDisplayEdited(false);
                  }}
                />
              </div>
            )}
            {displayEdited && originalUrl && (
              <p className="hint">
                Showing the edited photo. The <a href={originalUrl} target="_blank" rel="noreferrer">original photo</a> is kept.
              </p>
            )}
          </div>

          <div className="fields-col">
            <div className="suggest-box">
              <button
                type="button"
                className="btn btn-accent"
                onClick={runTagger}
                disabled={!original || tagStatus.kind === "loading"}
              >
                {tagStatus.kind === "loading" ? "Suggesting…" : "Suggest tags"}
              </button>
              <div className="suggest-status" aria-live="polite">
                {!original && <span className="hint">Add a photo first, or fill in the tags by hand.</span>}
                {original && tagStatus.kind === "idle" && (
                  <span className="hint">Runs CLIP in your browser. You can also fill the tags by hand.</span>
                )}
                {tagStatus.kind === "loading" && (
                  <span className="hint">
                    <span className="spinner" aria-hidden /> {tagStatus.text}
                  </span>
                )}
                {tagStatus.kind === "error" && <span className="error-text">{tagStatus.text}</span>}
                {suggestion && (
                  <span className="hint">
                    Suggestions filled in below (marked <span className="ai-badge">AI</span>). Check and edit them, then save.
                  </span>
                )}
              </div>
            </div>

            <label className="field">
              <span>
                Type {badge("type", type)}
                {type && <em className="muted"> · Category: {TYPE_TO_CATEGORY[type]}</em>}
              </span>
              <select value={type} onChange={(e) => setType(e.target.value as GarmentType)} required>
                <option value="" disabled>
                  Choose a type
                </option>
                {(["Top", "Bottom", "Shoes"] as const).map((cat) => (
                  <optgroup key={cat} label={cat}>
                    {TYPES.filter((t) => TYPE_TO_CATEGORY[t] === cat).map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </label>

            <div className="field">
              <span>Color {badge("color", color)}</span>
              <div className="swatches" role="radiogroup" aria-label="Color">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={color === c}
                    className={`swatch ${color === c ? "on" : ""}`}
                    onClick={() => setColor(c)}
                    title={c}
                  >
                    <i style={{ background: COLOR_SWATCH[c] }} />
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <label className="field">
              <span>Pattern {badge("pattern", pattern)}</span>
              <select value={pattern} onChange={(e) => setPattern(e.target.value as Pattern)}>
                <option value="" disabled>
                  Choose a pattern
                </option>
                {PATTERNS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </label>

            <div className="field">
              <span>Style tags (one or more) {suggestion && styles.includes(suggestion.style) && badge("style", suggestion.style)}</span>
              <div className="chips">
                {STYLES.map((s) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={styles.includes(s)}
                    className={`chip ${styles.includes(s) ? "on" : ""}`}
                    onClick={() => toggleStyle(s)}
                  >
                    {styles.includes(s) ? "✓ " : "+ "}
                    {s}
                    {suggestion?.style === s && <span className="ai-dot" title="Suggested by CLIP" />}
                  </button>
                ))}
              </div>
            </div>

            <label className="field">
              <span>Name (optional)</span>
              <input
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={color && type ? `${color} ${type}` : "e.g. Favorite jeans"}
                maxLength={40}
              />
            </label>

            {suggestion && (
              <details className="scores">
                <summary>Model scores</summary>
                <p className="hint">Each field is ranked only against its own label list ({suggestion.dtype} CLIP).</p>
                <div className="score-grid">
                  {(["type", "color", "pattern", "style"] as const).map((f) => (
                    <div key={f}>
                      <strong>{f[0].toUpperCase() + f.slice(1)}</strong>
                      <ol>
                        {suggestion.ranked[f].slice(0, 3).map((r) => (
                          <li key={r.label}>
                            {r.label} <span className="muted">{pct(r.score)}</span>
                          </li>
                        ))}
                      </ol>
                    </div>
                  ))}
                </div>
              </details>
            )}
          </div>
        </div>

        <footer className="dialog-foot">
          {saveError && <p className="error-text">{saveError}</p>}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={!canSave}>
            {saving ? "Saving…" : editing ? "Save changes" : "Save to wardrobe"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
