import type { BaseEvent } from "@ag-ui/core";
import { EventEncoder } from "@ag-ui/encoder";

export function createAGUIEventStream(
  accept: string | null,
  produce: (send: (event: BaseEvent) => void) => Promise<void>,
) {
  const encoder = new EventEncoder({ accept: accept ?? undefined });

  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: BaseEvent) => {
        controller.enqueue(encoder.encodeBinary(event));
      };
      try {
        await produce(send);
      } finally {
        controller.close();
      }
    },
  });

  return new Response(body, {
    headers: {
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "Content-Type": encoder.getContentType(),
      "X-Accel-Buffering": "no",
    },
  });
}
