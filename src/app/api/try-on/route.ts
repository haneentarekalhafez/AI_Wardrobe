// Instructor-only live try-on via the official FASHN VTON v1.5 Hugging Face Space.
//
// Live schema (checked against /gradio_api/info of fashn-ai/fashn-vton-1.5):
//   POST /gradio_api/call/try_on  data = [
//     person_image: ImageData, garment_image: ImageData,
//     category: "tops" | "bottoms" | "one-pieces",
//     garment_photo_type: "model" | "flat-lay",
//     num_timesteps: number (default 50), guidance_scale: number (default 1.5),
//     seed: integer (default 42), segmentation_free: boolean (default true) ]
//   returns [ImageData]  (the try-on result)
//
// Privacy: photos are held in memory only for the duration of the request,
// forwarded to the Space, and never written to disk or logged.

import { createHash, timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SPACE_URL = "https://fashn-ai-fashn-vton-1-5.hf.space";
const MAX_COMBINED_BYTES = 3 * 1024 * 1024;
const PROVIDER_TIMEOUT_MS = 240_000;
// The garment categories the live model supports.
const CATEGORIES = new Set(["tops", "bottoms", "one-pieces"]);
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

let inFlight = false;

type ErrorKind = "bad_request" | "bad_code" | "not_configured" | "busy" | "quota" | "timeout" | "unavailable" | "provider";

const UNAVAILABLE = "Try-on is temporarily unavailable.";
// Only these messages leave the server. Provider details never do.
const PUBLIC_MESSAGE: Record<ErrorKind, string> = {
  bad_request: "Those photos couldn't be used.",
  bad_code: "That access code isn't correct.",
  busy: "Another try-on is being created.",
  not_configured: UNAVAILABLE,
  quota: UNAVAILABLE,
  timeout: UNAVAILABLE,
  unavailable: UNAVAILABLE,
  provider: UNAVAILABLE,
};

function fail(kind: ErrorKind, status: number) {
  return Response.json({ error: kind, message: PUBLIC_MESSAGE[kind] }, { status, headers: { "Cache-Control": "no-store" } });
}

function codeMatches(given: string, expected: string) {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

class ProviderError extends Error {
  constructor(
    public kind: ErrorKind,
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

function classifyProviderMessage(msg: string, status?: number): ProviderError {
  const m = msg.toLowerCase();
  if (status === 429 || m.includes("quota") || m.includes("rate limit") || m.includes("too many requests")) {
    return new ProviderError(
      "quota",
      "The Hugging Face GPU quota for this token is used up for now. Wait for it to reset (ZeroGPU quotas refill over time) or use a token with more quota. Nothing was retried.",
      429,
    );
  }
  if (status === 401 || status === 403 || m.includes("unauthorized") || m.includes("invalid token")) {
    return new ProviderError("provider", "Hugging Face rejected HF_TOKEN. Check that the server token is valid.", 502);
  }
  if (status === 404 || status === 502 || status === 503 || m.includes("sleeping") || m.includes("not running")) {
    return new ProviderError(
      "unavailable",
      "The FASHN VTON Space is unavailable right now (sleeping, building or down). Try again later.",
      503,
    );
  }
  return new ProviderError("provider", `The try-on provider returned an error: ${msg.slice(0, 240)}`, 502);
}

async function hfFetch(url: string, init: RequestInit, token: string, signal: AbortSignal) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers, signal, cache: "no-store" });
  } catch {
    if (signal.aborted) throw new ProviderError("timeout", "The try-on provider took too long (over 4 minutes). Nothing was retried.", 504);
    throw new ProviderError("unavailable", "Could not reach the FASHN VTON Space.", 503);
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw classifyProviderMessage(text || res.statusText, res.status);
  }
  return res;
}

async function upload(file: File, name: string, token: string, signal: AbortSignal) {
  const fd = new FormData();
  fd.append("files", file, name);
  const res = await hfFetch(`${SPACE_URL}/gradio_api/upload`, { method: "POST", body: fd }, token, signal);
  const paths = (await res.json()) as string[];
  if (!Array.isArray(paths) || typeof paths[0] !== "string") {
    throw new ProviderError("provider", "Unexpected upload response from the Space.", 502);
  }
  return {
    path: paths[0],
    orig_name: name,
    mime_type: file.type,
    size: file.size,
    meta: { _type: "gradio.FileData" },
  };
}

