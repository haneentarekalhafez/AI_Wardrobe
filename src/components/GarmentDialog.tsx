"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  CATEGORIES,
  CATEGORY_LABEL,
  COLORS,
  COLOR_SWATCH,
  FORMALITIES,
  PATTERNS,
  STYLES,
  TYPE_TO_CATEGORY,
  WEATHERS,
  typeLabel,
  currentType,
  typesFor,
  type Category,
  type Formality,
  type GarmentType,
  type Pattern,
  type SavedType,
  type Style,
} from "@/lib/labels";
import { finishAfterSave, makeCutout, unfinishedCutout } from "@/lib/cutout";
import { ALL_FIELDS, EMPTY_FORM, applySuggestion, changeCategory, clearUntouched, withTypeDefaults, type Field, type FormValues } from "@/lib/formLogic";
import { ACCEPT_ATTR, checkImageFile, resizeImage } from "@/lib/images";
import { newId, type Garment, type WardrobeStore } from "@/lib/store";
import { suggestTags, type LoadProgress, type TagSuggestion } from "@/lib/tagger";
import { typeChoices } from "@/lib/typeRanking";
import { useObjectUrl } from "@/lib/useObjectUrl";

interface Props {
  editing: Garment | null;
  store: WardrobeStore;
  onClose: () => void;
  onSave: (g: Garment) => Promise<void>;
  /** Called when a cutout that was still running at save time has been stored. */
  onLateCutout: () => void;
}

interface FormState {
  values: FormValues;
  /** Fields the user set. Suggestions never change these. */
  touched: ReadonlySet<Field>;
  suggestion: TagSuggestion | null;
}

type Job = "idle" | "working" | "failed";

