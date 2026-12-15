// The browser's Supabase client. Both values are public by design: row level security
// decides what an account can reach. Never put a service-role key or database password here.

import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** null until the project is configured. The app then keeps the wardrobe in this browser only. */
export const supabase = url && key ? createClient(url, key) : null;
