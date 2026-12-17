import { Caveat } from "next/font/google";
import Link from "next/link";
import type { CSSProperties } from "react";
import type { AuthMode } from "./AccountDialog";

const hand = Caveat({ subsets: ["latin"], weight: ["600"], display: "swap" });

interface Props {
  /** False while accounts are not set up on this site. */
  available: boolean;
  onAuth: (mode: AuthMode) => void;
}

// The scene is laid out in "cqw", hundredths of its own width, so it scales as one picture.
// Every moving piece is drawn at its final place; its animation starts it inside the wardrobe.
// With reduced motion the animations are off, which leaves exactly the final outfit.
interface Box {
  x: number;
  y: number;
  w: number;
}
interface Piece {
  file: string;
  /** Where it hangs (or stands) in the wardrobe, then where it settles on the card. */
  from: Box;
  to: Box;
  /** When it leaves the wardrobe, in seconds, and a little turn on the way. */
  delay: number;
  turn: number;
}

// Decorative example garments from /public/welcome (credited on /credits). Never anyone's wardrobe.
// A classic, easy-to-wear set, so it reads as a starting point rather than one taste.
const OUTFIT: Piece[] = [
  { file: "jacket", from: { x: 16.6, y: 25.6, w: 7.8 }, to: { x: 40.5, y: 20, w: 20 }, delay: 1.55, turn: -6 },
  { file: "trousers", from: { x: 32.4, y: 25.6, w: 6.2 }, to: { x: 57.5, y: 40, w: 15.5 }, delay: 1.75, turn: 5 },
  { file: "top", from: { x: 24.4, y: 25.6, w: 8 }, to: { x: 53.5, y: 22, w: 21 }, delay: 1.65, turn: 4 },
  { file: "shoes", from: { x: 29.5, y: 69.8, w: 8.5 }, to: { x: 50.5, y: 68.5, w: 20 }, delay: 1.95, turn: -3 },
  { file: "handbag", from: { x: 11, y: 66.6, w: 7 }, to: { x: 76, y: 50, w: 14.5 }, delay: 2.1, turn: 8 },
];
// These stay on the rail, so the wardrobe still looks lived in.
const STAYING = [
  { file: "trench", x: 8.9, y: 25.6, w: 7.4 },
  { file: "dress", x: 38.6, y: 25.6, w: 5 },
];
// Hanger hooks along the rail, in wardrobe units (0 to 440 wide).
const HOOKS = [86, 165, 244, 315, 371];

const at = ({ x, y, w }: Box) => ({ left: `${x}cqw`, top: `${y}cqw`, width: `${w}cqw` });

/** A card with a wavy edge, like a cut-out lookbook page. */
function scallop(w: number, h: number, r: number) {
  const nx = Math.round((w - 2 * r) / (2 * r));
  const ny = Math.round((h - 2 * r) / (2 * r));
  const sx = (w - 2 * r) / nx;
  const sy = (h - 2 * r) / ny;
  let d = `M${r},${r}`;
  for (let i = 0; i < nx; i++) d += ` a${sx / 2},${r} 0 0 1 ${sx},0`;
  for (let i = 0; i < ny; i++) d += ` a${r},${sy / 2} 0 0 1 0,${sy}`;
  for (let i = 0; i < nx; i++) d += ` a${sx / 2},${r} 0 0 1 ${-sx},0`;
  for (let i = 0; i < ny; i++) d += ` a${r},${sy / 2} 0 0 1 0,${-sy}`;
  return d + "Z";
}
const CARD = scallop(630, 800, 13);

