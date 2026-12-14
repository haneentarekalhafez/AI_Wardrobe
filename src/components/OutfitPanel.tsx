"use client";

import { useMemo, useState } from "react";
import { STYLES, type Style } from "@/lib/labels";
import { explain, uniformCostSearch, type SearchResult } from "@/lib/ucs";
import type { Garment } from "@/lib/db";
import { GarmentThumb } from "./GarmentThumb";

interface Props {
  garments: Garment[];
  onTryOn: (top: Garment) => void;
}

interface Run {
  occasion: Style;
  result: SearchResult;
  signature: string;
}

const signatureOf = (garments: Garment[]) =>
  garments.map((g) => `${g.id}:${g.category}:${g.color}:${g.styles.join("|")}`).join(",");

export function OutfitPanel({ garments, onTryOn }: Props) {
  const [occasion, setOccasion] = useState<Style>("Casual");
  const [run, setRun] = useState<Run | null>(null);

  const byId = useMemo(() => new Map(garments.map((g) => [g.id, g])), [garments]);
  const stale = run && (run.occasion !== occasion || run.signature !== signatureOf(garments));

  function styleMe() {
    const result = uniformCostSearch(
      garments.map((g) => ({ id: g.id, name: g.name, category: g.category, color: g.color, styles: g.styles })),
      occasion,
    );
    setRun({ occasion, result, signature: signatureOf(garments) });
  }

  const result = run?.result;

  return (
    <section className="panel outfit-panel" aria-labelledby="outfit-title">
      <h2 id="outfit-title">Style me</h2>
      <p className="muted small">
        Uniform Cost Search picks a top, then a bottom, then shoes, and returns the cheapest complete outfit.
      </p>
      <div className="outfit-controls">
        <label className="field inline">
          <span>Occasion</span>
          <select value={occasion} onChange={(e) => setOccasion(e.target.value as Style)}>
            {STYLES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </label>
        <button type="button" className="btn btn-primary" onClick={styleMe}>
          Style me
        </button>
      </div>

      {stale && <p className="hint">The occasion or wardrobe changed. Press Style me to search again.</p>}

      {result && !result.ok && (
        <div className="missing" role="alert">
          <strong>No complete outfit possible.</strong>
          <p>
            Your wardrobe has no {result.missing.map((m) => (m === "Shoes" ? "shoes" : `${m.toLowerCase()}s`)).join(" and no ")}.
            Add {result.missing.length > 1 ? "them" : "one"} with Add clothing.
          </p>
        </div>
      )}

      {result && result.ok && run && (
        <article className="outfit-card">
          <div className="outfit-photos">
            {result.outfit.map((p) => {
              const g = byId.get(p.id);
              return (
                <figure key={p.id}>
                  {g ? <GarmentThumb garment={g} /> : <div className="thumb missing-thumb">Deleted</div>}
                  <figcaption>
                    <span className="muted">{p.category}</span>
                    {p.name}
                  </figcaption>
                </figure>
              );
            })}
          </div>

          <div className="outfit-summary">
            <span className="cost-pill">Total cost {result.totalCost}</span>
            <span className="muted small">for {run.occasion}. Lower is better, 0 is a perfect match.</span>
          </div>

          <ul className="explain">
            {explain(result.breakdown, run.occasion).map((line, i) => (
              <li key={i} className={line.startsWith("  ") ? "sub" : ""}>
                {line.trim()}
              </li>
            ))}
          </ul>

          {(() => {
            const top = byId.get(result.outfit[0].id);
            return (
              <button
                type="button"
                className="btn btn-accent wide"
                onClick={() => top && onTryOn(top)}
                disabled={!top}
              >
                Try on this top
              </button>
            );
          })()}

          <details className="trace">
            <summary>
              Search steps ({result.trace.length} states removed from the priority queue, {result.generated} generated)
            </summary>
            <p className="hint">
              Each row is a state popped from the priority queue in order, with its cumulative cost g(n). The search
              stops at the first complete outfit it pops. Equal costs leave the queue in the order they were added.
            </p>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>#</th>
                    <th>Partial outfit</th>
                    <th>g(n)</th>
                    <th>Queue left</th>
                  </tr>
                </thead>
                <tbody>
                  {result.trace.map((t) => (
                    <tr key={t.order} className={t.isGoal ? "goal" : ""}>
                      <td>{t.order}</td>
                      <td>
                        {t.pieces.length ? t.pieces.join(" → ") : <em>(empty start)</em>}
                        {t.isGoal && <strong> ✓ goal</strong>}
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

      {!result && (
        <div className="outfit-empty">
          <p>Pick an occasion and press Style me.</p>
        </div>
      )}
    </section>
  );
}
