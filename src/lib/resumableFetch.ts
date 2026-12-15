/**
 * The model is a large download. If the connection drops partway, continue from the
 * last received byte instead of failing and starting over.
 */
export async function resumableFetch(input: string | URL, init?: RequestInit, minBytes = 5_000_000, retryMs = 1500): Promise<Response> {
  const res = await fetch(input, init);
  const total = Number(res.headers.get("content-length"));
  if (!res.ok || !res.body || !(total > minBytes)) return res;
  let reader = res.body.getReader();
  let received = 0;
  let retries = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      for (;;) {
        try {
          const { done, value } = await reader.read();
          if (done && received < total) throw new Error("Connection closed early");
          if (done) return controller.close();
          received += value.byteLength;
          retries = 0;
          return controller.enqueue(value);
        } catch (err) {
          if (++retries > 6) return controller.error(err);
          await new Promise((r) => setTimeout(r, retryMs * retries));
          try {
            const headers = new Headers(init?.headers);
            headers.set("Range", `bytes=${received}-`);
            const next = await fetch(input, { ...init, headers });
            if (next.status === 206 && next.body) reader = next.body.getReader();
          } catch {
            // Still offline: the next read fails again and waits longer.
          }
        }
      }
    },
    cancel: (reason) => reader.cancel(reason),
  });
  return new Response(body, { status: res.status, headers: res.headers });
}
