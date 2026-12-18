"use client";

import { useEffect, useRef, useState } from "react";
import { SLOT_LABEL, type Slot } from "@/lib/labels";
import type { Garment } from "@/lib/store";
import { useObjectUrl } from "@/lib/useObjectUrl";
import { photoBox } from "./SwipeHint";

interface Props {
  slot: Slot;
  /** The place this row fills, when it is not the slot itself (one accessory type, "Extra:Scarf"). */
  slotKey?: string;
  /** The row's own name, when it is not the slot's (an accessory type). */
  label?: { one: string; all: string };
  items: Garment[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
  onAdd: () => void;
  /** Version for pieces beside the outfit. */
  compact?: boolean;
  /** The mouse is over the piece, or a finger touched it, or it got keyboard focus, and there are others to swipe to. */
  onHint?: (track: HTMLElement) => void;
  /** A swipe started, or changed the piece (or a touch turned into scrolling). */
  onSwipe?: () => void;
}


const isShort = (g: Garment) => g.type === "Shorts" || g.type === "Skirt";

function Piece({ garment }: { garment: Garment }) {
  // Prefer the cutout unless the user chose to keep this photo's background.
  const useCutout = !!garment.cutout && !garment.keepOriginal;
  const url = useObjectUrl(useCutout ? garment.cutout : garment.display);
  // eslint-disable-next-line @next/next/no-img-element
  return url && <img src={url} alt={garment.name} draggable={false} className={useCutout ? "" : "photo"} />;
}

/**
 * One garment row, with no buttons: swipe it on a phone, drag it with the mouse, scroll sideways
 * with a trackpad, or use the arrow keys once it has focus. Only the chosen piece shows; the next
 * one slides in during a swipe.
 */
export function SwipeRow({ slot, slotKey = slot, label = SLOT_LABEL[slot], items, selectedId, onSelect, onAdd, compact, onHint, onSwipe }: Props) {
  const start = useRef<{ x: number; width: number; dragging: boolean } | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const track = useRef<HTMLDivElement>(null);
  const name = `swipe-row ${slot.toLowerCase()} ${compact ? "compact" : ""}`;

  const index = Math.max(0, items.findIndex((g) => g.id === selectedId));
  const active = items[index];
  const go = (step: number) => {
    const next = items[index + step];
    if (!next) return;
    setHovered(true);
    onSwipe?.();
    onSelect(next.id);
  };
  // One hint each time the mouse comes over the piece; none while it stays there, or after a swipe.
  // (An attribute on the row, since it never changes what is rendered.)
  const setHovered = (on: boolean) => track.current?.toggleAttribute("data-hovered", on);
  const offer = () => {
    if (items.length > 1 && track.current) onHint?.(track.current);
  };
  const latest = useRef(go);
  useEffect(() => {
    latest.current = go;
  });

  // A sideways trackpad scroll (or Shift + mouse wheel) moves one piece per gesture. Up and down
  // still scroll the page. React's own wheel listener is passive, so this one is added here.
  const hasTrack = !!active;
  useEffect(() => {
    const el = track.current;
    if (!el) return;
    let sum = 0;
    let last = 0;
    let moved = false;
    const onWheel = (e: WheelEvent) => {
      const dx = e.deltaX || (e.shiftKey ? e.deltaY : 0);
      if (Math.abs(dx) <= Math.abs(e.shiftKey ? 0 : e.deltaY)) return;
      e.preventDefault();
      // A pause ends the gesture (and its momentum); until then one step is enough.
      if (e.timeStamp - last > 180) {
        sum = 0;
        moved = false;
      }
      last = e.timeStamp;
      if (moved) return;
      sum += dx;
      if (Math.abs(sum) >= 40) {
        moved = true;
        latest.current(sum > 0 ? 1 : -1);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [hasTrack]);

  if (!active) {
    return (
      <div className={`${name} empty-row`} data-slot={slotKey}>
        <p>{label.all.replace("All ", "No ")} yet</p>
        <button type="button" className="btn btn-ghost btn-small" onClick={onAdd}>
          Add item
        </button>
      </div>
    );
  }

  const end = () => {
    const s = start.current;
    start.current = null;
    if (drag !== null && s && Math.abs(drag) > s.width * 0.12) go(drag < 0 ? 1 : -1);
    setDrag(null);
  };

  return (
    <div className={`${name} ${isShort(active) ? "short" : ""}`} data-slot={slotKey} role="group" aria-label={label.all.replace("All ", "")}>
      <div
        ref={track}
        className={`swipe-track ${drag === null ? "" : "dragging"}`}
        tabIndex={items.length > 1 ? 0 : -1}
        aria-label={items.length > 1 ? `${active.name}. Swipe or use the arrow keys for another ${label.one}.` : active.name}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
            e.preventDefault();
            go(e.key === "ArrowRight" ? 1 : -1);
          }
        }}
        // Pieces the hint may point at when the screen opens.
        data-more={items.length > 1 || undefined}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && offer()}
        onPointerLeave={() => setHovered(false)}
        onPointerDown={(e) => {
          if (e.pointerType !== "mouse") offer();
          if (e.button === 0) start.current = { x: e.clientX, width: e.currentTarget.clientWidth, dragging: false };
        }}
        onPointerMove={(e) => {
          const s = start.current;
          if (!s) {
            // The row is wider than its piece: only the photo itself counts.
            const photo = e.pointerType === "mouse" && !e.currentTarget.hasAttribute("data-hovered") && e.currentTarget.querySelector<HTMLImageElement>(".current img");
            const box = photo && photoBox(photo);
            if (box && e.clientX >= box.left && e.clientX <= box.right && e.clientY >= box.top && e.clientY <= box.bottom) {
              setHovered(true);
              offer();
            }
            return;
          }
          const dx = e.clientX - s.x;
          if (!s.dragging && Math.abs(dx) < 8) return;
          if (!s.dragging) {
            s.dragging = true;
            setHovered(true);
            onSwipe?.();
            e.currentTarget.setPointerCapture(e.pointerId);
          }
          // Resist at both ends of the row.
          setDrag(items[index + (dx < 0 ? 1 : -1)] ? dx : dx / 4);
        }}
        onPointerUp={end}
        onPointerCancel={() => {
          start.current = null;
          setDrag(null);
          onSwipe?.();
        }}
      >
        {items.map((g, i) => {
          const offset = i - index;
          if (Math.abs(offset) > 2) return null;
          // The piece being swiped to fades in as it slides; at rest it is hidden.
          const incoming = drag !== null && offset === (drag < 0 ? 1 : -1);
          return (
            <div
              key={g.id}
              className={`swipe-item ${offset < 0 ? "peek before" : offset ? "peek after" : "current"} ${isShort(g) ? "short" : ""}`}
              aria-hidden={offset !== 0}
              style={{
                opacity: incoming ? Math.min(1, Math.abs(drag) / 60) : undefined,
                transform: `translateX(calc(-50% + var(--step) * ${offset} + ${drag ?? 0}px))`,
              }}
            >
              <Piece garment={g} />
            </div>
          );
        })}
      </div>

      <span className="sr-only" aria-live="polite">
        {active.name}, {index + 1} of {items.length}
      </span>
    </div>
  );
}
