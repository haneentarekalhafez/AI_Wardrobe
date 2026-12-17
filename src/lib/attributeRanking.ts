// Turns CLIP's scores into a weather and a pattern suggestion, and says when it is unsure.
// Kept free of the model so the rules can be unit tested.
//
// Weather is suggested only on clear evidence in the photo, such as a thick knitted beanie, a
// padded winter coat or insulated boots (Cold), or a sleeveless top or sandals (Hot). Most
// clothes are worn in more than one season, so anything else is left unspecified.
//
// Solid is kept for clothes with no visible pattern. A repeated motif that is not stripes,
// plaid, flowers or one large graphic is suggested as Patterned.

import { PATTERNS, type Pattern, type Weather } from "./labels.ts";
import type { Ranked } from "./typeRanking.ts";

/** Prompts for each weather the photo can show, and for clothes that show none. */
export const WEATHER_EVIDENCE = {
  Cold: [
    "a photo of a thick knitted winter beanie",
    "a photo of a knitted wool hat",
    "a photo of a knit beanie with a fold-up cuff",
    "a photo of a warm padded winter coat",
    "a photo of a puffer jacket",
    "a photo of insulated winter snow boots",
  ],
  Hot: [
    "a photo of a sleeveless summer top",
    "a photo of summer shorts",
    "a photo of open summer sandals",
    "a photo of a light airy summer dress",
  ],
  // Everyday clothes, including the ones that look most like winter or summer gear.
  Any: [
    "a photo of a baseball cap",
    "a photo of a fedora hat",
    "a photo of leather ankle boots",
    "a photo of lace-up combat boots",
    "a photo of sneakers",
    "a photo of a trench coat",
    "a photo of a denim jacket",
    "a photo of a knitted sweater",
    "a photo of a cardigan",
    "a photo of a hoodie",
    "a photo of a t-shirt",
    "a photo of a shirt",
    "a photo of jeans",
    "a photo of trousers",
    "a photo of a bag",
    "a photo of a belt",
    "a photo of a scarf",
  ],
} as const;
type Evidence = keyof typeof WEATHER_EVIDENCE;

export const PATTERN_PROMPTS: Record<Pattern, readonly string[]> = {
  Solid: ["a photo of plain clothing in one solid color"],
  Striped: ["a photo of clothing with stripes all over"],
  Plaid: ["a photo of clothing with a plaid check pattern all over"],
  Floral: ["a photo of clothing with a floral print"],
  Graphic: ["a photo of clothing with a large graphic print"],
  Patterned: ["a photo of clothing with a polka dot or other repeating pattern all over"],
};

/** A weather is suggested only when its evidence has at least this share. */
export const WEATHER_SURE = 0.65;
/** Solid is suggested only with at least this share, since a missed pattern is the worse mistake. */
export const SOLID_SURE = 0.4;
/** A pattern is suggested with at least this share. */
export const PATTERN_SURE = 0.45;

export const weatherPrompts = (): string[] => Object.values(WEATHER_EVIDENCE).flat();
export const patternPrompts = (): string[] => PATTERNS.flatMap((p) => PATTERN_PROMPTS[p]);

/** A group scores its best-matching prompt, so a long list of look-alikes does not outweigh a short one. */
const groupScore = (ps: readonly string[], score: (p: string) => number) => Math.max(...ps.map(score));

function rank<T extends string>(groups: Record<T, readonly string[]>, score: (p: string) => number): Ranked<T>[] {
  const raw = (Object.keys(groups) as T[]).map((label) => ({ label, score: groupScore(groups[label], score) }));
  const total = raw.reduce((s, r) => s + r.score, 0) || 1;
  return raw.map((r) => ({ label: r.label, score: r.score / total })).sort((a, b) => b.score - a.score);
}

export interface WeatherGuess {
  ranked: Ranked<Evidence>[];
  /** Empty when the photo shows no clear weather. */
  weather: Weather[];
}

export function rankWeather(score: (prompt: string) => number): WeatherGuess {
  const ranked = rank(WEATHER_EVIDENCE, score);
  const [best] = ranked;
  const weather: Weather[] = best.label !== "Any" && best.score >= WEATHER_SURE ? [best.label] : [];
  return { ranked, weather };
}

export interface PatternGuess {
  ranked: Ranked<Pattern>[];
  /** Null when unsure, so the user chooses. */
  pattern: Pattern | null;
}

export function rankPattern(score: (prompt: string) => number): PatternGuess {
  const ranked = rank(PATTERN_PROMPTS, score);
  const [best] = ranked;
  return { ranked, pattern: best.score >= (best.label === "Solid" ? SOLID_SURE : PATTERN_SURE) ? best.label : null };
}
