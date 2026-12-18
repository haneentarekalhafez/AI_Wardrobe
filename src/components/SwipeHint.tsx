"use client";

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";

export interface SwipeHintHandle {
  /** Points at this row. Nothing changes if the hint is already there. */
  show: (track: HTMLElement) => void;
  /** Points at the piece with the most room beside it. False while none is loaded and in view. */
  introduce: () => boolean;
  /** A swipe started: the hint goes at once. */
  dismiss: () => void;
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
export function photoBox(img: HTMLImageElement): Box {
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
 * The best spot right beside the piece: never over its photo, and over as little of the others as
 * possible. Nothing if the photo is not loaded, or most of it is out of view.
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
      const cost = overlap(box, item) * 50 + covered * 0.5 + (dx + dy) * 25 + (Math.max(dx, dy) < 4 ? 400 : 0) + offCentre;
      if (!best || cost < best.cost) best = { cost, x, y };
    }
  }
  return best && { cost: best.cost, inView, left: best.x - area.left, top: best.y - area.top };
}

/**
 * A small hand beside a piece that swipes sideways once, with a trail behind its finger, and
 * fades away. It only demonstrates: the piece stays, and the hint never takes the gesture.
 */
export function SwipeHint({ ref }: { ref?: Ref<SwipeHintHandle> }) {
  const el = useRef<HTMLDivElement>(null);
  const home = useRef<HTMLSpanElement>(null);
  // `n` starts the animation again for every hint.
  const [shown, setShown] = useState<{ n: number; track: HTMLElement; leaving: boolean } | null>(null);
  const count = useRef(0);

  useImperativeHandle(ref, () => ({
    show: (track) => setShown((s) => (s?.track === track && !s.leaving ? s : { n: ++count.current, track, leaving: false })),
    introduce() {
      const body = home.current?.parentElement;
      if (!body) return false;
      const spots = [...body.querySelectorAll<HTMLElement>(".swipe-track[data-more]")].flatMap((track) => {
        const spot = spotFor(body, track, 150, 68); // about the size of the hint
        return spot && spot.inView > 0.9 ? [{ track, cost: spot.cost }] : [];
      });
      if (!spots.length) return false;
      const { track } = spots.reduce((a, b) => (b.cost < a.cost ? b : a));
      setShown({ n: ++count.current, track, leaving: false });
      return true;
    },
    dismiss: () => setShown(null),
  }));
  const n = shown?.n;
  const track = shown?.track;
  useLayoutEffect(() => {
    const hint = el.current;
    if (!track || !hint) return;
    const spot = spotFor(hint.parentElement!, track, hint.offsetWidth, hint.offsetHeight);
    hint.style.visibility = spot ? "" : "hidden";
    if (spot) Object.assign(hint.style, { left: `${spot.left}px`, top: `${spot.top}px` });
  }, [n, track]);
  useEffect(() => {
    if (!n) return;
    const leave = setTimeout(() => setShown((s) => (s?.n === n ? { ...s, leaving: true } : s)), 2600);
    const gone = setTimeout(() => setShown((s) => (s?.n === n ? null : s)), 3100);
    return () => {
      clearTimeout(leave);
      clearTimeout(gone);
    };
  }, [n]);

  if (!shown) return <span ref={home} hidden />;
  return (
    // Screen readers already hear this from the row's own label.
    <div key={n} ref={el} className={`swipe-hint ${shown.leaving ? "leaving" : ""}`} aria-hidden>
      <span className="hint-motion">
        <span className="hint-trail" />
        <svg className="hint-hand" viewBox="0 0 32 32">
          <g transform="rotate(-35 16 16)">
            <path d="M11 17.4V6.3a2.3 2.3 0 0 1 4.6 0v6.9a2.1 2.1 0 0 1 4.2.4v.7a2.05 2.05 0 0 1 4.1.5v.7a1.95 1.95 0 0 1 3.9.4v5c0 5-3.2 8.1-8 8.1h-1.6c-2.8 0-4.7-1-6.3-3.1l-5.5-6.1c-.9-1.2-.7-2.6.3-3.3 1-.7 2.3-.4 3.1.4z" />
            <path className="hint-lines" d="M19.8 14.3v2.6M23.9 15.5v2.1" />
          </g>
        </svg>
      </span>
      Swipe for more options
    </div>
  );
}
