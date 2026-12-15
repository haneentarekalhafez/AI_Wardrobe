"use client";

import { useState } from "react";
import type { Garment } from "@/lib/db";
import { CATEGORIES, CATEGORY_LABEL, type Category } from "@/lib/labels";
import { GarmentThumb } from "./GarmentThumb";

interface Props {
  garments: Garment[] | null;
  loadError: string | null;
  onEdit: (g: Garment) => void;
  onDelete: (g: Garment) => void;
}

export function WardrobeTab({ garments, loadError, onEdit, onDelete }: Props) {
  const [filter, setFilter] = useState<Category | null>(null);
  const visible = (garments ?? []).filter((g) => !filter || g.category === filter);
  const count = (c: Category | null) => (garments ?? []).filter((g) => !c || g.category === c).length;

  return (
    <div>
      <h2>My wardrobe</h2>
      <div className="filters" role="group" aria-label="Filter by category">
        {[null, ...CATEGORIES].map((c) => (
          <button
            key={c ?? "all"}
            type="button"
            aria-pressed={filter === c}
            className={`filter ${filter === c ? "on" : ""}`}
            onClick={() => setFilter(c)}
          >
            {c ? CATEGORY_LABEL[c] : "All"} <span className="count">{count(c)}</span>
          </button>
        ))}
      </div>

      {loadError && (
        <p className="error-text" role="alert">
          {loadError}
        </p>
      )}
      {garments === null && <p className="muted">Loading your wardrobe…</p>}
      {garments && !visible.length && !loadError && (
        <p className="empty">{filter ? `Nothing under ${CATEGORY_LABEL[filter]} yet.` : "Your wardrobe is empty."} Use + Add Item below.</p>
      )}

      <ul className="grid">
        {visible.map((g) => (
          <li key={g.id} className="card">
            <button type="button" className="card-photo" onClick={() => onEdit(g)} aria-label={`Open ${g.name}`}>
              <GarmentThumb garment={g} />
            </button>
            <div className="card-body">
              <div className="card-text">
                <strong>{g.name}</strong>
                <span className="muted">{g.styles.join(", ")}</span>
              </div>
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
      </ul>
    </div>
  );
}
