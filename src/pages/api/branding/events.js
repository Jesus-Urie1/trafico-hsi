import { subscribeToBranding } from "@/lib/realtime";

const encoder = new TextEncoder();

function toSseMessage({ type, payload }) {
  return encoder.encode(`event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`);
}

export async function GET({ request }) {
  let cleanup = () => {};

  const stream = new ReadableStream({
    start(controller) {
      const send = (event) => {
        controller.enqueue(toSseMessage(event));
      };

      const unsubscribe = subscribeToBranding(send);
      const heartbeat = setInterval(() => {
        controller.enqueue(encoder.encode(": ping\n\n"));
      }, 25000);

      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();

        try {
          controller.close();
        } catch {}
      };

      request.signal.addEventListener("abort", cleanup, { once: true });
      send({ type: "ready", payload: { ok: true } });
    },
    cancel() {
      cleanup();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
