// Live try-on through the official FASHN VTON v1.5 Hugging Face Space, for signed-in accounts.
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
// Order of checks: session, photos, limit, upload, then one claim on the limit right before
// the GPU job starts. So an unreachable service never uses up someone's daily try-ons.
//
// Privacy: photos are held in memory only for the duration of the request,
// forwarded to the Space, and never written to disk or logged.

import { createClient } from "@supabase/supabase-js";
import { TRY_ON_CATEGORY, TRY_ON_ERRORS, type TryOnError } from "@/lib/tryon";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SPACE_URL = process.env.TRY_ON_SPACE_URL || "https://fashn-ai-fashn-vton-1-5.hf.space";
const MAX_COMBINED_BYTES = 3 * 1024 * 1024;
const PROVIDER_TIMEOUT_MS = 240_000;
const CATEGORIES = new Set<string>(Object.values(TRY_ON_CATEGORY));
const ALLOWED = new Set(["image/jpeg", "image/png", "image/webp"]);

// Accounts with a try-on running on this server.
const running = new Set<string>();

class TryOnFailure extends Error {
  constructor(public kind: TryOnError) {
    super(kind);
  }
}

function classify(message: string, status?: number): TryOnFailure {
  const m = message.toLowerCase();
  if (m.includes("queue")) return new TryOnFailure("queue");
  if (status === 429 || m.includes("quota") || m.includes("rate limit") || m.includes("too many requests")) return new TryOnFailure("quota");
  // Hugging Face refused the server's token.
  if (status === 401 || status === 403) return new TryOnFailure("not_configured");
  if (status === 404 || status === 502 || status === 503) return new TryOnFailure("unavailable");
  return new TryOnFailure("failed");
}

async function hfFetch(url: string, init: RequestInit, token: string, signal: AbortSignal) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  // Current Gradio clients send the token under this name, so that it reaches ZeroGPU Spaces.
  headers.set("x-hf-authorization", `Bearer ${token}`);
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers, signal, cache: "no-store" });
  } catch {
    throw new TryOnFailure(signal.aborted ? "timeout" : "unavailable");
  }
  if (!res.ok) throw classify(await res.text().catch(() => ""), res.status);
  return res;
}

async function upload(file: File, name: string, token: string, signal: AbortSignal) {
  const fd = new FormData();
  fd.append("files", file, name);
  const res = await hfFetch(`${SPACE_URL}/gradio_api/upload`, { method: "POST", body: fd }, token, signal);
  const paths = (await res.json()) as string[];
  if (!Array.isArray(paths) || typeof paths[0] !== "string") throw new TryOnFailure("failed");
  return { path: paths[0], orig_name: name, mime_type: file.type, size: file.size, meta: { _type: "gradio.FileData" } };
}

/** Reads the Gradio event stream until the job completes or fails. */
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
        const image = (JSON.parse(data) as Array<{ url?: string; path?: string } | null>)?.[0];
        if (!image) throw new TryOnFailure("failed");
        return image;
      }
      // The Space often sends no reason at all (null), which classify() reports as "failed".
      if (event === "error") throw classify(data);
    }
    if (done) throw new TryOnFailure("failed");
  }
}

async function handle(req: Request, finish: { release?: () => void }): Promise<Response> {
  // 1. A session verified by Supabase, before anything else happens.
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new TryOnFailure("not_configured");
  const session = /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1];
  if (!session) throw new TryOnFailure("signed_out");
  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${session}` } },
  });
  const { data } = await supabase.auth.getUser(session);
  if (!data.user) throw new TryOnFailure("signed_out");
  const userId = data.user.id;

  const token = process.env.HF_TOKEN;
  if (!token) throw new TryOnFailure("not_configured");

  // 2. The photos.
  const form = await req.formData().catch(() => null);
  const person = form?.get("person");
  const garment = form?.get("garment");
  const category = String(form?.get("category"));
  const photoType = String(form?.get("garmentPhotoType"));
  if (
    !(person instanceof File) ||
    !(garment instanceof File) ||
    !ALLOWED.has(person.type) ||
    !ALLOWED.has(garment.type) ||
    person.size + garment.size >= MAX_COMBINED_BYTES ||
    !CATEGORIES.has(category) ||
    !["flat-lay", "model"].includes(photoType)
  )
    throw new TryOnFailure("bad_request");

  // 3. The limit, kept in the database where accounts cannot change it. No answer means no try-on.
  const claim = async (checkOnly: boolean) => {
    const { data: answer, error } = await supabase.rpc("claim_try_on", { check_only: checkOnly });
    if (error) throw new TryOnFailure("not_configured");
    if (answer === "user_limit" || answer === "site_limit") throw new TryOnFailure(answer);
    if (answer !== "ok") throw new TryOnFailure("not_configured");
  };

  if (running.has(userId)) throw new TryOnFailure("busy");
  running.add(userId);
  finish.release = () => running.delete(userId);
  await claim(true);

  // 4. One generation. Failures are never retried automatically.
  const signal = AbortSignal.timeout(PROVIDER_TIMEOUT_MS);
  const [personData, garmentData] = await Promise.all([
    upload(person, "person.jpg", token, signal),
    upload(garment, "garment.jpg", token, signal),
  ]);
  await claim(false);
  const call = await hfFetch(
    `${SPACE_URL}/gradio_api/call/try_on`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data: [personData, garmentData, category, photoType, 50, 1.5, 42, true] }),
    },
    token,
    signal,
  );
  const { event_id } = (await call.json()) as { event_id?: string };
  if (!event_id) throw new TryOnFailure("failed");

  const stream = await hfFetch(`${SPACE_URL}/gradio_api/call/try_on/${event_id}`, {}, token, signal);
  const result = await readResult(stream).catch((e) => {
    throw signal.aborted ? new TryOnFailure("timeout") : e;
  });

  const fileUrl = result.url ?? `${SPACE_URL}/gradio_api/file=${result.path}`;
  // The token must never be sent anywhere else.
  if (new URL(fileUrl).origin !== new URL(SPACE_URL).origin) throw new TryOnFailure("failed");
  const image = await hfFetch(fileUrl, {}, token, signal);
  const type = image.headers.get("content-type")?.split(";")[0] ?? "";
  if (!ALLOWED.has(type)) throw new TryOnFailure("failed");
  return new Response(await image.arrayBuffer(), { headers: { "Content-Type": type, "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const finish: { release?: () => void } = {};
  try {
    return await handle(req, finish);
  } catch (e) {
    const kind = e instanceof TryOnFailure ? e.kind : "failed";
    // Only the kind of problem, never the request, the images or the provider's message.
    console.warn(`[try-on] ${kind}`);
    return Response.json({ error: kind }, { status: TRY_ON_ERRORS[kind].status, headers: { "Cache-Control": "no-store" } });
  } finally {
    finish.release?.();
  }
}
