export const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const ACCEPT_ATTR = ".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp";

export function checkImageFile(file: File): string | null {
  if (!ACCEPTED_TYPES.includes(file.type)) {
    return `"${file.name}" is not a JPEG, PNG or WebP image.`;
  }
  if (file.size > 25 * 1024 * 1024) return "That image is larger than 25 MB.";
  return null;
}

async function loadBitmap(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob, { imageOrientation: "from-image" });
}

/**
 * Re-encodes an image so its longest side is at most maxSide.
 * Transparent images (PNG/WebP after background removal) keep their alpha
 * when the output type is image/png or image/webp.
 */
export async function resizeImage(
  blob: Blob,
  maxSide: number,
  type: "image/jpeg" | "image/webp" | "image/png" = "image/jpeg",
  quality = 0.86,
  background?: string,
): Promise<Blob> {
  const bmp = await loadBitmap(blob);
  const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
  const w = Math.max(1, Math.round(bmp.width * scale));
  const h = Math.max(1, Math.round(bmp.height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  if (background || type === "image/jpeg") {
    ctx.fillStyle = background ?? "#ffffff";
    ctx.fillRect(0, 0, w, h);
  }
  ctx.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode image"))), type, quality),
  );
}

/**
 * Removes stray specks and crops away transparent margins so a cutout can be sized and stacked by its
 * real outline. Throws if nothing recognizable is left of the photo.
 */
export async function trimTransparent(blob: Blob): Promise<Blob> {
  const bmp = await loadBitmap(blob);
  const { width: w, height: h } = bmp;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  bmp.close();
  const image = ctx.getImageData(0, 0, w, h);
  const { data } = image;

  // Group visible pixels into connected regions (4-neighbor flood fill).
  const region = new Int32Array(w * h);
  const sizes = [0];
  const stack: number[] = [];
  const visit = (i: number, id: number) => {
    if (region[i] || data[i * 4 + 3] < 40) return;
    region[i] = id;
    stack.push(i);
  };
  for (let start = 0; start < w * h; start++) {
    const id = sizes.length;
    visit(start, id);
    if (!stack.length) continue;
    let size = 0;
    while (stack.length) {
      const i = stack.pop()!;
      const x = i % w;
      size++;
      if (x > 0) visit(i - 1, id);
      if (x < w - 1) visit(i + 1, id);
      if (i >= w) visit(i - w, id);
      if (i < w * (h - 1)) visit(i + w, id);
    }
    sizes.push(size);
  }

  // Specks left over from the background go; real parts, such as a second shoe, stay.
  const keep = sizes.reduce((a, b) => Math.max(a, b)) * 0.02;
  let left = w, top = h, right = -1, bottom = -1, opaque = 0;
  for (let i = 0; i < w * h; i++) {
    if (!region[i]) continue;
    if (sizes[region[i]] < keep) {
      data[i * 4 + 3] = 0;
      continue;
    }
    const x = i % w;
    const y = (i - x) / w;
    opaque++;
    if (x < left) left = x;
    if (x > right) right = x;
    if (y < top) top = y;
    if (y > bottom) bottom = y;
  }
  ctx.putImageData(image, 0, 0);
  if (opaque < w * h * 0.01) throw new Error("No garment found in the photo");
  const pad = 2;
  left = Math.max(0, left - pad);
  top = Math.max(0, top - pad);
  const tw = Math.min(w, right + pad + 1) - left;
  const th = Math.min(h, bottom + pad + 1) - top;
  const out = document.createElement("canvas");
  out.width = tw;
  out.height = th;
  out.getContext("2d")!.drawImage(canvas, left, top, tw, th, 0, 0, tw, th);
  return new Promise((resolve, reject) =>
    // Browsers that cannot write WebP fall back to PNG, which also keeps transparency.
    out.toBlob((b) => (b ? resolve(b) : reject(new Error("Could not encode image"))), "image/webp", 0.9),
  );
}

/**
 * Compresses the person photo and garment photo for the try-on request so the
 * two together stay under the byte budget (3 MB by default).
 */
export async function compressPair(
  person: Blob,
  garment: Blob,
  budget = 3 * 1024 * 1024,
): Promise<[Blob, Blob]> {
  const attempts: Array<[number, number]> = [
    [1280, 0.88],
    [1024, 0.82],
    [896, 0.75],
    [768, 0.7],
    [640, 0.65],
  ];
  let last: [Blob, Blob] | null = null;
  for (const [side, q] of attempts) {
    const p = await resizeImage(person, side, "image/jpeg", q);
    const g = await resizeImage(garment, side, "image/jpeg", q, "#ffffff");
    last = [p, g];
    if (p.size + g.size < budget) return last;
  }
  if (last && last[0].size + last[1].size < budget) return last;
  throw new Error("Could not compress the photos under 3 MB. Try a smaller photo.");
}
