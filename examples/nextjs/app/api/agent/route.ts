import { createNextHandler } from "@openagui/next";

import { authenticateRequest, getAgent } from "../../../../lib/agent";

export const runtime = "nodejs";
export const maxDuration = 60;

// Lazy construction keeps credentials and model initialization build-safe.
let handler: ReturnType<typeof createNextHandler> | undefined;

export async function POST(request: Request) {
  handler ??= createNextHandler(getAgent(), {
    resolveContext: authenticateRequest,
  });
  return handler(request);
}
