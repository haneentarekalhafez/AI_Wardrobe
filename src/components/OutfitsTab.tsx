"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { CATEGORY_LABEL, OCCASIONS, SLOT_LABEL, STYLES, WEATHERS, slotOf, typeGroup, typePlural, type Slot } from "@/lib/labels";
import { newId, type Garment, type OutfitState, type SavedLook, type WardrobeStore } from "@/lib/store";
import {
  accessorize,
  bestSwaps,
  summarize,
  uniformCostSearch,
  type OutfitType,
  type Preferences,
  type SearchGarment,
  type SearchOptions,
  type SearchResult,
} from "@/lib/ucs";
import { SwipeRow, type RowFilter } from "./SwipeRow";

interface Props {
  garments: Garment[];
  store: WardrobeStore;
  /** What was saved last time. Read once, when the screen is first shown. */
  initial: OutfitState | null;
  savedLooks: SavedLook[];
  onSaveLook: (look: SavedLook) => Promise<void>;
  ref?: Ref<OutfitsHandle>;
  onAdd: () => void;
  onStyleMe: (outfit: Garment[]) => void;
}

const OPTIONAL = [
  { slot: "Outerwear", label: "Outerwear" },
  { slot: "Bag", label: "Bag" },
  { slot: "Extra", label: "Accessory" },
] as const;
const PREFERENCES = [
  { key: "occasion", label: "Occasion", values: OCCASIONS },
  { key: "style", label: "Preferred style", values: STYLES },
  { key: "weather", label: "Weather", values: WEATHERS },
] as const;
const OUTFIT_TYPES = [
  ["separates", "Top + bottom"],
  ["one-piece", "One-piece"],
] as const;

const toSearch = (garments: Garment[]): SearchGarment[] =>
  garments.map(({ id, name, category, color, styles, formality, weather }) => ({ id, name, category, color, styles, formality, weather }));

interface Run {
  options: SearchOptions;
  result: SearchResult;
  /** How many times Regenerate was pressed for these looks. */
  round: number;
  /** Each look's fitting bags and accessories, the chosen one first. */
  extras: Record<ExtraSlot, string[][]>;
  /** What the result was based on, to tell when it is out of date. */
  signature: string;
}

type PerSlot<T> = Partial<Record<Slot, T>>;
type ExtraSlot = "Bag" | "Extra";
const EXTRAS: ExtraSlot[] = ["Bag", "Extra"];

/** The search, then a bag and an accessory chosen for each look it found. */
function search(garments: Garment[], options: SearchOptions, round: number): Omit<Run, "signature"> {
  const result = uniformCostSearch(toSearch(garments), options);
  const looks = result.ok ? result.looks : [];
  const extras = Object.fromEntries(
    EXTRAS.map((slot) => [slot, accessorize(looks, toSearch(garments.filter((g) => slotOf(g) === slot)), options, round)]),
  ) as Run["extras"];
  return { options, result, round, extras };
}

export interface OutfitsHandle {
  /** Shows a saved outfit on the canvas. */
  open: (look: SavedLook) => void;
}

const newLook = (outfitType: OutfitType, pieces: SavedLook["pieces"]): SavedLook => ({ id: newId(), outfitType, pieces, createdAt: Date.now() });

const signatureOf = ({ occasion, style, weather }: Preferences, garments: Garment[]) =>
  JSON.stringify([occasion, style, weather, toSearch(garments)]);

/** Alternatives for each piece of a look, with the chosen piece between its two closest ones. */
function bestFor(outfit: SearchGarment[], garments: Garment[], options: SearchOptions) {
  const all = toSearch(garments);
  const best: PerSlot<string[]> = {};
  outfit.forEach((g, at) => {
    const [first, second, ...rest] = bestSwaps(outfit, at, all, options).map((x) => x.id);
    best[g.category as Slot] = [second, g.id, first, ...rest].filter((id) => id !== undefined);
  });
  return best;
}

/** The bag and accessory rows of a look list only the pieces that fit it. */
const extrasBest = (run: Run, i: number): PerSlot<string[]> => Object.fromEntries(EXTRAS.map((s) => [s, run.extras[s][i] ?? []]));

