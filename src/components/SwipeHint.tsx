"use client";

import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from "react";

export interface SwipeHintHandle {
  /** The user touched (or with a mouse, pressed) a row that has other pieces. */
  show: (track: HTMLElement, mouse: boolean) => void;
  /** A swipe started. */
  hide: () => void;
  /** A swipe changed the piece: the hint is not needed any more. */
  learned: () => void;
}

/** Remembered in this browser once the user has swiped. */
const KEY = "wardrobe-swipe-learned";
let learnedHere = false;
function hasLearned() {
  try {
    return learnedHere || localStorage.getItem(KEY) === "1";
  } catch {
    return learnedHere;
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

/** The best spot right beside the piece: never over its photo, and over as little of the others as possible. */
function place(hint: HTMLElement, track: HTMLElement) {
  const body = hint.parentElement!;
  const own = track.querySelector<HTMLImageElement>(".current img");
  if (!own) return;
  const area = body.getBoundingClientRect();
  const item = photoBox(own);
  const others = [...body.querySelectorAll<HTMLImageElement>(".swipe-item.current img")].filter((x) => x !== own).map(photoBox);
  others.push(...[...body.querySelectorAll(".extra-empty")].map((x) => x.getBoundingClientRect()));
  // Only the part between the look buttons and the + Add Item bar can be seen.
  const top = Math.max(area.top, document.querySelector(".canvas-head")?.getBoundingClientRect().bottom ?? 0);
  const bottom = Math.min(area.bottom, document.querySelector(".add-bar")?.getBoundingClientRect().top ?? window.innerHeight);
  const { offsetWidth: w, offsetHeight: h } = hint;
  let best = { cost: Infinity, x: area.left, y: top };
  for (let y = top + 2; y + h <= bottom; y += 6) {
    for (let x = area.left + 4; x + w <= area.right - 4; x += 6) {
      const box = { left: x, top: y, right: x + w, bottom: y + h };
      const dx = Math.max(0, item.left - box.right, box.left - item.right);
      const dy = Math.max(0, item.top - box.bottom, box.top - item.bottom);
      const covered = others.reduce((sum, o) => sum + overlap(box, o), 0);
      const offCentre = Math.hypot(box.left + box.right - item.left - item.right, box.top + box.bottom - item.top - item.bottom) / 2;
      const cost = overlap(box, item) * 50 + covered * 0.5 + (dx + dy) * 25 + (Math.max(dx, dy) < 4 ? 400 : 0) + offCentre;
      if (cost < best.cost) best = { cost, x, y };
    }
  }
  hint.style.left = `${best.x - area.left}px`;
  hint.style.top = `${best.y - area.top}px`;
}

/** A small hand beside a piece that slides left and right once, to show that the piece can be swiped. */
export function SwipeHint({ ref }: { ref?: Ref<SwipeHintHandle> }) {
  const el = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<{ n: number; track: HTMLElement; mouse: boolean } | null>(null);
  const [on, setOn] = useState(false);

  useImperativeHandle(ref, () => ({
    show(track, mouse) {
      if (hasLearned()) return;
      setShown((s) => ({ n: (s?.n ?? 0) + 1, track, mouse }));
      setOn(true);
    },
    hide: () => setOn(false),
    learned() {
      setOn(false);
      learnedHere = true;
      try {
        localStorage.setItem(KEY, "1");
      } catch {
        // Storage is blocked: remembered until the page closes.
      }
    },
  }));
  useLayoutEffect(() => {
    if (shown && el.current) place(el.current, shown.track);
  }, [shown]);
  useEffect(() => {
    if (!on) return;
    const timer = setTimeout(() => setOn(false), 3200);
    return () => clearTimeout(timer);
  }, [on, shown]);

  if (!shown) return null;
  return (
    // Screen readers already hear this from the row's own label.
    <div ref={el} className={`swipe-hint ${on ? "on" : ""}`} aria-hidden>
      <svg key={shown.n} viewBox="0 0 24 24">
        <path d="M9 11.5V4.6a1.6 1.6 0 0 1 3.2 0v5.2l5 .9a2.4 2.4 0 0 1 2 2.7l-.7 4.6a3.4 3.4 0 0 1-3.4 2.9h-3a4 4 0 0 1-3.1-1.5l-4-5a1.5 1.5 0 0 1 2.2-2z" />
      </svg>
      <span>{shown.mouse ? "Drag" : "Swipe"} for more options</span>
    </div>
  );
}
