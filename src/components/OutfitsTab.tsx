"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import {
  CATEGORIES,
  CATEGORY_LABEL,
  OCCASIONS,
  STYLES,
  WEATHERS,
  accessoryKey,
  accessoryLabel,
  isAccessoryKey,
  slotOf,
  type AccessoryKey,
  type Category,
  type Slot,
} from "@/lib/labels";
import { newId, type Garment, type OutfitState, type PieceKey, type SavedLook, type WardrobeStore } from "@/lib/store";
import {
  accessorize,
  bestSwaps,
  mainKey,
  rankOptional,
  summarize,
  uniformCostSearch,
  type OutfitType,
  type Preferences,
  type SearchGarment,
  type SearchOptions,
  type SearchResult,
} from "@/lib/ucs";
import { GarmentThumb } from "./GarmentThumb";
import { SwipeRow } from "./SwipeRow";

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
  /** The outfits (main garments) shown before these, which the search avoided. */
  shown: string[];
  /** For the bag and each accessory type: each look's fitting pieces, the chosen one first. */
  extras: Partial<Record<SideKey, string[][]>>;
  /** What the result was based on, to tell when it is out of date. */
  signature: string;
}

type PerSlot<T> = Partial<Record<Slot, T>>;
/** The places beside the outfit: the bag, and one per accessory type the user added. */
type SideKey = "Bag" | AccessoryKey;
/** "none": the slot is off. "auto": on, with a piece that fits each look. Otherwise the id of the piece the user swiped to. */
type ExtraMode = "auto" | "none" | (string & {});
/** The bag's mode, and each added accessory type's ("auto" or the chosen piece); a type not listed is not added. */
type SideModes = { Bag: ExtraMode } & Partial<Record<AccessoryKey, ExtraMode>>;
const isPinned = (mode: ExtraMode | undefined) => !!mode && mode !== "auto" && mode !== "none";

/** The place a garment fills in an outfit: its slot, or for an accessory, its type's own place. */
const keyOf = (g: Garment): PieceKey => (slotOf(g) === "Extra" ? accessoryKey(g) : slotOf(g));
const inKey = (garments: Garment[], key: PieceKey) => garments.filter((g) => keyOf(g) === key);
/** The accessory types the user owns, in wardrobe order. */
const accessoryKeys = (garments: Garment[]) => [...new Set(garments.filter((g) => slotOf(g) === "Extra").map(accessoryKey))];

/** Outfits saved before accessory types had their own places hold one "Extra": it moves to its type's place. */
function piecesOf(pieces: SavedLook["pieces"], garments: Garment[]): SavedLook["pieces"] {
  const { Extra: legacy, ...rest } = pieces;
  const g = legacy ? garments.find((x) => x.id === legacy) : undefined;
  return g && slotOf(g) === "Extra" ? { [accessoryKey(g)]: g.id, ...rest } : rest;
}

/**
 * Off until the user adds the slot. Earlier saves only recorded a shown bag as "shown", which the
 * app also set by itself, so such a bag comes back as Auto rather than as the user's own choice.
 * A single chosen accessory from before becomes its type's place.
 */
function initialModes(initial: OutfitState | null, garments: Garment[]): SideModes {
  const saved = initial?.extras ?? {};
  const modes: SideModes = { Bag: saved.Bag ?? (initial?.shown?.Bag ? "auto" : "none") };
  for (const [key, mode] of Object.entries(saved)) if (isAccessoryKey(key) && mode) modes[key] = mode;
  const legacy = garments.find((g) => g.id === saved.Extra && slotOf(g) === "Extra");
  if (legacy) modes[accessoryKey(legacy)] ??= legacy.id;
  return modes;
}

/** The search, then for the bag and each accessory type the pieces that fit each look it found. */
function search(garments: Garment[], options: SearchOptions, round: number, shown: string[]): Omit<Run, "signature"> {
  // Regenerate brings outfits not shown yet, not just other accessories.
  const result = uniformCostSearch(toSearch(garments), options, 3, shown);
  const looks = result.ok ? result.looks : [];
  const keys: SideKey[] = ["Bag", ...accessoryKeys(garments)];
  const extras = Object.fromEntries(keys.map((key) => [key, accessorize(looks, toSearch(inKey(garments, key)), options, round)]));
  return { options, result, round, shown, extras };
}

