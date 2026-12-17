// Browser-side automatic tagging with CLIP (Xenova/clip-vit-base-patch32).
// The model is downloaded only the first time the user uploads a photo
// and the same pipeline is reused for every later upload.

import { COLOR_PROMPTS, STYLE_PROMPTS, type Category, type Color, type GarmentType, type Pattern, type Style, type Weather } from "./labels";
import { patternPrompts, rankPattern, rankWeather, weatherPrompts } from "./attributeRanking";
import { runModel, savesMemory } from "./modelQueue";
import { rankTypes, typePrompts, type Ranked } from "./typeRanking";

export const MODEL_ID = "Xenova/clip-vit-base-patch32";

export interface TagSuggestion {
  /** Null when the model is unsure: the user is asked to confirm the type. */
  type: GarmentType | null;
  /** Null when even the category is unsure. */
  category: Category | null;
  color: Color;
  /** Null when unsure: the user chooses. */
  pattern: Pattern | null;
  /** Empty unless the photo clearly shows a weather. */
  weather: Weather[];
  /** The best style plus a close runner-up, if there is one. */
  styles: Style[];
  ranked: {
    type: Ranked<GarmentType>[];
    category: Ranked<Category>[];
    color: Ranked<Color>[];
    pattern: Ranked<Pattern>[];
    weather: Ranked<string>[];
    style: Ranked<Style>[];
  };
}

let worker: Worker | null = null;
let nextId = 0;
const pending = new Map<
  number,
  { resolve: (s: Array<{ label: string; score: number }>) => void; reject: (e: Error) => void; onProgress?: (p: LoadProgress) => void }
>();

export type LoadProgress = { status: string; file?: string; progress?: number };

function getWorker() {
  if (!worker) {
    worker = new Worker(new URL("./tagger.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (e: MessageEvent) => {
      const msg = e.data;
      if (msg.kind === "progress") {
        for (const p of pending.values()) p.onProgress?.(msg.progress);
      } else if (msg.kind === "result") {
        pending.get(msg.id)?.resolve(msg.scores);
        pending.delete(msg.id);
      } else if (msg.kind === "error") {
        pending.get(msg.id)?.reject(new Error(msg.message));
        pending.delete(msg.id);
      }
    };
    worker.onerror = () => {
      for (const p of pending.values()) p.reject(new Error("The tagging worker crashed."));
      pending.clear();
      worker?.terminate();
      worker = null;
    };
  }
  return worker;
}

function unload() {
  if (!savesMemory() || pending.size) return;
  worker?.terminate();
  worker = null;
}

function rankField<T extends string>(
  prompts: Record<T, string>,
  scores: Map<string, number>,
): Ranked<T>[] {
  const entries = (Object.entries(prompts) as [T, string][]).map(([label, prompt]) => ({
    label,
    raw: scores.get(prompt) ?? 0,
  }));
  // CLIP's softmax over all prompts, renormalized over this field's own list,
  // equals a softmax over this field's prompts alone.
  const total = entries.reduce((s, e) => s + e.raw, 0) || 1;
  return entries
    .map((e) => ({ label: e.label, score: e.raw / total }))
    .sort((a, b) => b.score - a.score);
}

/**
 * Classifies an image against every field's label list. The CLIP model loads in a
 * Web Worker on the first call and is reused for later calls.
 */
export async function suggestTags(image: Blob, onProgress?: (p: LoadProgress) => void): Promise<TagSuggestion> {
  const prompts = [
    ...typePrompts(),
    ...Object.values<string>(COLOR_PROMPTS),
    ...patternPrompts(),
    ...weatherPrompts(),
    ...Object.values<string>(STYLE_PROMPTS),
  ];
  const classify = () =>
    new Promise<Array<{ label: string; score: number }>>((resolve, reject) => {
      const id = ++nextId;
      pending.set(id, { resolve, reject, onProgress });
      getWorker().postMessage({ id, image, prompts });
    });
  const out = await runModel(() => classify().finally(unload));
  const scores = new Map(out.map((o) => [o.label, o.score]));

  // The garment types of every category are ranked together, so the type decides the category.
  const types = rankTypes((p) => scores.get(p) ?? 0);
  const color = rankField(COLOR_PROMPTS, scores);
  // Each field is ranked against its own prompts only, so its scores are renormalized.
  const within = (ps: string[]) => {
    const total = ps.reduce((s, p) => s + (scores.get(p) ?? 0), 0) || 1;
    return (p: string) => (scores.get(p) ?? 0) / total;
  };
  const pattern = rankPattern(within(patternPrompts()));
  const weather = rankWeather(within(weatherPrompts()));
  const style = rankField(STYLE_PROMPTS, scores);
  return {
    type: types.type,
    category: types.category,
    color: color[0].label,
    pattern: pattern.pattern,
    weather: weather.weather,
    styles: style.filter((s, i) => i === 0 || (i === 1 && s.score >= style[0].score * 0.75)).map((s) => s.label),
    ranked: { type: types.ranked, category: types.categories, color, pattern: pattern.ranked, weather: weather.ranked, style },
  };
}
