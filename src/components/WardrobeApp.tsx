"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { cloudStore } from "@/lib/cloud";
import { deviceStore } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { useAccount } from "@/lib/useAccount";
import { AccountDialog } from "./AccountDialog";
import { Workspace } from "./Workspace";

const TABS = [
  { id: "wardrobe", label: "My Wardrobe" },
  { id: "outfit", label: "Outfits" },
  { id: "tryon", label: "Virtual Try-On" },
] as const;
export type TabId = (typeof TABS)[number]["id"];

export function WardrobeApp() {
  const account = useAccount();
  const [tab, setTab] = useState<TabId>("wardrobe");
  const [accountDialog, setAccountDialog] = useState<{ notice?: string } | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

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

  const cloud = useMemo(() => (supabase && account ? cloudStore(supabase, account.id) : null), [account]);

  useEffect(() => {
    // A confirmation link that no longer works comes back with the reason in the address.
    if (!window.location.hash.includes("error_code=")) return;
    window.history.replaceState(null, "", window.location.pathname);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reads the address once, after hydration
    setAccountDialog({ notice: "That link has expired or was already used. Sign in, or create the account again." });
  }, []);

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
        {supabase && account === null && (
          <button type="button" className="account-btn" onClick={() => setAccountDialog({})}>
            Sign in
          </button>
        )}
        {account && (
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
                <button
                  type="button"
                  className="btn btn-ghost wide"
                  onClick={async () => {
                    setMenuOpen(false);
                    // Only this device: other devices stay signed in.
                    await supabase?.auth.signOut({ scope: "local" });
                  }}
                >
                  Sign out
                </button>
              </div>
            )}
          </div>
        )}
      </header>

      {account === undefined ? (
        <main>
          <p className="muted">Loading your wardrobe…</p>
        </main>
      ) : (
        // A fresh workspace per owner, so nothing from one account is left on screen for the next.
        <Workspace
          key={account?.id ?? "device"}
          store={cloud ?? deviceStore}
          cloud={cloud}
          tab={tab}
          go={go}
          onSignIn={() => setAccountDialog({})}
        />
      )}

      {accountDialog && (
        <AccountDialog account={account ?? null} notice={accountDialog.notice} onClose={() => setAccountDialog(null)} />
      )}
    </>
  );
}
