// Web Worker that owns the CLIP pipeline so model loading and inference never
// block the page. The pipeline is created on the first request and reused.

import { pipeline, env, RawImage } from "@huggingface/transformers";
import { resumableFetch } from "./resumableFetch";

env.allowLocalModels = false;

env.fetch = resumableFetch;

const MODEL_ID = "Xenova/clip-vit-base-patch32";

type Classifier = (
  image: RawImage,
  labels: string[],
  opts?: { hypothesis_template?: string },
) => Promise<Array<{ label: string; score: number }>>;

let classifier: Promise<Classifier> | null = null;

function load() {
  if (!classifier) {
    classifier = pipeline("zero-shot-image-classification", MODEL_ID, {
      dtype: "q8",
      device: "wasm",
      progress_callback: (p: unknown) => self.postMessage({ kind: "progress", progress: p }),
    }) as unknown as Promise<Classifier>;
    classifier.catch(() => (classifier = null));
  }
  return classifier;
}

self.onmessage = async (e: MessageEvent<{ id: number; image: Blob; prompts: string[] }>) => {
  const { id, image, prompts } = e.data;
  try {
    const run = await load();
    self.postMessage({ kind: "progress", progress: { status: "analyzing" } });
    const img = await RawImage.fromBlob(image);
    const out = await run(img, prompts, { hypothesis_template: "{}" });
    self.postMessage({ kind: "result", id, scores: out });
  } catch (err) {
    self.postMessage({ kind: "error", id, message: err instanceof Error ? err.message : String(err) });
  }
};
