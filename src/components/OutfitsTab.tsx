"use client";

import { useState } from "react";
import type { Garment } from "@/lib/db";
import { CATEGORY_LABEL, OCCASIONS, SLOT_LABEL, STYLES, WEATHERS, slotOf, typeGroup, typePlural, type Slot } from "@/lib/labels";
import {
  bestSwaps,
  explain,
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

// A large wardrobe can produce thousands of steps; the table shows the first ones and every look.
const MAX_ROWS = 150;

const toSearch = (garments: Garment[]): SearchGarment[] =>
  garments.map(({ id, name, category, color, styles, formality, weather }) => ({ id, name, category, color, styles, formality, weather }));

interface Run {
  options: SearchOptions;
  result: SearchResult;
  /** What the result was based on, to tell when it is out of date. */
  signature: string;
}

type PerSlot<T> = Partial<Record<Slot, T>>;

export function OutfitsTab({ garments, onAdd, onStyleMe }: Props) {
  const [prefs, setPrefs] = useState<Preferences>({ occasion: null, style: null, weather: null });
  const [outfitType, setOutfitType] = useState<OutfitType>("separates");
  const [shown, setShown] = useState<PerSlot<boolean>>({});
  const [picked, setPicked] = useState<PerSlot<string>>({});
  const [filters, setFilters] = useState<PerSlot<string>>({});
  const [best, setBest] = useState<PerSlot<string[]>>({});
  const [run, setRun] = useState<Run | null>(null);
  const [lookIndex, setLookIndex] = useState(0);

  const inSlot = (slot: Slot) => garments.filter((g) => slotOf(g) === slot);
  const pieceIn = (slot: Slot) => {
    const items = inSlot(slot);
    return items.find((g) => g.id === picked[slot]) ?? items[0];
  };
  const rows: Slot[] = [...(outfitType === "one-piece" ? (["One-piece"] as const) : (["Top", "Bottom"] as const)), "Shoes"];
  if (shown.Outerwear) rows.unshift("Outerwear");
  const side = (["Bag", "Extra"] as const).filter((s) => shown[s]);
  const pieces = [...rows, ...side].map(pieceIn).filter((g): g is Garment => !!g);

  const signature = JSON.stringify([prefs, toSearch(garments)]);
  const looks = run?.result.ok ? run.result.looks : [];
  const look = looks[lookIndex];
  const coreIds = rows.map((s) => pieceIn(s)?.id);
  const customized = !!look && (coreIds.length !== look.outfit.length || look.outfit.some((g) => !coreIds.includes(g.id)));

  function showLook(result: SearchResult, options: SearchOptions, i: number) {
    if (!result.ok) return;
    const { outfit } = result.looks[i];
    const all = toSearch(garments);
    const nextPicked: PerSlot<string> = {};
    const nextBest: PerSlot<string[]> = {};
    const nextFilters: PerSlot<string> = {};
    outfit.forEach((g, at) => {
      const slot = g.category as Slot;
      const [first, second, ...rest] = bestSwaps(outfit, at, all, options).map((x) => x.id);
      nextPicked[slot] = g.id;
      // The chosen piece sits between its two closest alternatives.
      nextBest[slot] = [second, g.id, first, ...rest].filter((id) => id !== undefined);
      nextFilters[slot] = "best";
    });
    setPicked((p) => ({ ...p, ...nextPicked }));
    setBest(nextBest);
    setFilters((f) => ({ ...f, ...nextFilters }));
    setOutfitType(options.outfitType);
    setShown((s) => ({ ...s, Outerwear: options.outerwear }));
    setLookIndex(i);
  }

  function suggest() {
    const options: SearchOptions = { ...prefs, outfitType, outerwear: !!shown.Outerwear };
    const result = uniformCostSearch(toSearch(garments), options);
    setRun({ options, result, signature });
    showLook(result, options, 0);
  }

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
            Suggest looks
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
                onClick={() => showLook(run.result, run.options, lookIndex - 1)}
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
                onClick={() => showLook(run.result, run.options, lookIndex + 1)}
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

        <div className={`canvas-body ${side.length ? "with-side" : ""}`}>
          <div className="rows">{rows.map((s) => row(s))}</div>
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
      </section>

      <section className="look-info" aria-label="About this look">
        {look && run && (
          <p className="look-why">
            {customized ? (
              <>
                <span className="badge">Customized</span> You changed look {lookIndex + 1}.{" "}
                <button type="button" className="link-btn" onClick={() => showLook(run.result, run.options, lookIndex)}>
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

        {look && run?.result.ok && (
          <details className="trace">
            <summary>How this look was chosen</summary>
            <p className="hint">
              {customized && `This explains the original look ${lookIndex + 1}, before your changes. `}
              Uniform Cost Search adds one piece at a time and always continues with the cheapest partial outfit, so complete outfits are
              reached in order of total cost. Look {lookIndex + 1} costs <strong className="look-cost">{look.totalCost}</strong>.
            </p>
            <ul className="explain">
              {explain(look, run.options).map((line, i) => (
                <li key={i} className={line.startsWith("  ") ? "sub" : ""}>
                  {line.trim()}
                </li>
              ))}
            </ul>
            <p className="hint">
              {run.result.trace.length} states left the priority queue and {run.result.generated} were created. Equal costs leave in the
              order they were added.
              {run.result.trace.length > MAX_ROWS && ` The table shows the first ${MAX_ROWS} steps and every look.`}
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Step</th>
                    <th>Partial outfit</th>
                    <th>Cost</th>
                    <th>Queue</th>
                  </tr>
                </thead>
                <tbody>
                  {run.result.trace
                    .filter((t) => t.order <= MAX_ROWS || t.look)
                    .map((t) => (
                      <tr key={t.order} className={t.look === lookIndex + 1 ? "goal" : ""}>
                        <td>{t.order}</td>
                        <td>
                          {t.pieces.length ? t.pieces.join(" → ") : <em>Start (empty)</em>}
                          {t.look > 0 && <strong> ✓ Look {t.look}</strong>}
                        </td>
                        <td>{t.cost}</td>
                        <td>{t.frontierSize}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </details>
        )}
      </section>
    </div>
  );
}