/** What signed-out visitors see. Nothing from any wardrobe is shown here. */
export function Welcome({ available, onAuth }: Props) {
  return (
    <div className="welcome-page">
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
            <h2>
              Your wardrobe,
              <br />
              one tap <em>away.</em>
            </h2>
            <p className="welcome-lede">Keep all your clothes in one place, put outfits together, and see how a piece looks on you.</p>
            {available ? (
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
            )}
            <p className="welcome-features">Organize your wardrobe · Save outfits · Try on a garment</p>
          </div>

          <div
            className="scene"
            role="img"
            aria-label="A wardrobe opens, and a navy blazer, a white T-shirt, blue jeans, white sneakers and a brown handbag come out to form an outfit"
          >
            <div className="wardrobe">
              <svg className="wardrobe-body" viewBox="0 0 440 800" aria-hidden="true">
                <path className="wd-crown" d="M20 108 Q20 70 70 62 Q140 50 175 22 Q220 0 265 22 Q300 50 370 62 Q420 70 420 108Z" />
                <path className="wd-line" d="M190 52 q-28 -2 -26 -20 q3 -12 16 -8 M250 52 q28 -2 26 -20 q-3 -12 -16 -8 M205 50 q15 -18 30 0" />
                <rect className="wd-wood" x="12" y="104" width="416" height="22" rx="4" />
                <rect className="wd-wood" x="22" y="124" width="396" height="606" />
                <rect className="wd-inside" x="44" y="140" width="352" height="552" rx="3" />
                <rect className="wd-shelf" x="44" y="680" width="352" height="12" />
                <line className="wd-rail" x1="52" y1="178" x2="388" y2="178" />
                {HOOKS.map((x) => (
                  <path key={x} className="wd-hook" d={`M${x} 178 v8 q0 6 -6 6 M${x - 26} 210 L${x} 190 L${x + 26} 210 Z`} />
                ))}
                <rect className="wd-wood" x="12" y="728" width="416" height="22" rx="4" />
                <path className="wd-wood" d="M34 750 h52 q-4 30 -20 46 h-12 q-16 -16 -20 -46Z M354 750 h52 q-4 30 -20 46 h-12 q-16 -16 -20 -46Z" />
                <path className="wd-line" d="M150 739 q70 -10 140 0" />
              </svg>
              {STAYING.map((p) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={p.file} className="hanging" src={`/welcome/${p.file}.webp`} alt="" draggable={false} style={at({ x: p.x - 4, y: p.y - 6, w: p.w })} />
              ))}
              <div className="door left">
                <span className="knob" />
              </div>
              <div className="door right">
                <span className="knob" />
              </div>
            </div>

            <div className="lookcard">
              <svg viewBox="0 0 630 800" aria-hidden="true">
                <path className="card-paper" d={CARD} />
                <path className="rack" pathLength={1} d="M70 122 Q320 112 560 124 M92 122 L86 700 M540 124 L548 700 M60 700 h70 M510 700 h76" />
                <circle className="wheel" cx="64" cy="712" r="11" />
                <circle className="wheel" cx="126" cy="712" r="11" />
                <circle className="wheel" cx="512" cy="712" r="11" />
                <circle className="wheel" cx="584" cy="712" r="11" />
              </svg>
              <span className="tape" />
              <p className={`card-title ${hand.className}`}>the everyday edit</p>
              <p className={`card-note ${hand.className}`}>easy layers, on repeat</p>
            </div>

            {OUTFIT.map((p, i) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                key={p.file}
                className={`piece piece-${p.file}`}
                src={`/welcome/${p.file}.webp`}
                alt=""
                draggable={false}
                style={
                  {
                    ...at(p.to),
                    zIndex: 10 + i,
                    "--sx": `${p.from.x - p.to.x}cqw`,
                    "--sy": `${p.from.y - p.to.y}cqw`,
                    "--ss": p.from.w / p.to.w,
                    "--turn": `${p.turn}deg`,
                    "--delay": `${p.delay}s`,
                  } as CSSProperties
                }
              />
            ))}
          </div>
        </section>

        <footer className="welcome-foot">
          <Link href="/credits">Credits</Link>
        </footer>
      </main>
    </div>
  );
}
