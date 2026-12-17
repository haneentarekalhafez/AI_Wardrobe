import type { AuthMode } from "./AccountDialog";

interface Props {
  /** False while accounts are not set up on this site. */
  available: boolean;
  onAuth: (mode: AuthMode) => void;
}

const FEATURES = [
  { title: "Organize your clothes", text: "Add a photo and the background is removed and the item tagged for you." },
  { title: "Build and save outfits", text: "Swap one piece at a time, get suggestions for the occasion, and keep the looks you like." },
  { title: "Try a garment on", text: "Upload a photo of yourself and see one piece from your wardrobe on you." },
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
        </section>
        <ul className="welcome-features">
          {FEATURES.map((f) => (
            <li key={f.title}>
              <strong>{f.title}</strong>
              <span>{f.text}</span>
            </li>
          ))}
        </ul>
        <footer className="site-footer">
          <span>
            Background removal by{" "}
            <a href="https://github.com/imgly/background-removal-js" target="_blank" rel="noreferrer">
              IMG.LY
            </a>{" "}
            (AGPL-3.0).{" "}
            <a href="https://github.com/haneentarekalhafez/AI_Wardrobe" target="_blank" rel="noreferrer">
              Source code
            </a>
          </span>
        </footer>
      </main>
    </>
  );
}
