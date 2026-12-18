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
  bestSwaps,
  describe,
  fillPlaces,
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
import { SwipeHint, type SwipeHintHandle } from "./SwipeHint";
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
  /** Whether this screen is the open one. Every screen stays mounted. */
  active: boolean;
  /** `chosen`: the piece to try on first, when the user picked one by hand. */
  onStyleMe: (outfit: Garment[], chosen?: string) => void;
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
  garments.map(({ id, name, category, type, color, styles, formality, weather }) => ({ id, name, category, type, color, styles, formality, weather }));

interface Run {
  options: SearchOptions;
  result: SearchResult;
  /** The outfits (main garments) shown before these, which the search avoided. */
  shown: string[];
  /** The shoes, coat, bag and accessories of each look before the last Regenerate, to move on from. */
  last?: Record<string, string[]>;
  /** What the result was based on, to tell when it is out of date. */
  signature: string;
}

type PerSlot<T> = Partial<Record<Slot, T>>;
/** The optional places: the coat, the bag, and one per accessory type the user added. */
type SideKey = "Outerwear" | "Bag" | AccessoryKey;
/** "none": the slot is off. "auto": on, with the best piece for each look. Otherwise the id of the piece chosen before any look was suggested. */
type ExtraMode = "auto" | "none" | (string & {});
/** The mode of the coat, the bag and each added accessory type; an accessory type not listed is not added. */
type SideModes = { Outerwear: ExtraMode; Bag: ExtraMode } & Partial<Record<AccessoryKey, ExtraMode>>;
type Pins = Partial<Record<SideKey, string>>;
/** The pieces the user swapped, by look: a swap changes only the look it was made in. */
type Swaps = Record<number, Partial<Record<PieceKey, string>>>;
const isPinned = (mode: ExtraMode | undefined) => !!mode && mode !== "auto" && mode !== "none";

/** The pieces the user chose by hand, by place. */
const pinsOf = (modes: SideModes) => Object.fromEntries(Object.entries(modes).filter(([, mode]) => isPinned(mode))) as Pins;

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

/** Every place that is on, automatic. */
const released = (modes: SideModes) =>
  Object.fromEntries(Object.entries(modes).map(([key, mode]) => [key, isPinned(mode) ? "auto" : mode])) as SideModes;

/**
 * Off until the user adds the slot. Earlier saves only recorded a shown coat or bag as "shown", which
 * the app also set by itself, so such a piece comes back as Auto rather than as the user's own choice.
 * A single chosen accessory from before becomes its type's place. Earlier versions kept a swiped piece
 * here for every look; with a suggestion these are automatic.
 */
function initialModes(initial: OutfitState | null, garments: Garment[]): SideModes {
  const saved = initial?.extras ?? {};
  const mode = (key: "Outerwear" | "Bag") => saved[key] ?? (initial?.shown?.[key] ? "auto" : "none");
  const modes: SideModes = { Outerwear: mode("Outerwear"), Bag: mode("Bag") };
  for (const [key, mode] of Object.entries(saved)) if (isAccessoryKey(key) && mode) modes[key] = mode;
  const legacy = garments.find((g) => g.id === saved.Extra && slotOf(g) === "Extra");
  if (legacy) modes[accessoryKey(legacy)] ??= legacy.id;
  return initial?.suggestion ? released(modes) : modes;
}

/** The search. Its looks' shoes, coat, bag and accessories are chosen when they are shown (fillPlaces). */
function search(garments: Garment[], options: SearchOptions, shown: string[]): Omit<Run, "signature"> {
  // Regenerate brings outfits not shown yet, not just other accessories.
  return { options, result: uniformCostSearch(toSearch(garments), options, 3, shown), shown };
}

/** A look's main garments. Its shoes and coat are chosen per look, like the bag. */
const mainOf = (outfit: SearchGarment[]) => outfit.filter((g) => g.category !== "Outerwear" && g.category !== "Shoes");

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
  const { options, index, shown = [], last, swaps = {} } = initial.suggestion;
  const run: Run = { ...search(garments, options, shown), last, signature: signatureOf(options, garments, options.fixed) };
  if (!run.result.ok || !run.result.looks[index]) return null;
  return { run, index, swaps: swaps as Swaps };
}

