"use client";

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";

export interface SwipeHintHandle {
  /** Shows the hint beside the piece with the most room. True once it was shown, now or before in this browser. */
  introduce: () => boolean;
  /** The hint goes at once. */
  dismiss: () => void;
  /** The user swiped: the hint goes, and is not needed later either. */
  swiped: () => void;
}

/** Remembered in this browser once the hint was shown. */
const KEY = "wardrobe-swipe-hint-shown";
let shownHere = false;
function wasShown() {
  try {
    return shownHere || localStorage.getItem(KEY) === "1";
  } catch {
    return shownHere;
  }
}
function rememberShown() {
  shownHere = true;
  try {
    localStorage.setItem(KEY, "1");
  } catch {
    // Storage is blocked: remembered until the page closes.
  }
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));

/** Where the photo itself is drawn: the image box can be larger than the photo (object-fit: contain). */
function photoBox(img: HTMLImageElement): Box {
  const r = img.getBoundingClientRect();
  const scale = Math.min(r.width / (img.naturalWidth || 1), r.height / (img.naturalHeight || 1));
  const w = img.naturalWidth * scale;
  const h = img.naturalHeight * scale;
  const [x, y] = getComputedStyle(img)
    .objectPosition.split(" ")
    .map((v) => parseFloat(v) / 100);
  const left = r.left + (r.width - w) * x;
  const top = r.top + (r.height - h) * y;
  return { left, top, right: left + w, bottom: top + h };
}

/**
 * The best spot beside the piece: clear of its photo, and of the others wherever there is room.
 * Nothing if the photo is not loaded, or most of it is out of view.
 */
function spotFor(body: HTMLElement, track: HTMLElement, w: number, h: number) {
  const own = track.querySelector<HTMLImageElement>(".current img");
  if (!own?.naturalWidth) return null;
  const area = body.getBoundingClientRect();
  const item = photoBox(own);
  const others = [...body.querySelectorAll<HTMLImageElement>(".swipe-item.current img")].filter((x) => x !== own && x.naturalWidth).map(photoBox);
  others.push(...[...body.querySelectorAll(".extra-empty")].map((x) => x.getBoundingClientRect()));
  // Only the part between the look buttons and the + Add Item bar can be seen.
  const top = Math.max(area.top, document.querySelector(".canvas-head")?.getBoundingClientRect().bottom ?? 0);
  const bottom = Math.min(area.bottom, document.querySelector(".add-bar")?.getBoundingClientRect().top ?? window.innerHeight);
  const inView = (Math.min(item.bottom, bottom) - Math.max(item.top, top)) / (item.bottom - item.top);
  let best: { cost: number; x: number; y: number } | null = null;
  for (let y = top + 2; y + h <= bottom; y += 6) {
    for (let x = area.left + 4; x + w <= area.right - 4; x += 6) {
      const box = { left: x, top: y, right: x + w, bottom: y + h };
      const dx = Math.max(0, item.left - box.right, box.left - item.right);
      const dy = Math.max(0, item.top - box.bottom, box.top - item.bottom);
      const covered = others.reduce((sum, o) => sum + overlap(box, o), 0);
      const offCentre = Math.hypot(box.left + box.right - item.left - item.right, box.top + box.bottom - item.top - item.bottom) / 2;
      const cost = overlap(box, item) * 50 + covered * 4 + (dx + dy) * 25 + (Math.max(dx, dy) < 4 ? 400 : 0) + offCentre;
      if (!best || cost < best.cost) best = { cost, x, y };
    }
  }
  return best && { cost: best.cost, inView, left: best.x - area.left, top: best.y - area.top };
}

/**
 * A small hand beside one piece that glides sideways once and fades away, the first time an outfit
 * with alternatives is in view. It only demonstrates: the piece stays, and no gesture is taken.
 */
export function SwipeHint({ ref }: { ref?: Ref<SwipeHintHandle> }) {
  const el = useRef<HTMLDivElement>(null);
  const home = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState<{ track: HTMLElement; touch: boolean } | null>(null);
  const [leaving, setLeaving] = useState(false);

  useImperativeHandle(ref, () => ({
    introduce() {
      if (wasShown()) return true;
      const body = home.current?.parentElement;
      if (!body) return false;
      const spots = [...body.querySelectorAll<HTMLElement>(".swipe-track[data-more]")].flatMap((track) => {
        const spot = spotFor(body, track, 100, 56); // about the size of the hint
        return spot && spot.inView > 0.9 ? [{ track, cost: spot.cost }] : [];
      });
      if (!spots.length) return false;
      rememberShown();
      setShown({
        track: spots.reduce((a, b) => (b.cost < a.cost ? b : a)).track,
        touch: window.matchMedia("(hover: none)").matches,
      });
      return true;
    },
    dismiss: () => setShown(null),
    swiped() {
      setShown(null);
      rememberShown();
    },
  }));
  useLayoutEffect(() => {
    const hint = el.current;
    if (!shown || !hint) return;
    const spot = spotFor(hint.parentElement!, shown.track, hint.offsetWidth, hint.offsetHeight);
    if (spot) Object.assign(hint.style, { left: `${spot.left}px`, top: `${spot.top}px` });
  }, [shown]);
  useEffect(() => {
    if (!shown) return;
    const leave = setTimeout(() => setLeaving(true), 2400);
    const gone = setTimeout(() => setShown(null), 2900);
    return () => {
      clearTimeout(leave);
      clearTimeout(gone);
    };
  }, [shown]);

  if (!shown) return <span ref={home} hidden />;
  return (
    // Screen readers already hear this from the row's own label.
    <div ref={el} className={`swipe-hint ${leaving ? "leaving" : ""}`} aria-hidden>
      <svg viewBox="0 0 32 32">
        <g transform="rotate(-35 16 16)">
          <path d="M11 17.4V6.3a2.3 2.3 0 0 1 4.6 0v6.9a2.1 2.1 0 0 1 4.2.4v.7a2.05 2.05 0 0 1 4.1.5v.7a1.95 1.95 0 0 1 3.9.4v5c0 5-3.2 8.1-8 8.1h-1.6c-2.8 0-4.7-1-6.3-3.1l-5.5-6.1c-.9-1.2-.7-2.6.3-3.3 1-.7 2.3-.4 3.1.4z" />
        </g>
      </svg>
      {shown.touch ? "Swipe to swap" : "Drag to swap"}
    </div>
  );
}
