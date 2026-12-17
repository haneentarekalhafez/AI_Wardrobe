"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { CATEGORIES, CATEGORY_LABEL, OCCASIONS, SLOT_LABEL, STYLES, WEATHERS, slotOf, typeGroup, typePlural, type Category, type Slot } from "@/lib/labels";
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
import { GarmentThumb } from "./GarmentThumb";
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

const EXTRA_LABEL = { Bag: { one: "bag", plural: "bags" }, Extra: { one: "accessory", plural: "accessories" } } as const;
const PREFERENCES = [
  { key: "occasion", label: "Occasion", values: OCCASIONS },
  { key: "style", label: "Preferred style", values: STYLES },
  { key: "weather", label: "Weather", values: WEATHERS },
] as const;
const OUTFIT_TYPES = [
  ["separates", "Top + bottom"],
  ["one-piece", "One-piece"],
] as const;
const BUILD_MODES = [
  ["full", "Full outfit"],
  ["around", "Build around an item"],
] as const;
type Build = NonNullable<OutfitState["build"]>;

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
/** "none": the slot is off. "auto": on, with a piece that fits each look. Otherwise the id of the piece the user swiped to. */
type ExtraMode = "auto" | "none" | (string & {});
const isPinned = (mode: ExtraMode) => mode !== "auto" && mode !== "none";

/**
 * Off until the user adds the slot. Earlier saves only recorded a shown bag or accessory as
 * "shown" and "picked", which the app also set by itself, so such a piece comes back as Auto
 * rather than as the user's own choice.
 */
function initialModes(initial: OutfitState | null): Record<ExtraSlot, ExtraMode> {
  const mode = (slot: ExtraSlot): ExtraMode => initial?.extras?.[slot] ?? (initial?.shown?.[slot] ? "auto" : "none");
  return { Bag: mode("Bag"), Extra: mode("Extra") };
}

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

const signatureOf = ({ occasion, style, weather }: Preferences, garments: Garment[], fixed?: string) =>
  JSON.stringify([occasion, style, weather, fixed ?? null, toSearch(garments)]);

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

/** Runs the suggestion again that was being browsed when the outfit was saved. */
function restoreRun(initial: OutfitState | null, garments: Garment[]) {
  if (!initial?.suggestion) return null;
  const { options, index, round = 0 } = initial.suggestion;
  const run: Run = { ...search(garments, options, round), signature: signatureOf(options, garments, options.fixed) };
  if (!run.result.ok || !run.result.looks[index]) return null;
  return { run, index, best: bestFor(run.result.looks[index].outfit, garments, options) };
}