export function OutfitsTab({ garments, store, initial, savedLooks, onSaveLook, ref, onAdd, active, onStyleMe }: Props) {
  const [restored] = useState(() => restoreRun(initial, garments));
  const [prefs, setPrefs] = useState<Preferences>(initial?.prefs ?? { occasion: null, style: null, weather: null });
  const [outfitType, setOutfitType] = useState<OutfitType>(initial?.outfitType ?? "separates");
  const [picked, setPicked] = useState<PerSlot<string>>(initial?.picked ?? {});
  const [sideModes, setSideModes] = useState<SideModes>(() => initialModes(initial, garments));
  // Before any look is suggested: the chosen pieces the automatic ones are ranked around. Updated when
  // a place is turned on or off, not on a swipe, so swiping one row never changes or reorders another.
  const [basePins, setBasePins] = useState<Pins>(() => pinsOf(sideModes));
  // Choosing which accessory type to add, after + Accessory.
  const [addingAccessory, setAddingAccessory] = useState(false);
  const [run, setRun] = useState<Run | null>(restored?.run ?? null);
  const [lookIndex, setLookIndex] = useState(restored?.index ?? 0);
  const [swaps, setSwaps] = useState<Swaps>(restored?.swaps ?? {});
  const hint = useRef<SwipeHintHandle>(null);
  // Whether the hint was shown, or not needed any more, since this screen was opened.
  const introduced = useRef(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [build, setBuild] = useState<Build>(initial?.build ?? { mode: "full", anchor: null });
  // Choosing the item to build around: shown until one is chosen, and again for Replace.
  const [choosing, setChoosing] = useState(false);
  const [pickFilter, setPickFilter] = useState<Category | null>(null);

  // Keeps the outfit and preferences, so they can be continued later or on another device.
  const progress = JSON.stringify({
    prefs,
    outfitType,
    shown: {},
    picked,
    extras: sideModes,
    suggestion: run?.result.ok ? { options: run.options, index: lookIndex, shown: run.shown, last: run.last, swaps } : null,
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
  const isSide = (key: PieceKey | undefined): key is SideKey => key === "Outerwear" || key === "Bag" || (!!key && isAccessoryKey(key));
  // A fixed top or bottom needs separates, a fixed one-piece needs a one-piece, a fixed coat needs the coat.
  const typeFor = (slot: Slot | undefined): OutfitType | null =>
    slot === "One-piece" ? "one-piece" : slot === "Top" || slot === "Bottom" ? "separates" : null;
  const type = typeFor(anchorSlot) ?? outfitType;
  // A fixed piece of clothing, coat included, is part of the search itself.
  const fixedId = anchor && anchor.category !== "Accessory" ? anchor.id : undefined;
  const modes: SideModes = isSide(anchorKey) ? { ...sideModes, [anchorKey]: anchor!.id } : sideModes;

  // The accessory types added, in the order added. A type no longer in the wardrobe drops out.
  const owned = accessoryKeys(garments);
  const added = (Object.keys(modes) as SideKey[]).filter((k): k is AccessoryKey => isAccessoryKey(k) && owned.includes(k));
  const sideKeys: SideKey[] = [...added, "Bag"];
  // A chosen piece deleted from the wardrobe falls back to Auto.
  const pinnedIn = (key: SideKey) => (isPinned(modes[key]) ? inSlot(key).find((g) => g.id === modes[key]) : undefined);
  const modeOf = (key: SideKey): ExtraMode => {
    const mode = modes[key] ?? "none";
    return isPinned(mode) && !pinnedIn(key) ? "auto" : mode;
  };

  const coatOn = modeOf("Outerwear") !== "none";
  const coat = coatOn ? (["Outerwear"] as const) : [];
  /** Turns a place on, off, or (undefined) removes it. Its swaps go too, so it is automatic when on again. */
  const setMode = (key: SideKey, mode: ExtraMode | undefined) => {
    const next = Object.fromEntries(Object.entries({ ...sideModes, [key]: mode }).filter(([, m]) => m !== undefined)) as SideModes;
    setSideModes(next);
    setBasePins(pinsOf(next));
    setSwaps((s) =>
      Object.fromEntries(Object.entries(s).map(([i, pieces]) => [i, Object.fromEntries(Object.entries(pieces).filter(([k]) => k !== key))])),
    );
  };

  const signature = signatureOf(prefs, garments, fixedId);
  const looks = run?.result.ok ? run.result.looks : [];
  const look = looks[lookIndex];

  // The places filled for each look: the shoes, then the optional ones that are on, the coat first.
  // In suggested looks only the item to build around is fixed.
  const base: Partial<Record<PieceKey, string>> = { ...(look ? {} : basePins), ...(anchorKey ? { [anchorKey]: anchor!.id } : {}) };
  // Accessories go in a fixed order: the order they were added in is not kept after a reload.
  const places = (["Shoes", "Outerwear", "Bag", ...[...added].sort()] as (SideKey | "Shoes")[])
    .filter((key) => (key === "Shoes" ? !!look : modeOf(key) !== "none"))
    .map((key) => {
      const candidates = toSearch(key === anchorKey ? [anchor!] : inSlot(key));
      return { key, candidates, pinned: candidates.find((g) => g.id === base[key]), last: run?.last?.[key] };
    });
  // Worked out for all looks together, so equally good pieces take turns. A swap does not change it.
  const fills = look && run ? fillPlaces(looks.map((l) => mainOf(l.outfit)), places, run.options) : [];
  const swapped = (look && swaps[lookIndex]) || {};
  /** The look's own piece, before any swap. */
  const suggested = (slot: PieceKey) => (slot === "Shoes" ? fills[lookIndex]?.Shoes?.[0] : look?.outfit.find((g) => g.category === slot)?.id);

  const corePiece = (slot: PieceKey) => {
    if (slot === anchorKey) return anchor;
    const items = inSlot(slot);
    const find = (id: string | undefined) => items.find((g) => g.id === id);
    return find(swapped[slot]) ?? find(suggested(slot)) ?? find(picked[slot as Slot]) ?? items[0];
  };
  const rows: Slot[] = [...(type === "one-piece" ? (["One-piece"] as const) : (["Top", "Bottom"] as const)), "Shoes"];
  const core = rows.map(corePiece).filter((g): g is Garment => !!g);
  const customized = !!look && (type !== run!.options.outfitType || rows.some((r) => corePiece(r)?.id !== suggested(r)));

  const fill: Record<string, string[]> = look ? fills[lookIndex] : core.length ? fillPlaces([toSearch(core)], places, prefs)[0] : {};
  // Every alternative for the main garments of this look, best first.
  const best: PerSlot<string[]> =
    look && run
      ? bestFor([...mainOf(look.outfit), ...toSearch(inSlot("Shoes").filter((g) => g.id === suggested("Shoes")))], garments, run.options)
      : {};
  /** The pieces this place may wear automatically, best first. */
  const fitting = (key: SideKey): string[] => fill[key] ?? [];
  const extraPiece = (key: SideKey): Garment | undefined => {
    const mode = modeOf(key);
    if (mode === "none") return undefined;
    if (key === anchorKey) return anchor;
    const own = inSlot(key).find((g) => g.id === swapped[key]);
    if (own) return own;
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

  // Opening this screen with an outfit on it shows the swipe hint once, at a piece with alternatives,
  // as soon as that piece's photo is loaded and in view (on a phone the preview is further down).
  const ready = active && rows.every(corePiece);
  useEffect(() => {
    if (!ready) return;
    introduced.current = false;
    const timer = setInterval(() => {
      if (introduced.current || hint.current?.introduce()) clearInterval(timer);
    }, 400);
    const shownHint = hint.current;
    return () => {
      clearInterval(timer);
      shownHint?.dismiss();
    };
  }, [ready]);

  /** Shows a look with its own pieces, including the ones swapped in it. */
  function showLook(next: Run, i: number) {
    if (!next.result.ok) return;
    const own = Object.fromEntries(next.result.looks[i].outfit.map((g) => [g.category, g.id])) as PerSlot<string>;
    setPicked((p) => ({ ...p, ...own }));
    setOutfitType(next.options.outfitType);
    setLookIndex(i);
  }

  // Unchanged preferences and wardrobe: the next looks. Turning a coat, bag or accessory on or off keeps this.
  const regenerate = !!run?.result.ok && run.signature === signature && run.options.outfitType === type;

  function suggest() {
    // Every place that is on is ranked again for the new looks. Only the item to build around is fixed.
    setSideModes(released(sideModes));
    setBasePins({});
    setSwaps({});
    const options: SearchOptions = {
      ...prefs,
      outfitType: type,
      outerwear: coatOn,
      accessories: anchor?.category === "Accessory" ? toSearch([anchor]) : [],
      fixed: fixedId,
    };
    const last = Object.fromEntries(places.map(({ key }) => [key, fills.map((f) => f[key]?.[0] ?? "")]));
    const next: Run = regenerate
      ? { ...search(garments, options, shownSoFar(run!)), last, signature }
      : { ...search(garments, options, []), signature };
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
      const nextModes: SideModes = { Outerwear: chosen.Outerwear ?? "none", Bag: chosen.Bag ?? "none" };
      for (const [key, id] of Object.entries(chosen) as [PieceKey, string][]) {
        if (isAccessoryKey(key)) nextModes[key] = id;
        else if (key !== "Bag" && key !== "Outerwear") clothes[key as Slot] = id;
      }
      setOutfitType(type);
      setPicked((p) => ({ ...p, ...clothes }));
      setSideModes(nextModes);
      setBasePins(pinsOf(nextModes));
      setAddingAccessory(false);
      // A saved outfit is shown as it was saved, not around the fixed item.
      setBuild((b) => ({ ...b, mode: "full" }));
      setSwaps({});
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
    const ids = isSide(key) ? fitting(key) : key === "Shoes" && look ? (fill.Shoes ?? []) : (best[key as Slot] ?? []);
    // After those, every other piece of that type, the closer matches first.
    const rest = isSide(key) && core.length ? rankOptional(toSearch(core), toSearch(items), prefs) : items.map((g) => g.id);
    const order = [...ids, ...rest.filter((id) => !ids.includes(id))];
    // The second-best coat or pair of shoes goes before the shown one, so the closest two are one swipe away either way.
    if ((key === "Outerwear" || (key === "Shoes" && look)) && order.length > 1) order.splice(0, 2, order[1], order[0]);
    return order.map((id) => items.find((g) => g.id === id)).filter((g): g is Garment => !!g);
  }

  /** Puts a piece on the canvas. In a suggested look, the swap belongs to that look only. */
  function put(key: PieceKey, id: string) {
    if (look) setSwaps((s) => ({ ...s, [lookIndex]: { ...s[lookIndex], [key]: id } }));
    else if (isSide(key)) setSideModes((m) => ({ ...m, [key]: id }));
    else setPicked((p) => ({ ...p, [key]: id }));
  }
  /** Swiping or choosing a piece. */
  const select = (key: PieceKey, id: string) => key !== anchorKey && put(key, id);

  /** The name of a place beside the outfit: "bag", or the accessory type, such as "Scarf / Hijab". */
  const sideLabel = (key: "Bag" | AccessoryKey) => {
    if (key === "Bag") return { one: "bag", plural: "bags", all: "All bags" };
    const name = accessoryLabel(key);
    return { one: name.toLowerCase(), plural: name.toLowerCase(), all: `All ${name}` };
  };

  function row(key: PieceKey, compact = false) {
    const items = inSlot(key);
    const current = pieceIn(key);
    const slot: Slot = isAccessoryKey(key) ? "Extra" : (key as Slot);
    const label = isSide(key) && key !== "Outerwear" ? sideLabel(key) : undefined;
    if (label && !current) {
      // None owned, or only ones for the opposite weather: an empty place to choose or add a piece.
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
        onHint={(track) => {
          introduced.current = true;
          hint.current?.show(track);
        }}
        onSwipe={() => {
          introduced.current = true;
          hint.current?.dismiss();
        }}
      />
    );
  }

  /** Fixes this item in every look. It is also kept on the canvas if the user clears it later. */
  function chooseAnchor(g: Garment) {
    const slot = slotOf(g);
    setBuild({ mode: "around", anchor: g.id });
    setChoosing(false);
    if (!isSide(keyOf(g))) put(slot, g.id);
    const needs = typeFor(slot);
    if (needs) setOutfitType(needs);
    if (slot === "Outerwear" && !coatOn) setMode("Outerwear", "auto");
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

        {/* The outfit stands on the center line. A layer goes left, beside the top. Each extra
            has its own place beside it: hat and scarf at the head, jewelry at the neckline, belt at the waist. */}
        <div className={`canvas-body ${coat.length ? "with-coat" : ""} ${side.length ? "with-side" : ""}`}>
          <div className="rows">{rows.map((s) => row(s))}</div>
          {coat.map((s) => row(s, true))}
          {side.length > 0 && <div className="side">{side.map((s) => row(s, true))}</div>}
          <SwipeHint ref={hint} />
        </div>

        <div className="canvas-foot">
          <button
            type="button"
            className={`chip ${coatOn ? "on" : ""}`}
            aria-pressed={coatOn}
            aria-label={coatOn ? "Remove outerwear" : undefined}
            // The fixed piece is replaced or cleared above, not here.
            disabled={anchorSlot === "Outerwear"}
            onClick={() => setMode("Outerwear", coatOn ? "none" : "auto")}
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
                onClick={() => setMode("Bag", on ? "none" : "auto")}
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
              onClick={() => setMode(key, undefined)}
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
                if (left.length === 1) setMode(left[0], "auto");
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
                        setMode(key, "auto");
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
                <button
                  type="button"
                  className="link-btn"
                  onClick={() => {
                    setSwaps((s) => ({ ...s, [lookIndex]: {} }));
                    showLook(run, lookIndex);
                  }}
                >
                  Bring it back
                </button>
              </>
            ) : (
              // The clothes and coat on screen, which may be another equally good coat than the search's.
              summarize(describe(toSearch([...rows, ...coat].map(pieceIn).filter((g): g is Garment => !!g)), run.options), run.options)
            )}
          </p>
        )}
        {pieces.length > 0 && (
          <button type="button" className={`btn wide style-me ${look ? "btn-accent" : "btn-primary"}`} onClick={() => onStyleMe(pieces, anchor && pieces.includes(anchor) ? anchor.id : swapped.Outerwear)}>
            Style Me
          </button>
        )}
      </section>
    </div>
  );
}
