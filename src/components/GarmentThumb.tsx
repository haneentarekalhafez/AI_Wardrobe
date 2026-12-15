"use client";

import type { Garment } from "@/lib/store";
import { useObjectUrl } from "@/lib/useObjectUrl";

export function GarmentThumb({ garment, className = "" }: { garment: Garment; className?: string }) {
  const url = useObjectUrl(garment.display);
  return (
    <div className={`thumb ${garment.displayEdited ? "cutout" : ""} ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {url && <img src={url} alt={garment.name} loading="lazy" />}
    </div>
  );
}