export function OutfitsTab({ garments, store, initial, savedLooks, onSaveLook, ref, onAdd, onStyleMe }: Props) {
  const [restored] = useState(() => restoreRun(initial, garments));
  const [prefs, setPrefs] = useState<Preferences>(initial?.prefs ?? { occasion: null, style: null, weather: null });
  const [outfitType, setOutfitType] = useState<OutfitType>(initial?.outfitType ?? "separates");
  const [shown, setShown] = useState<PerSlot<boolean>>(initial?.shown ?? {});
  const [picked, setPicked] = useState<PerSlot<string>>(initial?.picked ?? {});
  const [extraMode, setExtraMode] = useState<Record<ExtraSlot, ExtraMode>>(() => initialModes(initial));
  const [filters, setFilters] = useState<PerSlot<string>>({});
  const [best, setBest] = useState<PerSlot<string[]>>(restored?.best ?? {});
  const [run, setRun] = useState<Run | null>(restored?.run ?? null);
  const [lookIndex, setLookIndex] = useState(restored?.index ?? 0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [build, setBuild] = useState<Build>(initial?.build ?? { mode: "full", anchor: null });
  // Choosing the item to build around: shown until one is chosen, and again for Replace.
  const [choosing, setChoosing] = useState(false);
  const [pickFilter, setPickFilter] = useState<Category | null>(null);

  // Keeps the outfit and preferences, so they can be continued later or on another device.
  const progress = JSON.stringify({
    prefs,
    outfitType,
    shown,
    picked,
    extras: extraMode,
    suggestion: run?.result.ok ? { options: run.options, index: lookIndex, round: run.round } : null,
    build,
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

  // Build around an item: that piece is in every look until the user replaces or clears it.
  const around = build.mode === "around";
  const anchor = around ? garments.find((g) => g.id === build.anchor) : undefined;
  const anchorSlot = anchor && slotOf(anchor);
  const isExtra = (slot: Slot | undefined): slot is ExtraSlot => slot === "Bag" || slot === "Extra";
  // A fixed top or bottom needs separates, a fixed one-piece needs a one-piece, a fixed coat needs the coat.
  const typeFor = (slot: Slot | undefined): OutfitType | null =>
    slot === "One-piece" ? "one-piece" : slot === "Top" || slot === "Bottom" ? "separates" : null;
  const type = typeFor(anchorSlot) ?? outfitType;
  const coatOn = !!shown.Outerwear || anchorSlot === "Outerwear";
  const fixedId = anchor && !isExtra(anchorSlot) ? anchor.id : undefined;
  const modes: Record<ExtraSlot, ExtraMode> = isExtra(anchorSlot) ? { ...extraMode, [anchorSlot]: anchor!.id } : extraMode;

  const corePiece = (slot: Slot) => {
    if (slot === anchorSlot) return anchor;
    const items = inSlot(slot);
    return items.find((g) => g.id === picked[slot]) ?? items[0];
  };
  const rows: Slot[] = [...(type === "one-piece" ? (["One-piece"] as const) : (["Top", "Bottom"] as const)), "Shoes"];
  const coat = coatOn ? (["Outerwear"] as const) : [];
  const core = [...rows, ...coat].map(corePiece).filter((g): g is Garment => !!g);

  // A chosen bag or accessory stays in every look; one deleted from the wardrobe falls back to Auto.
  const pinnedIn = (slot: ExtraSlot) => (isPinned(modes[slot]) ? inSlot(slot).find((g) => g.id === modes[slot]) : undefined);
  const pinned = EXTRAS.flatMap((slot) => pinnedIn(slot) ?? []);
  const modeOf = (slot: ExtraSlot): ExtraMode => (isPinned(modes[slot]) && !pinnedIn(slot) ? "auto" : modes[slot]);

  const signature = signatureOf(prefs, garments, fixedId);
  const looks = run?.result.ok ? run.result.looks : [];
  const look = looks[lookIndex];
  const coreIds = core.map((g) => g.id);
  const customized = !!look && (coreIds.length !== look.outfit.length || look.outfit.some((g) => !coreIds.includes(g.id)));

  /** The pieces that fit what is on the canvas, best first: the suggested look's own list, or one worked out for this outfit. */
  function fitting(slot: ExtraSlot): string[] {
    if (look && run && !customized && run.signature === signature) return run.extras[slot][lookIndex] ?? [];
    if (!core.length) return [];
    const options = { ...prefs, accessories: toSearch(pinned) };
    return accessorize([{ outfit: toSearch(core), breakdown: [], totalCost: 0 }], toSearch(inSlot(slot)), options)[0];
  }
  const extraPiece = (slot: ExtraSlot): Garment | undefined => {
    const mode = modeOf(slot);
    if (mode === "none") return undefined;
    if (mode !== "auto") return pinnedIn(slot);
    const [id] = fitting(slot);
    return inSlot(slot).find((g) => g.id === id);
  };
  const pieceIn = (slot: Slot) => (slot === "Bag" || slot === "Extra" ? extraPiece(slot) : corePiece(slot));
  // Auto with nothing that fits leaves an empty place, so the user can choose or add a piece.
  // (Only once there is an outfit to go with.)
  const side = (["Extra", "Bag"] as const).filter((s) => modeOf(s) !== "none" && (pieceIn(s) || rows.every((r) => corePiece(r))));
  const worn: Slot[] = [...rows, ...coat, ...side].filter((s) => pieceIn(s));
  const pieces = worn.map(pieceIn).filter((g): g is Garment => !!g);

  function showLook(next: Run, i: number) {
    const { result, options } = next;
    if (!result.ok) return;
    const { outfit } = result.looks[i];
    const nextPicked: PerSlot<string> = {};
    const nextFilters: PerSlot<string> = {};
    for (const g of outfit) {
      nextPicked[g.category as Slot] = g.id;
      nextFilters[g.category as Slot] = "best";
    }
    // A bag or accessory on Auto follows the look; a chosen one stays; None stays empty.
    for (const slot of EXTRAS) nextFilters[slot] = "best";
    setPicked((p) => ({ ...p, ...nextPicked }));
    setBest(bestFor(outfit, garments, options));
    setFilters((f) => ({ ...f, ...nextFilters }));
    setOutfitType(options.outfitType);
    setShown((s) => ({ ...s, Outerwear: options.outerwear }));
    setLookIndex(i);
  }

  // Unchanged preferences and wardrobe: the same looks, with the next bags and accessories.
  const regenerate = !!run?.result.ok && run.signature === signature && run.options.outfitType === type && run.options.outerwear === coatOn;

  function suggest() {
    // The search ranks the clothes around any bag or accessory the user chose, and keeps the fixed piece.
    const options: SearchOptions = { ...prefs, outfitType: type, outerwear: coatOn, accessories: toSearch(pinned), fixed: fixedId };
    const next: Run = { ...search(garments, options, regenerate ? run!.round + 1 : 0), signature };
    setRun(next);
    showLook(next, 0);
  }

  async function saveLook() {
    // Exactly what is on screen, including swaps and the optional pieces that are shown.
    const chosen = Object.fromEntries(worn.map((s) => [s, pieceIn(s)!.id])) as SavedLook["pieces"];
    setSaveError(null);
    try {
      await onSaveLook(newLook(type, chosen));
    } catch {
      setSaveError("This outfit couldn't be saved. Check your connection and try again.");
    }
  }

  useImperativeHandle(ref, () => ({
    open({ outfitType: type, pieces: chosen }: SavedLook) {
      setOutfitType(type);
      setPicked((p) => ({ ...p, ...chosen }));
      setShown({ Outerwear: !!chosen.Outerwear });
      setExtraMode({ Bag: chosen.Bag ?? "none", Extra: chosen.Extra ?? "none" });
      // A saved outfit is shown as it was saved, not around the fixed item.
      setBuild((b) => ({ ...b, mode: "full" }));
      setFilters({});
      setBest({});
      setRun(null);
    },
  }));

  const sameOutfit = (l: SavedLook) =>
    l.outfitType === type && worn.length === Object.keys(l.pieces).length && worn.every((s) => l.pieces[s] === pieceIn(s)?.id);
  const isSaved = savedLooks.some(sameOutfit);

  function itemsFor(slot: Slot, filter: string): Garment[] {
    if (slot === anchorSlot) return [anchor!];
    const items = inSlot(slot);
    const ids = slot === "Bag" || slot === "Extra" ? fitting(slot) : (best[slot] ?? []);
    if (filter === "best") return ids.map((id) => items.find((g) => g.id === id)).filter((g): g is Garment => !!g);
    return filter === "all" ? items : items.filter((g) => typeGroup(g.type) === filter);
  }

  /** Swiping or choosing a piece. A bag or accessory chosen this way is kept for every look. */
  function select(slot: Slot, id: string) {
    if (slot === anchorSlot) return;
    if (slot === "Bag" || slot === "Extra") setExtraMode((m) => ({ ...m, [slot]: id }));
    else setPicked((p) => ({ ...p, [slot]: id }));
  }

  function changeFilter(slot: Slot, value: string) {
    if (value === "none") {
      setShown((s) => ({ ...s, [slot]: false }));
      return;
    }
    setFilters((f) => ({ ...f, [slot]: value }));
    let list = itemsFor(slot, value);
    if (slot === "Bag" || slot === "Extra") {
      // Narrowed to one type, such as hats: start at the one that fits this look best.
      const rank = fitting(slot);
      const at = (g: Garment) => (rank.includes(g.id) ? rank.indexOf(g.id) : rank.length);
      list = [...list].sort((a, b) => at(a) - at(b));
    }
    // Narrowing a row moves only that row, to its first matching piece.
    if (list.length && !list.some((g) => g.id === pieceIn(slot)?.id)) select(slot, list[0].id);
  }

  function row(slot: Slot, compact = false) {
    const items = inSlot(slot);
    const current = pieceIn(slot);
    const types = [...new Set(items.map((g) => typeGroup(g.type)))];
    const extra = slot === "Bag" || slot === "Extra";
    const options: RowFilter[] = [
      ...((extra ? fitting(slot) : (best[slot] ?? [])).length ? [{ value: "best", label: "Best matches" }] : []),
      { value: "all", label: SLOT_LABEL[slot].all },
      ...types.map((t) => ({ value: t, label: typePlural(t) })),
      ...(slot === "Outerwear" ? [{ value: "none", label: "None" }] : []),
    ];
    if (extra && !current) {
      // Auto found nothing that fits this look: an empty place to choose or add a piece.
      const { one, plural } = EXTRA_LABEL[slot];
      return (
        <div key={slot} className="extra-empty" data-slot={slot}>
          <p>{items.length ? `No ${one} fits this look.` : `No ${plural} yet.`}</p>
          {items.length > 0 && (
            <button type="button" className="link-btn" onClick={() => select(slot, items[0].id)}>
              Choose one
            </button>
          )}
          <button type="button" className="btn btn-ghost btn-small" onClick={onAdd}>
            + Add item
          </button>
        </div>
      );
    }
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
        onSelect={(id) => select(slot, id)}
        filters={options}
        filter={filter}
        onFilter={(v) => changeFilter(slot, v)}
        onAdd={onAdd}
        fixed={slot === anchorSlot}
      />
    );
  }

  /** Fixes this item in every look. It is also kept on the canvas if the user clears it later. */
  function chooseAnchor(g: Garment) {
    const slot = slotOf(g);
    setBuild({ mode: "around", anchor: g.id });
    setChoosing(false);
    if (!isExtra(slot)) setPicked((p) => ({ ...p, [slot]: g.id }));
    const needs = typeFor(slot);
    if (needs) setOutfitType(needs);
    if (slot === "Outerwear") setShown((s) => ({ ...s, Outerwear: true }));
  }
  const pickCategories = CATEGORIES.filter((c) => garments.some((g) => g.category === c));
  const pickable = garments.filter((g) => !pickFilter || g.category === pickFilter);

  return (
    <div className="outfits">
      <section className="prefs" aria-label="Suggest looks">
        <h2>Outfits</h2>
        <div className="segmented build-mode" role="radiogroup" aria-label="What to suggest">
          {BUILD_MODES.map(([value, label]) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={build.mode === value}
              className={build.mode === value ? "on" : ""}
              onClick={() => setBuild((b) => ({ ...b, mode: value }))}
            >
              {label}
            </button>
          ))}
        </div>
        {around && anchor && !choosing && (
          <div className="fixed-piece">
            <GarmentThumb garment={anchor} />
            <p>
              <span className="badge">Fixed in every look</span>
              <strong>{anchor.name}</strong>
              <span className="fixed-actions">
                <button type="button" className="link-btn" onClick={() => setChoosing(true)}>
                  Replace
                </button>
                <button type="button" className="link-btn" onClick={() => setBuild({ mode: "around", anchor: null })}>
                  Clear
                </button>
              </span>
            </p>
          </div>
        )}
        {around && (!anchor || choosing) && (
          <div className="build-around">
            <p className="hint">
              {garments.length ? "Choose the item to build your looks around." : "Add an item to My Wardrobe to build around it."}
              {anchor && (
                <>
                  {" "}
                  <button type="button" className="link-btn" onClick={() => setChoosing(false)}>
                    Keep {anchor.name}
                  </button>
                </>
              )}
            </p>
            {pickCategories.length > 1 && (
              <div className="filters sub" role="group" aria-label="Filter items">
                {[null, ...pickCategories].map((c) => (
                  <button
                    key={c ?? "all"}
                    type="button"
                    aria-pressed={pickFilter === c}
                    className={`filter ${pickFilter === c ? "on" : ""}`}
                    onClick={() => setPickFilter(c)}
                  >
                    {c ? CATEGORY_LABEL[c] : "All"}
                  </button>
                ))}
              </div>
            )}
            <div className="picker" role="radiogroup" aria-label="Choose an item from My Wardrobe">
              {pickable.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  role="radio"
                  aria-checked={g.id === anchor?.id}
                  aria-label={g.name}
                  title={g.name}
                  className={g.id === anchor?.id ? "on" : ""}
                  onClick={() => chooseAnchor(g)}
                >
                  <GarmentThumb garment={g} />
                </button>
              ))}
            </div>
          </div>
        )}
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
          <button type="button" className="btn btn-accent" onClick={suggest} disabled={around && !anchor}>
            {regenerate && !(around && !anchor) ? "Regenerate" : "Suggest looks"}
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
                aria-checked={type === value}
                className={type === value ? "on" : ""}
                // A fixed top, bottom or one-piece decides the outfit type.
                disabled={type !== value && !!typeFor(anchorSlot)}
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
          <button
            type="button"
            className={`chip ${coatOn ? "on" : ""}`}
            aria-pressed={coatOn}
            aria-label={coatOn ? "Remove outerwear" : undefined}
            // The fixed piece is replaced or cleared above, not here.
            disabled={anchorSlot === "Outerwear"}
            onClick={() => setShown((x) => ({ ...x, Outerwear: !x.Outerwear }))}
          >
            {coatOn ? "Outerwear ×" : "+ Outerwear"}
          </button>
          {EXTRAS.map((slot) => {
            const label = slot === "Bag" ? "Bag" : "Accessory";
            const on = modeOf(slot) !== "none";
            return (
              <button
                key={slot}
                type="button"
                className={`chip ${on ? "on" : ""}`}
                aria-pressed={on}
                aria-label={on ? `Remove ${label.toLowerCase()}` : undefined}
                disabled={slot === anchorSlot}
                // Added: a piece that fits the look. Removed: off until tapped again.
                onClick={() => setExtraMode((m) => ({ ...m, [slot]: on ? "none" : "auto" }))}
              >
                {on ? `${label} ×` : `+ ${label}`}
              </button>
            );
          })}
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
