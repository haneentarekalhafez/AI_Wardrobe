"use client";

import { useEffect, useState } from "react";
import { supabase } from "./supabase";

export interface Account {
  id: string;
  email: string;
}

/** undefined while the saved session is being checked, null when signed out. */
export function useAccount(): Account | null | undefined {
  const [account, setAccount] = useState<Account | null | undefined>(supabase ? undefined : null);
  useEffect(() => {
    if (!supabase) return;
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user;
      // Keep the same object when only the token was refreshed, so nothing on screen reloads.
      setAccount((old) => (!user ? null : old?.id === user.id ? old : { id: user.id, email: user.email ?? "" }));
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return account;
}
