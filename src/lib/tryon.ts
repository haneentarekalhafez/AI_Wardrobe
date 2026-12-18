// Which garments the virtual try-on can apply, and how each is sent.

import type { Category } from "./labels.ts";

export type TryOnCategory = "tops" | "bottoms" | "one-pieces";

// Tops, bottoms and one-pieces were checked with a real generation. The model has no category of its
// own for jackets and coats: it takes them as tops. Only the request says so; the garment stays
// Outerwear in the wardrobe. Anything else is not offered.
export const TRY_ON_CATEGORY: Partial<Record<Category, TryOnCategory>> = {
  Top: "tops",
  Bottom: "bottoms",
  "One-piece": "one-pieces",
  Outerwear: "tops",
};

export const canTryOn = (g: { category: Category }) => g.category in TRY_ON_CATEGORY;

const PREFERRED: Category[] = ["Top", "One-piece", "Bottom", "Outerwear"];

/**
 * The piece "Style Me" carries over: the one the user chose by hand (`chosen`), such as a jacket, or
 * else the outfit's exact top, or its next supported piece.
 */
export function tryOnPick<T extends { id: string; category: Category }>(outfit: T[], chosen?: string): T | undefined {
  const own = outfit.find((p) => p.id === chosen);
  if (own && canTryOn(own)) return own;
  for (const c of PREFERRED) {
    const g = outfit.find((p) => p.category === c);
    if (g) return g;
  }
}

/** What the server may answer instead of an image, and what people see for it. */
export const TRY_ON_ERRORS = {
  signed_out: { status: 401, message: "Your sign-in has ended. Sign in again to continue." },
  not_configured: { status: 503, message: "Virtual Try-On isn't available yet." },
  bad_request: { status: 400, message: "Those photos couldn't be used. Try different ones." },
  busy: { status: 409, message: "Your last try-on is still being created. Wait for it to finish." },
  user_limit: { status: 429, message: "You've used all your try-ons for today. Try again tomorrow." },
  site_limit: { status: 429, message: "Today's try-ons for this site are used up. Try again tomorrow." },
  quota: { status: 429, message: "The free try-on service has reached its limit for now. Try again in a few hours." },
  queue: { status: 503, message: "The try-on service has a long line right now. Try again in a few minutes." },
  timeout: { status: 504, message: "This took too long, so it was stopped. Try again later." },
  unavailable: { status: 503, message: "The try-on service is offline right now. Try again later." },
  failed: { status: 502, message: "The try-on service didn't return an image. It may be out of free time for today. Try again later." },
} as const;
export type TryOnError = keyof typeof TRY_ON_ERRORS;
