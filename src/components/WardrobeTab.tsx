"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  CATEGORIES,
  CATEGORY_LABEL,
  STYLES,
  typeGroup,
  typeLabel,
  typePlural,
  typesFor,
  type Category,
  type SavedType,
  type Style,
} from "@/lib/labels";
import type { Garment } from "@/lib/store";
import { GarmentThumb } from "./GarmentThumb";

interface Props {
  garments: Garment[] | null;
  loadError: string | null;
  /** Shown under the heading, above the clothes. */
  savedOutfits?: ReactNode;
  onRetry: () => void;
  onAdd: () => void;
  onEdit: (g: Garment) => void;
  onDelete: (g: Garment) => void;
}

/**
 * One category's clothes in a single row that scrolls sideways: swipe on a phone, arrows on a
 * computer. Cards are sized so the next one peeks in when there are more.
 */
function ClosetRow({ label, children }: { label: string; children: ReactNode }) {
  const track = useRef<HTMLUListElement>(null);
  const [ends, setEnds] = useState({ start: true, end: true });

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const update = () =>
      setEnds({ start: el.scrollLeft <= 2, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 2 });
    update();
    el.addEventListener("scroll", update, { passive: true });
    const resized = new ResizeObserver(update);
    resized.observe(el);
    for (const c of el.children) resized.observe(c);
    return () => {
      el.removeEventListener("scroll", update);
      resized.disconnect();
    };
  }, [children]);

  const scroll = (dir: 1 | -1) => {
    const el = track.current;
    if (!el) return;
    // About one view at a time, so the card at the edge stays in sight.
    el.scrollBy({ left: dir * Math.max(el.clientWidth * 0.8, 200), behavior: "smooth" });
  };

  return (
    <div className="closet-row">
      <ul className="grid" ref={track} aria-label={label}>
        {children}
      </ul>
      {!(ends.start && ends.end) && (
        <>
          <button type="button" className="arrow prev closet-arrow" onClick={() => scroll(-1)} disabled={ends.start} aria-label={`Scroll ${label} left`}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M15 5l-7 7 7 7" />
            </svg>
          </button>
          <button type="button" className="arrow next closet-arrow" onClick={() => scroll(1)} disabled={ends.end} aria-label={`Scroll ${label} right`}>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M9 5l7 7-7 7" />
            </svg>
          </button>
        </>
      )}
    </div>
  );
}

export function WardrobeTab({ garments, loadError, savedOutfits, onRetry, onAdd, onEdit, onDelete }: Props) {
  const [category, setCategory] = useState<Category | null>(null);
  const [type, setType] = useState<SavedType | null>(null);
  const [search, setSearch] = useState("");
  const [style, setStyle] = useState<Style | "">("");

  const all = garments ?? [];
  const q = search.trim().toLowerCase();
  const visible = all.filter(
    (g) =>
      (!q || [g.name, g.type, typeLabel(g.type), typePlural(g.type)].some((t) => t.toLowerCase().includes(q))) &&
      (!style || g.styles.includes(style)) &&
      (!category || g.category === category) &&
      (!type || typeGroup(g.type) === type),
  );
  const groups = (category ? [category] : CATEGORIES)
    .map((c) => ({ c, items: visible.filter((g) => g.category === c) }))
    .filter((x) => x.items.length);

  // Current types first, then any older type that saved items in this category still use.
  const types = category
    ? [...new Set([...typesFor(category), ...all.filter((g) => g.category === category).map((g) => typeGroup(g.type))])]
    : [];

  return (
    <div>
      <div className="wardrobe-head">
        <h2>My Wardrobe</h2>
        <div className="wardrobe-tools">
          <input
            type="search"
            aria-label="Search by name or type"
            placeholder="Search name or type"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <select aria-label="Filter by style" value={style} onChange={(e) => setStyle(e.target.value as Style | "")}>
            <option value="">Any style</option>
            {STYLES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      {savedOutfits}

      <div className="filters" role="group" aria-label="Filter by category">
        {[null, ...CATEGORIES].map((c) => (
          <button
            key={c ?? "all"}
            type="button"
            aria-pressed={category === c}
            className={`filter ${category === c ? "on" : ""}`}
            onClick={() => {
              setCategory(c);
              setType(null);
            }}
          >
            {c ? CATEGORY_LABEL[c] : "All"}
          </button>
        ))}
      </div>
      {category && (
        <div className="filters sub" role="group" aria-label={`Filter ${CATEGORY_LABEL[category]} by type`}>
          {[null, ...types].map((t) => (
            <button
              key={t ?? "all"}
              type="button"
              aria-pressed={type === t}
              className={`filter ${type === t ? "on" : ""}`}
              onClick={() => setType(t)}
            >
              {t ? typePlural(t) : `All ${CATEGORY_LABEL[category].toLowerCase()}`}
            </button>
          ))}
        </div>
      )}

      {loadError && (
        <p className="error-text" role="alert">
          {loadError}{" "}
          <button type="button" className="link-btn" onClick={onRetry}>
            Try again
          </button>
        </p>
      )}
      {garments === null && <p className="muted">Loading your wardrobe…</p>}
      {garments && !visible.length && !loadError && (
        <div className="empty">
          <p>{all.length ? "Nothing matches yet." : "Your wardrobe is empty. Add your first item to get started."}</p>
          {!all.length && (
            <button type="button" className="btn btn-primary" onClick={onAdd}>
              + Add Item
            </button>
          )}
          {all.length > 0 && (
            <button
              type="button"
              className="btn btn-ghost btn-small"
              onClick={() => {
                setCategory(null);
                setType(null);
                setSearch("");
                setStyle("");
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {groups.map(({ c, items }) => (
        <section key={c} className="group" aria-label={CATEGORY_LABEL[c]}>
          {!category && (
            <h3>
              {CATEGORY_LABEL[c]} <span className="count">{items.length}</span>
            </h3>
          )}
          <ClosetRow label={CATEGORY_LABEL[c]}>
            {items.map((g) => (
              <li key={g.id} className="card">
                <button type="button" className="card-photo" onClick={() => onEdit(g)} aria-label={`Open ${g.name}`}>
                  <GarmentThumb garment={g} />
                </button>
                <div className="card-body">
                  <strong className="card-name">{g.name}</strong>
                  <button type="button" className="card-action" onClick={() => onEdit(g)} aria-label={`Edit ${g.name}`} title="Edit">
                    <svg viewBox="0 0 24 24" aria-hidden>
                      <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
                    </svg>
                  </button>
                  <button
                    type="button"
                    className="card-action danger"
                    onClick={() => onDelete(g)}
                    aria-label={`Delete ${g.name}`}
                    title="Delete"
                  >
                    <svg viewBox="0 0 24 24" aria-hidden>
                      <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5" />
                    </svg>
                  </button>
                </div>
              </li>
            ))}
          </ClosetRow>
        </section>
      ))}
    </div>
  );
}