/** Runs the suggestion again that was being browsed when the outfit was saved. */
function restoreRun(initial: OutfitState | null, garments: Garment[]) {
  if (!initial?.suggestion) return null;
  const { options, index, round = 0 } = initial.suggestion;
  const run: Run = { ...search(garments, options, round), signature: signatureOf(options, garments) };
  if (!run.result.ok || !run.result.looks[index]) return null;
  return { run, index, best: { ...bestFor(run.result.looks[index].outfit, garments, options), ...extrasBest(run, index) } };
}

export function OutfitsTab({ garments, store, initial, savedLooks, onSaveLook, ref, onAdd, onStyleMe }: Props) {
  const [restored] = useState(() => restoreRun(initial, garments));
  const [prefs, setPrefs] = useState<Preferences>(initial?.prefs ?? { occasion: null, style: null, weather: null });
  const [outfitType, setOutfitType] = useState<OutfitType>(initial?.outfitType ?? "separates");
  const [shown, setShown] = useState<PerSlot<boolean>>(initial?.shown ?? {});
  const [picked, setPicked] = useState<PerSlot<string>>(initial?.picked ?? {});
  const [filters, setFilters] = useState<PerSlot<string>>({});
  const [best, setBest] = useState<PerSlot<string[]>>(restored?.best ?? {});
  const [run, setRun] = useState<Run | null>(restored?.run ?? null);
  const [lookIndex, setLookIndex] = useState(restored?.index ?? 0);
  const [saveError, setSaveError] = useState<string | null>(null);

  // Keeps the outfit and preferences, so they can be continued later or on another device.
  const progress = JSON.stringify({
    prefs,
    outfitType,
    shown,
    picked,
    suggestion: run?.result.ok ? { options: run.options, index: lookIndex, round: run.round } : null,
  } satisfies OutfitState);
  const stored = useRef(progress);
  useEffect(() => {
    if (progress === stored.current) return;
    const save = () => {
      if (progress === stored.current) return;
      stored.current = progress;
      store.saveOutfit(JSON.parse(progress) as OutfitState).catch(() => {
        // Not stored after all: the next change or tab switch tries again.
        if (stored.current === progress) stored.current = "";
      });
    };
    const onHide = () => document.hidden && save();
    const timer = setTimeout(save, 600);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [progress, store]);

  const inSlot = (slot: Slot) => garments.filter((g) => slotOf(g) === slot);
  const pieceIn = (slot: Slot) => {
    const items = inSlot(slot);
    return items.find((g) => g.id === picked[slot]) ?? items[0];
  };
  const rows: Slot[] = [...(outfitType === "one-piece" ? (["One-piece"] as const) : (["Top", "Bottom"] as const)), "Shoes"];
  const side = (["Extra", "Bag"] as const).filter((s) => shown[s]);
  const coat = shown.Outerwear ? (["Outerwear"] as const) : [];
  const worn: Slot[] = [...rows, ...coat, ...side].filter((s) => pieceIn(s));
  const pieces = worn.map(pieceIn).filter((g): g is Garment => !!g);

  const signature = signatureOf(prefs, garments);
  const looks = run?.result.ok ? run.result.looks : [];
  const look = looks[lookIndex];
  const coreIds = [...rows, ...coat].map((s) => pieceIn(s)?.id);
  const customized = !!look && (coreIds.length !== look.outfit.length || look.outfit.some((g) => !coreIds.includes(g.id)));

  function showLook(next: Run, i: number) {
    const { result, options } = next;
    if (!result.ok) return;
    const { outfit } = result.looks[i];
    const nextPicked: PerSlot<string> = {};
    const nextFilters: PerSlot<string> = {};
    const nextShown: PerSlot<boolean> = { Outerwear: options.outerwear };
    for (const g of outfit) {
      nextPicked[g.category as Slot] = g.id;
      nextFilters[g.category as Slot] = "best";
    }
    // Each look brings its own bag and accessory, or none when nothing in the wardrobe fits it.
    for (const slot of EXTRAS) {
      const [chosen] = next.extras[slot][i] ?? [];
      nextShown[slot] = !!chosen;
      if (chosen) {
        nextPicked[slot] = chosen;
        nextFilters[slot] = "best";
      }
    }
    setPicked((p) => ({ ...p, ...nextPicked }));
    setBest({ ...bestFor(outfit, garments, options), ...extrasBest(next, i) });
    setFilters((f) => ({ ...f, ...nextFilters }));
    setOutfitType(options.outfitType);
    setShown((s) => ({ ...s, ...nextShown }));
    setLookIndex(i);
  }

  // Unchanged preferences and wardrobe: the same looks, with the next bags and accessories.
  const regenerate =
    !!run?.result.ok && run.signature === signature && run.options.outfitType === outfitType && run.options.outerwear === !!shown.Outerwear;

  function suggest() {
    const options: SearchOptions = { ...prefs, outfitType, outerwear: !!shown.Outerwear };
    const next: Run = { ...search(garments, options, regenerate ? run!.round + 1 : 0), signature };
    setRun(next);
    showLook(next, 0);
  }

  async function saveLook() {
    // Exactly what is on screen, including swaps and the optional pieces that are shown.
    const chosen = Object.fromEntries(worn.map((s) => [s, pieceIn(s)!.id])) as SavedLook["pieces"];
    setSaveError(null);
    try {
      await onSaveLook(newLook(outfitType, chosen));
    } catch {
      setSaveError("This outfit couldn't be saved. Check your connection and try again.");
    }
  }

  useImperativeHandle(ref, () => ({
    open({ outfitType: type, pieces: chosen }: SavedLook) {
      setOutfitType(type);
      setPicked((p) => ({ ...p, ...chosen }));
      setShown({ Outerwear: !!chosen.Outerwear, Bag: !!chosen.Bag, Extra: !!chosen.Extra });
      setFilters({});
      setBest({});
      setRun(null);
    },
  }));

  const sameOutfit = (l: SavedLook) =>
    l.outfitType === outfitType && worn.length === Object.keys(l.pieces).length && worn.every((s) => l.pieces[s] === pieceIn(s)?.id);
  const isSaved = savedLooks.some(sameOutfit);

  function itemsFor(slot: Slot, filter: string): Garment[] {
    const items = inSlot(slot);
    if (filter === "best") return (best[slot] ?? []).map((id) => items.find((g) => g.id === id)).filter((g): g is Garment => !!g);
    return filter === "all" ? items : items.filter((g) => typeGroup(g.type) === filter);
  }

  function changeFilter(slot: Slot, value: string) {
    if (value === "none") {
      setShown((s) => ({ ...s, [slot]: false }));
      return;
    }
    setFilters((f) => ({ ...f, [slot]: value }));
    const list = itemsFor(slot, value);
    // Narrowing a row moves only that row, to its first matching piece.
    if (list.length && !list.some((g) => g.id === pieceIn(slot)?.id)) setPicked((p) => ({ ...p, [slot]: list[0].id }));
  }

  function row(slot: Slot, compact = false) {
    const items = inSlot(slot);
    const current = pieceIn(slot);
    const types = [...new Set(items.map((g) => typeGroup(g.type)))];
    const options: RowFilter[] = [
      ...(best[slot]?.length ? [{ value: "best", label: "Best matches" }] : []),
      { value: "all", label: SLOT_LABEL[slot].all },
      ...types.map((t) => ({ value: t, label: typePlural(t) })),
      ...(OPTIONAL.some((o) => o.slot === slot) ? [{ value: "none", label: "None" }] : []),
    ];
    let filter = filters[slot] ?? "all";
    let list = itemsFor(slot, filter);
    if (current && !list.some((g) => g.id === current.id)) {
      // The row's filter no longer fits, for example after a garment was deleted.
      filter = "all";
      list = items;
    }
    return (
      <SwipeRow
        key={slot}
        slot={slot}
        compact={compact}
        items={list}
        selectedId={current?.id}
        onSelect={(id) => setPicked((p) => ({ ...p, [slot]: id }))}
        filters={options}
        filter={filter}
        onFilter={(v) => changeFilter(slot, v)}
        onAdd={onAdd}
      />
    );
  }

  return (
    <div className="outfits">
      <section className="prefs" aria-label="Suggest looks">
        <h2>Outfits</h2>
        <div className="pref-grid">
          {PREFERENCES.map(({ key, label, values }) => (
            <label key={key} className="field">
              <span>{label}</span>
              <select name={key} value={prefs[key] ?? ""} onChange={(e) => setPrefs((p) => ({ ...p, [key]: e.target.value || null }))}>
                <option value="">No preference</option>
                {values.map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
          ))}
          <button type="button" className="btn btn-accent" onClick={suggest}>
            {regenerate ? "Regenerate" : "Suggest looks"}
          </button>
        </div>
        {run && run.signature !== signature && <p className="hint">Something changed. Press Suggest looks to update.</p>}
        {run && !run.result.ok && (
          <div className="missing" role="alert">
            <p>
              <strong>Nothing under {run.result.missing.map((m) => CATEGORY_LABEL[m]).join(" or ")} yet.</strong> Add one to complete this
              outfit.
            </p>
            <button type="button" className="btn btn-primary btn-small" onClick={onAdd}>
              Add item
            </button>
          </div>
        )}
      </section>

      <section className="canvas" aria-label="Your outfit">
        <div className="canvas-head">
          {look && run ? (
            <div className="look-nav" role="group" aria-label="Suggested looks">
              <button
                type="button"
                aria-label="Previous look"
                disabled={lookIndex === 0}
                onClick={() => showLook(run, lookIndex - 1)}
              >
                ‹
              </button>
              <strong aria-live="polite">
                Look {lookIndex + 1} of {looks.length}
              </strong>
              <button
                type="button"
                aria-label="Next look"
                disabled={lookIndex === looks.length - 1}
                onClick={() => showLook(run, lookIndex + 1)}
              >
                ›
              </button>
            </div>
          ) : (
            <strong className="look-title">Your look</strong>
          )}
          <div className="segmented" role="radiogroup" aria-label="Outfit type">
            {OUTFIT_TYPES.map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={outfitType === value}
                className={outfitType === value ? "on" : ""}
                onClick={() => setOutfitType(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* The outfit stands on the center line. A layer goes left, behind the top, and extras go right. */}
        <div className={`canvas-body ${coat.length ? "with-coat" : ""} ${side.length ? "with-side" : ""}`}>
          <div className="rows">{rows.map((s) => row(s))}</div>
          {coat.map((s) => row(s, true))}
          {side.length > 0 && <div className="side">{side.map((s) => row(s, true))}</div>}
        </div>

        <div className="canvas-foot">
          {OPTIONAL.map(({ slot, label }) => (
            <button
              key={slot}
              type="button"
              className={`chip ${shown[slot] ? "on" : ""}`}
              aria-pressed={!!shown[slot]}
              aria-label={shown[slot] ? `Remove ${label.toLowerCase()}` : undefined}
              onClick={() => setShown((x) => ({ ...x, [slot]: !x[slot] }))}
            >
              {shown[slot] ? `${label} ×` : `+ ${label}`}
            </button>
          ))}
        </div>
        {pieces.length > 0 && (
          <div className="canvas-save">
            <button type="button" className="btn btn-primary" onClick={saveLook} disabled={isSaved}>
              {isSaved ? "Outfit saved" : "Save outfit"}
            </button>
            {saveError && (
              <p className="error-text" role="alert">
                {saveError}
              </p>
            )}
          </div>
        )}
      </section>

      <section className="look-info" aria-label="About this look">
        {look && run && (
          <p className="look-why">
            {customized ? (
              <>
                <span className="badge">Customized</span> You changed look {lookIndex + 1}.{" "}
                <button type="button" className="link-btn" onClick={() => showLook(run, lookIndex)}>
                  Bring it back
                </button>
              </>
            ) : (
              summarize(look, run.options)
            )}
          </p>
        )}
        {pieces.length > 0 && (
          <button type="button" className={`btn wide style-me ${look ? "btn-accent" : "btn-primary"}`} onClick={() => onStyleMe(pieces)}>
            Style Me
          </button>
        )}
      </section>
    </div>
  );
}