/** Reads the Gradio SSE stream until a complete or error event arrives. */
async function readResult(res: Response): Promise<{ url?: string; path?: string }> {
  const reader = res.body!.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: true });
    let idx: number;
    while ((idx = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, idx);
      buffer = buffer.slice(idx + 2);
      const event = /^event:\s*(.*)$/m.exec(block)?.[1]?.trim();
      const data = block
        .split("\n")
        .filter((l) => l.startsWith("data:"))
        .map((l) => l.slice(5).trim())
        .join("\n");
      if (event === "complete") {
        const parsed = JSON.parse(data) as Array<{ url?: string; path?: string } | null>;
        const img = parsed?.[0];
        if (!img) throw new ProviderError("provider", "The Space finished without returning an image.", 502);
        return img;
      }
      if (event === "error") {
        let msg = data;
        try {
          const j = JSON.parse(data);
          msg = typeof j === "string" ? j : (j?.message ?? j?.error ?? (j === null ? "" : JSON.stringify(j)));
        } catch {}
        throw classifyProviderMessage(
          msg || "The Space reported an error without details (this is often a ZeroGPU quota or queue limit).",
        );
      }
    }
    if (done) throw new ProviderError("provider", "The Space closed the connection without a result.", 502);
  }
}

export async function POST(req: Request) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail("bad_request", 400);
  }

  // 1. The demo code is checked before anything touches the provider.
  const expected = process.env.TRY_ON_DEMO_CODE;
  if (!expected) return fail("not_configured", 503);
  const code = String(form.get("code") ?? "");
  if (!code || !codeMatches(code, expected)) return fail("bad_code", 401);

  const token = process.env.HF_TOKEN;
  if (!token) return fail("not_configured", 503);

  // 2. Validate inputs.
  const person = form.get("person");
  const garment = form.get("garment");
  const photoType = String(form.get("garmentPhotoType") ?? "flat-lay");
  if (!(person instanceof File) || !(garment instanceof File)) return fail("bad_request", 400);
  if (!ALLOWED.has(person.type) || !ALLOWED.has(garment.type)) return fail("bad_request", 400);
  if (person.size + garment.size >= MAX_COMBINED_BYTES) return fail("bad_request", 413);
  const category = String(form.get("category") ?? "tops");
  if (!CATEGORIES.has(category)) return fail("bad_request", 400);
  if (photoType !== "flat-lay" && photoType !== "model") return fail("bad_request", 400);

  if (inFlight) return fail("busy", 409);
  inFlight = true;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    const [personData, garmentData] = await Promise.all([
      upload(person, "person.jpg", token, controller.signal),
      upload(garment, "garment.jpg", token, controller.signal),
    ]);

    const call = await hfFetch(
      `${SPACE_URL}/gradio_api/call/try_on`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          data: [personData, garmentData, category, photoType, 50, 1.5, 42, true],
        }),
      },
      token,
      controller.signal,
    );
    const { event_id } = (await call.json()) as { event_id?: string };
    if (!event_id) throw new ProviderError("provider", "The Space did not accept the job.", 502);

    const stream = await hfFetch(`${SPACE_URL}/gradio_api/call/try_on/${event_id}`, { method: "GET" }, token, controller.signal);
    let result: { url?: string; path?: string };
    try {
      result = await readResult(stream);
    } catch (e) {
      if (controller.signal.aborted) throw new ProviderError("timeout", "The try-on provider took too long (over 4 minutes). Nothing was retried.", 504);
      throw e;
    }

    const fileUrl = result.url ?? `${SPACE_URL}/gradio_api/file=${result.path}`;
    if (!fileUrl.startsWith(SPACE_URL)) throw new ProviderError("provider", "Unexpected result location.", 502);
    const img = await hfFetch(fileUrl, { method: "GET" }, token, controller.signal);
    const bytes = Buffer.from(await img.arrayBuffer());
    const mime = img.headers.get("content-type")?.split(";")[0] || "image/webp";

    return Response.json(
      { image: `data:${mime};base64,${bytes.toString("base64")}` },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (e) {
    if (e instanceof ProviderError) {
      // Log only the error category, never the request or the images.
      console.warn(`[try-on] provider error: ${e.kind} (${e.status})`);
      return fail(e.kind, e.status);
    }
    console.warn("[try-on] unexpected failure");
    return fail("provider", 500);
  } finally {
    clearTimeout(timer);
    inFlight = false;
  }
}