/**
 * The outfits shown so far in this run of Regenerate, for the next one to avoid. Once a press
 * found nothing new (all shown), the count starts again from those looks. Kept short, since it is
 * saved with the outfit being built.
 */
function shownSoFar(run: Run): string[] {
  if (!run.result.ok) return [];
  const keys = run.result.looks.map((l) => mainKey(l.outfit, run.options.fixed));
  const allShownBefore = keys.every((k) => run.shown.includes(k));
  const list = allShownBefore ? keys : [...run.shown.filter((k) => !keys.includes(k)), ...keys];
  return list.slice(-30);
}

export interface OutfitsHandle {
  /** Shows a saved outfit on the canvas. */
  open: (look: SavedLook) => void;
}

const newLook = (outfitType: OutfitType, pieces: SavedLook["pieces"]): SavedLook => ({ id: newId(), outfitType, pieces, createdAt: Date.now() });

const signatureOf = ({ occasion, style, weather }: Preferences, garments: Garment[], fixed?: string) =>
  JSON.stringify([occasion, style, weather, fixed ?? null, toSearch(garments)]);

/** Every alternative for each piece of a look, best first, with the chosen piece between its two closest ones. */
function bestFor(outfit: SearchGarment[], garments: Garment[], options: SearchOptions) {
  const all = toSearch(garments);
  const best: PerSlot<string[]> = {};
  outfit.forEach((g, at) => {
    const [first, second, ...rest] = bestSwaps(outfit, at, all, options, Infinity).map((x) => x.id);
    best[g.category as Slot] = [second, g.id, first, ...rest].filter((id) => id !== undefined);
  });
  return best;
}

/** Runs the suggestion again that was being browsed when the outfit was saved. */
function restoreRun(initial: OutfitState | null, garments: Garment[]) {
  if (!initial?.suggestion) return null;
  const { options, index, round = 0, shown = [] } = initial.suggestion;
  const run: Run = { ...search(garments, options, round, shown), signature: signatureOf(options, garments, options.fixed) };
  if (!run.result.ok || !run.result.looks[index]) return null;
  return { run, index, best: bestFor(run.result.looks[index].outfit, garments, options) };
}

