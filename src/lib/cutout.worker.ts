// Web Worker that removes photo backgrounds, so the form stays responsive meanwhile.
// Uses @imgly/background-removal (AGPL-3.0). The model is downloaded on first use.

import { removeBackground } from "@imgly/background-removal";

self.onmessage = async (e: MessageEvent<{ id: number; image: Blob }>) => {
  const { id, image } = e.data;
  try {
    const cutout = await removeBackground(image, {
      model: "isnet_quint8",
      output: { format: "image/png" },
    });
    self.postMessage({ id, cutout });
  } catch (err) {
    self.postMessage({ id, message: err instanceof Error ? err.message : String(err) });
  }
};
