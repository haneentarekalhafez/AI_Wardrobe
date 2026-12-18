"use client";

import { useState } from "react";
import type { Garment, SavedLook } from "@/lib/store";
import { GarmentThumb } from "./GarmentThumb";

interface Props {
  looks: SavedLook[];
  garments: Garment[];
  onOpen: (look: SavedLook) => void;
  onRename: (look: SavedLook, name: string) => Promise<void>;
  onDelete: (look: SavedLook) => void;
}

// The order of the pieces within their column of the flat lay.
const ORDER = ["Outerwear", "Top", "One-piece", "Bottom", "Shoes", "Extra:Hat", "Extra:Jewelry", "Extra:Scarf", "Extra:Belt", "Extra", "Bag"];
const rank = (key: string) => ORDER.indexOf(key.startsWith("Extra") && !ORDER.includes(key) ? "Extra" : key);

interface Piece {
  key: string;
  garment: Garment;
}

/**
 * Three columns: the coat and shoes, then the top and bottom (or one-piece), then the accessories.
 * Without a coat, some accessories take its place above the shoes.
 */
function flatLay(pieces: Piece[]) {
  const of = (...keys: string[]) => pieces.filter((p) => keys.includes(p.key));
  const extras = pieces.filter((p) => p.key === "Bag" || p.key.startsWith("Extra"));
  const coat = of("Outerwear");
  const above = coat.length ? [] : extras.slice(0, Math.floor(extras.length / 2));
  return {
    left: [...coat, ...above, ...of("Shoes")],
    centre: of("Top", "One-piece", "Bottom"),
    right: extras.slice(above.length),
  };
}

export const outfitName = (look: SavedLook, looks: SavedLook[]) => look.name || `Outfit ${looks.indexOf(look) + 1}`;

/** The saved outfits, shown as a compact row above the wardrobe. */
export function SavedOutfits({ looks, garments, onOpen, onRename, onDelete }: Props) {
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);

  // Deleted garments simply drop out of a saved outfit.
  const cards = looks
    .map((look) => ({
      look,
      pieces: Object.entries(look.pieces)
        .filter(([key]) => rank(key) >= 0)
        .sort(([a], [b]) => rank(a) - rank(b))
        .flatMap(([key, id]): Piece[] => {
          const garment = garments.find((g) => g.id === id);
          return garment ? [{ key, garment }] : [];
        }),
    }))
    .filter((c) => c.pieces.length);
  if (!cards.length) return null;

  async function finishRename(look: SavedLook) {
    const name = renaming?.name.trim();
    setRenaming(null);
    if (name && name !== outfitName(look, looks)) await onRename(look, name);
  }

  return (
    <section className="saved-outfits" aria-label="Saved outfits">
      <h3>
        Saved outfits <span className="count">{cards.length}</span>
      </h3>
      <ul>
        {cards.map(({ look, pieces }) => {
          const lay = flatLay(pieces);
          const columns = (["left", "centre", "right"] as const).filter((k) => lay[k].length);
          const name = outfitName(look, looks);
          return (
            <li key={look.id} className={`outfit-card look-card cols-${columns.length} ${lay.right.length > 3 ? "wide" : ""}`}>
              <button type="button" className="outfit-collage" onClick={() => onOpen(look)} aria-label={`Open ${name}`}>
                {columns.map((column) => (
                  <span key={column} className={`lay-${column}`}>
                    {lay[column].map(({ key, garment }) => (
                      <GarmentThumb key={key} garment={garment} className={`lay-${key.replace("Extra:", "").toLowerCase()}`} />
                    ))}
                  </span>
                ))}
              </button>
              <div className="card-body">
                {renaming?.id === look.id ? (
                  <input
                    className="rename"
                    aria-label="Outfit name"
                    autoFocus
                    maxLength={60}
                    value={renaming.name}
                    onChange={(e) => setRenaming({ id: look.id, name: e.target.value })}
                    onBlur={() => finishRename(look)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") e.currentTarget.blur();
                      if (e.key === "Escape") setRenaming(null);
                    }}
                  />
                ) : (
                  <strong className="card-name">{name}</strong>
                )}
                <button
                  type="button"
                  className="card-action"
                  onClick={() => setRenaming({ id: look.id, name })}
                  aria-label={`Rename ${name}`}
                  title="Rename"
                >
                  <svg viewBox="0 0 24 24" aria-hidden>
                    <path d="M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" />
                  </svg>
                </button>
                <button
                  type="button"
                  className="card-action danger"
                  onClick={() => onDelete(look)}
                  aria-label={`Delete ${name}`}
                  title="Delete"
                >
                  <svg viewBox="0 0 24 24" aria-hidden>
                    <path d="M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5" />
                  </svg>
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