export function OutfitsTab({ garments, store, initial, savedLooks, onSaveLook, ref, onAdd, onStyleMe }: Props) {
  const [restored] = useState(() => restoreRun(initial, garments));
  const [prefs, setPrefs] = useState<Preferences>(initial?.prefs ?? { occasion: null, style: null, weather: null });
  const [outfitType, setOutfitType] = useState<OutfitType>(initial?.outfitType ?? "separates");
  const [shown, setShown] = useState<PerSlot<boolean>>(initial?.shown ?? {});
  const [picked, setPicked] = useState<PerSlot<string>>(initial?.picked ?? {});
  const [sideModes, setSideModes] = useState<SideModes>(() => initialModes(initial, garments));
  // Bags and accessories that came with a saved outfit the user opened. They are shown as saved,
  // and become automatic again on the next Suggest looks or Regenerate, unless swiped by the user.
  const [fromSaved, setFromSaved] = useState<Partial<Record<SideKey, string>>>(initial?.fromSaved ?? {});
  // Choosing which accessory type to add, after + Accessory.
  const [addingAccessory, setAddingAccessory] = useState(false);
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
    extras: sideModes,
    fromSaved,
    suggestion: run?.result.ok ? { options: run.options, index: lookIndex, round: run.round, shown: run.shown } : null,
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

  const inSlot = (key: PieceKey) => inKey(garments, key);

  // Build around an item: that piece is in every look until the user replaces or clears it.
  const around = build.mode === "around";
  const anchor = around ? garments.find((g) => g.id === build.anchor) : undefined;
  const anchorSlot = anchor && slotOf(anchor);
  const anchorKey = anchor && keyOf(anchor);
  const isSide = (key: PieceKey | undefined): key is SideKey => key === "Bag" || (!!key && isAccessoryKey(key));
  // A fixed top or bottom needs separates, a fixed one-piece needs a one-piece, a fixed coat needs the coat.
  const typeFor = (slot: Slot | undefined): OutfitType | null =>
    slot === "One-piece" ? "one-piece" : slot === "Top" || slot === "Bottom" ? "separates" : null;
  const type = typeFor(anchorSlot) ?? outfitType;
  const coatOn = !!shown.Outerwear || anchorSlot === "Outerwear";
  const fixedId = anchor && !isSide(anchorKey) ? anchor.id : undefined;
  const modes: SideModes = isSide(anchorKey) ? { ...sideModes, [anchorKey]: anchor!.id } : sideModes;

  const corePiece = (slot: PieceKey) => {
    if (slot === anchorKey) return anchor;
    const items = inSlot(slot);
    return items.find((g) => g.id === picked[slot as Slot]) ?? items[0];
  };
  const rows: Slot[] = [...(type === "one-piece" ? (["One-piece"] as const) : (["Top", "Bottom"] as const)), "Shoes"];
  const coat = coatOn ? (["Outerwear"] as const) : [];
  const core = [...rows, ...coat].map(corePiece).filter((g): g is Garment => !!g);

  // The accessory types added, in the order added. A type no longer in the wardrobe drops out.
  const owned = accessoryKeys(garments);
  const added = (Object.keys(modes) as SideKey[]).filter((k): k is AccessoryKey => isAccessoryKey(k) && owned.includes(k));
  const sideKeys: SideKey[] = [...added, "Bag"];
  // A chosen bag or accessory stays in every look; one deleted from the wardrobe falls back to Auto.
  const pinnedIn = (key: SideKey) => (isPinned(modes[key]) ? inSlot(key).find((g) => g.id === modes[key]) : undefined);
  const pinned = sideKeys.flatMap((key) => pinnedIn(key) ?? []);
  const modeOf = (key: SideKey): ExtraMode => {
    const mode = modes[key] ?? "none";
    return isPinned(mode) && !pinnedIn(key) ? "auto" : mode;
  };

  const signature = signatureOf(prefs, garments, fixedId);
  const looks = run?.result.ok ? run.result.looks : [];
  const look = looks[lookIndex];
  const coreIds = core.map((g) => g.id);
  const customized = !!look && (coreIds.length !== look.outfit.length || look.outfit.some((g) => !coreIds.includes(g.id)));

  /** The pieces that fit what is on the canvas, best first: the suggested look's own list, or one worked out for this outfit. */
  /**
   * The options a bag or accessory is scored with: the bags and accessories chosen in the other
   * places. The row's own choice is left out, so swiping it never reorders the row being swiped.
   */
  const sideOptions = (key: SideKey) => ({ ...prefs, accessories: toSearch(pinned.filter((g) => keyOf(g) !== key)) });
  function fitting(key: SideKey): string[] {
    const listed = run?.extras[key]?.[lookIndex];
    if (look && run && listed && !customized && run.signature === signature) return listed;
    if (!core.length) return [];
    return accessorize([{ outfit: toSearch(core), breakdown: [], totalCost: 0 }], toSearch(inSlot(key)), sideOptions(key))[0];
  }
  const extraPiece = (key: SideKey): Garment | undefined => {
    const mode = modeOf(key);
    if (mode === "none") return undefined;
    if (mode !== "auto") return pinnedIn(key);
    const [id] = fitting(key);
    return inSlot(key).find((g) => g.id === id);
  };
  const pieceIn = (key: PieceKey) => (isSide(key) ? extraPiece(key) : corePiece(key));
  // Auto with nothing that fits leaves an empty place, so the user can choose or add a piece.
  // (Only once there is an outfit to go with.)
  const side = sideKeys.filter((k) => modeOf(k) !== "none" && (pieceIn(k) || rows.every((r) => corePiece(r))));
  const worn: PieceKey[] = [...rows, ...coat, ...side].filter((s) => pieceIn(s));
  const pieces = worn.map(pieceIn).filter((g): g is Garment => !!g);

  function showLook(next: Run, i: number) {
    const { result, options } = next;
    if (!result.ok) return;
    const { outfit } = result.looks[i];
    const nextPicked: PerSlot<string> = {};
    for (const g of outfit) nextPicked[g.category as Slot] = g.id;
    // A bag or accessory on Auto follows the look; a chosen one stays; None stays empty.
    setPicked((p) => ({ ...p, ...nextPicked }));
    setBest(bestFor(outfit, garments, options));
    setOutfitType(options.outfitType);
    setShown((s) => ({ ...s, Outerwear: options.outerwear }));
    setLookIndex(i);
  }

  // Unchanged preferences and wardrobe: the same looks, with the next bags and accessories.
  const regenerate = !!run?.result.ok && run.signature === signature && run.options.outfitType === type && run.options.outerwear === coatOn;

  function suggest() {
    // Pieces that only came with an opened saved outfit go back to automatic: each look gets its own.
    const released = (Object.keys(fromSaved) as SideKey[]).filter((k) => sideModes[k] === fromSaved[k]);
    if (released.length) setSideModes((m) => ({ ...m, ...Object.fromEntries(released.map((k) => [k, "auto"])) }));
    setFromSaved({});
    const chosen = pinned.filter((g) => !released.includes(keyOf(g) as SideKey));
    // The search ranks the clothes around any bag or accessory the user chose, and keeps the fixed piece.
    const options: SearchOptions = { ...prefs, outfitType: type, outerwear: coatOn, accessories: toSearch(chosen), fixed: fixedId };
    const next: Run = regenerate ? { ...search(garments, options, run!.round + 1, shownSoFar(run!)), signature } : { ...search(garments, options, 0, []), signature };
    setRun(next);
    showLook(next, 0);
  }

  async function saveLook() {
    // Exactly what is on screen, including swaps and the optional pieces that are shown.
    setSaveError(null);
    try {
      await onSaveLook(newLook(type, shownPieces));
    } catch {
      setSaveError("This outfit couldn't be saved. Check your connection and try again.");
    }
  }

  useImperativeHandle(ref, () => ({
    open({ outfitType: type, pieces }: SavedLook) {
      // Every saved piece comes back: the clothes, the bag and each accessory, as the user's own choices.
      const chosen = piecesOf(pieces, garments);
      const clothes: PerSlot<string> = {};
      const nextModes: SideModes = { Bag: chosen.Bag ?? "none" };
      for (const [key, id] of Object.entries(chosen) as [PieceKey, string][]) {
        if (isAccessoryKey(key)) nextModes[key] = id;
        else if (key !== "Bag") clothes[key] = id;
      }
      setOutfitType(type);
      setPicked((p) => ({ ...p, ...clothes }));
      setShown({ Outerwear: !!chosen.Outerwear });
      setSideModes(nextModes);
      const { Bag, ...rest } = nextModes;
      setFromSaved({ ...rest, ...(Bag !== "none" ? { Bag } : {}) });
      setAddingAccessory(false);
      // A saved outfit is shown as it was saved, not around the fixed item.
      setBuild((b) => ({ ...b, mode: "full" }));
      setBest({});
      setRun(null);
    },
  }));

  const shownPieces = Object.fromEntries(worn.map((k) => [k, pieceIn(k)!.id])) as SavedLook["pieces"];
  const sameOutfit = (l: SavedLook) => {
    const saved = piecesOf(l.pieces, garments);
    return l.outfitType === type && worn.length === Object.keys(saved).length && worn.every((k) => saved[k] === shownPieces[k]);
  };
  const isSaved = savedLooks.some(sameOutfit);

  /**
   * A row's pieces, in swipe order: the best matches around the shown piece first, then the rest
   * of that slot, so every piece can be reached by swiping.
   */
  function itemsFor(key: PieceKey): Garment[] {
    if (key === anchorKey) return [anchor!];
    const items = inSlot(key);
    const ids = isSide(key) ? fitting(key) : (best[key as Slot] ?? []);
    // After the best matches, every other piece of that type, the closer matches first.
    const rest = isSide(key) && core.length ? rankOptional(toSearch(core), toSearch(items), sideOptions(key)) : items.map((g) => g.id);
    const order = [...ids, ...rest.filter((id) => !ids.includes(id))];
    return order.map((id) => items.find((g) => g.id === id)).filter((g): g is Garment => !!g);
  }

  /** Swiping or choosing a piece. A bag or accessory chosen this way is kept for every look. */
  function select(key: PieceKey, id: string) {
    if (key === anchorKey) return;
    if (isSide(key)) {
      setSideModes((m) => ({ ...m, [key]: id }));
      setFromSaved((f) => Object.fromEntries(Object.entries(f).filter(([k]) => k !== key)));
    }
    else setPicked((p) => ({ ...p, [key]: id }));
  }

  /** The name of a place beside the outfit: "bag", or the accessory type, such as "Scarf / Hijab". */
  const sideLabel = (key: SideKey) => {
    if (key === "Bag") return { one: "bag", plural: "bags", all: "All bags" };
    const name = accessoryLabel(key);
    return { one: name.toLowerCase(), plural: name.toLowerCase(), all: `All ${name}` };
  };

  function row(key: PieceKey, compact = false) {
    const items = inSlot(key);
    const current = pieceIn(key);
    const slot: Slot = isAccessoryKey(key) ? "Extra" : (key as Slot);
    const label = isSide(key) ? sideLabel(key) : undefined;
    if (label && !current) {
      // Auto found nothing that fits this look: an empty place to choose or add a piece.
      const { one, plural } = label;
      return (
        <div key={key} className="extra-empty" data-slot={key}>
          <p>{items.length ? `No ${one} fits this look.` : `No ${plural} yet.`}</p>
          <button type="button" className="btn btn-ghost btn-small" onClick={onAdd}>
            + Add item
          </button>
          {items.length > 0 && (
            // Shows the row with every piece of this type, the closest match first, to swipe through.
            <button type="button" className="btn btn-ghost btn-small" onClick={() => select(key, itemsFor(key)[0].id)}>
              Choose one
            </button>
          )}
        </div>
      );
    }
    return (
      <SwipeRow
        key={key}
        slot={slot}
        slotKey={key}
        label={label}
        compact={compact}
        items={itemsFor(key)}
        selectedId={current?.id}
        onSelect={(id) => select(key, id)}
        onAdd={onAdd}
        fixed={key === anchorKey}
      />
    );
  }

  /** Fixes this item in every look. It is also kept on the canvas if the user clears it later. */
  function chooseAnchor(g: Garment) {
    const slot = slotOf(g);
    setBuild({ mode: "around", anchor: g.id });
    setChoosing(false);
    if (!isSide(keyOf(g))) setPicked((p) => ({ ...p, [slot]: g.id }));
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
          <div
            className="build-around"
            // Closing the picker (× or Escape) keeps the item chosen before.
            onKeyDown={(e) => anchor && e.key === "Escape" && setChoosing(false)}
          >
            <p className="hint">
              {garments.length ? "Choose the item to build your looks around." : "Add an item to My Wardrobe to build around it."}
            </p>
            {anchor && (
              <button type="button" className="build-close" aria-label="Close" title="Close" onClick={() => setChoosing(false)}>
                ×
              </button>
            )}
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
          {(() => {
            const on = modeOf("Bag") !== "none";
            return (
              <button
                type="button"
                className={`chip ${on ? "on" : ""}`}
                aria-pressed={on}
                aria-label={on ? "Remove bag" : undefined}
                disabled={anchorKey === "Bag"}
                // Added: a bag that fits the look. Removed: off until tapped again.
                onClick={() => setSideModes((m) => ({ ...m, Bag: on ? "none" : "auto" }))}
              >
                {on ? "Bag ×" : "+ Bag"}
              </button>
            );
          })()}
          {added.map((key) => (
            <button
              key={key}
              type="button"
              className="chip on"
              aria-pressed
              aria-label={`Remove ${accessoryLabel(key)}`}
              // The fixed piece is replaced or cleared above, not here.
              disabled={key === anchorKey}
              onClick={() =>
                setSideModes((m) => {
                  const next = { ...m };
                  delete next[key];
                  return next;
                })
              }
            >
              {accessoryLabel(key)} ×
            </button>
          ))}
          {(owned.length === 0 || added.length < owned.length) && (
            <button
              type="button"
              className={`chip ${addingAccessory ? "on" : ""}`}
              aria-expanded={addingAccessory}
              onClick={() => {
                const left = owned.filter((k) => !added.includes(k));
                // One type left: add it straight away. Otherwise choose which.
                if (left.length === 1) setSideModes((m) => ({ ...m, [left[0]]: "auto" }));
                else setAddingAccessory((x) => !x);
              }}
            >
              + Accessory
            </button>
          )}
        </div>
        {addingAccessory && (
          <div className="accessory-types" role="group" aria-label="Add an accessory">
            {owned.length ? (
              <>
                <span>Add a</span>
                {owned
                  .filter((k) => !added.includes(k))
                  .map((key) => (
                    <button
                      key={key}
                      type="button"
                      className="chip"
                      onClick={() => {
                        // Added with a piece that fits the look; swipe its row to choose another.
                        setSideModes((m) => ({ ...m, [key]: "auto" }));
                        setAddingAccessory(false);
                      }}
                    >
                      {accessoryLabel(key)}
                    </button>
                  ))}
              </>
            ) : (
              <>
                <span>No accessories yet.</span>
                <button type="button" className="btn btn-ghost btn-small" onClick={onAdd}>
                  + Add item
                </button>
              </>
            )}
          </div>
        )}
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
