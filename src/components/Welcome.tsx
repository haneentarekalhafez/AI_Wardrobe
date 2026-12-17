import Link from "next/link";
import type { AuthMode } from "./AccountDialog";

interface Props {
  /** False while accounts are not set up on this site. */
  available: boolean;
  onAuth: (mode: AuthMode) => void;
}

const FEATURES = ["Organize your wardrobe", "Save outfits", "Try on a garment"];

// A decorative outfit built from fixed files in /public/welcome. It never shows anyone's wardrobe.
// To use other photos, replace those four files with cutouts on a transparent background.
const PREVIEW = [
  { part: "jacket", alt: "" },
  { part: "top", alt: "" },
  { part: "trousers", alt: "" },
  { part: "shoes", alt: "" },
];

/** What signed-out visitors see. Nothing from any wardrobe is shown here. */
export function Welcome({ available, onAuth }: Props) {
  return (
    <>
      <header className="site-header">
        <h1>Wardrobe AI</h1>
      </header>
      <main className="welcome">
        <section className="welcome-hero">
          <div className="welcome-text">
            <h2>Your wardrobe, one tap away.</h2>
            <p>Keep all your clothes in one place, put outfits together, and see how a piece looks on you.</p>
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
            <ul className="welcome-features" aria-label="What you can do">
              {FEATURES.map((f) => (
                <li key={f}>{f}</li>
              ))}
            </ul>
          </div>
          <div className="welcome-preview" role="img" aria-label="An example outfit: a navy blazer over a white T-shirt, blue jeans and white sneakers">
            <div className="flat-lay">
              {PREVIEW.map(({ part, alt }) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img key={part} className={part} src={`/welcome/${part}.webp`} alt={alt} draggable={false} />
              ))}
            </div>
          </div>
        </section>
        <footer className="welcome-foot">
          <Link href="/credits">Credits</Link>
        </footer>
      </main>
    </>
  );
}
