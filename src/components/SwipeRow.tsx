"use client";

import { useRef, useState } from "react";
import { SLOT_LABEL, type Slot } from "@/lib/labels";
import type { Garment } from "@/lib/store";
import { useObjectUrl } from "@/lib/useObjectUrl";

export interface RowFilter {
  value: string;
  label: string;
}

interface Props {
  slot: Slot;
  items: Garment[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  filters: RowFilter[];
  filter: string;
  onFilter: (value: string) => void;
  onAdd: () => void;
  /** Version for pieces beside the outfit: the controls sit under the photo. */
  compact?: boolean;
  /** The piece a look is built around: shown alone and marked Fixed. */
  fixed?: boolean;
}

const isShort = (g: Garment) => g.type === "Shorts" || g.type === "Skirt";

function Piece({ garment }: { garment: Garment }) {
  // Prefer the cutout unless the user chose to keep this photo's background.
  const useCutout = !!garment.cutout && !garment.keepOriginal;
  const url = useObjectUrl(useCutout ? garment.cutout : garment.display);
  // eslint-disable-next-line @next/next/no-img-element
  return url && <img src={url} alt={garment.name} draggable={false} className={useCutout ? "" : "photo"} />;
}

/** One garment row: swipe or drag on it, use the arrows, or tap a neighboring piece. */
export function SwipeRow({ slot, items, selectedId, onSelect, filters, filter, onFilter, onAdd, compact, fixed }: Props) {
  const start = useRef<{ x: number; width: number; dragging: boolean } | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const label = SLOT_LABEL[slot];
  const name = `swipe-row ${slot.toLowerCase()} ${compact ? "compact" : ""} ${fixed ? "fixed" : ""}`;

  const index = Math.max(0, items.findIndex((g) => g.id === selectedId));
  const active = items[index];
  if (!active) {
    return (
      <div className={`${name} empty-row`} data-slot={slot}>
        <p>{label.all.replace("All ", "No ")} yet</p>
        <button type="button" className="btn btn-ghost btn-small" onClick={onAdd}>
          Add item
        </button>
      </div>
    );
  }

  const go = (step: number) => {
    const next = items[index + step];
    if (next) onSelect(next.id);
  };
  const end = () => {
    const s = start.current;
    start.current = null;
    if (drag !== null && s && Math.abs(drag) > s.width * 0.12) go(drag < 0 ? 1 : -1);
    setDrag(null);
  };

  return (
    <div className={`${name} ${isShort(active) ? "short" : ""}`} data-slot={slot} role="group" aria-label={label.all.replace("All ", "")}>
      <div
        className={`swipe-track ${drag === null ? "" : "dragging"}`}
        onPointerDown={(e) => {
          if (e.button === 0) start.current = { x: e.clientX, width: e.currentTarget.clientWidth, dragging: false };
        }}
        onPointerMove={(e) => {
          const s = start.current;
          if (!s) return;
          const dx = e.clientX - s.x;
          if (!s.dragging && Math.abs(dx) < 8) return;
          if (!s.dragging) {
            s.dragging = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          // Resist at both ends of the row.
          setDrag(items[index + (dx < 0 ? 1 : -1)] ? dx : dx / 4);
        }}
        onPointerUp={end}
        onPointerCancel={() => {
          start.current = null;
          setDrag(null);
        }}
      >
        {items.map((g, i) => {
          const offset = i - index;
          if (Math.abs(offset) > 2) return null;
          return (
            <div
              key={g.id}
              className={`swipe-item ${offset < 0 ? "peek before" : offset ? "peek after" : "current"} ${isShort(g) ? "short" : ""}`}
              aria-hidden={offset !== 0}
              onClick={() => offset && onSelect(g.id)}
              style={{ transform: `translateX(calc(-50% + var(--step) * ${offset} + ${drag ?? 0}px))` }}
            >
              <Piece garment={g} />
            </div>
          );
        })}
      </div>

      <button type="button" className="arrow prev" onClick={() => go(-1)} disabled={index === 0} aria-label={`Previous ${label.one}`}>
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </button>
      <button
        type="button"
        className="arrow next"
        onClick={() => go(1)}
        disabled={index === items.length - 1}
        aria-label={`Next ${label.one}`}
      >
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d="M9 5l7 7-7 7" />
        </svg>
      </button>

      <div className="row-tools">
        {fixed ? (
          <span className="badge" title="You are building around this piece: it stays in every look">
            Fixed
          </span>
        ) : (
          <>
            <select aria-label={`Show ${label.one} choices`} value={filter} onChange={(e) => onFilter(e.target.value)}>
              {filters.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            {filter === "best" && (
              <button type="button" className="link-btn" onClick={() => onFilter("all")}>
                Browse all
              </button>
            )}
          </>
        )}
      </div>
      <span className="sr-only" aria-live="polite">
        {active.name}, {index + 1} of {items.length}
      </span>
    </div>
  );
}
