"use client";

import { useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Account } from "@/lib/useAccount";

interface Props {
  account: Account | null;
  /** Shown first, for example when a confirmation link has expired. */
  notice?: string;
  onClose: () => void;
}

const GENERIC = "That didn't work. Check your connection and try again.";
const MESSAGES: Record<string, string> = {
  invalid_credentials: "That email and password don't match an account.",
  email_not_confirmed: "Confirm your email first. Open the link we sent you, then sign in.",
  user_already_exists: "This email already has an account. Sign in instead.",
  email_exists: "This email already has an account. Sign in instead.",
  weak_password: "Choose a longer or less common password.",
  validation_failed: "Enter a valid email address.",
  email_address_invalid: "Enter a valid email address.",
  email_address_not_authorized: "We can't send a confirmation to this email address yet.",
  over_email_send_rate_limit: "Too many confirmation emails were sent. Try again in an hour.",
  over_request_rate_limit: "Too many attempts. Wait a few minutes and try again.",
  signup_disabled: "New accounts are closed right now.",
};

/** Sign in, create an account or, when signed in, sign out. */
export function AccountDialog({ account, notice, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<"in" | "up">("in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [working, setWorking] = useState(false);
  const [error, setError] = useState<string | null>(notice ?? null);
  const [sentTo, setSentTo] = useState<string | null>(null);

  useEffect(() => {
    const d = dialogRef.current;
    if (d && !d.open) d.showModal();
  }, []);

  async function submit() {
    if (!supabase || working) return;
    setWorking(true);
    setError(null);
    const credentials = { email: email.trim(), password };
    try {
      if (mode === "in") {
        const { error: e } = await supabase.auth.signInWithPassword(credentials);
        if (e) throw e;
        onClose();
      } else {
        const { data, error: e } = await supabase.auth.signUp({
          ...credentials,
          options: { emailRedirectTo: window.location.origin, data: { name: name.trim() } },
        });
        if (e) throw e;
        if (data.session) onClose();
        // With email confirmation on, an existing address is reported this way.
        else if (data.user && !data.user.identities?.length) setError(MESSAGES.user_already_exists);
        else setSentTo(credentials.email);
      }
    } catch (e) {
      setError(MESSAGES[(e as { code?: string }).code ?? ""] ?? GENERIC);
    } finally {
      setWorking(false);
    }
  }

  const title = account ? "Your account" : sentTo ? "Check your email" : mode === "in" ? "Sign in" : "Create an account";
  return (
    <dialog ref={dialogRef} className="dialog account-dialog" onClose={onClose} aria-labelledby="account-title">
      <div className="dialog-inner">
        <header className="dialog-head">
          <h2 id="account-title">{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            ×
          </button>
        </header>

        {account ? (
          <>
            <p>Signed in as {account.email}</p>
            <button
              type="button"
              className="btn btn-ghost wide"
              onClick={async () => {
                // Only this device: other devices stay signed in.
                await supabase?.auth.signOut({ scope: "local" });
                onClose();
              }}
            >
              Sign out
            </button>
          </>
        ) : sentTo ? (
          <p>We sent a confirmation link to {sentTo}. Open it to finish creating your account.</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <p className="muted">Your wardrobe and saved looks, on every device.</p>
            {mode === "up" && (
              <label className="field">
                <span>Name</span>
                <input name="name" autoComplete="given-name" required maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
              </label>
            )}
            <label className="field">
              <span>Email</span>
              <input name="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
            </label>
            <label className="field">
              <span>Password</span>
              <input
                name="password"
                type="password"
                autoComplete={mode === "in" ? "current-password" : "new-password"}
                minLength={mode === "up" ? 8 : undefined}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
              {mode === "up" && <small className="muted">At least 8 characters</small>}
            </label>
            {error && (
              <p className="error-text" role="alert">
                {error}
              </p>
            )}
            <button type="submit" className="btn btn-accent wide" disabled={working}>
              {working ? "One moment…" : title}
            </button>
            <p className="account-switch">
              {mode === "in" ? "New here? " : "Already have an account? "}
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  setMode(mode === "in" ? "up" : "in");
                  setError(null);
                }}
              >
                {mode === "in" ? "Create an account" : "Sign in"}
              </button>
            </p>
          </form>
        )}
      </div>
    </dialog>
  );
}