export function GarmentDialog({ editing, store, onClose, onSave, onLateCutout }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  // Mounted fresh (keyed by garment) every time it opens.
  const [original, setOriginal] = useState<Blob | null>(editing?.original ?? null);
  // Photo chosen in this form. Until then the saved one is kept exactly as it is.
  const [replaced, setReplaced] = useState(false);
  const [originalFailed, setOriginalFailed] = useState(false);
  const [cutout, setCutout] = useState<Blob | null>(editing?.cutout ?? null);
  const [keepOriginal, setKeepOriginal] = useState(editing ? !editing.displayEdited : false);
  const [choseBackground, setChoseBackground] = useState(false);
  // Set when the garment was saved while its cutout was still running.
  const [resumeJob] = useState(() => (editing && !editing.cutout ? unfinishedCutout(editing.photoId) : undefined));
  const [cutoutJob, setCutoutJob] = useState<Job>(resumeJob ? "working" : "idle");
  const [tagJob, setTagJob] = useState<Job>("idle");
  const [tagProgress, setTagProgress] = useState<number | null>(null);
  const [name, setName] = useState(editing?.name ?? "");
  const [form, setForm] = useState<FormState>(() => ({
    values: editing
      ? {
          category: editing.category,
          type: currentType(editing.type),
          color: editing.color,
          pattern: editing.pattern,
          styles: editing.styles,
          formality: editing.formality ?? "",
          weather: editing.weather ?? [],
        }
      : EMPTY_FORM,
    // Saved tags are confirmed choices.
    touched: new Set(editing ? ALL_FIELDS : []),
    suggestion: null,
  }));
  const [fileError, setFileError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Identifies the current photo. Results that belong to an earlier one are ignored.
  const photoId = useRef<string | undefined>(editing?.photoId);
  const runningCutout = useRef<Promise<Blob> | null>(null);

  const originalUrl = useObjectUrl(original);
  const cutoutUrl = useObjectUrl(cutout);
  // An account's cutout may still be on its way. The item has one all the same.
  const hasCutout = !!cutout || (!replaced && !!editing?.paths?.cutout);
  const showCutout = !keepOriginal && hasCutout;
  const savedUrl = useObjectUrl(editing && !replaced && !editing.displayEdited ? editing.display : null);
  const previewUrl = showCutout ? cutoutUrl : (originalUrl ?? savedUrl);

  const followCutout = useCallback((job: Promise<Blob>, id: string | undefined) => {
    runningCutout.current = job;
    job.then(
      (blob) => {
        if (photoId.current !== id) return;
        runningCutout.current = null;
        // Only stores the result: whether it is shown depends on the user's toggle.
        setCutout(blob);
        setCutoutJob("idle");
      },
      () => {
        if (photoId.current !== id) return;
        runningCutout.current = null;
        setCutoutJob("failed");
      },
    );
  }, []);

  useEffect(() => {
    const d = dialogRef.current;
    if (d && !d.open) {
      d.showModal();
      d.focus();
    }
    if (resumeJob) followCutout(resumeJob, photoId.current);
  }, [followCutout, resumeJob]);

  useEffect(() => {
    // An account's original photo is fetched only when its form opens.
    if (!editing || editing.original) return;
    const id = photoId.current;
    store.loadOriginal(editing).then(
      (blob) => photoId.current === id && setOriginal((current) => current ?? blob),
      () => setOriginalFailed(true),
    );
  }, [editing, store]);
  const preparing = cutoutJob === "working";

  function startCutout(photo: Blob) {
    setCutoutJob("working");
    followCutout(makeCutout(photo), photoId.current);
  }

  async function startTags(photo: Blob) {
    const id = photoId.current;
    setTagJob("working");
    setTagProgress(null);
    const onProgress = (p: LoadProgress) => {
      if (photoId.current !== id) return;
      if (p.status === "progress" && p.file?.endsWith(".onnx") && typeof p.progress === "number") {
        setTagProgress(Math.floor(p.progress));
      } else if (p.status === "analyzing") setTagProgress(null);
    };
    try {
      const s = await suggestTags(photo, onProgress);
      if (photoId.current !== id) return;
      setForm((f) => ({ ...f, suggestion: s, values: applySuggestion(f.values, f.touched, s) }));
      setTagJob("idle");
    } catch {
      if (photoId.current === id) setTagJob("failed");
    }
  }

  function onFile(file: File | undefined) {
    if (!file) return;
    const err = checkImageFile(file);
    setFileError(err);
    if (err) return;
    photoId.current = newId();
    setOriginal(file);
    setReplaced(true);
    setCutout(null);
    setForm((f) => ({ ...f, suggestion: null, values: clearUntouched(f.values, f.touched) }));
    if (editing && !choseBackground) setKeepOriginal(false);
    // Independent jobs: either can fail or finish late without affecting the other.
    startCutout(file);
    void startTags(file);
  }

  const edit = (field: Field, change: (f: FormState) => FormValues) =>
    setForm((f) => ({ ...f, values: change(f), touched: new Set([...f.touched, field]) }));

  const { values, touched, suggestion } = form;
  const { category, type, color, pattern, styles, formality, weather } = values;
  const missing = [
    !original && !editing && "a photo",
    !category && "a category",
    !type && "a type",
    !color && "a color",
    !pattern && "a pattern",
    !styles.length && "a style",
  ].filter(Boolean) as string[];

  async function save() {
    if (missing.length || saving || !category || !type || !color || !pattern) return;
    setSaving(true);
    setSaveError(null);
    const id = photoId.current;
    try {
      const samePhoto = editing && !replaced;
      let display: Blob | undefined;
      if (showCutout) display = cutout ?? undefined;
      else if (samePhoto && !editing.displayEdited) display = editing.display;
      else if (!samePhoto || !editing.paths?.display) {
        const photo = original ?? (await store.loadOriginal(editing!));
        display = await resizeImage(photo, 1200, "image/jpeg", 0.88).catch(() => photo);
      }
      const garment: Garment = {
        id: editing?.id ?? newId(),
        name: name.trim() || `${color} ${type}`,
        type,
        category,
        color,
        pattern,
        styles: STYLES.filter((s) => styles.includes(s)),
        formality: formality || undefined,
        weather: weather.length ? WEATHERS.filter((w) => weather.includes(w)) : undefined,
        original: original ?? undefined,
        display,
        displayEdited: showCutout,
        cutout: cutout ?? undefined,
        keepOriginal: choseBackground || !samePhoto ? keepOriginal : editing.keepOriginal,
        photoId: id,
        createdAt: editing?.createdAt ?? Date.now(),
        paths: samePhoto ? editing.paths : undefined,
      };
      const job = runningCutout.current;
      await onSave(garment);
      // Saved before the cutout was ready: add it afterwards, touching nothing else.
      if (job && id) finishAfterSave(store, garment.id, id, job, onLateCutout);
    } catch {
      setSaveError("This couldn't be saved. Check your connection and try again.");
      setSaving(false);
    }
  }

  const suggested = (field: Field) =>
    suggestion && !touched.has(field) && values[field].length ? <span className="suggested">Suggested</span> : null;
  // The model was unsure of the type, so it asks instead of guessing.
  const confirmTypes = suggestion && !type && !touched.has("type") ? typeChoices(suggestion.ranked.type, category) : [];
  const chooseType = (next: SavedType) =>
    edit("type", (f) =>
      withTypeDefaults({ ...f.values, type: next, category: f.values.category || TYPE_TO_CATEGORY[next as GarmentType] }, f.touched, f.suggestion),
    );

  return (
    <dialog ref={dialogRef} tabIndex={-1} className="dialog" onClose={onClose} aria-labelledby="garment-title">
      <form className="dialog-inner" onSubmit={(e) => e.preventDefault()}>
        <header className="dialog-head">
          <h2 id="garment-title">{editing ? "Edit item" : "Add an item"}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        <div className="garment-form">
          <div className="photo-col">
            <div className={`photo-frame ${showCutout ? "cutout" : ""}`}>
              {previewUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={previewUrl} alt={showCutout ? "Item without background" : "Item photo"} />
              ) : editing && !replaced ? (
                <p className="photo-empty">{originalFailed ? "The photo couldn't be loaded." : "Loading photo…"}</p>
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

            <div aria-live="polite" className="job-status">
              {preparing && (
                <p className="hint">
                  <span className="spinner" aria-hidden /> Preparing photo…
                </p>
              )}
              {cutoutJob === "failed" && (
                <p className="hint">The background couldn&apos;t be removed. Your original photo will be used.</p>
              )}
              {tagJob === "working" && (
                <p className="hint">
                  <span className="spinner" aria-hidden /> Finding tags…{tagProgress !== null && ` ${tagProgress}%`}
                </p>
              )}
              {tagJob === "working" && tagProgress !== null && (
                <p className="hint">The first photo takes longer. You can fill in the form and save now.</p>
              )}
              {tagJob === "failed" && (
                <p className="hint">
                  Tags couldn&apos;t be suggested. Choose them yourself or{" "}
                  <button type="button" className="link-btn" onClick={() => original && startTags(original)}>
                    try again
                  </button>
                  .
                </p>
              )}
            </div>

            {(hasCutout || preparing) && (
              <label className="switch">
                <input
                  type="checkbox"
                  checked={keepOriginal}
                  onChange={(e) => {
                    setKeepOriginal(e.target.checked);
                    setChoseBackground(true);
                  }}
                />
                <span>Keep original background</span>
              </label>
            )}
            {original && (
              <div className="photo-actions">
                {editing && !hasCutout && !preparing && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-small"
                    onClick={() => {
                      photoId.current ??= newId();
                      setKeepOriginal(false);
                      setChoseBackground(true);
                      startCutout(original);
                    }}
                  >
                    Remove background
                  </button>
                )}
                <button type="button" className="btn btn-ghost btn-small" onClick={() => fileRef.current?.click()}>
                  Replace photo
                </button>
              </div>
            )}
            {/* Required by the AGPL-3.0 license of the background removal used here. */}
            <p className="software-note">
              Background removal by IMG.LY (AGPL-3.0).{" "}
              <a href="/notices" target="_blank" rel="noreferrer">
                Software notices and source code
              </a>
            </p>
          </div>

          <div className="fields-col">
            <div className="field-row">
              <label className="field">
                <span>Category {suggested("category")}</span>
                <select
                  name="category"
                  value={category}
                  onChange={(e) => {
                    const next = e.target.value as Category;
                    edit("category", (f) => changeCategory(f.values, next));
                  }}
                >
                  <option value="" disabled>
                    Choose
                  </option>
                  {CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {CATEGORY_LABEL[c]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span>Type {suggested("type")}</span>
                <select
                  name="type"
                  value={type}
                  onChange={(e) => chooseType(e.target.value as SavedType)}
                >
                  <option value="" disabled>
                    Choose
                  </option>
                  {category
                    ? typesFor(category, type).map((t) => (
                        <option key={t} value={t}>
                          {typeLabel(t)}
                        </option>
                      ))
                    : CATEGORIES.map((c) => (
                        <optgroup key={c} label={CATEGORY_LABEL[c]}>
                          {typesFor(c).map((t) => (
                            <option key={t} value={t}>
                              {typeLabel(t)}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                </select>
              </label>
            </div>

            {confirmTypes.length > 0 && (
              <div className="type-confirm" role="group" aria-label="Confirm the type">
                <p>
                  <strong>Not sure what this is.</strong> Is it one of these? Or choose the type above.
                </p>
                <div className="type-confirm-choices">
                  {confirmTypes.map((t) => (
                    <button key={t} type="button" className="chip" onClick={() => chooseType(t)}>
                      {typeLabel(t)}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="field">
              <span>Color {suggested("color")}</span>
              <div className="swatches" role="radiogroup" aria-label="Color">
                {COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    role="radio"
                    aria-checked={color === c}
                    className={`swatch ${color === c ? "on" : ""}`}
                    onClick={() => edit("color", (f) => ({ ...f.values, color: c }))}
                  >
                    <i style={{ background: COLOR_SWATCH[c] }} />
                    {c}
                  </button>
                ))}
              </div>
            </div>

            <label className="field">
              <span>
                Pattern {suggested("pattern")}
                {suggestion && !pattern && !touched.has("pattern") && <small className="muted">Not sure, please choose</small>}
              </span>
              <select
                name="pattern"
                value={pattern}
                onChange={(e) => {
                  const next = e.target.value as Pattern;
                  edit("pattern", (f) => ({ ...f.values, pattern: next }));
                }}
              >
                <option value="" disabled>
                  Choose
                </option>
                {PATTERNS.map((p) => (
                  <option key={p} value={p}>
                    {p === "Patterned" ? "Patterned (dots, animal print, other motif)" : p}
                  </option>
                ))}
              </select>
            </label>

            <div className="field">
              <span>Styles, one or more {suggested("styles")}</span>
              <div className="chips">
                {STYLES.map((s: Style) => (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={styles.includes(s)}
                    className={`chip ${styles.includes(s) ? "on" : ""}`}
                    onClick={() =>
                      edit("styles", (f) => ({
                        ...f.values,
                        styles: f.values.styles.includes(s) ? f.values.styles.filter((x) => x !== s) : [...f.values.styles, s],
                      }))
                    }
                  >
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="field-row">
              <label className="field">
                <span>Formality {formality && suggested("formality")}</span>
                <select
                  name="formality"
                  value={formality}
                  onChange={(e) => {
                    const next = e.target.value as Formality | "";
                    edit("formality", (f) => ({ ...f.values, formality: next }));
                  }}
                >
                  <option value="">Unspecified</option>
                  {FORMALITIES.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              </label>
              <div className="field">
                <span>Weather {weather.length ? suggested("weather") : <small className="muted">Unspecified</small>}</span>
                <div className="chips">
                  {WEATHERS.map((w) => (
                    <button
                      key={w}
                      type="button"
                      aria-pressed={weather.includes(w)}
                      className={`chip ${weather.includes(w) ? "on" : ""}`}
                      onClick={() =>
                        edit("weather", (f) => ({
                          ...f.values,
                          weather: f.values.weather.includes(w) ? f.values.weather.filter((x) => x !== w) : [...f.values.weather, w],
                        }))
                      }
                    >
                      {w}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <label className="field">
              <span>Name (optional)</span>
              <input
                name="name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={color && type ? `${color} ${type}` : "For example, favorite jeans"}
                maxLength={40}
              />
            </label>
          </div>
        </div>

        <footer className="dialog-foot">
          {saveError && (
            <p className="error-text" role="alert">
              {saveError}
            </p>
          )}
          {original && missing.length > 0 && !saveError && tagJob !== "working" && <p className="hint foot-note">Still needed: {missing.join(", ")}</p>}
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" onClick={save} disabled={missing.length > 0 || saving}>
            {saving ? "Saving…" : editing ? "Save changes" : "Save to My Wardrobe"}
          </button>
        </footer>
      </form>
    </dialog>
  );
}
