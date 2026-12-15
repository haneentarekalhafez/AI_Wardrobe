"use client";

import type { Garment } from "@/lib/db";
import { useObjectUrl } from "@/lib/useObjectUrl";

function Piece({ garment }: { garment: Garment }) {
  // Prefer the cutout unless the user chose to keep this photo's background.
  const useCutout = !!garment.cutout && !garment.keepOriginal;
  const url = useObjectUrl(useCutout ? garment.cutout : garment.display);
  const slot = garment.category.toLowerCase();
  const short = garment.type === "Shorts" || garment.type === "Skirt" ? "short" : "";
  return (
    // eslint-disable-next-line @next/next/no-img-element
    url && <img src={url} alt={garment.name} data-slot={slot} className={`piece ${slot} ${short} ${useCutout ? "" : "photo"}`} />
  );
}

/** One look, laid out top to bottom the way it is worn. */
export function OutfitPreview({ pieces }: { pieces: Garment[] }) {
  const main = pieces.find((p) => p.category === "Top" || p.category === "One-piece");
  const layer = pieces.find((p) => p.category === "Outerwear");
  const bottom = pieces.find((p) => p.category === "Bottom");
  const shoes = pieces.find((p) => p.category === "Shoes");
  const worn = [layer, main, bottom, shoes].filter((p): p is Garment => !!p);
  return (
    <figure className="look">
      <div className={`look-stage ${layer ? "layered" : ""}`}>
        <div className="look-upper">
          {main && <Piece garment={main} />}
          {layer && <Piece garment={layer} />}
        </div>
        {bottom && <Piece garment={bottom} />}
        {shoes && <Piece garment={shoes} />}
      </div>
      <figcaption>{worn.map((p) => p.name).join(" · ")}</figcaption>
    </figure>
  );
}
