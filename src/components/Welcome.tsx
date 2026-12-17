"use client";

import Link from "next/link";
import { useEffect, useState, type CSSProperties } from "react";
import type { AuthMode } from "./AccountDialog";

interface Props {
  /** False while accounts are not set up on this site. */
  available: boolean;
  onAuth: (mode: AuthMode) => void;
}

const FEATURES = ["Organize your wardrobe", "Save outfits", "Try on a garment"];

interface Piece {
  file: string;
  /** Position on the card's 4:5 board, in percent of its width (x, w) and height (y). */
  x: number;
  y: number;
  w: number;
}

// Decorative example looks built from fixed files in /public/welcome (credited on /credits).
// They never show anyone's wardrobe. To use other photos, replace the files with cutouts on a
// transparent background; pieces are listed back to front.
const LOOKS: { name: string; label: string; pieces: Piece[] }[] = [
  {
    name: "Navy & denim",
    label: "A navy blazer behind a white T-shirt, blue jeans and white sneakers",
    pieces: [
      { file: "jacket", x: 7, y: 2.5, w: 37 },
      { file: "top", x: 34, y: 6, w: 44 },
      { file: "trousers", x: 39.5, y: 36.5, w: 33 },
      { file: "shoes", x: 36, y: 82, w: 40 },
    ],
  },
  {
    name: "Trench season",
    label: "A beige trench coat behind a linen shirt, gray trousers, brown oxfords and a leather handbag",
    pieces: [
      { file: "trench", x: 5, y: 2, w: 33 },
      { file: "shirt", x: 29, y: 1, w: 35 },
      { file: "gray-trousers", x: 35, y: 41, w: 29 },
      { file: "handbag", x: 64, y: 46, w: 31 },
      { file: "oxfords", x: 36, y: 77.5, w: 26 },
    ],
  },
  {
    name: "The red edit",
    label: "A red dress with a black hat, a blue tote and white sneakers",
    pieces: [
      { file: "hat", x: 6, y: 9, w: 31 },
      { file: "dress", x: 35, y: 2, w: 30 },
      { file: "tote", x: 66, y: 36, w: 26 },
      { file: "shoes", x: 31, y: 80, w: 38 },
    ],
  },
];

// The garments that scroll past in the strip under the hero.
const STRIP = ["jacket", "dress", "handbag", "top", "trench", "oxfords", "hat", "trousers", "tote", "shoes"];

const ROTATE_MS = 4200;
const pad = (n: number) => String(n).padStart(2, "0");

/** What signed-out visitors see. Nothing from any wardrobe is shown here. */
export function Welcome({ available, onAuth }: Props) {
  const [front, setFront] = useState(0);
  const [paused, setPaused] = useState(false);
  const [hovered, setHovered] = useState(false);

  useEffect(() => {
    // Turns to the next look on its own, unless the visitor asked for less motion.
    if (paused || hovered || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(() => {
      if (!document.hidden) setFront((f) => (f + 1) % LOOKS.length);
    }, ROTATE_MS);
    return () => clearInterval(timer);
  }, [paused, hovered]);

  const actions = available ? (
    <div className="welcome-actions">
      <button type="button" className="btn btn-accent" onClick={() => onAuth("up")}>
        Create account
      </button>
      <button type="button" className="btn btn-ghost" onClick={() => onAuth("in")}>
        Sign in
      </button>
    </div>
  ) : (
    <p className="muted">Accounts are not available yet. Please check back soon.</p>
  );

  return (
    <div className={`welcome-page ${paused ? "still" : ""}`}>
      <header className="site-header welcome-header">
        <h1>Wardrobe AI</h1>
        {available && (
          <button type="button" className="btn btn-ghost btn-small" onClick={() => onAuth("in")}>
            Sign in
          </button>
        )}
      </header>
      <main className="welcome">
        <section className="welcome-hero">
          <div className="welcome-text">
            <p className="eyebrow">
              <span>Lookbook</span> Vol. 01
            </p>
            <h2>
              <span className="line">
                <span>Your wardrobe,</span>
              </span>
              <span className="line">
                <span>
                  one tap <em>away.</em>
                </span>
              </span>
            </h2>
            <p className="welcome-lede">Keep all your clothes in one place, put outfits together, and see how a piece looks on you.</p>
            {actions}
          </div>

          <section
            className="lookbook"
            aria-label="Example looks"
            onPointerEnter={() => setHovered(true)}
            onPointerLeave={() => setHovered(false)}
          >
            <div className="lookbook-stage">
              {LOOKS.map((look, i) => {
                const place = (i - front + LOOKS.length) % LOOKS.length;
                return (
                  <figure key={look.name} className={`look-card place-${place}`} role="img" aria-label={look.label} aria-hidden={place !== 0}>
                    <div className="board">
                      {look.pieces.map((p, at) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={p.file}
                          src={`/welcome/${p.file}.webp`}
                          alt=""
                          draggable={false}
                          style={{ left: `${p.x}%`, top: `${p.y}%`, width: `${p.w}%`, "--i": at } as CSSProperties}
                        />
                      ))}
                    </div>
                    <figcaption>
                      <span>Look {pad(i + 1)}</span>
                      {look.name}
                    </figcaption>
                  </figure>
                );
              })}
              <svg className="stamp" viewBox="0 0 100 100" aria-hidden="true">
                <defs>
                  <path id="stamp-ring" d="M50,50 m-37,0 a37,37 0 1,1 74,0 a37,37 0 1,1 -74,0" />
                </defs>
                <text>
                  <textPath href="#stamp-ring">Styled for you · Wardrobe AI · Styled for you · Wardrobe AI ·</textPath>
                </text>
                <circle cx="50" cy="50" r="5" />
              </svg>
            </div>
            <div className="lookbook-controls">
              {LOOKS.map((look, i) => (
                <button
                  key={look.name}
                  type="button"
                  className={i === front ? "on" : ""}
                  aria-label={`Show look ${i + 1}: ${look.name}`}
                  aria-pressed={i === front}
                  onClick={() => setFront(i)}
                />
              ))}
              <button type="button" className="motion" onClick={() => setPaused((p) => !p)}>
                {paused ? "Play" : "Pause"}
              </button>
            </div>
          </section>
        </section>

        <div className="strip">
          {[0, 1].map((copy) => (
            <ul key={copy} className="strip-run" aria-label={copy ? undefined : "What you can do"} aria-hidden={copy === 1}>
              {FEATURES.map((f, i) => (
                <li key={f}>
                  <span>{f}</span>
                  {STRIP.slice(i * 3, i * 3 + 3).map((file) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={file} src={`/welcome/${file}.webp`} alt="" draggable={false} />
                  ))}
                </li>
              ))}
            </ul>
          ))}
        </div>

        <footer className="welcome-foot">
          <Link href="/credits">Credits</Link>
        </footer>
      </main>
    </div>
  );
}
