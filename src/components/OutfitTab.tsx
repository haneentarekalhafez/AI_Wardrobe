"use client";

import { useMemo, useState } from "react";
import type { Garment } from "@/lib/db";
import { CATEGORY_LABEL, OCCASIONS, STYLES, type Occasion, type Style } from "@/lib/labels";
import { explain, summarize, uniformCostSearch, type OutfitType, type SearchOptions, type SearchResult } from "@/lib/ucs";
import { OutfitPreview } from "./OutfitPreview";

interface Props {
  garments: Garment[];
  onStyleMe: (outfit: Garment[]) => void;
}

// A large wardrobe can produce thousands of steps; the page shows the first ones and the goal.
const MAX_ROWS = 150;

const signatureOf = (garments: Garment[], o: SearchOptions) =>
  JSON.stringify([o, garments.map((g) => [g.id, g.name, g.category, g.color, g.styles])]);

export function OutfitTab({ garments, onStyleMe }: Props) {
  const [occasion, setOccasion] = useState<Occasion | "">("");
  const [style, setStyle] = useState<Style | "">("");
  const [outfitType, setOutfitType] = useState<OutfitType>("separates");
  const [outerwear, setOuterwear] = useState(false);
  const [run, setRun] = useState<{ options: SearchOptions; result: SearchResult; signature: string } | null>(null);

  const options: SearchOptions = { occasion: occasion || null, style: style || null, outfitType, outerwear };
  const byId = useMemo(() => new Map(garments.map((g) => [g.id, g])), [garments]);
  const stale = run && run.signature !== signatureOf(garments, options);

  function suggest() {
    const result = uniformCostSearch(
      garments.map((g) => ({ id: g.id, name: g.name, category: g.category, color: g.color, styles: g.styles })),
      options,
    );
    setRun({ options, result, signature: signatureOf(garments, options) });
  }

  const result = run?.result;
  const pieces = result?.ok ? result.outfit.map((p) => byId.get(p.id)).filter((g): g is Garment => !!g) : [];
  const incomplete = result?.ok && pieces.length < result.outfit.length;

  return (
    <div className="outfit-screen">
      <h2>Suggest an outfit</h2>
      <section className="panel outfit-controls" aria-label="Outfit choices">
        <div className="field-row">
          <label className="field">
            <span>Occasion</span>
            <select name="occasion" value={occasion} onChange={(e) => setOccasion(e.target.value as Occasion | "")}>
              <option value="">Any occasion</option>
              {OCCASIONS.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Preferred style</span>
            <select name="style" value={style} onChange={(e) => setStyle(e.target.value as Style | "")}>
              <option value="">Any style</option>
              {STYLES.map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>
        <div className="outfit-shape">
          <div className="segmented" role="radiogroup" aria-label="Outfit type">
            {(
              [
                ["separates", "Top and bottom"],
                ["one-piece", "Dress or one-piece"],
              ] as const
            ).map(([value, label]) => (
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
          <label className="switch">
            <input type="checkbox" checked={outerwear} onChange={(e) => setOuterwear(e.target.checked)} />
            <span>Add outerwear</span>
          </label>
        </div>
        <button type="button" className="btn btn-primary wide suggest-btn" onClick={suggest}>
          Suggest an outfit
        </button>
      </section>

      {result && stale && <p className="hint center">Your choices or wardrobe changed. Press Suggest an outfit to update.</p>}

      {result && !result.ok && (
        <div className="missing" role="alert">
          <strong>This outfit can&apos;t be completed yet.</strong>
          <p>
            Your wardrobe has nothing under {result.missing.map((m) => CATEGORY_LABEL[m]).join(" or ")}. Use + Add Item to add one
            {result.missing.includes("Outerwear") && ", or turn off Add outerwear"}.
          </p>
        </div>
      )}

      {run && result?.ok && (
        <article className="outfit-result">
          <OutfitPreview pieces={pieces} />
          <div className="outfit-copy">
            {incomplete && <p>An item from this outfit was deleted.</p>}
            {summarize(result.breakdown, run.options).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
          <button type="button" className="btn btn-accent wide style-me" onClick={() => onStyleMe(pieces)}>
            Style Me
          </button>

          <details className="trace">
            <summary>How this outfit was chosen</summary>
            <p className="hint">
              Uniform Cost Search builds the outfit one piece at a time and always continues with the cheapest partial outfit.
              The first complete outfit it reaches has the lowest possible cost. Total cost: <strong>{result.totalCost}</strong>.
            </p>
            <ul className="explain">
              {explain(result.breakdown, run.options).map((line, i) => (
                <li key={i} className={line.startsWith("  ") ? "sub" : ""}>
                  {line.trim()}
                </li>
              ))}
            </ul>
            <p className="hint">
              {result.trace.length} states left the priority queue and {result.generated} were created. Equal costs leave in the
              order they were added.
              {result.trace.length > MAX_ROWS && ` The table shows the first ${MAX_ROWS - 1} steps and the last one.`}
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Step</th>
                    <th>Partial outfit</th>
                    <th>Cost</th>
                    <th>Left in queue</th>
                  </tr>
                </thead>
                <tbody>
                  {result.trace
                    .filter((t) => t.order < MAX_ROWS || t.isGoal)
                    .map((t) => (
                      <tr key={t.order} className={t.isGoal ? "goal" : ""}>
                        <td>{t.order}</td>
                        <td>
                          {t.pieces.length ? t.pieces.join(" → ") : <em>Start (empty)</em>}
                          {t.isGoal && <strong> ✓ chosen</strong>}
                        </td>
                        <td>{t.cost}</td>
                        <td>{t.frontierSize}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </details>
        </article>
      )}
    </div>
  );
}
