"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cloudStore } from "@/lib/cloud";
import { supabase } from "@/lib/supabase";
import { useAccount, type Account } from "@/lib/useAccount";
import { AccountDialog, type AuthMode } from "./AccountDialog";
import { Welcome } from "./Welcome";
import { Workspace } from "./Workspace";

const TABS = [
  { id: "wardrobe", label: "My Wardrobe" },
  { id: "outfit", label: "Outfits" },
  { id: "tryon", label: "Virtual Try-On" },
] as const;
export type TabId = (typeof TABS)[number]["id"];

export function WardrobeApp() {
  const account = useAccount();
  const [authDialog, setAuthDialog] = useState<{ mode: AuthMode; notice?: string } | null>(null);

  useEffect(() => {
    // A confirmation link that no longer works comes back with the reason in the address.
    if (!window.location.hash.includes("error_code=")) return;
    window.history.replaceState(null, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the address once, after hydration
    setAuthDialog({ mode: "in", notice: "That link has expired or was already used. Sign in, or create the account again." });
  }, []);

  return (
    <>
      {account === undefined ? (
        <>
          <header className="site-header">
            <h1>Wardrobe AI</h1>
          </header>
          <main>
            <p className="muted">Loading…</p>
          </main>
        </>
      ) : account ? (
        // A fresh screen per account: nothing from the previous one stays on screen.
        <SignedIn key={account.id} account={account} />
      ) : (
        <Welcome available={!!supabase} onAuth={(mode) => setAuthDialog({ mode })} />
      )}

      {authDialog && !account && (
        <AccountDialog initialMode={authDialog.mode} notice={authDialog.notice} onClose={() => setAuthDialog(null)} />
      )}
    </>
  );
}

function SignedIn({ account }: { account: Account }) {
  // Every sign-in starts on My Wardrobe.
  const [tab, setTab] = useState<TabId>("wardrobe");
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const store = useMemo(() => cloudStore(supabase!, account.id), [account.id]);

  useEffect(() => {
    if (!menuOpen) return;
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", close);
    };
  }, [menuOpen]);

  function go(next: TabId) {
    setTab(next);
    window.scrollTo(0, 0);
  }

  return (
    <>
      <header className="site-header">
        <h1>Wardrobe AI</h1>
        <nav className="tabs" aria-label="Main">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              aria-current={tab === t.id ? "page" : undefined}
              className={tab === t.id ? "on" : ""}
              onClick={() => go(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>
        <div className="account-menu" ref={menuRef}>
          <button type="button" className="account-btn" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
            Welcome, {account.name}
            <svg viewBox="0 0 12 8" aria-hidden>
              <path d="M1 1.5l5 5 5-5" />
            </svg>
          </button>
          {menuOpen && (
            <div className="account-pop">
              <p className="muted">{account.email}</p>
              <p>
                <a href="/credits">Credits and source code</a>
              </p>
              <button
                type="button"
                className="btn btn-ghost wide"
                onClick={() => {
                  setMenuOpen(false);
                  // Only this device: other devices stay signed in. The welcome page replaces
                  // this screen as soon as the session is gone.
                  void supabase!.auth.signOut({ scope: "local" });
                }}
              >
                Sign out
              </button>
            </div>
          )}
        </div>
      </header>
      <Workspace store={store} tab={tab} go={go} />
    </>
  );
}
